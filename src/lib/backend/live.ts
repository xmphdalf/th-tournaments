import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError } from "./http";
import { lockTournament } from "./fixtures";
import { EventInput } from "@/lib/match-events";
import * as tt from "@/lib/scoring/table-tennis";
import * as pb from "@/lib/scoring/pickleball";
import * as fb from "@/lib/scoring/foosball";
import * as carrom from "@/lib/scoring/carrom";
import { matchWinner, other, type Side, type GameScore } from "@/lib/scoring/types";
import type { Sport, ScoringMode, Prisma } from "@/generated/prisma/client";

type Action = z.infer<typeof EventInput>;
type Play = Extract<Action, { type: "START" | "POINT" | "ROUND" | "MODE_CHANGE" | "RETIRE" }>;
export function replay(sport: Sport, bestOf: number, plays: Play[]) {
  let first: Side = "A",
    mode: ScoringMode = "SIMPLE",
    started = false,
    retired: Side | null = null;
  const games: GameScore[] = [];
  let current: GameScore = { a: 0, b: 0 },
    pickle = pb.start(first);
  for (const play of plays) {
    if (play.type === "START") {
      if (started) throw new ApiError(409, "Already started.");
      started = true;
      mode = play.mode;
      first = play.first ?? "A";
      pickle = pb.start(first);
      continue;
    }
    if (!started || retired || matchWinner(games, { bestOf }))
      throw new ApiError(409, "Scoring is closed.");
    if (play.type === "MODE_CHANGE") {
      mode = play.mode;
      continue;
    }
    if (play.type === "RETIRE") {
      retired = play.side;
      continue;
    }
    let won: Side | null = null;
    if (play.type === "ROUND") {
      if (sport !== "CARROM") throw new ApiError(400, "Rounds apply to carrom.");
      if (
        mode === "SIMPLE" &&
        (play.points === undefined ||
          play.coinsLeft !== undefined ||
          play.queenCoveredByWinner !== undefined ||
          play.foulsA !== undefined ||
          play.foulsB !== undefined)
      )
        throw new ApiError(400, "Provide simple round points only.");
      if (mode === "DETAILED" && (play.coinsLeft === undefined || play.points !== undefined))
        throw new ApiError(400, "Provide coins left for a detailed round.");
      const delta =
        mode === "SIMPLE"
          ? carrom.simpleRound(play.winner, play.points!)
          : carrom.roundPoints(
              {
                winner: play.winner,
                coinsLeft: play.coinsLeft!,
                queenCoveredByWinner: play.queenCoveredByWinner ?? false,
                foulsA: play.foulsA ?? 0,
                foulsB: play.foulsB ?? 0,
              },
              current,
            );
      current = carrom.applyRound(current, delta);
      won = carrom.isGameWon(current);
    } else if (sport === "PICKLEBALL") {
      pickle = pb.rallyWon(pickle, play.side);
      current = { a: pickle.a, b: pickle.b };
      won = pb.isGameWon(pickle);
    } else {
      if (sport !== "TABLE_TENNIS" && sport !== "FOOSBALL")
        throw new ApiError(400, "Invalid point for this sport.");
      current = {
        a: current.a + Number(play.side === "A"),
        b: current.b + Number(play.side === "B"),
      };
      won =
        sport === "TABLE_TENNIS"
          ? tt.isGameWon(current)
          : fb.isGameWon(current, games.length === fb.deciderIndex(bestOf));
    }
    if (won) {
      games.push(current);
      current = { a: 0, b: 0 };
      pickle = pb.start(games.length % 2 ? other(first) : first);
    }
  }
  return {
    started,
    mode,
    games,
    current,
    retired,
    winner: matchWinner(games, { bestOf }),
    ...(sport === "PICKLEBALL"
      ? {
          serving: pickle.serving,
          serverNumber: pickle.serverNumber,
          scoreCall: pb.scoreCall(pickle),
        }
      : sport === "TABLE_TENNIS"
        ? { serving: tt.server(first, games.length, current) }
        : {}),
  };
}

const command = z.object({
  requestId: z.string().min(1).max(128),
  expectedSeq: z.number().int().nonnegative(),
  event: EventInput,
});
type HistoryRow = { seq: number; type: string; payload: Prisma.JsonValue };
function playsFrom(history: HistoryRow[]) {
  const active: { seq: number; play: Play }[] = [];
  for (const row of history) {
    const p = row.payload as Record<string, unknown> | null;
    if (row.type === "EDIT" && p?.reset) {
      active.length = 0;
      continue;
    }
    if (row.type === "UNDO") {
      const i = active.findIndex((x) => x.seq === p?.undoesSeq);
      if (i >= 0) active.splice(i, 1);
      continue;
    }
    if (["START", "POINT", "ROUND", "RETIRE", "MODE_CHANGE"].includes(row.type))
      active.push({ seq: row.seq, play: EventInput.parse({ ...p, type: row.type }) as Play });
  }
  return active;
}

export async function appendEvent(id: string, actorId: string, raw: unknown) {
  const { expectedSeq, requestId, event } = command.parse(raw);
  return db.$transaction(async (tx) => {
    const ref = await tx.match.findUnique({
      where: { id },
      select: { game: { select: { tournamentId: true } } },
    });
    if (!ref) throw new ApiError(404, "Match not found.");
    await lockTournament(tx, ref.game.tournamentId);
    const m = await tx.match.findUniqueOrThrow({
      where: { id },
      include: {
        game: true,
        events: { orderBy: { seq: "asc" } },
        entryA: { include: { members: true } },
        entryB: { include: { members: true } },
      },
    });
    const max = m.events.at(-1)?.seq ?? 0;
    const retry = m.events.find(
      (e) => (e.payload as { requestId?: string } | null)?.requestId === requestId,
    );
    if (retry) {
      const p = retry.payload as { command?: string };
      if (retry.byId !== actorId || p.command !== JSON.stringify(event))
        throw new ApiError(409, "Request ID already used.");
      return { seq: max, status: m.status, score: m.score };
    }
    if (expectedSeq !== max) throw new ApiError(409, "Match changed. Reload before retrying.");
    if (!m.entryA || !m.entryB || ["DONE", "WALKOVER"].includes(m.status))
      throw new ApiError(409, "Match unavailable for scoring.");
    if ([...m.entryA.members, ...m.entryB.members].some((p) => p.personId === actorId))
      throw new ApiError(403, "Players cannot score their own match.");
    if (m.noShowAt) throw new ApiError(409, "Waiting for the organiser.");
    const active = playsFrom(m.events);
    if (event.type === "NO_SHOW") {
      if (
        m.status !== "UPCOMING" ||
        !m.scheduledAt ||
        Date.now() < m.scheduledAt.getTime() + 600000 ||
        new Set(event.missing).size !== event.missing.length
      )
        throw new ApiError(409, "No-show report unavailable.");
      await tx.matchEvent.create({
        data: {
          matchId: id,
          byId: actorId,
          seq: max + 1,
          type: event.type,
          payload: { ...event, requestId, command: JSON.stringify(event) },
        },
      });
      await tx.match.update({ where: { id }, data: { noShowAt: new Date() } });
      return { seq: max + 1, status: m.status, score: m.score };
    }
    const before = replay(
      m.game.sport,
      m.bestOf,
      active.map((e) => e.play),
    );
    let undoesSeq: number | undefined;
    if (event.type === "UNDO") {
      const last = active.at(-1);
      if (!last || last.play.type === "START") throw new ApiError(409, "Nothing to undo.");
      undoesSeq = last.seq;
      active.pop();
    } else if (event.type === "PUBLISH") {
      if (!before.winner) throw new ApiError(409, "Match has no winning side yet.");
    } else active.push({ seq: max + 1, play: event });
    const score = replay(
      m.game.sport,
      m.bestOf,
      active.map((e) => e.play),
    );
    let seq = max + 1;
    const now = new Date();
    await tx.matchEvent.create({
      data: {
        matchId: id,
        byId: actorId,
        seq,
        type: event.type,
        payload: {
          ...event,
          requestId,
          command: JSON.stringify(event),
          ...(undoesSeq ? { undoesSeq } : {}),
        },
      },
    });
    if (score.games.length > before.games.length)
      await tx.matchEvent.create({
        data: {
          matchId: id,
          byId: actorId,
          seq: ++seq,
          type: "GAME_END",
          payload: { sourceSeq: max + 1 },
        },
      });
    const done = event.type === "PUBLISH";
    const winnerEntryId = done ? (score.winner === "A" ? m.entryAId : m.entryBId) : null;
    const status = done ? "DONE" : "LIVE";
    await tx.match.update({
      where: { id },
      data: {
        status,
        score,
        winnerEntryId,
        startedAt: m.startedAt ?? now,
        finishedAt: done ? now : null,
      },
    });
    if (done && m.nextMatchId && m.nextSide && winnerEntryId)
      await placeWinner(tx, m.nextMatchId, m.nextSide, winnerEntryId);
    return { seq, status, score };
  });
}

export async function placeWinner(
  tx: Prisma.TransactionClient,
  id: string,
  side: Side,
  entryId: string | null,
) {
  const next = await tx.match.findUniqueOrThrow({ where: { id } });
  const a = side === "A" ? entryId : next.entryAId,
    b = side === "B" ? entryId : next.entryBId;
  const conflict =
    next.scorerId &&
    (await tx.entryMember.findFirst({
      where: { entryId: { in: [a, b].filter((x): x is string => !!x) }, personId: next.scorerId },
    }));
  await tx.match.update({
    where: { id },
    data: {
      entryAId: a,
      entryBId: b,
      status: a && b ? "UPCOMING" : "WAITING",
      ...(conflict ? { scorerId: null } : {}),
    },
  });
}
