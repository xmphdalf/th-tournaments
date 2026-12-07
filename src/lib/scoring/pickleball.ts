import { other, type Side } from "./types";

/**
 * Pickleball doubles, traditional side-out scoring: games to 11, win by 2.
 * Only the serving team scores. Each team has server 1 and server 2, except the very first
 * service turn of the game, which starts at server 2 (the "0-0-2" start).
 *
 * Simple mode and Detailed mode use the SAME logic: the scorer only taps who won the rally.
 * Detailed mode additionally shows the score call and who is serving.
 */
export const PB_TARGET = 11;

export interface PickleballState {
  a: number;
  b: number;
  serving: Side;
  serverNumber: 1 | 2;
}

export function start(firstServingTeam: Side): PickleballState {
  return { a: 0, b: 0, serving: firstServingTeam, serverNumber: 2 };
}

export function rallyWon(s: PickleballState, winner: Side): PickleballState {
  if (winner === s.serving) {
    return s.serving === "A" ? { ...s, a: s.a + 1 } : { ...s, b: s.b + 1 };
  }
  if (s.serverNumber === 1) return { ...s, serverNumber: 2 };
  // Side out: the other team's first server serves.
  return { ...s, serving: other(s.serving), serverNumber: 1 };
}

export function isGameWon(s: Pick<PickleballState, "a" | "b">, target = PB_TARGET): Side | null {
  if (s.a >= target && s.a - s.b >= 2) return "A";
  if (s.b >= target && s.b - s.a >= 2) return "B";
  return null;
}

/** The three-number call, serving team first: e.g. "4-2-1". */
export function scoreCall(s: PickleballState): string {
  const [serve, recv] = s.serving === "A" ? [s.a, s.b] : [s.b, s.a];
  return `${serve}-${recv}-${s.serverNumber}`;
}
