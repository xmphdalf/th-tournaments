import { matchRulesOf } from "@/lib/scoring/rules";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import {
  placingsFromStandings,
  resetsForEdit,
  resolveSeed,
  type ResetItem,
  type ResetMatch,
} from "@/lib/fixtures";
import { computeStandings } from "@/lib/standings";
import {
  isFresh,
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
const person = z.string().min(1).max(64);

/** One cricket delivery. The cricket rules (src/lib/scoring/cricket.ts) check the rest. */
const ball = z.object({
  type: z.literal("BALL"),
  runs: z.number().int().min(0).max(7),
  extra: z.enum(["WD", "NB", "B", "LB"]).optional(),
  extraRuns: z.number().int().min(0).max(7).optional(),
  wicket: z
    .object({
      kind: z.enum(["BOWLED", "CAUGHT", "LBW", "RUN_OUT", "STUMPED", "HIT_WICKET", "OUT"]),
      out: z.enum(["STRIKER", "NON_STRIKER"]).optional(),
      fielder: person.optional(),
    })
    .optional(),
  striker: person.optional(),
  nonStriker: person.optional(),
  bowler: person.optional(),
});

/** An admin's cricket result: each innings' totals, in batting order. */
const inningsSummary = z.object({
  batting: side,
  runs: z.number().int().min(0).max(999),
  wickets: z.number().int().min(0).max(15),
  balls: z.number().int().min(0).max(600),
});

/** Body of POST /api/matches/:matchId/events. One scorer action = one append-only MatchEvent. */
export const EventInput = z.discriminatedUnion("type", [
  // Cricket: `first` bats first, `toss` won the toss.
  z.object({ type: z.literal("START"), mode, first: side.optional(), toss: side.optional() }),
  z.object({ type: z.literal("POINT"), side }),
  ball,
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

/**
 * API clients send `{ requestId, expectedSeq, event }`: a retried tap with the same requestId
 * and event is answered without saving it twice, and a stale expectedSeq gets 409.
 * The scorer pads send the event on its own. Both go through the one event reducer.
 */
export const EventCommand = z.object({
  requestId: z.string().min(1).max(128),
  expectedSeq: z.number().int().nonnegative(),
  event: EventInput,
});

/** Admin events (no-show decision, edit match). Payloads as in prisma/schema.prisma. */
export const AdminEventInput = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("RESCHEDULE"),
    scheduledAt: z.iso.datetime(),
    venue: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal("WALKOVER"),
    withdrew: z.union([side, z.literal("BOTH")]),
    bye: z.boolean().optional(),
  }),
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
    innings: z.array(inningsSummary).max(12).optional(),
  }),
  /** Clears the result; the reducer ignores everything before this event. */
  z.object({ type: z.literal("RESET") }),
]);
export type AdminEventInput = z.infer<typeof AdminEventInput>;

/** What the reducer knows about a match: its sport, rules, and for cricket each team's squad. */
export function matchInfoOf(match: {
  bestOf: number;
  rules: unknown;
  entryAId: string | null;
  entryBId: string | null;
  game: { sport: string };
  entryA?: { members: { personId: string }[] } | null;
  entryB?: { members: { personId: string }[] } | null;
}): MatchInfo {
  const sport = match.game.sport as Sport;
  return {
    sport,
    bestOf: match.bestOf,
    rules: matchRulesOf(sport, match.rules),
    bothSidesKnown: !!match.entryAId && !!match.entryBId,
    ...(sport === "CRICKET"
      ? {
          teams: {
            A: match.entryA?.members.map((m) => m.personId) ?? [],
            B: match.entryB?.members.map((m) => m.personId) ?? [],
          },
        }
      : {}),
  };
}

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

/** The event without its type, or null when there is nothing else (GAME_END, PUBLISH, RESET). */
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
  /** Stored with the event but not read by the reducer, e.g. an API client's retry key. */
  meta?: { requestId?: string },
): Promise<AppendResult> {
  // One writer per match at a time, so a read-then-append can't interleave with another.
  await tx.$queryRaw`SELECT id FROM "Match" WHERE id = ${matchId} FOR UPDATE`;
  const match = await tx.match.findUniqueOrThrow({
    where: { id: matchId },
    select: {
      id: true,
      gameId: true,
      stage: true,
      status: true,
      bestOf: true,
      rules: true,
      entryAId: true,
      entryBId: true,
      seedA: true,
      seedB: true,
      label: true,
      nextMatchId: true,
      nextSide: true,
      winnerEntryId: true,
      score: true,
      game: { select: { sport: true, tournament: { select: { endedAt: true } } } },
      events: { orderBy: { seq: "asc" } },
      entryA: { select: { name: true, members: { select: { personId: true } } } },
      entryB: { select: { name: true, members: { select: { personId: true } } } },
    },
  });
  // An ended tournament is read-only (requirements §2); Reopen it to change a match.
  if (match.game.tournament.endedAt) {
    throw new ScoringError("This tournament has ended. Reopen it to change its matches.");
  }
  const info = matchInfoOf(match);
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
  const storedPayload: Prisma.InputJsonObject | null = meta?.requestId
    ? { ...(payload ?? {}), requestId: meta.requestId }
    : payload;
  const projection = reduce(info, [...events, next]);
  const winnerEntryId =
    projection.winner === "A" ? match.entryAId : projection.winner === "B" ? match.entryBId : null;

  await tx.matchEvent.create({
    data: {
      matchId,
      seq,
      type: input.type,
      payload: storedPayload ?? Prisma.DbNull,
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
  // The winner fills the next match's side, if that match is fresh (no events, or none after
  // its latest RESET). An EDIT that changes who goes through, or who qualifies from a group,
  // resets later matches (requirements §10) and then moves the new winner forward the same way.
  const previousWinnerId = input.type === "RESET" ? winnerId(reduce(info, events), match) : null;
  if (input.type === "EDIT" && winnerEntryId) {
    await applyEditResets(tx, info, match, input, byId, winnerEntryId);
  } else if ((input.type === "PUBLISH" || input.type === "WALKOVER") && winnerEntryId) {
    await advanceWinner(tx, info, match.nextMatchId, match.nextSide, winnerEntryId);
    if (match.stage === "GROUP") await fillGroupSeeds(tx, info, match.gameId);
    // The winner may meet an empty side from a double walkover: they go through on a bye.
    await settleBye(tx, match.nextMatchId, byId);
  } else if (input.type === "WALKOVER" && input.withdrew === "BOTH") {
    // Neither turned up: both lose. In a knockout the next match gets a bye (§9, 9 Dec).
    if (match.stage === "GROUP") await fillGroupSeeds(tx, info, match.gameId);
    await settleBye(tx, match.nextMatchId, byId);
  }
  if (input.type === "RESET" && previousWinnerId) {
    await withdrawWinner(tx, info, match.nextMatchId, match.nextSide, previousWinnerId);
  }
  // Resets can reopen a match that was a bye: settle byes again across the game (§9, 9 Dec).
  if (input.type === "EDIT" || input.type === "RESET") await settleGameByes(tx, match.gameId, byId);

  return { ...projection, winnerEntryId };
}

/**
 * When the last group (or everyone-plays-everyone) match is finished, put the qualifiers into
 * the knockout matches seeded "A1", "B2" or "1", "2". A place still tied after every tie-break
 * stays empty for the organiser to decide. Only fresh (unplayed) matches are filled.
 */
export async function fillGroupSeeds(
  tx: Prisma.TransactionClient,
  info: MatchInfo,
  gameId: string,
): Promise<void> {
  const [entries, matches] = await Promise.all([
    tx.entry.findMany({
      where: { gameId },
      select: { id: true, group: true, withdrawnAt: true, replacesId: true },
    }),
    tx.match.findMany({
      where: { gameId },
      select: {
        id: true,
        stage: true,
        status: true,
        bestOf: true,
        entryAId: true,
        entryBId: true,
        seedA: true,
        seedB: true,
        winnerEntryId: true,
        score: true,
        counts: true,
        added: true,
        events: { select: { type: true } },
      },
    }),
  ]);
  const withdrawn = new Set(entries.filter((e) => e.withdrawnAt).map((e) => e.id));
  // Friendlies added by hand don't decide who goes through (§13).
  const groupMatches = matches.filter((m) => m.stage === "GROUP" && m.counts);
  const open = groupMatches.some(
    (m) =>
      m.status !== "DONE" &&
      m.status !== "WALKOVER" &&
      !withdrawn.has(m.entryAId ?? "") &&
      !withdrawn.has(m.entryBId ?? ""),
  );
  if (open || groupMatches.length === 0) return;

  const rows = computeStandings(entries, groupMatches);
  const undecided = new Set(rows.filter((r) => r.tieBreak === "UNDECIDED").map((r) => r.entryId));
  const placings = placingsFromStandings(rows.filter((r) => !r.withdrawn));
  for (const m of matches) {
    if (m.stage !== "KNOCKOUT" || (!m.seedA && !m.seedB) || !isFresh(m.events)) continue;
    const resolve = (seed: string | null, current: string | null) => {
      if (!seed) return current;
      const id = resolveSeed(seed, placings);
      return id && !undecided.has(id) ? id : null;
    };
    const a = resolve(m.seedA, m.entryAId);
    const b = resolve(m.seedB, m.entryBId);
    if (a !== m.entryAId || b !== m.entryBId) await setNextSides(tx, info, m.id, m.bestOf, a, b);
  }
}

function winnerId(
  projection: Projection,
  match: { entryAId: string | null; entryBId: string | null },
): string | null {
  return projection.winner === "A"
    ? match.entryAId
    : projection.winner === "B"
      ? match.entryBId
      : null;
}

async function nextOpen(
  tx: Prisma.TransactionClient,
  nextMatchId: string | null,
  nextSide: "A" | "B" | null,
) {
  if (!nextMatchId || !nextSide) return null;
  const next = await tx.match.findUnique({
    where: { id: nextMatchId },
    select: { bestOf: true, entryAId: true, entryBId: true, events: { select: { type: true } } },
  });
  // A RESET'd next match is unplayed again, even though it still has events.
  if (!next || !isFresh(next.events)) return null;
  return { ...next, nextSide };
}

async function setNextSides(
  tx: Prisma.TransactionClient,
  info: MatchInfo,
  nextMatchId: string,
  bestOf: number,
  entryAId: string | null,
  entryBId: string | null,
) {
  const { status } = reduce(
    { sport: info.sport, bestOf, bothSidesKnown: !!entryAId && !!entryBId },
    [],
  );
  await tx.match.update({ where: { id: nextMatchId }, data: { entryAId, entryBId, status } });
}

type LoadedMatch = {
  id: string;
  gameId: string;
  stage: "GROUP" | "KNOCKOUT";
  status: "WAITING" | "UPCOMING" | "LIVE" | "DONE" | "WALKOVER";
  bestOf: number;
  entryAId: string | null;
  entryBId: string | null;
  seedA: string | null;
  seedB: string | null;
  label: string | null;
  nextMatchId: string | null;
  nextSide: "A" | "B" | null;
  winnerEntryId: string | null;
  score: unknown;
};

function entryOf(side: ResetItem["a"]): string | null {
  return side?.kind === "entry" ? side.entryId : null;
}

/** RESET later matches that have been played, set the new sides, then advance a knockout winner. */
async function applyEditResets(
  tx: Prisma.TransactionClient,
  info: MatchInfo,
  match: LoadedMatch,
  input: Extract<AdminEventInput, { type: "EDIT" }>,
  byId: string,
  winnerEntryId: string,
) {
  const rows = await tx.match.findMany({
    where: { gameId: match.gameId },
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
      events: { select: { type: true } },
    },
  });
  // The edited match is already saved; put the pre-edit snapshot back for "before".
  const before: ResetMatch[] = rows.map((m) =>
    m.id === match.id
      ? {
          ...m,
          status: match.status,
          winnerEntryId: match.winnerEntryId,
          score: match.score,
        }
      : m,
  );
  const entries = await tx.entry.findMany({
    where: { gameId: match.gameId },
    select: { id: true, group: true, withdrawnAt: true, replacesId: true },
  });
  const items = resetsForEdit(entries, before, match.id, winnerEntryId, { games: input.games });

  for (const item of items) {
    const row = rows.find((m) => m.id === item.matchId);
    if (!row) continue;
    // Already-played (or otherwise not fresh) matches get a RESET so their history stays.
    if (!isFresh(row.events)) {
      await appendMatchEvent(tx, item.matchId, byId, { type: "RESET" });
    }
    await setNextSides(tx, info, item.matchId, row.bestOf, entryOf(item.a), entryOf(item.b));
  }

  if (match.stage === "KNOCKOUT") {
    await advanceWinner(tx, info, match.nextMatchId, match.nextSide, winnerEntryId);
  }
}

async function advanceWinner(
  tx: Prisma.TransactionClient,
  info: MatchInfo,
  nextMatchId: string | null,
  nextSide: "A" | "B" | null,
  winnerEntryId: string,
) {
  const next = await nextOpen(tx, nextMatchId, nextSide);
  if (!next || !nextMatchId) return;
  const entryAId = next.nextSide === "A" ? winnerEntryId : next.entryAId;
  const entryBId = next.nextSide === "B" ? winnerEntryId : next.entryBId;
  await setNextSides(tx, info, nextMatchId, next.bestOf, entryAId, entryBId);
}

/** A RESET'd match no longer has a winner, so take that entry out of a still-fresh next match. */
async function withdrawWinner(
  tx: Prisma.TransactionClient,
  info: MatchInfo,
  nextMatchId: string | null,
  nextSide: "A" | "B" | null,
  previousWinnerId: string,
) {
  const next = await nextOpen(tx, nextMatchId, nextSide);
  if (!next || !nextMatchId) return;
  const occupying = next.nextSide === "A" ? next.entryAId : next.entryBId;
  if (occupying !== previousWinnerId) return;
  const entryAId = next.nextSide === "A" ? null : next.entryAId;
  const entryBId = next.nextSide === "B" ? null : next.entryBId;
  await setNextSides(tx, info, nextMatchId, next.bestOf, entryAId, entryBId);
}

/**
 * A knockout match fed by a double walkover has an empty side for good. Once the other side is
 * known it goes through on a bye (a walkover); if both sides are empty, it's a double walkover
 * too, and so on up the bracket (requirements §9, decided 9 Dec). Fresh matches only.
 */
async function settleBye(tx: Prisma.TransactionClient, matchId: string | null, byId: string) {
  if (!matchId) return;
  const next = await tx.match.findUnique({
    where: { id: matchId },
    select: {
      entryAId: true,
      entryBId: true,
      status: true,
      events: { select: { type: true } },
      feeders: { select: { nextSide: true, status: true, winnerEntryId: true } },
    },
  });
  if (!next || !isFresh(next.events) || next.status === "WALKOVER") return;
  const empty = new Set(
    next.feeders
      .filter((f) => f.status === "WALKOVER" && f.winnerEntryId === null && f.nextSide)
      .map((f) => f.nextSide!),
  );
  if (empty.size === 0) return;
  if (empty.size === 2) {
    await appendMatchEvent(tx, matchId, byId, { type: "WALKOVER", withdrew: "BOTH", bye: true });
    return;
  }
  const gone = [...empty][0]!;
  const otherKnown = gone === "A" ? next.entryBId : next.entryAId;
  if (!otherKnown) return;
  await appendMatchEvent(tx, matchId, byId, { type: "WALKOVER", withdrew: gone, bye: true });
}

/** Every fresh knockout match of a game fed by a double walkover gets its bye (after resets). */
async function settleGameByes(tx: Prisma.TransactionClient, gameId: string, byId: string) {
  const fed = await tx.match.findMany({
    where: {
      gameId,
      stage: "KNOCKOUT",
      status: { in: ["WAITING", "UPCOMING"] },
      feeders: { some: { status: "WALKOVER", winnerEntryId: null } },
    },
    select: { id: true },
    orderBy: [{ round: "asc" }, { slot: "asc" }],
  });
  for (const m of fed) await settleBye(tx, m.id, byId);
}
