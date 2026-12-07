import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import {
  nextUndo,
  reduce,
  ScoringError,
  type MatchEvent,
  type MatchInfo,
  type Projection,
  type Sport,
} from "@/lib/scoring/reduce";

const side = z.enum(["A", "B"]);
const mode = z.enum(["SIMPLE", "DETAILED"]);
const game = z.object({ a: z.number().int().min(0), b: z.number().int().min(0) });

/** Body of POST /api/matches/:matchId/events. One scorer action = one append-only MatchEvent. */
export const EventInput = z.discriminatedUnion("type", [
  z.object({ type: z.literal("START"), mode, first: side.optional() }),
  z.object({ type: z.literal("POINT"), side }),
  z.object({
    type: z.literal("ROUND"),
    winner: side,
    points: z.number().int().min(1).max(12).optional(),
    coinsLeft: z.number().int().min(0).max(9).optional(),
    queenCoveredByWinner: z.boolean().optional(),
    foulsA: z.number().int().min(0).optional(),
    foulsB: z.number().int().min(0).optional(),
  }),
  /** "Start game N" after a game is over. */
  z.object({ type: z.literal("GAME_END") }),
  z.object({ type: z.literal("MODE_CHANGE"), mode }),
  /** The server picks the step to take back (the last point, round, game start or retire). */
  z.object({ type: z.literal("UNDO") }),
  z.object({ type: z.literal("RETIRE"), side }),
  z.object({ type: z.literal("NO_SHOW"), missing: z.array(side).min(1).max(2) }),
  z.object({ type: z.literal("PUBLISH") }),
]);
export type EventInput = z.infer<typeof EventInput>;

/** Admin events (no-show decision, edit match). Payloads as in prisma/schema.prisma. */
export const AdminEventInput = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("RESCHEDULE"),
    scheduledAt: z.iso.datetime(),
    venue: z.string().min(1).optional(),
  }),
  z.object({ type: z.literal("WALKOVER"), withdrew: side }),
  z.object({
    type: z.literal("REPLACE"),
    side,
    outEntryId: z.string().min(1),
    inEntryId: z.string().min(1),
  }),
  z.object({
    type: z.literal("EDIT"),
    games: z.array(game),
    winner: side,
    resetMatchIds: z.array(z.string()),
  }),
]);
export type AdminEventInput = z.infer<typeof AdminEventInput>;

/** A stored UNDO carries the seq it takes back. */
const StoredUndo = z.object({ type: z.literal("UNDO"), undoesSeq: z.number().int().min(1) });

/** Turn a MatchEvent row into what the reducer reads. */
export function toReducerEvent(row: {
  seq: number;
  type: string;
  payload: unknown;
  createdAt: Date;
}): MatchEvent {
  const body = { ...((row.payload as object | null) ?? {}), type: row.type };
  const parsed =
    row.type === "UNDO"
      ? StoredUndo.parse(body)
      : z.union([EventInput, AdminEventInput]).parse(body);
  return { ...parsed, seq: row.seq, at: row.createdAt } as MatchEvent;
}

/** The event without its type, or null when there is nothing else (GAME_END, PUBLISH). */
function payloadOf(input: object): Prisma.InputJsonObject | null {
  const rest: Record<string, unknown> = { ...input };
  delete rest.type;
  return Object.keys(rest).length ? (rest as Prisma.InputJsonObject) : null;
}

export type AppendResult = Projection & { winnerEntryId: string | null };

/**
 * Append one event and rebuild the match projection, inside the caller's transaction.
 * The caller checks permissions first (canScoreMatch for scorer events, requireAdmin for
 * admin events) and makes any Match column change the event implies (time, venue, entry)
 * before calling this. Throws ScoringError when the event isn't allowed right now.
 * A racing append fails on the unique (matchId, seq) and the transaction rolls back.
 */
export async function appendMatchEvent(
  tx: Prisma.TransactionClient,
  matchId: string,
  byId: string,
  input: EventInput | AdminEventInput,
): Promise<AppendResult> {
  const match = await tx.match.findUniqueOrThrow({
    where: { id: matchId },
    select: {
      bestOf: true,
      entryAId: true,
      entryBId: true,
      nextMatchId: true,
      nextSide: true,
      game: { select: { sport: true } },
      events: { orderBy: { seq: "asc" } },
    },
  });
  if (match.game.sport === "CRICKET") throw new ScoringError("Cricket isn't scored here.");
  const info: MatchInfo = {
    sport: match.game.sport as Sport,
    bestOf: match.bestOf,
    bothSidesKnown: !!match.entryAId && !!match.entryBId,
  };
  const events = match.events.map(toReducerEvent);
  const seq = (match.events.at(-1)?.seq ?? 0) + 1;
  const at = new Date();

  let stored: object = input;
  if (input.type === "UNDO") {
    const undoesSeq = nextUndo(info, events);
    if (undoesSeq === null) throw new ScoringError("There is nothing to undo.");
    stored = { type: "UNDO", undoesSeq };
  }
  const payload = payloadOf(stored);
  const next = toReducerEvent({ seq, type: input.type, payload, createdAt: at });
  const projection = reduce(info, [...events, next]);
  const winnerEntryId =
    projection.winner === "A" ? match.entryAId : projection.winner === "B" ? match.entryBId : null;

  await tx.matchEvent.create({
    data: {
      matchId,
      seq,
      type: input.type,
      payload: payload ?? Prisma.DbNull,
      byId,
      createdAt: at,
    },
  });
  await tx.match.update({
    where: { id: matchId },
    data: {
      status: projection.status,
      winnerEntryId,
      score: projection.score
        ? (projection.score as unknown as Prisma.InputJsonValue)
        : Prisma.DbNull,
      startedAt: projection.startedAt,
      finishedAt: projection.finishedAt,
      noShowAt: projection.noShowAt,
    },
  });

  // "Finish & publish: the match becomes Done and the winner advances" (requirements §8, §9).
  // The winner fills the next match's side, if that match hasn't been touched yet.
  // TODO(admin reset logic): an EDIT that changes who goes through resets later matches
  // (requirements §10); that is done with the edit-match flow, not here.
  if ((input.type === "PUBLISH" || input.type === "WALKOVER") && winnerEntryId) {
    await advanceWinner(tx, info, match.nextMatchId, match.nextSide, winnerEntryId);
  }

  return { ...projection, winnerEntryId };
}

async function advanceWinner(
  tx: Prisma.TransactionClient,
  info: MatchInfo,
  nextMatchId: string | null,
  nextSide: "A" | "B" | null,
  winnerEntryId: string,
) {
  if (!nextMatchId || !nextSide) return;
  const next = await tx.match.findUnique({
    where: { id: nextMatchId },
    select: { bestOf: true, entryAId: true, entryBId: true, _count: { select: { events: true } } },
  });
  if (!next || next._count.events > 0) return;
  const entryAId = nextSide === "A" ? winnerEntryId : next.entryAId;
  const entryBId = nextSide === "B" ? winnerEntryId : next.entryBId;
  // No events yet, so the reducer gives Waiting or Upcoming from the sides alone.
  const { status } = reduce(
    { sport: info.sport, bestOf: next.bestOf, bothSidesKnown: !!entryAId && !!entryBId },
    [],
  );
  await tx.match.update({ where: { id: nextMatchId }, data: { entryAId, entryBId, status } });
}
