import { matchOverWinner, type Projection, type Score } from "@/lib/scoring/reduce";
import type { GameScore, Side } from "@/lib/scoring/types";

/** What the pad shows, from the projection. */
export type PadView =
  | { kind: "playing"; current: GameScore }
  | { kind: "game-over"; last: GameScore; winner: Side }
  | { kind: "match-over"; last: GameScore | null; winner: Side; retired?: Side }
  | { kind: "published"; winner: Side | null };

export function padView(p: Projection, bestOf: number): PadView {
  const score = p.score as Score;
  if (p.status === "DONE" || p.status === "WALKOVER") return { kind: "published", winner: p.winner };
  const decided = matchOverWinner(score, bestOf);
  const last = score.games.at(-1) ?? null;
  if (decided) return { kind: "match-over", last, winner: decided, retired: score.retired };
  if (score.current) return { kind: "playing", current: score.current };
  // Between games: the game just won is the last one in the list.
  const g = last ?? { a: 0, b: 0 };
  return { kind: "game-over", last: g, winner: g.a > g.b ? "A" : "B" };
}

/**
 * Header numbers. While a game is over (or the match is, before publishing) the header still
 * shows that game and the tally before it, as in the mocks ("Game 2 · games 1–0").
 */
export function headerGames(score: Score, view: PadView) {
  const lastGameShown =
    view.kind === "game-over" ||
    (view.kind === "match-over" && !view.retired) ||
    (view.kind === "published" && !score.retired && !score.walkover);
  const shownDone =
    lastGameShown && score.games.length > 0
      ? score.games.slice(0, -1)
      : score.games;
  const gA = shownDone.filter((g) => g.a > g.b).length;
  const gB = shownDone.filter((g) => g.b > g.a).length;
  return { gameNo: shownDone.length + 1, gA, gB, before: shownDone };
}

export const sideName = (side: Side, a: string, b: string) => (side === "A" ? a : b);
