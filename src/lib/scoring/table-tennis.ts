import type { GameScore, Side } from "./types";

/** Table tennis: games to 11, win by 2. Serve changes every 2 points, every point from 10–10. */
export const TT_TARGET = 11;

export function isGameWon(score: GameScore, target = TT_TARGET): Side | null {
  const { a, b } = score;
  if (a >= target && a - b >= 2) return "A";
  if (b >= target && b - a >= 2) return "B";
  return null;
}

export function isDeuce(score: GameScore, target = TT_TARGET): boolean {
  return score.a >= target - 1 && score.b >= target - 1 && isGameWon(score, target) === null;
}

/**
 * Who serves the next point (Detailed mode only).
 * @param firstServer who served first in game 1 (chosen on the Start screen)
 * @param gameIndex 0-based game number; the first server alternates each game
 */
export function server(
  firstServer: Side,
  gameIndex: number,
  score: GameScore,
  target = TT_TARGET,
): Side {
  const total = score.a + score.b;
  const switches =
    score.a >= target - 1 && score.b >= target - 1
      ? target - 1 + total - 2 * (target - 1)
      : Math.floor(total / 2);
  const gameFirst: Side = gameIndex % 2 === 0 ? firstServer : firstServer === "A" ? "B" : "A";
  return switches % 2 === 0 ? gameFirst : gameFirst === "A" ? "B" : "A";
}
