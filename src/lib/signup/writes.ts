/**
 * Sign-up link (17 Dec): the writes. Each function runs inside the caller's transaction, after
 * the caller has checked who is signed in (src/app/join/actions.ts and the admin Sign-ups actions). Tested end to end in
 * tests/signup.integration.ts against a real database.
 *
 * The pair is the two registrations naming each other by work email (`partnerText`), as with
 * the form, so set-up needs no change. The rules kept here:
 * - Asking someone writes their email as your partner and opens a PartnerRequest.
 * - They accept: their registration names you back (the game is added if they hadn't ticked it).
 * - They decline, or you cancel: your partner goes back to empty, "Looking for a partner".
 * - One pair per game: accepting while paired, or picking someone else, ends the old pair
 *   (both sides go back to empty, so the other person can pick again).
 * - Games already set up keep their entries: the link can't change them (ask an organiser).
 */

import type { Prisma } from "@/generated/prisma/client";
import { EVENT_GAMES } from "@/lib/import/plan";
import { namedPerson, type EventKey } from "@/lib/import/registrations";
import { registrationEvents, registrationEventsSelect, type FormEvent } from "./events";
import { eventsFor, isDoubles, newSignupCode, signupState } from "./rules";

type Tx = Prisma.TransactionClient;

/** A refusal the person can act on, shown on the page. */
export class SignupRefused extends Error {}

const allowedDomain = () => (process.env.ALLOWED_EMAIL_DOMAIN ?? "techholding.co").toLowerCase();
export const isWorkAddress = (email: string) =>
  email.trim().toLowerCase().endsWith(`@${allowedDomain()}`);

const tournamentSelect = {
  id: true,
  name: true,
  startsOn: true,
  endsOn: true,
  endedAt: true,
  sports: true,
  signupCode: true,
  signupClosesAt: true,
  signupAskPhone: true,
  signupAskGender: true,
} as const;

async function openTournament(tx: Tx, tournamentId: string, now: Date) {
  const t = await tx.tournament.findUnique({
    where: { id: tournamentId },
    select: tournamentSelect,
  });
  if (!t) throw new SignupRefused("This tournament isn't there any more.");
  if (signupState(t, now) !== "OPEN")
    throw new SignupRefused("Sign-ups are closed. Ask an organiser to change your games.");
  return t;
}

/**
 * The signed-in person, by work email or an old email an admin changed. Someone signing up for
 * the first time gets a person row here, with the name on their account.
 */
export async function ensurePerson(tx: Tx, account: { email: string; name: string }) {
  const email = account.email.trim().toLowerCase();
  const found = await tx.person.findFirst({
    where: { OR: [{ email }, { emailAliases: { has: email } }] },
    select: { id: true, email: true },
  });
  if (found) return found;
  if (!isWorkAddress(email)) throw new SignupRefused(`Use your @${allowedDomain()} account.`);
  const created = await tx.person.create({
    data: { email, name: account.name.trim() || email.split("@")[0]! },
    select: { id: true, email: true },
  });
  // An invite by email that came before they had a person row is theirs now.
  await tx.partnerRequest.updateMany({
    where: { toEmail: email, toId: null },
    data: { toId: created.id },
  });
  return created;
}

type Loaded = Awaited<ReturnType<typeof loadPeople>>;

/** Everyone registered in the tournament, with their events, for pairing by the form's rule. */
async function loadPeople(tx: Tx, tournamentId: string) {
  const regs = await tx.registration.findMany({
    where: { tournamentId },
    select: {
      id: true,
      personId: true,
      ...registrationEventsSelect,
      person: { select: { id: true, name: true, email: true, emailAliases: true } },
    },
  });
  return regs.map((r) => ({
    registrationId: r.id,
    id: r.personId,
    name: r.person.name,
    email: r.person.email,
    aliases: r.person.emailAliases,
    events: registrationEvents(r),
  }));
}

/** The person this one is paired with in a doubles event (each names the other), if any. */
function partnerIn(people: Loaded, personId: string, event: EventKey) {
  const list = people
    .map((p) => ({ ...p, partner: p.events.find((e) => e.event === event)?.partnerText ?? null }))
    .filter((p) => p.events.some((e) => e.event === event));
  const me = list.find((p) => p.id === personId);
  if (!me?.partner) return undefined;
  const q = namedPerson(me.partner, list);
  if (!q || q.id === me.id || !q.partner) return undefined;
  return namedPerson(q.partner, list)?.id === me.id ? q : undefined;
}

/** Writes one event's partner on a registration (adds the event if it isn't ticked). */
async function setPartner(
  tx: Tx,
  registrationId: string,
  event: EventKey,
  partnerText: string | null,
  add = false,
) {
  const reg = await tx.registration.findUniqueOrThrow({
    where: { id: registrationId },
    select: registrationEventsSelect,
  });
  const events = registrationEvents(reg);
  const has = events.some((e) => e.event === event);
  if (!has && !add) return;
  const next = has
    ? events.map((e) => (e.event === event ? { ...e, partnerText } : e))
    : [...events, { event, partnerText }];
  await tx.registration.update({ where: { id: registrationId }, data: { events: next } });
  await tx.registrationGame.updateMany({
    where: { registrationId, game: gameWhere(event) },
    data: { partnerText },
  });
}

const gameWhere = (event: EventKey) => ({
  sport: EVENT_GAMES[event].sport,
  entryType: EVENT_GAMES[event].entryType as "SINGLES" | "DOUBLES" | "TEAM",
});

/** Ends a pair: both sides' partner goes back to empty and their accepted ask is marked ended. */
async function endPair(
  tx: Tx,
  tournamentId: string,
  people: Loaded,
  a: string,
  b: string,
  event: EventKey,
) {
  for (const id of [a, b]) {
    const p = people.find((x) => x.id === id);
    if (p) await setPartner(tx, p.registrationId, event, null);
  }
  await tx.partnerRequest.updateMany({
    where: {
      tournamentId,
      event,
      status: "ACCEPTED",
      OR: [
        { fromId: a, toId: b },
        { fromId: b, toId: a },
      ],
    },
    data: { status: "ENDED", answeredAt: new Date() },
  });
}

/** Withdraws this person's open asks in an event (they picked someone else, or nobody). */
async function cancelAsks(
  tx: Tx,
  tournamentId: string,
  fromId: string,
  event: EventKey,
  now: Date,
) {
  await tx.partnerRequest.updateMany({
    where: { tournamentId, fromId, event, status: "PENDING" },
    data: { status: "CANCELLED", answeredAt: now },
  });
}

/** Games already set up (or running) in this tournament: the link leaves them alone. */
async function lockedEvents(tx: Tx, tournamentId: string): Promise<Set<EventKey>> {
  const games = await tx.game.findMany({
    where: { tournamentId, status: { not: "NOT_SET_UP" } },
    select: { sport: true, entryType: true },
  });
  return new Set(
    (Object.keys(EVENT_GAMES) as EventKey[]).filter((e) =>
      games.some(
        (g) => g.sport === EVENT_GAMES[e].sport && g.entryType === EVENT_GAMES[e].entryType,
      ),
    ),
  );
}

/**
 * Rebuilds a registration's game rows from its events, for the games not set up yet. Rows for a
 * game that is set up, running, ended or Coming soon are never touched: entries and results
 * there belong to the game's page.
 */
async function syncGames(tx: Tx, tournamentId: string, registrationId: string) {
  const reg = await tx.registration.findUniqueOrThrow({
    where: { id: registrationId },
    select: registrationEventsSelect,
  });
  const games = await tx.game.findMany({
    where: { tournamentId, status: "NOT_SET_UP" },
    select: { id: true, sport: true, entryType: true },
  });
  const data: Prisma.RegistrationGameCreateManyInput[] = [];
  for (const e of registrationEvents(reg)) {
    const want = EVENT_GAMES[e.event];
    const g = want && games.find((x) => x.sport === want.sport && x.entryType === want.entryType);
    if (g) data.push({ registrationId, gameId: g.id, partnerText: e.partnerText });
  }
  await tx.registrationGame.deleteMany({
    where: { registrationId, gameId: { in: games.map((g) => g.id) } },
  });
  if (data.length) await tx.registrationGame.createMany({ data });
}

export type PartnerPick = { personId: string } | { email: string } | null;

export type SignupInput = {
  name: string;
  phone: string | null;
  gender: string | null;
  games: { event: EventKey; partner: PartnerPick }[];
  /** YYYY-MM-DD, inside the tournament's dates. */
  awayDays: string[];
  note: string | null;
};

/**
 * Saves the one sign-up page (Signup-Form mock). Signs up or changes the games, writes partners
 * and their asks, and keeps everything else about the person as it was.
 */
export async function saveSignup(
  tx: Tx,
  input: { tournamentId: string; personId: string; form: SignupInput; now?: Date },
) {
  const now = input.now ?? new Date();
  const { tournamentId, personId, form } = input;
  const t = await openTournament(tx, tournamentId, now);
  const offered = eventsFor(t.sports);
  const locked = await lockedEvents(tx, tournamentId);
  const me = await tx.person.findUniqueOrThrow({
    where: { id: personId },
    select: { id: true, name: true, email: true, emailAliases: true },
  });
  const myEmails = [me.email, ...me.emailAliases];

  const chosen = form.games.filter((g, i, all) => all.findIndex((x) => x.event === g.event) === i);
  for (const g of chosen) {
    if (!offered.includes(g.event)) throw new SignupRefused("That game isn't in this tournament.");
  }

  let people = await loadPeople(tx, tournamentId);
  const mine = people.find((p) => p.id === personId);
  const before = mine?.events ?? [];

  // Set-up games stay exactly as they are: no adding, dropping or new partner from here.
  // Games this form doesn't offer (cricket, pickleball from the CSV) are kept as they are below.
  for (const e of locked) {
    if (!offered.includes(e)) continue;
    const was = before.find((x) => x.event === e);
    const now = chosen.find((x) => x.event === e);
    if (!!was !== !!now)
      throw new SignupRefused(
        "A game you changed is already set up. Ask an organiser to change it.",
      );
  }
  if (!chosen.length) throw new SignupRefused("Tick at least one game.");

  await tx.person.update({
    where: { id: personId },
    data: {
      name: form.name.trim() || undefined,
      ...(t.signupAskPhone ? { phone: form.phone?.trim() || null } : {}),
      ...(t.signupAskGender ? { gender: form.gender?.trim() || null } : {}),
    },
  });

  const awayDays = [...new Set(form.awayDays)]
    .filter(
      (d) => d >= t.startsOn.toISOString().slice(0, 10) && d <= t.endsOn.toISOString().slice(0, 10),
    )
    .sort()
    .map((d) => new Date(d));
  const kept = before.filter((e) => !offered.includes(e.event)); // e.g. cricket from the form
  const registration = await tx.registration.upsert({
    where: { tournamentId_personId: { tournamentId, personId } },
    create: {
      tournamentId,
      personId,
      submittedAt: now,
      source: "LINK",
      events: [],
      awayDays,
      note: form.note?.trim() || null,
    },
    update: { submittedAt: now, source: "LINK", awayDays, note: form.note?.trim() || null },
    select: { id: true },
  });

  const events: FormEvent[] = [...kept];
  for (const e of before) {
    if (offered.includes(e.event) && !chosen.some((g) => g.event === e.event)) {
      // Dropped a game: end its pair and withdraw its asks.
      const partner = partnerIn(people, personId, e.event);
      if (partner) await endPair(tx, tournamentId, people, personId, partner.id, e.event);
      await cancelAsks(tx, tournamentId, personId, e.event, now);
    }
  }
  people = await loadPeople(tx, tournamentId);

  const asks: { event: EventKey; toId: string | null; toEmail: string }[] = [];
  for (const g of chosen) {
    if (!isDoubles(g.event) || locked.has(g.event)) {
      const was = before.find((x) => x.event === g.event);
      events.push({ event: g.event, partnerText: was?.partnerText ?? null });
      continue;
    }
    const current = partnerIn(people, personId, g.event);
    const target = await resolvePartner(tx, g.partner, myEmails);
    if (current && target && (target.id === current.id || namedPerson(target.email, [current]))) {
      // Same partner as before: keep the pair exactly as written.
      events.push({
        event: g.event,
        partnerText: before.find((x) => x.event === g.event)?.partnerText ?? target.email,
      });
      continue;
    }
    if (current) await endPair(tx, tournamentId, people, personId, current.id, g.event);
    if (!target) {
      await cancelAsks(tx, tournamentId, personId, g.event, now);
      events.push({ event: g.event, partnerText: null });
      continue;
    }
    // Asked by them already, or they named you on the form: you're a pair now, no ask needed.
    const theirs = target.id ? people.find((p) => p.id === target.id) : undefined;
    const namesMe =
      theirs?.events.find((e) => e.event === g.event)?.partnerText &&
      myEmails.some(
        (m) =>
          namedPerson(theirs.events.find((e) => e.event === g.event)!.partnerText!, [
            { name: form.name.trim() || me.name, email: m },
          ]) !== undefined,
      );
    const theirAsk = target.id
      ? await tx.partnerRequest.findFirst({
          where: {
            tournamentId,
            event: g.event,
            fromId: target.id,
            toId: personId,
            status: "PENDING",
          },
          select: { id: true },
        })
      : null;
    // Picking someone new withdraws any other open ask in this game.
    const openAsk = await tx.partnerRequest.findFirst({
      where: {
        tournamentId,
        event: g.event,
        fromId: personId,
        status: "PENDING",
        toEmail: target.email,
      },
      select: { id: true },
    });
    await tx.partnerRequest.updateMany({
      where: {
        tournamentId,
        event: g.event,
        fromId: personId,
        status: "PENDING",
        ...(openAsk ? { id: { not: openAsk.id } } : {}),
      },
      data: { status: "CANCELLED", answeredAt: now },
    });
    if (theirAsk) {
      await tx.partnerRequest.update({
        where: { id: theirAsk.id },
        data: { status: "ACCEPTED", answeredAt: now },
      });
    } else if (!namesMe && !openAsk) {
      asks.push({ event: g.event, toId: target.id, toEmail: target.email });
    }
    // If they're paired with someone else, the ask waits: they choose on their request page.
    events.push({ event: g.event, partnerText: target.email });
  }

  await tx.registration.update({ where: { id: registration.id }, data: { events } });
  if (asks.length)
    await tx.partnerRequest.createMany({
      data: asks.map((a) => ({ tournamentId, fromId: personId, ...a })),
    });
  await syncGames(tx, tournamentId, registration.id);
  return { registrationId: registration.id };
}

/** A picked partner: a person in the app, or a work email to invite. Never yourself. */
async function resolvePartner(tx: Tx, pick: PartnerPick, myEmails: string[]) {
  if (!pick) return null;
  if ("personId" in pick) {
    const p = await tx.person.findUnique({
      where: { id: pick.personId },
      select: { id: true, email: true, name: true },
    });
    if (!p) throw new SignupRefused("That partner isn't on the list any more. Pick again.");
    if (myEmails.includes(p.email)) throw new SignupRefused("Pick someone other than yourself.");
    return p;
  }
  const email = pick.email.trim().toLowerCase();
  if (!isWorkAddress(email))
    throw new SignupRefused(`Invite your partner by their @${allowedDomain()} email.`);
  if (myEmails.includes(email)) throw new SignupRefused("Pick someone other than yourself.");
  const p = await tx.person.findFirst({
    where: { OR: [{ email }, { emailAliases: { has: email } }] },
    select: { id: true, email: true, name: true },
  });
  return p ?? { id: null, email, name: email };
}

/**
 * Accept or decline "Kaushik wants to play Table Tennis doubles with you" (Signup-Partner mock).
 * Accepting while paired with someone else is "Switch to Kaushik": the old pair ends.
 */
export async function answerRequest(
  tx: Tx,
  input: { requestId: string; personId: string; accept: boolean; now?: Date },
) {
  const now = input.now ?? new Date();
  const me = await tx.person.findUniqueOrThrow({
    where: { id: input.personId },
    select: { id: true, email: true, emailAliases: true },
  });
  const ask = await tx.partnerRequest.findUnique({
    where: { id: input.requestId },
    select: {
      id: true,
      tournamentId: true,
      event: true,
      fromId: true,
      toId: true,
      toEmail: true,
      status: true,
      from: { select: { email: true } },
    },
  });
  const forMe = ask && (ask.toId === me.id || [me.email, ...me.emailAliases].includes(ask.toEmail));
  if (!ask || !forMe) throw new SignupRefused("This request isn't for you.");
  if (ask.status !== "PENDING")
    throw new SignupRefused(
      ask.status === "CANCELLED"
        ? "They withdrew this request."
        : "This request is answered already.",
    );
  const t = await openTournament(tx, ask.tournamentId, now);
  const event = ask.event as EventKey;
  if ((await lockedEvents(tx, t.id)).has(event))
    throw new SignupRefused("This game is already set up. Ask an organiser to pair you.");

  const people = await loadPeople(tx, t.id);
  const asker = people.find((p) => p.id === ask.fromId);
  if (!input.accept) {
    await tx.partnerRequest.update({
      where: { id: ask.id },
      data: { status: "DECLINED", toId: me.id, answeredAt: now },
    });
    if (asker) await setPartner(tx, asker.registrationId, event, null);
    return { accepted: false };
  }

  if (!asker?.events.some((e) => e.event === event))
    throw new SignupRefused("They're not signed up for this game any more.");
  const current = partnerIn(people, me.id, event);
  if (current) await endPair(tx, t.id, people, me.id, current.id, event);
  // A pair per game: my own open ask in this game is withdrawn.
  await cancelAsks(tx, t.id, me.id, event, now);

  const reg = await tx.registration.upsert({
    where: { tournamentId_personId: { tournamentId: t.id, personId: me.id } },
    create: { tournamentId: t.id, personId: me.id, submittedAt: now, source: "LINK", events: [] },
    update: {},
    select: { id: true },
  });
  await setPartner(tx, reg.id, event, ask.from.email, true);
  await setPartner(tx, asker.registrationId, event, me.email);
  await tx.partnerRequest.update({
    where: { id: ask.id },
    data: { status: "ACCEPTED", toId: me.id, answeredAt: now },
  });
  await syncGames(tx, t.id, reg.id);
  return { accepted: true };
}

/** The person who asked withdraws their request (17 Dec). Their game stays, with no partner yet. */
export async function cancelRequest(
  tx: Tx,
  input: { requestId: string; personId: string; now?: Date },
) {
  const now = input.now ?? new Date();
  const ask = await tx.partnerRequest.findUnique({
    where: { id: input.requestId },
    select: { id: true, tournamentId: true, event: true, fromId: true, status: true },
  });
  if (!ask || ask.fromId !== input.personId) throw new SignupRefused("This request isn't yours.");
  if (ask.status !== "PENDING") throw new SignupRefused("This request is answered already.");
  await openTournament(tx, ask.tournamentId, now);
  await tx.partnerRequest.update({
    where: { id: ask.id },
    data: { status: "CANCELLED", answeredAt: now },
  });
  const reg = await tx.registration.findUnique({
    where: { tournamentId_personId: { tournamentId: ask.tournamentId, personId: input.personId } },
    select: { id: true },
  });
  if (reg) await setPartner(tx, reg.id, ask.event as EventKey, null);
}

/** "Withdraw from everything" while sign-ups are open (Signup-Done mock). */
export async function withdrawSignup(
  tx: Tx,
  input: { tournamentId: string; personId: string; now?: Date },
) {
  const now = input.now ?? new Date();
  await openTournament(tx, input.tournamentId, now);
  const locked = await lockedEvents(tx, input.tournamentId);
  const people = await loadPeople(tx, input.tournamentId);
  const mine = people.find((p) => p.id === input.personId);
  if (!mine) return;
  if (mine.events.some((e) => locked.has(e.event)))
    throw new SignupRefused(
      "Some of your games are set up already. Ask an organiser to take you out.",
    );
  for (const e of mine.events) {
    if (!isDoubles(e.event)) continue;
    const partner = partnerIn(people, input.personId, e.event);
    if (partner) await endPair(tx, input.tournamentId, people, input.personId, partner.id, e.event);
  }
  await tx.partnerRequest.updateMany({
    where: { tournamentId: input.tournamentId, fromId: input.personId, status: "PENDING" },
    data: { status: "CANCELLED", answeredAt: now },
  });
  await tx.registration.delete({ where: { id: mine.registrationId } });
}

// ───────────── admin: open, change, close ─────────────

/**
 * Opens the sign-up link (new tournament, or Edit tournament for one made from a CSV), or
 * changes its closing time. A closing time in the past closes it; Reopen is a new time ahead.
 */
export async function setSignupLink(
  tx: Tx,
  input: {
    tournamentId: string;
    closesAt: Date;
    askPhone?: boolean;
    askGender?: boolean;
  },
) {
  const t = await tx.tournament.findUniqueOrThrow({
    where: { id: input.tournamentId },
    select: { signupCode: true },
  });
  let code = t.signupCode;
  for (let i = 0; !code && i < 5; i++) {
    const c = newSignupCode();
    if (!(await tx.tournament.findUnique({ where: { signupCode: c }, select: { id: true } })))
      code = c;
  }
  if (!code) throw new SignupRefused("Couldn't make a link. Try again.");
  return tx.tournament.update({
    where: { id: input.tournamentId },
    data: {
      signupCode: code,
      signupClosesAt: input.closesAt,
      ...(input.askPhone === undefined ? {} : { signupAskPhone: input.askPhone }),
      ...(input.askGender === undefined ? {} : { signupAskGender: input.askGender }),
    },
    select: { signupCode: true, signupClosesAt: true },
  });
}

/** "Pick partner" on Sign-ups: an organiser pairs two people waiting in the same game. */
export async function pairByOrganiser(
  tx: Tx,
  input: { tournamentId: string; event: EventKey; a: string; b: string },
) {
  if (!isDoubles(input.event) || input.a === input.b) throw new SignupRefused("Pick two people.");
  if ((await lockedEvents(tx, input.tournamentId)).has(input.event))
    throw new SignupRefused("This game is already set up. Pair them on the game's page.");
  const people = await loadPeople(tx, input.tournamentId);
  const [a, b] = [input.a, input.b].map((id) => people.find((p) => p.id === id));
  if (!a || !b || ![a, b].every((p) => p.events.some((e) => e.event === input.event)))
    throw new SignupRefused("Both people need to be signed up for this game.");
  for (const p of [a, b]) {
    const current = partnerIn(people, p.id, input.event);
    if (current) await endPair(tx, input.tournamentId, people, p.id, current.id, input.event);
  }
  const now = new Date();
  await tx.partnerRequest.updateMany({
    where: {
      tournamentId: input.tournamentId,
      event: input.event,
      status: "PENDING",
      fromId: { in: [a.id, b.id] },
    },
    data: { status: "CANCELLED", answeredAt: now },
  });
  await setPartner(tx, a.registrationId, input.event, b.email);
  await setPartner(tx, b.registrationId, input.event, a.email);
}

/**
 * "Add someone" on Sign-ups: an organiser signs a person up (any time, open or closed). Their
 * doubles games start without a partner; Pick partner or set-up pairs them.
 */
export async function addByOrganiser(
  tx: Tx,
  input: { tournamentId: string; personId: string; events: EventKey[] },
) {
  const t = await tx.tournament.findUniqueOrThrow({
    where: { id: input.tournamentId },
    select: { sports: true },
  });
  const offered = eventsFor(t.sports);
  const events = [...new Set(input.events)];
  if (!events.length) throw new SignupRefused("Tick at least one game.");
  if (events.some((e) => !offered.includes(e)))
    throw new SignupRefused("That game isn't in this tournament.");
  const locked = await lockedEvents(tx, input.tournamentId);
  if (events.some((e) => locked.has(e)))
    throw new SignupRefused("A game you ticked is already set up. Add them on the game's page.");
  const exists = await tx.registration.findUnique({
    where: {
      tournamentId_personId: { tournamentId: input.tournamentId, personId: input.personId },
    },
    select: { id: true },
  });
  if (exists) throw new SignupRefused("They're signed up already.");
  const reg = await tx.registration.create({
    data: {
      tournamentId: input.tournamentId,
      personId: input.personId,
      submittedAt: new Date(),
      source: "ADMIN",
      events: events.map((event) => ({ event, partnerText: null })),
    },
    select: { id: true },
  });
  await syncGames(tx, input.tournamentId, reg.id);
}
