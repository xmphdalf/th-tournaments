import type { GameScore, Side } from "./types";

/**
 * Carrom (singles and doubles). A game is played in rounds (one round = clearing the board once).
 * The round winner scores the loser's coins left on the board, plus 3 for the queen if the
 * winner covered it — but only while the winner's game score is below 22 (ICF: no queen points
 * once you have 22 or more). A game ends when someone reaches 25 points.
 * Office rule in this app: each foul costs the fouling side 1 point (never below 0).
 *
 * Simple mode: scorer picks the round winner and the round's points (1–12) directly.
 * Detailed mode: scorer enters coins left, queen covered and fouls; points are calculated here.
 */
export const CARROM_TARGET = 25;
export const QUEEN_POINTS = 3;
export const QUEEN_LIMIT = 22;

export interface DetailedRound {
  winner: Side;
  coinsLeft: number; // loser's coins still on the board, 0–9
  queenCoveredByWinner: boolean;
  foulsA: number;
  foulsB: number;
}

export function roundPoints(
  round: DetailedRound,
  before: GameScore,
  queenLimit = QUEEN_LIMIT,
): GameScore {
  const winnerBefore = round.winner === "A" ? before.a : before.b;
  const queen =
    round.queenCoveredByWinner && queenCounts(winnerBefore, queenLimit) ? QUEEN_POINTS : 0;
  const gain = round.coinsLeft + queen;
  return {
    a: (round.winner === "A" ? gain : 0) - round.foulsA,
    b: (round.winner === "B" ? gain : 0) - round.foulsB,
  };
}

/** Whether the queen still scores for a round winner on this many points. */
export function queenCounts(winnerScore: number, queenLimit = QUEEN_LIMIT): boolean {
  return winnerScore < queenLimit;
}

export function applyRound(before: GameScore, delta: GameScore): GameScore {
  return { a: Math.max(0, before.a + delta.a), b: Math.max(0, before.b + delta.b) };
}

export function isGameWon(score: GameScore, target = CARROM_TARGET): Side | null {
  if (score.a >= target && score.a > score.b) return "A";
  if (score.b >= target && score.b > score.a) return "B";
  return null;
}

/** Simple mode: the scorer gives the round winner and its points (1–12) directly. */
export function simpleRound(winner: Side, points: number): GameScore {
  if (!Number.isInteger(points) || points < 1 || points > 12)
    throw new RangeError("points must be 1–12");
  return winner === "A" ? { a: points, b: 0 } : { a: 0, b: points };
}
