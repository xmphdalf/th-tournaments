/**
 * Shared scoring types. Pure data, no I/O.
 * Rules live in one file per sport; see docs/requirements.md §Scoring rules.
 */

export type Side = "A" | "B";

export type SportKey = "table-tennis" | "pickleball" | "foosball" | "carrom";

/** Simple = fewest taps; Detailed = rule-aware extras (serve, score call, coins/queen/fouls). */
export type ScoringMode = "simple" | "detailed";

export interface GameScore {
  a: number;
  b: number;
}

export interface MatchFormat {
  /** Best of N games, e.g. 3 or 5. */
  bestOf: number;
}

/** Games needed to win a best-of-N match. */
export function gamesToWin(format: MatchFormat): number {
  return Math.floor(format.bestOf / 2) + 1;
}

/** Winner of a match from finished game scores, or null if not decided yet. */
export function matchWinner(games: GameScore[], format: MatchFormat): Side | null {
  const need = gamesToWin(format);
  let a = 0;
  let b = 0;
  for (const g of games) {
    if (g.a > g.b) a++;
    else if (g.b > g.a) b++;
  }
  if (a >= need) return "A";
  if (b >= need) return "B";
  return null;
}

export function other(side: Side): Side {
  return side === "A" ? "B" : "A";
}
