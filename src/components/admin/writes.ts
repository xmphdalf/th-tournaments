/**
 * Database writes behind the admin server actions (src/lib/admin-actions.ts), each inside the
 * caller's transaction. The actions check the admin first; these check the data.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { ScoringMode } from "@/generated/prisma/enums";
import { generateFixtures } from "@/lib/fixtures";
import { registrationsFor } from "./data";
import { bestOfFor, type FormatChoice } from "./setup-rules";

export class AdminError extends Error {}

export type GenerateInput = FormatChoice & {
  gameId: string;
  /** Person ids per entry, in seed order: [id] for singles, [id, id] for doubles. */
  entries: string[][];
  startsOn: Date;
  endsOn: Date;
  venueCount: number;
  mode: ScoringMode;
};

/** "Generate N fixtures": entries from the checked pairs, then every match, then Running. */
export async function writeFixtures(tx: Prisma.TransactionClient, input: GenerateInput) {
  const game = await tx.game.findUnique({
    where: { id: input.gameId },
    select: {
      id: true,
      sport: true,
      entryType: true,
      status: true,
      _count: { select: { matches: true, entries: true } },
    },
  });
  if (!game) throw new AdminError("This game doesn't exist.");
  if (game.status !== "NOT_SET_UP" || game._count.matches > 0 || game._count.entries > 0) {
    throw new AdminError("This game is already set up.");
  }
  const size = game.entryType === "DOUBLES" ? 2 : 1;
  const regs = await registrationsFor(game.id);
  const registered = new Set(regs.map((r) => r.personId));
  const seen = new Set<string>();
  for (const e of input.entries) {
    if (e.length !== size) throw new AdminError("Every pair needs two players.");
    for (const p of e) {
      if (!registered.has(p)) throw new AdminError("Only people who signed up can play.");
      if (seen.has(p)) throw new AdminError("Someone is in two pairs.");
      seen.add(p);
    }
  }

  const prefix = game.id.replace(/^g-/, "");
  const entryIds = input.entries.map(() => `e-${prefix}-${randomUUID().slice(0, 8)}`);
  let fixtures;
  try {
    fixtures = generateFixtures({
      sport: game.sport,
      entryType: game.entryType,
      format: input.format,
      entryIds,
      groupCount: input.groupCount,
      advancePerGroup: input.advancePerGroup,
      bestOf: bestOfFor(game.sport),
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      venueCount: input.venueCount,
    });
  } catch (error) {
    throw new AdminError(error instanceof Error ? error.message : "These fixtures can't be made.");
  }
  const group = new Map(fixtures.groups.map((g) => [g.entryId, g.group]));
  for (const [i, id] of entryIds.entries()) {
    await tx.entry.create({
      data: {
        id,
        gameId: game.id,
        group: group.get(id) ?? null,
        members: { create: input.entries[i]!.map((personId) => ({ personId })) },
      },
    });
  }
  const matchId = new Map(
    fixtures.matches.map((m) => [m.key, `m-${prefix}-${randomUUID().slice(0, 8)}`]),
  );
  await tx.match.createMany({
    data: fixtures.matches.map((m) => ({
      id: matchId.get(m.key)!,
      gameId: game.id,
      stage: m.stage,
      round: m.round,
      slot: m.slot,
      label: m.label,
      bestOf: m.bestOf,
      entryAId: m.entryAId,
      entryBId: m.entryBId,
      seedA: m.seedA,
      seedB: m.seedB,
      nextSide: m.nextSide,
      status: m.status,
      scheduledAt: m.scheduledAt,
      venue: m.venue,
    })),
  });
  for (const m of fixtures.matches) {
    if (!m.nextKey) continue;
    await tx.match.update({
      where: { id: matchId.get(m.key)! },
      data: { nextMatchId: matchId.get(m.nextKey)! },
    });
  }
  await tx.game.update({
    where: { id: game.id },
    data: {
      status: "RUNNING",
      format: input.format,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      venueCount: input.venueCount,
      defaultScoringMode: input.mode,
    },
  });
  return { matches: fixtures.matches.length };
}
