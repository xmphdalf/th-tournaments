import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "./http";
import { type EventKey } from "@/lib/import/registrations";
import { planImport } from "@/lib/import/plan";
import { applyImport } from "@/lib/import/apply";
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

/**
 * CSV import over the API: the same plan and the same save as the New/Edit tournament screens
 * (src/lib/import/plan.ts, apply.ts). Preview (the default) saves nothing. Saving never creates
 * entries: each game's pairs are confirmed when it is set up.
 */
export async function importRegistrations(id: string, actorId: string, input: unknown) {
  const data = upload.parse(input);
  const plan = planImport(data.csv, process.env.ALLOWED_EMAIL_DOMAIN ?? "techholding.co");
  for (const field of ["name", "email", "timestamp", "games"]) {
    if (!plan.columnMap.some((c) => c.field === field))
      throw new ApiError(400, "Missing column: " + field);
  }
  const { people, ...rest } = plan;
  const summary = { ...rest, people: people.length };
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
      const saved = await applyImport(tx, {
        tournamentId: id,
        byId: actorId,
        fileName: data.fileName,
        plan,
      });
      return { ...summary, ...saved };
    },
    { timeout: 60_000 },
  );
}
