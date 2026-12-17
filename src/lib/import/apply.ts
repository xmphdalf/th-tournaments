/**
 * Saves an import plan (requirements §5). One transaction, idempotent: people are keyed by
 * lower-cased email, a registration is unique per tournament and person, and the latest
 * submission wins, so re-uploading the same or an older file changes nothing.
 * The server action in `src/lib/import-actions.ts` calls this after the admin check.
 */

import type { Prisma } from "@/generated/prisma/client";
import { EVENT_GAMES, type ImportPlan } from "./plan";
import type { EventKey } from "./registrations";

type Tx = Prisma.TransactionClient;

export type ImportResult = {
  responses: number;
  /** People on the file after removing repeat submissions. */
  people: number;
  /** People who weren't in the database yet. */
  newPeople: number;
  /** Events people ticked that this tournament has no game for. They aren't saved. */
  ignoredEvents: string[];
};

/** Form email → person, through the person's email or one of their old emails. */
export function personsByFormEmail<P extends { email: string; emailAliases: string[] }>(
  persons: P[],
): Map<string, P> {
  const map = new Map<string, P>();
  for (const p of persons) for (const alias of p.emailAliases) map.set(alias, p);
  for (const p of persons) map.set(p.email, p);
  return map;
}

export async function applyImport(
  tx: Tx,
  input: { tournamentId: string; byId: string; fileName: string; plan: ImportPlan },
): Promise<ImportResult> {
  const { tournamentId, byId, fileName, plan } = input;
  const emails = plan.people.map((p) => p.email);

  const games = await tx.game.findMany({ where: { tournamentId } });
  const gameId = new Map(games.map((g) => [`${g.sport}:${g.entryType}`, g.id]));

  // A person is found by their email, or by an old email an admin changed in People.
  const lookup = { OR: [{ email: { in: emails } }, { emailAliases: { hasSome: emails } }] };
  const existing = await tx.person.findMany({ where: lookup });
  const byEmail = personsByFormEmail(existing);
  const known = new Set(emails.filter((e) => byEmail.has(e)));
  const fresh = plan.people.filter((p) => !known.has(p.email));
  await tx.person.createMany({
    data: fresh.map(({ email, name, phone, gender }) => ({ email, name, phone, gender })),
    skipDuplicates: true,
  });
  const persons = await tx.person.findMany({ where: lookup });
  const personId = new Map([...personsByFormEmail(persons)].map(([e, p]) => [e, p.id]));

  // An older submission never replaces a newer one that is already saved.
  const saved = await tx.registration.findMany({
    where: { tournamentId, personId: { in: persons.map((p) => p.id) } },
    select: { personId: true, submittedAt: true },
  });
  const savedAt = new Map(saved.map((r) => [r.personId, r.submittedAt]));

  const ignored = new Set<string>();
  const registrationGames: Prisma.RegistrationGameCreateManyInput[] = [];
  const registrationIds: string[] = [];
  for (const p of plan.people) {
    const id = personId.get(p.email);
    if (!id) continue;
    const prev = savedAt.get(id);
    if (prev && prev > p.submittedAt) continue;

    if (known.has(p.email)) {
      await tx.person.update({
        where: { id },
        data: { name: p.name, phone: p.phone ?? undefined, gender: p.gender ?? undefined },
      });
    }
    const registration = await tx.registration.upsert({
      where: { tournamentId_personId: { tournamentId, personId: id } },
      create: {
        tournamentId,
        personId: id,
        submittedAt: p.submittedAt,
        cricketOwner: p.cricketOwner,
        events: ticked(p.games),
        source: "CSV",
      },
      // A newer form answer replaces an earlier sign-up from the link (latest wins), so it's CSV now.
      update: {
        submittedAt: p.submittedAt,
        cricketOwner: p.cricketOwner,
        events: ticked(p.games),
        source: "CSV",
      },
      select: { id: true },
    });
    registrationIds.push(registration.id);
    for (const g of p.games) {
      const { sport, entryType } = EVENT_GAMES[g.event];
      const game = gameId.get(`${sport}:${entryType}`);
      if (game) {
        registrationGames.push({
          registrationId: registration.id,
          gameId: game,
          partnerText: g.partnerText,
        });
      } else ignored.add(g.event);
    }
  }

  await tx.registrationGame.deleteMany({ where: { registrationId: { in: registrationIds } } });
  await tx.registrationGame.createMany({ data: registrationGames });

  await tx.registrationImport.create({
    data: { tournamentId, fileName, responses: plan.responses, newPeople: fresh.length, byId },
  });

  return {
    responses: plan.responses,
    people: plan.people.length,
    newPeople: fresh.length,
    ignoredEvents: [...ignored],
  };
}

const ticked = (games: { event: EventKey; partnerText: string | null }[]) =>
  games.map((g) => ({ event: g.event, partnerText: g.partnerText }));

/**
 * A game added to the tournament after the upload: sign up everyone who ticked it on the form,
 * from the saved registrations, so it doesn't wait for the same file again.
 */
export async function fillAddedGames(
  tx: Prisma.TransactionClient,
  tournamentId: string,
  games: { id: string; sport: string; entryType: string }[],
) {
  if (!games.length) return;
  const regs = await tx.registration.findMany({
    where: { tournamentId },
    select: { id: true, events: true },
  });
  const data: Prisma.RegistrationGameCreateManyInput[] = [];
  for (const r of regs) {
    for (const e of (r.events ?? []) as { event: EventKey; partnerText: string | null }[]) {
      const want = EVENT_GAMES[e.event];
      const game =
        want && games.find((g) => g.sport === want.sport && g.entryType === want.entryType);
      if (game) data.push({ registrationId: r.id, gameId: game.id, partnerText: e.partnerText });
    }
  }
  if (data.length) await tx.registrationGame.createMany({ data, skipDuplicates: true });
}
