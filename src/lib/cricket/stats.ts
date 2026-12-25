/**
 * Player totals from scored cricket (25 Dec). Pure. Reads the batting and bowling cards that
 * Detailed scoring builds (src/lib/scoring/cricket.ts); Simple balls name nobody, so they add
 * nothing here. Super overs count, as runs and wickets are runs and wickets.
 */
import { BALLS_PER_OVER, oversText, type CricketScore } from "@/lib/scoring/cricket";

export type PlayerStats = {
  id: string;
  /** Matches with a ball for or against them on a card. */
  matches: number;
  innings: number;
  runs: number;
  ballsFaced: number;
  notOuts: number;
  highest: number | null;
  highestNotOut: boolean;
  fours: number;
  sixes: number;
  wickets: number;
  ballsBowled: number;
  runsConceded: number;
  /** Best bowling in one innings: most wickets, then fewest runs. */
  best: { wickets: number; runs: number } | null;
  catches: number;
  runOuts: number;
  stumpings: number;
};

const blank = (id: string): PlayerStats => ({
  id,
  matches: 0,
  innings: 0,
  runs: 0,
  ballsFaced: 0,
  notOuts: 0,
  highest: null,
  highestNotOut: false,
  fours: 0,
  sixes: 0,
  wickets: 0,
  ballsBowled: 0,
  runsConceded: 0,
  best: null,
  catches: 0,
  runOuts: 0,
  stumpings: 0,
});

/** Everyone's totals over these matches' scores. */
export function playerStats(matches: (CricketScore | null)[]): Map<string, PlayerStats> {
  const all = new Map<string, PlayerStats>();
  const get = (id: string) => {
    let p = all.get(id);
    if (!p) all.set(id, (p = blank(id)));
    return p;
  };
  for (const c of matches) {
    if (!c) continue;
    const played = new Set<string>();
    for (const inn of c.innings) {
      for (const b of inn.batters) {
        const p = get(b.id);
        played.add(b.id);
        p.innings++;
        p.runs += b.runs;
        p.ballsFaced += b.balls;
        p.fours += b.fours;
        p.sixes += b.sixes;
        if (!b.out) p.notOuts++;
        const better =
          p.highest === null ||
          b.runs > p.highest ||
          (b.runs === p.highest && !b.out && !p.highestNotOut);
        if (better) {
          p.highest = b.runs;
          p.highestNotOut = !b.out;
        }
        if (b.out?.fielder) {
          const f = get(b.out.fielder);
          played.add(f.id);
          if (b.out.kind === "CAUGHT") f.catches++;
          if (b.out.kind === "RUN_OUT") f.runOuts++;
          if (b.out.kind === "STUMPED") f.stumpings++;
        }
      }
      for (const w of inn.bowlers) {
        const p = get(w.id);
        played.add(w.id);
        p.wickets += w.wickets;
        p.ballsBowled += w.balls;
        p.runsConceded += w.runs;
        if (
          !p.best ||
          w.wickets > p.best.wickets ||
          (w.wickets === p.best.wickets && w.runs < p.best.runs)
        )
          p.best = { wickets: w.wickets, runs: w.runs };
      }
    }
    for (const id of played) get(id).matches++;
  }
  return all;
}

/** "45*" or "45". */
export const bestKnock = (p: PlayerStats) =>
  p.highest === null ? "–" : `${p.highest}${p.highestNotOut ? "*" : ""}`;

/** Runs per 100 balls, rounded: "150". */
export const strikeRate = (runs: number, balls: number) =>
  balls ? String(Math.round((runs / balls) * 100)) : "–";

/** Runs per over: "7.50". */
export const economy = (runs: number, balls: number) =>
  balls ? ((runs / balls) * BALLS_PER_OVER).toFixed(2) : "–";

/** The top run scorers: most runs, then fewest balls. Only people who batted. */
export function topBatters(stats: Map<string, PlayerStats>, n = 5): PlayerStats[] {
  return [...stats.values()]
    .filter((p) => p.innings > 0 && p.runs > 0)
    .sort((x, y) => y.runs - x.runs || x.ballsFaced - y.ballsFaced || x.id.localeCompare(y.id))
    .slice(0, n);
}

/** The top wicket takers: most wickets, then fewest runs per ball. Only people who took one. */
export function topBowlers(stats: Map<string, PlayerStats>, n = 5): PlayerStats[] {
  const rate = (p: PlayerStats) => (p.ballsBowled ? p.runsConceded / p.ballsBowled : Infinity);
  return [...stats.values()]
    .filter((p) => p.wickets > 0)
    .sort((x, y) => y.wickets - x.wickets || rate(x) - rate(y) || x.id.localeCompare(y.id))
    .slice(0, n);
}

/** "3/12": best bowling. */
export const bestBowling = (p: PlayerStats) => (p.best ? `${p.best.wickets}/${p.best.runs}` : "–");

export const oversBowled = (p: PlayerStats) => oversText(p.ballsBowled);
