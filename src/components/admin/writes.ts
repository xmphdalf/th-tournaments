/**
 * Database writes behind the admin server actions (src/lib/admin-actions.ts), each inside the
 * caller's transaction. The actions check the admin first; these check the data.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { ScoringMode } from "@/generated/prisma/enums";
import { entryName } from "./names";
import { formatWhen } from "@/lib/format";
import { generateFixtures, resetsForEdit } from "@/lib/fixtures";
import { appendMatchEvent } from "@/lib/match-events";
import { parseWhen } from "./when";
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

// ───────────────────────── Edit match ─────────────────────────

/** Everything resetsForEdit reads, loaded the same way applyEditResets does on save. */
export async function loadForReset(tx: Prisma.TransactionClient, gameId: string) {
  const [matches, entries] = await Promise.all([
    tx.match.findMany({
      where: { gameId },
      select: {
        id: true,
        label: true,
        stage: true,
        status: true,
        bestOf: true,
        entryAId: true,
        entryBId: true,
        seedA: true,
        seedB: true,
        nextMatchId: true,
        nextSide: true,
        winnerEntryId: true,
        score: true,
      },
    }),
    tx.entry.findMany({
      where: { gameId },
      select: {
        id: true,
        group: true,
        withdrawnAt: true,
        replacesId: true,
        members: { select: { person: { select: { name: true } } } },
      },
    }),
  ]);
  return { matches, entries };
}

/** The side with more than half the games, or null. */
export function winnerOf(games: { a: number; b: number }[], bestOf: number): "A" | "B" | null {
  const need = Math.floor(bestOf / 2) + 1;
  const a = games.filter((g) => g.a > g.b).length;
  const b = games.filter((g) => g.b > g.a).length;
  if (a >= need && a > b) return "A";
  if (b >= need && b > a) return "B";
  return null;
}

export async function computeResets(
  tx: Prisma.TransactionClient,
  matchId: string,
  games: { a: number; b: number }[],
) {
  const match = await tx.match.findUnique({
    where: { id: matchId },
    select: {
      gameId: true,
      bestOf: true,
      entryAId: true,
      entryBId: true,
      winnerEntryId: true,
      entryA: { select: { id: true, members: { select: { person: { select: { name: true } } } } } },
      entryB: { select: { id: true, members: { select: { person: { select: { name: true } } } } } },
    },
  });
  if (!match) throw new AdminError("This match doesn't exist.");
  const side = winnerOf(games, match.bestOf);
  const winnerId = side === "A" ? match.entryAId : side === "B" ? match.entryBId : null;
  if (!side || !winnerId) return { match, side, winnerId, items: [] };
  const { matches, entries } = await loadForReset(tx, match.gameId);
  const items = resetsForEdit(entries, matches, matchId, winnerId, { games });
  const names = new Map(entries.map((e) => [e.id, entryName({ id: e.id, members: e.members })]));
  return { match, side, winnerId, items, names };
}

export type MatchEditInput = {
  matchId: string;
  when: string;
  venue: string;
  scorerId: string;
  games: { a: number; b: number }[] | null;
  withdrew: "A" | "B" | null;
};

/** Admin-EditMatch save: time/venue (RESCHEDULE), scorer, then EDIT or WALKOVER. Returns the game id. */
export async function writeMatchEdit(
  tx: Prisma.TransactionClient,
  byId: string,
  input: MatchEditInput,
): Promise<string> {
  const match = await tx.match.findUnique({
    where: { id: input.matchId },
    select: {
      id: true,
      gameId: true,
      status: true,
      scheduledAt: true,
      venue: true,
      scorerId: true,
      bestOf: true,
      entryA: { select: { members: { select: { personId: true } } } },
      entryB: { select: { members: { select: { personId: true } } } },
    },
  });
  if (!match) throw new AdminError("This match doesn't exist.");

  // Time and venue: the columns, plus a RESCHEDULE event for the history.
  const whenText = input.when.trim();
  const sameWhen = match.scheduledAt ? whenText === formatWhen(match.scheduledAt) : whenText === "";
  const scheduledAt = sameWhen ? match.scheduledAt : parseWhen(whenText);
  if (!sameWhen && !scheduledAt) {
    throw new AdminError('Write the time like "Today, 11:30 am" or "Thu 3 Dec, 1:00 pm".');
  }
  const venue = input.venue || match.venue;
  if (scheduledAt && (!sameWhen || venue !== match.venue)) {
    await tx.match.update({ where: { id: match.id }, data: { scheduledAt, venue } });
    await appendMatchEvent(tx, match.id, byId, {
      type: "RESCHEDULE",
      scheduledAt: scheduledAt.toISOString(),
      ...(venue ? { venue } : {}),
    });
  } else if (venue !== match.venue) {
    await tx.match.update({ where: { id: match.id }, data: { venue } });
  }

  // Scorer: from the scorer pool, never someone playing in the match.
  const scorerId = input.scorerId || null;
  if (scorerId !== match.scorerId) {
    if (scorerId) {
      const players = [...(match.entryA?.members ?? []), ...(match.entryB?.members ?? [])];
      if (players.some((p) => p.personId === scorerId)) {
        throw new AdminError("Players in a match can't be picked as its scorer.");
      }
      const scorer = await tx.person.findUnique({
        where: { id: scorerId },
        select: { isScorer: true, isAdmin: true },
      });
      if (!scorer || !(scorer.isScorer || scorer.isAdmin))
        throw new AdminError("Pick someone from the scorers.");
    }
    await tx.match.update({ where: { id: match.id }, data: { scorerId } });
  }

  if (input.withdrew) {
    if (match.status === "DONE") {
      throw new AdminError("This match has a result. Change the games instead.");
    }
    await appendMatchEvent(tx, match.id, byId, { type: "WALKOVER", withdrew: input.withdrew });
  } else if (input.games) {
    const games = input.games;
    const r = await computeResets(tx, match.id, games);
    if (!r.side) throw new AdminError("Enter games that give the match a winner.");
    await appendMatchEvent(tx, match.id, byId, {
      type: "EDIT",
      games,
      winner: r.side,
      resetMatchIds: r.items.map((i) => i.matchId),
    });
  }
  return match.gameId;
}
