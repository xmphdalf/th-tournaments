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
  maidens: number;
  /** Innings of 30 or more, and of 50 or more (a 50 is a 30 too). */
  thirties: number;
  fifties: number;
  ducks: number;
  /** Innings with 3 wickets or more. */
  threeFors: number;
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
  maidens: 0,
  thirties: 0,
  fifties: 0,
  ducks: 0,
  threeFors: 0,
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
        if (b.runs >= 30) p.thirties++;
        if (b.runs >= 50) p.fifties++;
        if (b.out && b.runs === 0) p.ducks++;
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
        p.maidens += w.maidens;
        if (w.wickets >= 3) p.threeFors++;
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

// ───────────── MVP points (25 Dec) ─────────────

/**
 * The points behind the MVP rankings and player of the match, worked out from the scorecards:
 * - batting: 1 a run, 1 more for a four, 2 more for a six, 8 for a 30, 8 more for a 50;
 * - bowling: 20 a wicket, 8 a maiden, 8 for 3 wickets in an innings;
 * - fielding: 8 a catch, 12 a run out or stumping.
 */
export const MVP_POINTS = {
  run: 1,
  four: 1,
  six: 2,
  thirty: 8,
  fifty: 8,
  wicket: 20,
  maiden: 8,
  threeFor: 8,
  catch: 8,
  runOut: 12,
  stumping: 12,
} as const;

export type Mvp = { bat: number; ball: number; field: number; total: number };

export function mvp(p: PlayerStats): Mvp {
  const P = MVP_POINTS;
  const bat =
    p.runs * P.run +
    p.fours * P.four +
    p.sixes * P.six +
    p.thirties * P.thirty +
    p.fifties * P.fifty;
  const ball = p.wickets * P.wicket + p.maidens * P.maiden + p.threeFors * P.threeFor;
  const field = p.catches * P.catch + p.runOuts * P.runOut + p.stumpings * P.stumping;
  return { bat, ball, field, total: bat + ball + field };
}

/** Ranked by one kind of points (most first, then the id for a steady order); zeros left out. */
export function topMvp(
  stats: Map<string, PlayerStats>,
  kind: keyof Mvp = "total",
  n = 5,
): (PlayerStats & { mvp: Mvp })[] {
  return [...stats.values()]
    .map((p) => ({ ...p, mvp: mvp(p) }))
    .filter((p) => p.mvp[kind] > 0)
    .sort(
      (x, y) => y.mvp[kind] - x.mvp[kind] || y.mvp.total - x.mvp.total || x.id.localeCompare(y.id),
    )
    .slice(0, n);
}

/**
 * Player of the match: the most points in it. Level on points, a player on the winning side
 * comes first, then more wickets. Null when nobody is on a card (Simple scoring).
 */
export function playerOfMatch(c: CricketScore | null, winnerIds: string[] = []): string | null {
  if (!c) return null;
  const won = new Set(winnerIds);
  const best = [...playerStats([c]).values()]
    .map((p) => ({ p, m: mvp(p) }))
    .filter((x) => x.m.total > 0)
    .sort(
      (x, y) =>
        y.m.total - x.m.total ||
        Number(won.has(y.p.id)) - Number(won.has(x.p.id)) ||
        y.p.wickets - x.p.wickets ||
        y.p.runs - x.p.runs ||
        x.p.id.localeCompare(y.p.id),
    )[0];
  return best?.p.id ?? null;
}

// ───────────── records (25 Dec) ─────────────

export type Knock = { id: string; runs: number; balls: number; out: boolean; match: number };
export type Spell = { id: string; wickets: number; runs: number; balls: number; match: number };

/** The highest single innings: most runs, not out first, then fewest balls. `match` indexes the input. */
export function topKnocks(matches: (CricketScore | null)[], n = 5): Knock[] {
  const all: Knock[] = [];
  matches.forEach((c, match) => {
    for (const inn of c?.innings ?? [])
      for (const b of inn.batters)
        if (b.balls > 0 || b.runs > 0)
          all.push({ id: b.id, runs: b.runs, balls: b.balls, out: !!b.out, match });
  });
  return all
    .sort((x, y) => y.runs - x.runs || Number(x.out) - Number(y.out) || x.balls - y.balls)
    .slice(0, n);
}

/** The best single spells: most wickets, then fewest runs, then fewest balls. */
export function topSpells(matches: (CricketScore | null)[], n = 5): Spell[] {
  const all: Spell[] = [];
  matches.forEach((c, match) => {
    for (const inn of c?.innings ?? [])
      for (const w of inn.bowlers)
        if (w.balls > 0)
          all.push({ id: w.id, wickets: w.wickets, runs: w.runs, balls: w.balls, match });
  });
  return all
    .filter((x) => x.wickets > 0)
    .sort((x, y) => y.wickets - x.wickets || x.runs - y.runs || x.balls - y.balls)
    .slice(0, n);
}

/** Best strike rates, from players who faced at least `min` balls. */
export function topStrikeRates(stats: Map<string, PlayerStats>, min = 10, n = 5): PlayerStats[] {
  const sr = (p: PlayerStats) => p.runs / p.ballsFaced;
  return [...stats.values()]
    .filter((p) => p.ballsFaced >= min)
    .sort((x, y) => sr(y) - sr(x) || y.runs - x.runs || x.id.localeCompare(y.id))
    .slice(0, n);
}

/** Best economy, from bowlers who bowled at least `min` balls. */
export function topEconomy(stats: Map<string, PlayerStats>, min = 12, n = 5): PlayerStats[] {
  const eco = (p: PlayerStats) => p.runsConceded / p.ballsBowled;
  return [...stats.values()]
    .filter((p) => p.ballsBowled >= min)
    .sort((x, y) => eco(x) - eco(y) || y.wickets - x.wickets || x.id.localeCompare(y.id))
    .slice(0, n);
}

/** Most of one count (sixes, fours, catches…); zeros left out. */
export function topBy(
  stats: Map<string, PlayerStats>,
  count: (p: PlayerStats) => number,
  n = 5,
): PlayerStats[] {
  return [...stats.values()]
    .filter((p) => count(p) > 0)
    .sort((x, y) => count(y) - count(x) || x.id.localeCompare(y.id))
    .slice(0, n);
}

/** Batting average: runs per dismissal, "–" until they're out once. */
export const average = (runs: number, outs: number) => (outs ? (runs / outs).toFixed(1) : "–");

// ───────────── team stats (25 Dec) ─────────────

export type TeamStats = {
  matches: number;
  runs: number;
  balls: number;
  wickets: number;
  conceded: number;
  ballsBowled: number;
  taken: number;
  highest: number | null;
  lowest: number | null;
  sixes: number;
  fours: number;
};

/**
 * Each team's batting and bowling over its matches' main innings (super overs left out).
 * `sides` gives, for each match, the team key of side A and of side B.
 */
export function teamStats(
  matches: { score: CricketScore | null; a: string | null; b: string | null }[],
): Map<string, TeamStats> {
  const out = new Map<string, TeamStats>();
  const get = (k: string) => {
    let t = out.get(k);
    if (!t)
      out.set(
        k,
        (t = {
          matches: 0,
          runs: 0,
          balls: 0,
          wickets: 0,
          conceded: 0,
          ballsBowled: 0,
          taken: 0,
          highest: null,
          lowest: null,
          sixes: 0,
          fours: 0,
        }),
      );
    return t;
  };
  for (const m of matches) {
    if (!m.score || !m.a || !m.b) continue;
    const main = m.score.innings.slice(0, 2);
    if (!main.length) continue;
    const key = (side: "A" | "B") => (side === "A" ? m.a! : m.b!);
    for (const k of [m.a, m.b]) get(k).matches++;
    for (const inn of main) {
      const bat = get(key(inn.batting));
      const bowl = get(key(inn.batting === "A" ? "B" : "A"));
      bat.runs += inn.runs;
      bat.balls += inn.balls;
      bat.wickets += inn.wickets;
      bat.fours += inn.batters.reduce((n, b) => n + b.fours, 0);
      bat.sixes += inn.batters.reduce((n, b) => n + b.sixes, 0);
      bowl.conceded += inn.runs;
      bowl.ballsBowled += inn.balls;
      bowl.taken += inn.wickets;
      if (inn.closed) {
        bat.highest = Math.max(bat.highest ?? 0, inn.runs);
        bat.lowest = bat.lowest === null ? inn.runs : Math.min(bat.lowest, inn.runs);
      }
    }
  }
  return out;
}
