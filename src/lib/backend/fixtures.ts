import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { overrides } from "@/lib/scoring/event-rules";
import { ApiError } from "./http";

export const settings = overrides.extend({
  format: z.enum([
    "KNOCKOUT",
    "ROUND_ROBIN",
    "ROUND_ROBIN_THEN_FINAL",
    "GROUPS",
    "GROUPS_THEN_KNOCKOUT",
  ]),
  startsAt: z.iso.datetime({ offset: true }),
  endsAt: z.iso.datetime({ offset: true }),
  venueCount: z.number().int().min(1).max(100),
  slotMinutes: z.number().int().min(1).max(240),
  groupCount: z.number().int().min(2).max(32).optional(),
  advancePerGroup: z.number().int().min(1).max(32).optional(),
  groupBestOf: z.union([z.literal(1), z.literal(3), z.literal(5)]).optional(),
  knockoutBestOf: z.union([z.literal(1), z.literal(3), z.literal(5)]).default(3),
  finalBestOf: z.union([z.literal(1), z.literal(3), z.literal(5)]).optional(),
  defaultScoringMode: z.enum(["SIMPLE", "DETAILED"]).default("SIMPLE"),
  preview: z.boolean().default(false),
});

type Source = { entry: string } | { feeder: number } | { seed: string };
type Fixture = {
  label: string;
  stage: "GROUP" | "KNOCKOUT";
  round: number;
  slot: number;
  a: Source;
  b: Source;
  bestOf: number;
  scheduledAt: Date;
  venue: string;
};
type Entry = { id: string; members: { personId: string }[] };
type Slot = { start: number; end: number; venue: string; people: Set<string> };

export function makeFixtures(
  entries: Entry[],
  input: z.infer<typeof settings>,
  sport: string,
  occupied: Slot[],
) {
  if (sport === "FOOSBALL" && (input.deciderCap ?? 8) < (input.target ?? 5))
    throw new ApiError(400, "Decider cap must be at least the goal target.");
  if (sport !== "FOOSBALL" && input.deciderCap !== undefined)
    throw new ApiError(400, "Only foosball has a decider cap.");
  const games: Fixture[] = [];
  const start = Date.parse(input.startsAt),
    end = Date.parse(input.endsAt),
    duration = input.slotMinutes * 60000;
  const venueName = sport === "CARROM" ? "Board" : sport === "PICKLEBALL" ? "Court" : "Table";
  const people = new Map(entries.map((e) => [e.id, e.members.map((m) => m.personId)]));
  const all = entries.flatMap((e) => people.get(e.id)!);
  if (entries.length < 2) throw new ApiError(422, "At least two entries are required.");
  const possible: string[][] = [];
  const used = [...occupied];
  let stageStart = start;
  const sourcePeople = (s: Source) =>
    "entry" in s ? people.get(s.entry)! : "feeder" in s ? possible[s.feeder]! : all;
  function add(
    a: Source,
    b: Source,
    stage: Fixture["stage"],
    round: number,
    slot: number,
    label: string,
    bestOf: number,
  ) {
    const participants = new Set([...sourcePeople(a), ...sourcePeople(b)]);
    const earliest = Math.max(
      stageStart,
      ...[a, b].map((s) =>
        "feeder" in s ? games[s.feeder]!.scheduledAt.getTime() + duration : start,
      ),
    );
    for (let at = earliest; at + duration <= end; at += duration) {
      const clashes = used.filter((r) => r.start < at + duration && r.end > at);
      if (clashes.some((r) => [...participants].some((p) => r.people.has(p)))) continue;
      for (let v = 1; v <= input.venueCount; v++) {
        const venue = venueName + " " + v;
        if (clashes.some((r) => r.venue === venue)) continue;
        const index = games.length;
        games.push({ a, b, stage, round, slot, label, bestOf, scheduledAt: new Date(at), venue });
        used.push({ start: at, end: at + duration, venue, people: participants });
        possible.push([...participants]);
        return { feeder: index };
      }
    }
    throw new ApiError(422, "The proposed time window has too few available slots.");
  }
  function knockout(sources: Source[]) {
    let size = 2;
    while (size < sources.length) size *= 2;
    let pool = sources;
    for (let round = 1; size >= 2; round++, size /= 2) {
      const byes = size - pool.length;
      const next: Source[] = pool.slice(0, byes);
      for (let i = byes; i < pool.length; i += 2) {
        const slot = next.length + 1;
        const label =
          size === 2 ? "Final" : (size === 4 ? "SF" : size === 8 ? "QF" : "R" + size) + " " + slot;
        next.push(
          add(
            pool[i]!,
            pool[i + 1]!,
            "KNOCKOUT",
            round,
            slot,
            label,
            size === 2 ? (input.finalBestOf ?? input.knockoutBestOf) : input.knockoutBestOf,
          ),
        );
      }
      pool = next;
    }
  }
  const byGroup = new Map<string, string>();
  if (input.format === "KNOCKOUT") knockout(entries.map((e) => ({ entry: e.id })));
  else {
    const grouped = input.format.startsWith("GROUPS");
    const count = grouped ? (input.groupCount ?? 2) : 1;
    if (count > 26 || count * 2 > entries.length)
      throw new ApiError(422, "Each group needs at least two entries.");
    const groups = Array.from({ length: count }, (_, g) =>
      entries.filter((_, i) => i % count === g),
    );
    const placements: Source[] = [];
    for (const [index, group] of groups.entries()) {
      const name = String.fromCharCode(65 + index);
      if (grouped) for (const e of group) byGroup.set(e.id, name);
      for (const [i, a] of group.entries())
        for (const b of group.slice(i + 1))
          add(
            { entry: a.id },
            { entry: b.id },
            "GROUP",
            1,
            games.length + 1,
            grouped ? "Group " + name : "League",
            input.groupBestOf ?? (sport === "TABLE_TENNIS" ? 1 : 3),
          );
      if (input.format === "GROUPS_THEN_KNOCKOUT") {
        const advance = input.advancePerGroup ?? 1;
        if (advance > group.length) throw new ApiError(422, "Too many qualifiers per group.");
        for (let n = 1; n <= advance; n++) placements.push({ seed: name + n });
      }
    }
    stageStart = Math.max(...games.map((g) => g.scheduledAt.getTime() + duration));
    if (input.format === "ROUND_ROBIN_THEN_FINAL") knockout([{ seed: "1" }, { seed: "2" }]);
    if (input.format === "GROUPS_THEN_KNOCKOUT") knockout(placements);
  }
  return { games, byGroup };
}

export async function lockTournament(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id=${id} FOR UPDATE`;
  const tournament = await tx.tournament.findUniqueOrThrow({ where: { id } });
  if (
    tournament.endsOn.toISOString().slice(0, 10) <
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
  )
    throw new ApiError(409, "Tournament has ended.");
  return tournament;
}
const members = { include: { members: { select: { personId: true } } } } as const;
export async function generateFixtures(id: string, raw: unknown) {
  const input = settings.parse(raw);
  return db.$transaction(
    async (tx) => {
      const ref = await tx.game.findUnique({ where: { id } });
      if (!ref) throw new ApiError(404, "Game not found.");
      const tournament = await lockTournament(tx, ref.tournamentId);
      if (ref.sport === "CRICKET") throw new ApiError(409, "Cricket is coming soon.");
      if (await tx.match.count({ where: { gameId: id } }))
        throw new ApiError(409, "Fixtures already exist.");
      const localDay = (v: string) =>
        new Date(v).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      if (
        localDay(input.startsAt) < tournament.startsOn.toISOString().slice(0, 10) ||
        localDay(input.endsAt) > tournament.endsOn.toISOString().slice(0, 10)
      )
        throw new ApiError(422, "Schedule outside tournament dates.");
      const entries = await tx.entry.findMany({
        where: { gameId: id, withdrawnAt: null },
        ...members,
        orderBy: { id: "asc" },
      });
      const existing = await tx.match.findMany({
        where: { game: { tournamentId: ref.tournamentId }, scheduledAt: { not: null } },
        include: { entryA: members, entryB: members, game: { include: { entries: members } } },
      });
      const used = existing.map((m) => {
        const rule = m.game.rules as { slotMinutes?: number } | null;
        const start = m.scheduledAt!.getTime();
        const participants = m.entryA && m.entryB ? [m.entryA, m.entryB] : m.game.entries;
        return {
          start,
          end: start + (rule?.slotMinutes ?? 30) * 60000,
          venue: m.venue ?? "",
          people: new Set([
            ...participants.flatMap((e) => e.members.map((p) => p.personId)),
            ...(m.scorerId ? [m.scorerId] : []),
          ]),
        };
      });
      const { games, byGroup } = makeFixtures(entries, input, ref.sport, used);
      if (input.preview) return { count: games.length, fixtures: games };
      const { preview, ...rules } = input;
      void preview;
      await tx.game.update({
        where: { id },
        data: {
          status: "RUNNING",
          format: input.format,
          venueCount: input.venueCount,
          defaultScoringMode: input.defaultScoringMode,
          startsOn: new Date(localDay(input.startsAt)),
          endsOn: new Date(localDay(input.endsAt)),
          rules,
        },
      });
      for (const [entryId, group] of byGroup)
        await tx.entry.update({ where: { id: entryId }, data: { group } });
      const ids: string[] = Array(games.length);
      for (let i = games.length - 1; i >= 0; i--) {
        const { a, b, ...fields } = games[i]!;
        const m = await tx.match.create({
          data: {
            ...fields,
            gameId: id,
            entryAId: "entry" in a ? a.entry : null,
            entryBId: "entry" in b ? b.entry : null,
            seedA: "seed" in a ? a.seed : null,
            seedB: "seed" in b ? b.seed : null,
            status: "entry" in a && "entry" in b ? "UPCOMING" : "WAITING",
          },
        });
        ids[i] = m.id;
      }
      for (const [i, g] of games.entries())
        for (const [side, s] of [
          ["A", g.a],
          ["B", g.b],
        ] as const)
          if ("feeder" in s)
            await tx.match.update({
              where: { id: ids[s.feeder]! },
              data: { nextMatchId: ids[i], nextSide: side },
            });
      return { count: ids.length, matchIds: ids };
    },
    { timeout: 60000 },
  );
}
