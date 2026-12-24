/**
 * Sign-up link (17 Dec): what the pages read. Phone numbers only ever go to admins and to the
 * person themselves.
 */

import { db } from "@/lib/db";
import { formatDateRange, tournamentStatus } from "@/lib/format";
import { PLAYABLE_SPORTS, type PlayableSport } from "@/lib/games";
import { EVENT_GAMES } from "@/lib/import/plan";
import { DOUBLES, type EventKey } from "@/lib/import/registrations";
import { isOnSite, visibilitySelect } from "@/lib/visibility";
import { registrationEvents, registrationEventsSelect, type FormEvent } from "./events";
import {
  eventName,
  eventsFor,
  firstName,
  gameStatus,
  isDoubles,
  pairsByEvent,
  signupState,
  SIGNUP_CODE,
  type GameStatus,
  type OpenRequest,
  type SignupPerson,
} from "./rules";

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
  daysOff: true,
} as const;

export type SignupTournament = NonNullable<Awaited<ReturnType<typeof getSignupTournament>>>;

/** The tournament behind a link, for anyone (the join page works signed out). */
export async function getSignupTournament(code: string, now = new Date()) {
  if (!SIGNUP_CODE.test(code)) return null;
  const t = await db.tournament.findUnique({
    where: { signupCode: code },
    select: {
      ...tournamentSelect,
      // Cricket shows on the form, greyed out, while its game is Coming soon: the same rule as
      // the home page and Manage (24 Dec). It used to follow the ticked sports, which never
      // include cricket, so the form left it out while everything else counted it.
      games: { where: { sport: "CRICKET", status: "COMING_SOON" }, select: { id: true } },
    },
  });
  if (!t) return null;
  const sports = PLAYABLE_SPORTS.filter((s) => t.sports.includes(s)) as PlayableSport[];
  const { games, ...rest } = t;
  return {
    ...rest,
    sports,
    events: eventsFor(t.sports),
    state: signupState(t, now),
    dates: formatDateRange(t.startsOn, t.endsOn),
    cricketSoon: games.length > 0,
  };
}

async function peopleIn(tournamentId: string): Promise<SignupPerson[]> {
  const regs = await db.registration.findMany({
    where: { tournamentId },
    select: {
      ...registrationEventsSelect,
      person: { select: { id: true, name: true, email: true, emailAliases: true } },
    },
  });
  return regs.map((r) => ({
    id: r.person.id,
    name: r.person.name,
    email: r.person.email,
    aliases: r.person.emailAliases,
    events: registrationEvents(r),
  }));
}

async function openRequests(tournamentId: string): Promise<(OpenRequest & { createdAt: Date })[]> {
  const rows = await db.partnerRequest.findMany({
    where: { tournamentId, status: "PENDING" },
    select: { id: true, event: true, fromId: true, toId: true, toEmail: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((r) => ({ ...r, event: r.event as EventKey }));
}

async function lockedEvents(tournamentId: string): Promise<EventKey[]> {
  const games = await db.game.findMany({
    where: { tournamentId, status: { not: "NOT_SET_UP" } },
    select: { sport: true, entryType: true },
  });
  return (Object.keys(EVENT_GAMES) as EventKey[]).filter((e) =>
    games.some((g) => g.sport === EVENT_GAMES[e].sport && g.entryType === EVENT_GAMES[e].entryType),
  );
}

export type PartnerOption = {
  id: string;
  name: string;
  email: string;
  /** Per doubles event: "Looking for a partner", "Already playing with Dev" (can't be picked). */
  notes: Partial<Record<EventKey, { text: string; taken: boolean }>>;
};

export type SignupRow = {
  event: EventKey;
  name: string;
  doubles: boolean;
  locked: boolean;
  playedLastTime: boolean;
  status: GameStatus;
  /** The partner to show on the form: paired, waiting, or suggested from last time. */
  partner: { id: string | null; name: string; email: string } | null;
  suggested: boolean;
};

export type IncomingRequest = {
  id: string;
  event: EventKey;
  eventName: string;
  from: { id: string; name: string };
  /** Who you play this game with now, if anyone ("You already play … with Dev"). */
  currentPartner: { id: string; name: string } | null;
};

/**
 * Everything the sign-up page needs for one person (Signup-Form mock). Someone signing up for
 * the first time may have no person row yet: the page then starts from their account.
 */
export async function getSignupForm(
  t: SignupTournament,
  viewer: { personId: string | null; name: string; email: string },
) {
  const found = viewer.personId
    ? { id: viewer.personId }
    : await db.person.findFirst({
        where: { emailAliases: { has: viewer.email } },
        select: { id: true },
      });
  const personId = found?.id ?? "";
  const [me, people, requests, locked, allPeople] = await Promise.all([
    personId
      ? db.person.findUniqueOrThrow({
          where: { id: personId },
          select: { id: true, name: true, email: true, phone: true, gender: true },
        })
      : { id: "", name: viewer.name, email: viewer.email, phone: null, gender: null },
    peopleIn(t.id),
    openRequests(t.id),
    lockedEvents(t.id),
    db.person.findMany({
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const reg = personId
    ? await db.registration.findUnique({
        where: { tournamentId_personId: { tournamentId: t.id, personId } },
        select: { ...registrationEventsSelect, awayDays: true, note: true, source: true },
      })
    : null;
  const pairs = pairsByEvent(people);
  const byId = new Map(allPeople.map((p) => [p.id, p]));
  const byEmail = new Map(allPeople.map((p) => [p.email, p]));
  const nameOf = (id: string | null, email: string) =>
    (id && byId.get(id)?.name) || byEmail.get(email)?.name || email;

  // Not signed up yet: start from what they played in their last tournament (the mock's
  // "We filled this in from your profile and what you played in …").
  const last = reg || !personId ? null : await lastTime(personId, t.id);
  const ticked = reg ? registrationEvents(reg) : (last?.events ?? []);

  const rows: SignupRow[] = t.events.map((event) => {
    const mine = ticked.find((e) => e.event === event);
    const status: GameStatus = reg
      ? gameStatus({ me: personId, event, pairs, requests, nameOf })
      : isDoubles(event)
        ? { kind: "LOOKING" }
        : { kind: "SINGLES" };
    let partner: SignupRow["partner"] = null;
    let suggested = false;
    if (status.kind === "PAIRED") {
      const p = byId.get(status.partner.id);
      partner = { id: status.partner.id, name: status.partner.name, email: p?.email ?? "" };
    } else if (status.kind === "WAITING") {
      const ask = requests.find((r) => r.id === status.requestId)!;
      partner = { id: ask.toId, name: status.partner.name, email: ask.toEmail };
    } else if (!reg && mine && last?.partners.get(event)) {
      const p = last.partners.get(event)!;
      partner = { id: p.id, name: p.name, email: p.email };
      suggested = true;
    }
    return {
      event,
      name: eventName(event),
      doubles: isDoubles(event),
      locked: locked.includes(event),
      playedLastTime: !!last?.events.some((e) => e.event === event),
      status,
      partner,
      suggested,
    } satisfies SignupRow;
  });

  const options: PartnerOption[] = allPeople
    .filter((p) => p.id !== personId)
    .map((p) => {
      const notes: PartnerOption["notes"] = {};
      const them = people.find((x) => x.id === p.id);
      for (const e of DOUBLES) {
        if (!t.events.includes(e) || !them?.events.some((x) => x.event === e)) continue;
        const partner = pairs.get(e)?.get(p.id);
        notes[e] = partner
          ? partner.id === personId
            ? { text: "Your partner", taken: false }
            : { text: `Already playing with ${firstName(partner.name)}`, taken: true }
          : { text: "Looking for a partner", taken: false };
      }
      return { ...p, notes };
    });

  return {
    me,
    signedUp: !!reg,
    ticked: ticked.map((e) => e.event).filter((e) => t.events.includes(e)),
    rows,
    options,
    awayDays: (reg?.awayDays ?? []).map((d) => d.toISOString().slice(0, 10)),
    note: reg?.note ?? "",
    lastTournament: last?.name ?? null,
    incoming: incomingFor(personId, me.email, requests, pairs, byId),
  };
}

function incomingFor(
  personId: string,
  email: string,
  requests: OpenRequest[],
  pairs: Map<EventKey, Map<string, SignupPerson>>,
  byId: Map<string, { id: string; name: string }>,
): IncomingRequest[] {
  return requests
    .filter((r) => r.toId === personId || (!r.toId && r.toEmail === email))
    .map((r) => {
      const current = pairs.get(r.event)?.get(personId);
      return {
        id: r.id,
        event: r.event,
        eventName: eventName(r.event),
        from: { id: r.fromId, name: byId.get(r.fromId)?.name ?? "Someone" },
        currentPartner: current ? { id: current.id, name: current.name } : null,
      };
    });
}

/** Their registration in the latest earlier tournament, and who they paired with there. */
async function lastTime(personId: string, exceptId: string) {
  const regs = await db.registration.findMany({
    where: { personId, tournamentId: { not: exceptId } },
    orderBy: { tournament: { startsOn: "desc" } },
    select: {
      tournamentId: true,
      ...registrationEventsSelect,
      tournament: { select: { name: true, ...visibilitySelect } },
    },
  });
  // Not one they never saw on the site, such as a rehearsal ended before its first day.
  const reg = regs.find((r) => isOnSite(r.tournament));
  if (!reg) return null;
  const people = await peopleIn(reg.tournamentId);
  const pairs = pairsByEvent(people);
  const partners = new Map<EventKey, SignupPerson>();
  for (const e of DOUBLES) {
    const p = pairs.get(e)?.get(personId);
    if (p) partners.set(e, p);
  }
  return { name: reg.tournament.name, events: registrationEvents(reg), partners };
}

/** "You're in" (Signup-Done mock): each game and where it stands. */
export async function getSignupDone(
  t: SignupTournament,
  viewer: { personId: string | null; name: string; email: string },
) {
  const form = await getSignupForm(t, viewer);
  return {
    signedUp: form.signedUp,
    games: form.rows.filter((r) => form.ticked.includes(r.event)),
    incoming: form.incoming,
  };
}

/** A partner request, for the person it's for (Signup-Partner mock). */
export async function getRequestFor(requestId: string, personId: string, email: string) {
  const r = await db.partnerRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      event: true,
      status: true,
      toId: true,
      toEmail: true,
      tournamentId: true,
      createdAt: true,
      from: { select: { id: true, name: true } },
      tournament: { select: tournamentSelect },
    },
  });
  if (!r || !(r.toId === personId || r.toEmail === email)) return null;
  const event = r.event as EventKey;
  const people = await peopleIn(r.tournamentId);
  const current = pairsByEvent(people).get(event)?.get(personId);
  return {
    id: r.id,
    status: r.status,
    event,
    eventName: eventName(event),
    createdAt: r.createdAt,
    from: r.from,
    tournament: { ...r.tournament, state: signupState(r.tournament) },
    currentPartner:
      current && current.id !== r.from.id ? { id: current.id, name: current.name } : null,
    locked: (await lockedEvents(r.tournamentId)).includes(event),
  };
}

/**
 * The home page's sign-up section (M-Signup-Home mock): the tournament whose sign-ups are open,
 * the requests waiting for this person, and their own sign-up.
 */
export async function getHomeSignup(personId: string | null, email: string, now = new Date()) {
  const candidates = await db.tournament.findMany({
    where: { signupCode: { not: null }, signupClosesAt: { gt: now }, endedAt: null },
    select: tournamentSelect,
    orderBy: { startsOn: "asc" },
  });
  const t = candidates.find((c) => signupState(c, now) === "OPEN");
  if (!t) return null;
  const [people, requests, gamesCount] = await Promise.all([
    peopleIn(t.id),
    openRequests(t.id),
    db.registration.count({ where: { tournamentId: t.id } }),
  ]);
  const pairs = pairsByEvent(people);
  const askers = await db.person.findMany({
    where: { id: { in: [...new Set(requests.map((r) => r.fromId))] } },
    select: { id: true, name: true },
  });
  const byId = new Map(askers.map((p) => [p.id, p]));
  // Found by account email too: a sign-up saved under an old email (People → change email).
  const me = people.find(
    (p) => p.id === personId || p.email === email || p.aliases.includes(email),
  );
  const waiting = me
    ? me.events.filter(
        (e) =>
          isDoubles(e.event) &&
          !pairs.get(e.event)?.get(me.id) &&
          requests.some((r) => r.fromId === me.id && r.event === e.event),
      ).length
    : 0;
  const games = eventsFor(t.sports).map((event) => {
    const n = people.filter((p) => p.events.some((e) => e.event === event)).length;
    return { event, name: eventName(event), status: `${n} signed up` };
  });
  return {
    id: t.id,
    code: t.signupCode!,
    name: t.name,
    closesAt: t.signupClosesAt!,
    startsOn: t.startsOn,
    endsOn: t.endsOn,
    status: tournamentStatus(t, now),
    people: gamesCount,
    games,
    incoming:
      (me ?? personId) ? incomingFor(me?.id ?? personId!, email, requests, pairs, byId) : [],
    mine: me ? { games: me.events.filter((e) => e.event !== "CRICKET").length, waiting } : null,
  };
}

// ───────────── admin: the Sign-ups page ─────────────

export async function getAdminSignups(tournamentId: string, now = new Date()) {
  const t = await db.tournament.findUnique({
    where: { id: tournamentId },
    select: {
      ...tournamentSelect,
      games: { select: { sport: true, entryType: true, status: true } },
    },
  });
  if (!t) return null;
  const regs = await db.registration.findMany({
    where: { tournamentId },
    select: {
      submittedAt: true,
      source: true,
      ...registrationEventsSelect,
      person: { select: { id: true, name: true, email: true, emailAliases: true } },
    },
    orderBy: { submittedAt: "desc" },
  });
  const people: (SignupPerson & { submittedAt: Date; source: string })[] = regs.map((r) => ({
    id: r.person.id,
    name: r.person.name,
    email: r.person.email,
    aliases: r.person.emailAliases,
    events: registrationEvents(r),
    submittedAt: r.submittedAt,
    source: r.source,
  }));
  const requests = await openRequests(tournamentId);
  const targets = await db.person.findMany({
    where: { id: { in: requests.flatMap((r) => (r.toId ? [r.toId] : [])) } },
    select: { id: true, name: true },
  });
  const pairs = pairsByEvent(people);
  const events = eventsFor(t.sports);
  // A game that is set up has its own entries and pairs: Sign-ups only counts who signed up.
  const setUp = new Set(
    events.filter((e) =>
      t.games.some(
        (g) =>
          g.status !== "NOT_SET_UP" &&
          g.sport === EVENT_GAMES[e].sport &&
          g.entryType === EVENT_GAMES[e].entryType,
      ),
    ),
  );

  const byGame = events.map((event) => {
    const inIt = people.filter((p) => p.events.some((e) => e.event === event));
    const players = `${inIt.length} ${inIt.length === 1 ? "player" : "players"}`;
    if (setUp.has(event))
      return { event, name: eventName(event), signedUp: players, ready: "Set up", waiting: 0 };
    if (!isDoubles(event))
      return {
        event,
        name: eventName(event),
        signedUp: players,
        ready: `${inIt.length} ready`,
        waiting: 0,
      };
    const paired = inIt.filter((p) => pairs.get(event)?.has(p.id)).length;
    const waiting = inIt.length - paired;
    return {
      event,
      name: eventName(event),
      signedUp: players,
      waiting,
      ready:
        `${paired / 2} ${paired / 2 === 1 ? "pair" : "pairs"}` +
        (waiting ? ` · ${waiting} waiting for a partner` : ""),
    };
  });

  const waiting = people.flatMap((p) =>
    p.events
      .filter(
        (e) =>
          events.includes(e.event) &&
          isDoubles(e.event) &&
          !setUp.has(e.event) &&
          !pairs.get(e.event)?.has(p.id),
      )
      .map((e) => {
        const ask = requests.find((r) => r.fromId === p.id && r.event === e.event);
        return {
          personId: p.id,
          name: p.name,
          event: e.event,
          eventName: eventName(e.event),
          asked: ask
            ? {
                name: targets.find((x) => x.id === ask.toId)?.name ?? ask.toEmail,
                at: ask.createdAt,
                signedIn: !!ask.toId,
              }
            : null,
        };
      }),
  );

  const sports = PLAYABLE_SPORTS.filter((s) => t.sports.includes(s)) as PlayableSport[];
  return {
    tournament: {
      ...t,
      sports,
      state: signupState(t, now),
      dates: formatDateRange(t.startsOn, t.endsOn),
      gamesSetUp: t.games.some((g) => g.status !== "NOT_SET_UP"),
    },
    byGame,
    waiting,
    people: people.map((p) => ({
      id: p.id,
      name: p.name,
      games: p.events.filter((e) => events.includes(e.event)).map((e) => eventName(e.event)),
      submittedAt: p.submittedAt,
      source: p.source,
    })),
  };
}
