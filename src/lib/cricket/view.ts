/**
 * Cricket score words for every screen (25 Dec): lists, cards, the share page and the CSV.
 * Pure: reads Match.score.cricket (src/lib/scoring/cricket.ts) and never trusts it blindly.
 */
import {
  cricketOf,
  decided,
  mainInnings,
  margin,
  oversText,
  runRate,
  type CricketScore,
  type Innings,
} from "@/lib/scoring/cricket";
import type { Side } from "@/lib/scoring/types";

export type SideTotal = {
  runs: number;
  wickets: number;
  balls: number;
  /** "54/3": runs, then wickets. */
  score: string;
  /** "5.2" overs. */
  overs: string;
};

/** The cricket part of a stored score, or null for other sports and unstarted matches. */
export function cricketScore(score: unknown): CricketScore | null {
  return cricketOf((score as { cricket?: unknown } | null)?.cricket);
}

const total = (inn: Innings): SideTotal => ({
  runs: inn.runs,
  wickets: inn.wickets,
  balls: inn.balls,
  score: `${inn.runs}/${inn.wickets}`,
  overs: oversText(inn.balls),
});

/** Each side's main innings (super overs aside), for "54/3 (5.2)". */
export function sideTotals(score: unknown): Partial<Record<Side, SideTotal>> {
  const c = cricketScore(score);
  if (!c) return {};
  const main = mainInnings(c);
  return {
    ...(main.A ? { A: total(main.A) } : {}),
    ...(main.B ? { B: total(main.B) } : {}),
  };
}

/** "54/3 (5.2)", or "" before that side bats. */
export function sideText(score: unknown, side: Side): string {
  const t = sideTotals(score)[side];
  return t ? `${t.score} (${t.overs})` : "";
}

/** For lists, A then B: "54/3 – 32/1", "54/3 – yet to bat". */
export function shortLine(score: unknown): string {
  const t = sideTotals(score);
  if (!t.A && !t.B) return "";
  // A tie that went to a super over says so, or "10/2 – 10/4" reads like a draw.
  const so = (cricketScore(score)?.innings.length ?? 0) > 2 ? " · super over" : "";
  return `${t.A?.score ?? "yet to bat"} – ${t.B?.score ?? "yet to bat"}${so}`;
}

/** The innings in play, or the last one. */
function lastInnings(c: CricketScore): Innings | null {
  return c.innings.at(-1) ?? null;
}

/**
 * The live line: "Lions 54/3 (5.2)", or in a chase "Tigers 32/1 (3.2) · need 23 off 16",
 * "Innings break · Tigers need 55" between innings, "Super over · Lions 6/0 (0.3)".
 */
export function liveLine(score: unknown, nameA: string, nameB: string): string {
  const c = cricketScore(score);
  if (!c) return "";
  const inn = lastInnings(c);
  if (!inn) return "";
  const name = (s: Side) => (s === "A" ? nameA : nameB);
  const lead = inn.superOver ? "Super over · " : "";
  if (inn.closed) {
    if (decided(c)) return resultLine(score, nameA, nameB, true) ?? "";
    const n = c.innings.length;
    if (n % 2 === 0) return "Tied · super over next";
    const chasing = inn.batting === "A" ? "B" : "A";
    return `${lead}${n === 1 ? "Innings break" : "Super over break"} · ${name(chasing)} need ${inn.runs + 1}`;
  }
  const now = `${lead}${name(inn.batting)} ${inn.runs}/${inn.wickets} (${oversText(inn.balls)})`;
  if (inn.target === null) return now;
  const need = inn.target - inn.runs;
  const left = inn.maxBalls - inn.balls;
  return `${now} · need ${need} off ${left} ${left === 1 ? "ball" : "balls"}`;
}

/**
 * "Lions won by 12 runs", "Tigers won by 4 wickets", "Lions won the super over".
 * `short` leaves out the balls to spare. Null while undecided.
 */
export function resultLine(
  score: unknown,
  nameA: string,
  nameB: string,
  short = false,
): string | null {
  const c = cricketScore(score);
  if (!c) return null;
  const m = margin(c);
  if (!m) return null;
  const who = m.winner === "A" ? nameA : nameB;
  if (m.kind === "super") return `${who} won the super over`;
  if (m.kind === "runs") return `${who} won by ${m.n} ${m.n === 1 ? "run" : "runs"}`;
  const balls =
    !short && m.balls ? ` with ${m.balls} ${m.balls === 1 ? "ball" : "balls"} to spare` : "";
  return `${who} won by ${m.n} ${m.n === 1 ? "wicket" : "wickets"}${balls}`;
}

/** Current and required run rates for the innings in play. */
export function rates(score: unknown): { now: string; need: string | null } | null {
  const c = cricketScore(score);
  const inn = c ? lastInnings(c) : null;
  if (!inn || inn.closed) return null;
  const left = inn.maxBalls - inn.balls;
  return {
    now: runRate(inn.runs, inn.balls),
    need: inn.target !== null && left > 0 ? runRate(inn.target - inn.runs, left) : null,
  };
}
