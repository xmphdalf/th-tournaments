import type { GameScore, Side } from "./types";

/**
 * Foosball singles: first to 5 goals. The deciding game (last possible game of the match)
 * must be won by 2, capped at 8 (first to 8 wins even if only 1 ahead).
 */
export const FOOSBALL_TARGET = 5;
export const FOOSBALL_DECIDER_CAP = 8;

export function isGameWon(score: GameScore, isDecider: boolean): Side | null {
  const check = (x: number, y: number) =>
    isDecider
      ? (x >= FOOSBALL_TARGET && x - y >= 2) || x >= FOOSBALL_DECIDER_CAP
      : x >= FOOSBALL_TARGET;
  if (check(score.a, score.b)) return "A";
  if (check(score.b, score.a)) return "B";
  return null;
}

/** 0-based game index of the deciding game for best-of-N. */
export function deciderIndex(bestOf: number): number {
  return bestOf - 1;
}
