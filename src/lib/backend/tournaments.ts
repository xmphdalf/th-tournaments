import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "./http";
import { parseRegistrations, type EventKey } from "@/lib/import/registrations";
import type { Sport, EntryType, Prisma } from "@/generated/prisma/client";

const events = {
  TT_SINGLES: ["TABLE_TENNIS", "SINGLES"],
  TT_DOUBLES: ["TABLE_TENNIS", "DOUBLES"],
  CARROM_SINGLES: ["CARROM", "SINGLES"],
  CARROM_DOUBLES: ["CARROM", "DOUBLES"],
  FOOSBALL_SINGLES: ["FOOSBALL", "SINGLES"],
  PICKLEBALL_DOUBLES: ["PICKLEBALL", "DOUBLES"],
  CRICKET: ["CRICKET", "TEAM"],
} as const satisfies Record<EventKey, readonly [Sport, EntryType]>;
const keys = Object.keys(events) as [EventKey, ...EventKey[]];
export const createInput = z
  .object({
    name: z.string().trim().min(1).max(200),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    events: z.array(z.enum(keys.filter((k) => k !== "CRICKET"))).min(1),
  })
  .refine((v) => v.endsOn >= v.startsOn, "End date precedes start date.");

export async function createTournament(input: unknown) {
  const data = createInput.parse(input);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE "Tournament" IN SHARE ROW EXCLUSIVE MODE`;
    const active = await tx.tournament.findFirst({
      where: {
        OR: [
          { startsOn: { lte: new Date(today) }, endsOn: { gte: new Date(today) } },
          { startsOn: { lte: new Date(data.endsOn) }, endsOn: { gte: new Date(data.startsOn) } },
        ],
      },
    });
    if (active)
      throw new ApiError(409, "An existing tournament is running or overlaps these dates.");
    return tx.tournament.create({
      data: {
        name: data.name,
        startsOn: new Date(data.startsOn),
        endsOn: new Date(data.endsOn),
        games: {
          create: [...new Set<EventKey>([...data.events, "CRICKET"])].map((key) => ({
            sport: events[key][0],
            entryType: events[key][1],
            status: key === "CRICKET" ? "COMING_SOON" : "NOT_SET_UP",
          })),
        },
      },
      include: { games: true },
    });
  });
}

export async function loadTournament(id: string, tx: Prisma.TransactionClient = db) {
  const tournament = await tx.tournament.findUnique({ where: { id }, include: { games: true } });
  if (!tournament) throw new ApiError(404, "Tournament not found.");
  return tournament;
}

export const upload = z.object({
  csv: z.string().min(1).max(2_000_000),
  fileName: z.string().trim().min(1).max(255),
  preview: z.boolean().default(true),
});

export async function importRegistrations(id: string, actorId: string, input: unknown) {
  const data = upload.parse(input);
  const parsed = parseRegistrations(data.csv, process.env.ALLOWED_EMAIL_DOMAIN ?? "techholding.co");
  for (const field of ["name", "email", "timestamp", "games"]) {
    if (!parsed.columnMap.some((c) => c.field === field))
      throw new ApiError(400, "Missing column: " + field);
  }
  const summary = {
    responses: parsed.responses,
    people: parsed.people.length,
    issues: parsed.issues,
    invalidRows: parsed.invalidRows,
    columns: parsed.columnMap,
    pairs: parsed.pairs,
    events: Object.fromEntries(
      keys.map((key) => {
        const people = parsed.people.filter((p) => p.events.includes(key));
        const paired = new Set(parsed.pairs[key]?.flat() ?? []);
        const ready = people.filter(
          (p) =>
            (events[key][1] !== "DOUBLES" || paired.has(p.email)) &&
            !parsed.issues.some((i) => i.email === p.email && i.kind === "NOT_WORK_EMAIL"),
        ).length;
        return [key, { signedUp: people.length, ready, needsReview: people.length - ready }];
      }),
    ),
  };
  if (data.preview) {
    await loadTournament(id);
    return summary;
  }
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${id} FOR UPDATE`;
      const tournament = await loadTournament(id, tx);
      if (
        tournament.endsOn.toISOString().slice(0, 10) <
        new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
      )
        throw new ApiError(409, "Tournament has ended.");
      const gameFor = (key: EventKey) =>
        tournament.games.find((g) => g.sport === events[key][0] && g.entryType === events[key][1]);
      let newPeople = 0;
      for (const p of parsed.people) {
        const existing = await tx.registration.findFirst({
          where: { tournamentId: id, person: { email: p.email } },
        });
        const submittedAt = new Date(p.submittedAt);
        if (existing && existing.submittedAt >= submittedAt) continue;
        const profile = { name: p.name, gender: p.gender, phone: p.phone };
        const person = await tx.person.upsert({
          where: { email: p.email },
          update: profile,
          create: { ...profile, email: p.email },
        });
        const games = p.events.flatMap((key) => {
          const game = gameFor(key);
          return game ? [{ gameId: game.id, partnerText: p.partners[key] }] : [];
        });
        const fields = { submittedAt, cricketOwner: p.cricketOwner };
        if (existing)
          await tx.registration.update({
            where: { id: existing.id },
            data: { ...fields, games: { deleteMany: {}, create: games } },
          });
        else {
          await tx.registration.create({
            data: { ...fields, tournamentId: id, personId: person.id, games: { create: games } },
          });
          newPeople++;
        }
      }
      // Derive entries from the full saved roster, including earlier uploads.
      // Once fixtures exist the organiser owns placement.
      for (const game of tournament.games.filter((g) => g.status === "NOT_SET_UP")) {
        if (await tx.match.count({ where: { gameId: game.id } })) continue;
        const roster = await tx.registrationGame.findMany({
          where: { gameId: game.id },
          include: { registration: { include: { person: true } } },
        });
        const desired: string[][] = [];
        const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
        const resolve = (s: string | null) => {
          if (!s) return;
          const matches = roster.filter((r) =>
            [
              r.registration.person.email,
              norm(r.registration.person.name),
              norm(r.registration.person.name).split(" ")[0],
            ].includes(norm(s)),
          );
          if (matches.length === 1) return matches[0];
        };
        for (const r of roster) {
          const person = r.registration.personId;
          if (game.entryType === "SINGLES") desired.push([person]);
          else {
            const partner = resolve(r.partnerText);
            if (
              partner &&
              person < partner.registration.personId &&
              resolve(partner.partnerText)?.registrationId === r.registrationId
            )
              desired.push([person, partner.registration.personId]);
          }
        }
        const old = await tx.entry.findMany({
          where: { gameId: game.id },
          include: { members: true },
        });
        const key = (ids: string[]) => [...ids].sort().join(":");
        const wanted = new Set(desired.map(key));
        for (const e of old)
          if (!wanted.delete(key(e.members.map((m) => m.personId))))
            await tx.entry.delete({ where: { id: e.id } });
        for (const ids of desired)
          if (wanted.has(key(ids)))
            await tx.entry.create({
              data: { gameId: game.id, members: { create: ids.map((personId) => ({ personId })) } },
            });
      }
      await tx.registrationImport.create({
        data: {
          tournamentId: id,
          byId: actorId,
          fileName: data.fileName,
          responses: parsed.responses,
          newPeople,
        },
      });
      return { ...summary, newPeople };
    },
    { timeout: 60_000 },
  );
}
