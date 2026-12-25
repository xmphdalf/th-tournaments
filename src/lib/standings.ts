/**
 * Group / round-robin standings (requirements §6). Pure: no DB, no React.
 *
 * Win = 2 points, loss = 0. On equal points, fewer matches lost by not turning up comes first.
 * Then ties are broken as table tennis does it (ITTF countback),
 * decided 9 Dec (§13). Among the tied rows only: points from their matches with each other,
 * then their games +/−, then their point difference; whenever that splits the tie, each smaller
 * tie starts again with only its own rows. Still level: games +/− and then point difference over
 * all group matches. Still level: undecided, and a play-off settles it: an added match between
 * the two that only the countback reads, so it can't move anyone else. The countback compares
 * games and points as ratios (won ÷ lost), as the ITTF does; the table shows differences.
 * Walkovers count as a win (2 points) with the games recorded as won without playing, but add
 * no round points, so they never touch the point difference.
 * A replacement entry (Entry.replacesId) shares one row with the entry it replaced.
 * Withdrawing from the event: under half of its matches played → every result involving it is
 * removed; otherwise played results stay and its unplayed matches become walkovers to opponents.
 *
 * Cricket (25 Dec) ranks level teams by net run rate, as cricket leagues do: runs scored per over
 * less runs conceded per over, a side bowled out counting its full overs, super overs and
 * walkovers left out. Then head to head, then a play-off.
 */

import { gamesToWin, type GameScore } from "@/lib/scoring/types";
import { BALLS_PER_OVER, cricketOf, nrrParts } from "@/lib/scoring/cricket";

export const WIN_POINTS = 2;

export type StandingsEntry = {
  id: string;
  group: string | null;
  withdrawnAt: Date | null;
  replacesId: string | null;
};

export type StandingsMatch = {
  stage: "GROUP" | "KNOCKOUT";
  status: "WAITING" | "UPCOMING" | "LIVE" | "DONE" | "WALKOVER";
  bestOf: number;
  entryAId: string | null;
  entryBId: string | null;
  winnerEntryId: string | null;
  /** Match.score JSON: `{ mode, games: [{ a, b }], current: { a, b } }`. Only `games` is read. */
  score: unknown;
  /** False for a friendly added by hand: it never touches the table (§13). */
  counts?: boolean;
  /**
   * Added by hand. With counts, it's a play-off: it settles the order between its two only
   * (the countback reads it), and adds no points, games or matches played (§6, 9 Dec).
   */
  added?: boolean;
};

/**
 * The rule that put a row ahead of its neighbour on equal points. HEAD_TO_HEAD covers every
 * step of the results between the tied rows only (points, then games, then point difference);
 * GAMES and POINTS are across all their group matches; UNDECIDED means level on everything,
 * to be settled by a play-off (an added match that counts, §13).
 */
export type TieBreak =
  "TURNED_UP" | "NET_RUN_RATE" | "HEAD_TO_HEAD" | "GAMES" | "POINTS" | "UNDECIDED";

const TIE_ORDER: TieBreak[] = [
  "TURNED_UP",
  "NET_RUN_RATE",
  "HEAD_TO_HEAD",
  "GAMES",
  "POINTS",
  "UNDECIDED",
];

export type StandingsRow = {
  rank: number;
  /** The entry currently in this row (the latest replacement). */
  entryId: string;
  /** Every entry merged into this row, oldest first. */
  entryIds: string[];
  group: string | null;
  played: number;
  won: number;
  lost: number;
  gamesWon: number;
  gamesLost: number;
  /** gamesWon − gamesLost, the "Games +/−" column. */
  gamesDiff: number;
  /** Point difference over played games; walkovers add nothing. */
  pointDiff: number;
  points: number;
  /** A tie-break decided this row's place against a neighbour on equal points (tie note). */
  tieBreak: TieBreak | null;
  /** The rule that put this row above the next one, when they're level on points. */
  tieWithNext: TieBreak | null;
  /** Has a match in progress (the "Live" tag). Live matches are not counted yet. */
  live: boolean;
  withdrawn: boolean;
  /** Cricket: net run rate, null before a played match counts. */
  nrr: number | null;
};

type Row = Omit<StandingsRow, "rank" | "tieBreak" | "tieWithNext" | "live" | "nrr"> & {
  index: number;
  total: number; // group matches involving this row, any status
  inProgress: boolean;
  removed: boolean;
  /** Matches lost by not turning up (walkovers, both-out): first tie-break (9 Dec). */
  missed: number;
  /** Cricket: runs and legal balls for and against, for the net run rate. */
  runsFor: number;
  ballsFor: number;
  runsAgainst: number;
  ballsAgainst: number;
};

type Result = {
  a: number; // row index
  b: number;
  winner: number;
  walkover: boolean;
  bestOf: number;
  games: GameScore[];
  /** A play-off: read by the countback only, never added to the table's columns. */
  playoff: boolean;
  /** The loser didn't turn up. */
  missed: boolean;
  /** Cricket: each side's runs and the balls they count for. */
  cricket: { a: { runs: number; balls: number }; b: { runs: number; balls: number } } | null;
};

function finishedGames(score: unknown): GameScore[] {
  const games = (score as { games?: unknown } | null)?.games;
  if (!Array.isArray(games)) return [];
  return games.filter(
    (g): g is GameScore =>
      typeof g?.a === "number" && typeof g?.b === "number" && Number.isFinite(g.a + g.b),
  );
}

export function computeStandings(
  entries: StandingsEntry[],
  matches: StandingsMatch[],
  /** Cricket: rank level teams by net run rate. Read from the scores when not given. */
  opts: { cricket?: boolean } = {},
): StandingsRow[] {
  const cricket =
    opts.cricket ?? matches.some((m) => !!(m.score as { cricket?: unknown } | null)?.cricket);
  // One row per replacement chain, keyed by every entry id in it.
  const byId = new Map(entries.map((e) => [e.id, e]));
  const replaced = new Set(entries.map((e) => e.replacesId).filter((id) => id !== null));
  const rows: Row[] = [];
  const rowOf = new Map<string, number>();
  for (const tail of entries.filter((e) => !replaced.has(e.id))) {
    const chain: StandingsEntry[] = [];
    for (let e: StandingsEntry | undefined = tail; e && !chain.includes(e);) {
      chain.unshift(e);
      e = e.replacesId ? byId.get(e.replacesId) : undefined;
    }
    const index = rows.length;
    for (const e of chain) rowOf.set(e.id, index);
    rows.push({
      index,
      entryId: tail.id,
      entryIds: chain.map((e) => e.id),
      group: tail.group ?? chain.find((e) => e.group)?.group ?? null,
      played: 0,
      won: 0,
      lost: 0,
      gamesWon: 0,
      gamesLost: 0,
      gamesDiff: 0,
      pointDiff: 0,
      points: 0,
      total: 0,
      inProgress: false,
      withdrawn: tail.withdrawnAt !== null,
      removed: false,
      missed: 0,
      runsFor: 0,
      ballsFor: 0,
      runsAgainst: 0,
      ballsAgainst: 0,
    });
  }

  // Only group-stage matches between two different rows count.
  const group = matches.flatMap((m) => {
    const a = m.entryAId ? rowOf.get(m.entryAId) : undefined;
    const b = m.entryBId ? rowOf.get(m.entryBId) : undefined;
    if (m.stage !== "GROUP" || m.counts === false || a === undefined || b === undefined || a === b)
      return [];
    return [{ m, a, b }];
  });
  for (const { m, a, b } of group) {
    if (m.added) continue; // play-offs aren't part of the schedule
    rows[a]!.total++;
    rows[b]!.total++;
    if (m.status === "LIVE") rows[a]!.inProgress = rows[b]!.inProgress = true;
  }

  // Withdrawn rows: under half played → drop all their results.
  for (const row of rows.filter((r) => r.withdrawn)) {
    const played = group.filter(
      ({ m, a, b }) => !m.added && m.status === "DONE" && (a === row.index || b === row.index),
    ).length;
    row.removed = played * 2 < row.total;
  }

  const results: Result[] = [];
  for (const { m, a, b } of group) {
    const ra = rows[a]!;
    const rb = rows[b]!;
    if (ra.removed || rb.removed) continue;
    // A double walkover: neither turned up, so both lose, with the games recorded as lost
    // without playing and no points (§9, 9 Dec). Nobody gains by not turning up.
    if (m.status === "WALKOVER" && !m.winnerEntryId) {
      if (m.added) continue;
      const n = gamesToWin({ bestOf: m.bestOf });
      for (const r of [ra, rb]) {
        r.played++;
        r.lost++;
        r.gamesLost += n;
        r.missed++;
      }
      continue;
    }
    const finished = m.status === "DONE" || m.status === "WALKOVER";
    let winner: number | undefined;
    // A match a player couldn't finish counts like a walkover: a win, games recorded as won
    // without playing, no point difference (#15; requirements §9 walkover rule).
    let walkover = m.status === "WALKOVER" || !!(m.score as { retired?: unknown } | null)?.retired;
    // Didn't turn up: a walkover (not a match they started and couldn't finish).
    let missed = m.status === "WALKOVER";
    if (finished) {
      winner = [a, b].find((i) => rows[i]!.entryIds.includes(m.winnerEntryId ?? ""));
    } else if (ra.withdrawn !== rb.withdrawn) {
      // The rest of a withdrawn row's matches go to its opponents.
      winner = ra.withdrawn ? b : a;
      walkover = true;
      missed = true;
    }
    if (winner === undefined) continue;
    const c = walkover ? null : cricketOf((m.score as { cricket?: unknown } | null)?.cricket);
    const parts = c ? nrrParts(c) : null;
    results.push({
      a,
      b,
      winner,
      walkover,
      bestOf: m.bestOf,
      games: walkover ? [] : finishedGames(m.score),
      playoff: !!m.added,
      missed,
      cricket: parts?.A && parts.B ? { a: parts.A, b: parts.B } : null,
    });
  }

  for (const r of results) {
    if (r.playoff) continue;
    const loser = r.winner === r.a ? r.b : r.a;
    const w = rows[r.winner]!;
    const l = rows[loser]!;
    w.played++;
    l.played++;
    w.won++;
    l.lost++;
    w.points += WIN_POINTS;
    if (r.missed) l.missed++;
    if (r.cricket) {
      const [ra, rb] = [rows[r.a]!, rows[r.b]!];
      ra.runsFor += r.cricket.a.runs;
      ra.ballsFor += r.cricket.a.balls;
      ra.runsAgainst += r.cricket.b.runs;
      ra.ballsAgainst += r.cricket.b.balls;
      rb.runsFor += r.cricket.b.runs;
      rb.ballsFor += r.cricket.b.balls;
      rb.runsAgainst += r.cricket.a.runs;
      rb.ballsAgainst += r.cricket.a.balls;
    }
    if (r.walkover) {
      const n = gamesToWin({ bestOf: r.bestOf });
      w.gamesWon += n;
      l.gamesLost += n;
      continue;
    }
    for (const g of r.games) {
      const [mine, theirs] = r.winner === r.a ? [g.a, g.b] : [g.b, g.a];
      if (mine > theirs) {
        w.gamesWon++;
        l.gamesLost++;
      } else if (theirs > mine) {
        l.gamesWon++;
        w.gamesLost++;
      }
      w.pointDiff += mine - theirs;
      l.pointDiff += theirs - mine;
    }
  }
  for (const row of rows) row.gamesDiff = row.gamesWon - row.gamesLost;

  // Order: group, then points; ties by head-to-head, games +/−, point difference.
  const ordered: Row[] = [];
  const groups = [...new Set(rows.map((r) => r.group))].sort((x, y) =>
    x === y ? 0 : x === null ? -1 : y === null ? 1 : x.localeCompare(y),
  );
  const tieBreaks = new Map<number, TieBreak>();
  const withNext = new Map<number, TieBreak>();
  for (const g of groups) {
    const inGroup = rows.filter((r) => r.group === g);
    const live = inGroup.filter((r) => !r.removed);
    const removed = inGroup.filter((r) => r.removed);
    const sorted: Row[] = [];
    const points = [...new Set(live.map((r) => r.points))].sort((x, y) => y - x);
    for (const p of points) {
      const tied = live.filter((r) => r.points === p);
      const { order, edges } = breakTie(tied, results, cricket ? CRICKET_CRITERIA : CRITERIA);
      // Each row keeps the deepest rule that placed it against a neighbour (for the tie note).
      edges.forEach((lv, k) => {
        withNext.set(order[k]!.index, lv);
        for (const idx of [order[k]!.index, order[k + 1]!.index]) {
          const prev = tieBreaks.get(idx);
          if (!prev || TIE_ORDER.indexOf(lv) > TIE_ORDER.indexOf(prev)) tieBreaks.set(idx, lv);
        }
      });
      sorted.push(...order);
    }
    ordered.push(...sorted, ...removed);
  }

  // Rank restarts in each group.
  const rankIn = new Map<string | null, number>();
  return ordered.map((row) => {
    const rank = (rankIn.get(row.group) ?? 0) + 1;
    rankIn.set(row.group, rank);
    return {
      rank,
      entryId: row.entryId,
      entryIds: row.entryIds,
      group: row.group,
      played: row.played,
      won: row.won,
      lost: row.lost,
      gamesWon: row.gamesWon,
      gamesLost: row.gamesLost,
      gamesDiff: row.gamesDiff,
      pointDiff: row.pointDiff,
      points: row.points,
      tieBreak: tieBreaks.get(row.index) ?? null,
      tieWithNext: withNext.get(row.index) ?? null,
      live: row.inProgress,
      withdrawn: row.withdrawn,
      nrr: cricket ? netRunRate(row) : null,
    };
  });
}

/** Runs per over scored less runs per over conceded; null until a counted match is played. */
function netRunRate(r: Pick<Row, "runsFor" | "ballsFor" | "runsAgainst" | "ballsAgainst">) {
  if (!r.ballsFor || !r.ballsAgainst) return null;
  return (
    (r.runsFor / r.ballsFor) * BALLS_PER_OVER - (r.runsAgainst / r.ballsAgainst) * BALLS_PER_OVER
  );
}

/** "+1.250", "−0.333": net run rate as cricket tables show it. */
export function nrrText(nrr: number | null): string {
  if (nrr === null) return "–";
  const v = Math.abs(nrr) < 0.0005 ? 0 : nrr;
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(3)}`;
}

type Mini = { points: number; gw: number; gl: number; pw: number; pl: number };

/** The results between the rows of `set` only: the mini-table the countback reads. */
function miniTable(set: Row[], results: Result[]): Map<number, Mini> {
  const mini = new Map(set.map((r) => [r.index, { points: 0, gw: 0, gl: 0, pw: 0, pl: 0 }]));
  for (const r of results) {
    const a = mini.get(r.a);
    const b = mini.get(r.b);
    if (!a || !b) continue;
    const [w, l] = r.winner === r.a ? [a, b] : [b, a];
    w.points += WIN_POINTS;
    if (r.walkover) {
      // Games won without playing; no points either way.
      const n = gamesToWin({ bestOf: r.bestOf });
      w.gw += n;
      l.gl += n;
      continue;
    }
    for (const g of r.games) {
      const [mine, theirs] = r.winner === r.a ? [g.a, g.b] : [g.b, g.a];
      if (mine > theirs) {
        w.gw++;
        l.gl++;
      } else if (theirs > mine) {
        l.gw++;
        w.gl++;
      }
      w.pw += mine;
      w.pl += theirs;
      l.pw += theirs;
      l.pl += mine;
    }
  }
  return mini;
}

/** Won ÷ (won + lost): orders exactly like the won ÷ lost ratio, without dividing by 0. */
const share = (won: number, lost: number) => (won + lost === 0 ? 0.5 : won / (won + lost));

type Criterion = { by: TieBreak; value: (r: Row, mini: Map<number, Mini>) => number };

const CRITERIA: Criterion[] = [
  // Turning up comes first: a played loss ranks above one by not turning up (as the ITTF's
  // 1 point for a played loss, 0 for an unplayed one). Fewer missed is better.
  { by: "TURNED_UP", value: (r) => -r.missed },
  // Between the tied rows only (ITTF countback): points, games ratio, points ratio.
  { by: "HEAD_TO_HEAD", value: (r, m) => m.get(r.index)!.points },
  { by: "HEAD_TO_HEAD", value: (r, m) => share(m.get(r.index)!.gw, m.get(r.index)!.gl) },
  { by: "HEAD_TO_HEAD", value: (r, m) => share(m.get(r.index)!.pw, m.get(r.index)!.pl) },
  // Then over all their group matches, as the table shows them.
  { by: "GAMES", value: (r) => r.gamesDiff },
  { by: "POINTS", value: (r) => r.pointDiff },
];

/** Cricket: turning up, then net run rate over all matches, then the results between them. */
const CRICKET_CRITERIA: Criterion[] = [
  CRITERIA[0]!,
  // Rounded as tables show it, so two rows that read the same are level.
  { by: "NET_RUN_RATE", value: (r) => Math.round((netRunRate(r) ?? 0) * 1000) },
  CRITERIA[1]!,
];

/**
 * Orders rows level on points. `edges[k]` is the rule that separated order[k] from order[k+1].
 * Exported for tests.
 */
export function breakTie(
  tied: Row[],
  results: Result[],
  criteria: Criterion[] = CRITERIA,
): { order: Row[]; edges: TieBreak[] } {
  if (tied.length < 2) return { order: tied, edges: [] };
  const mini = miniTable(tied, results);
  for (const c of criteria) {
    const values = [...new Set(tied.map((r) => c.value(r, mini)))].sort((x, y) => y - x);
    if (values.length < 2) continue;
    // This rule splits the tie: each smaller tie starts again on its own rows.
    const order: Row[] = [];
    const edges: TieBreak[] = [];
    values.forEach((v, n) => {
      const part = tied.filter((r) => c.value(r, mini) === v);
      if (n > 0) edges.push(c.by);
      const inner = breakTie(part, results, criteria);
      order.push(...inner.order);
      edges.push(...inner.edges);
    });
    return { order, edges };
  }
  const order = [...tied].sort((x, y) => x.index - y.index);
  return { order, edges: order.slice(1).map(() => "UNDECIDED" as const) };
}
