/**
 * Group / round-robin standings (requirements §6). Pure: no DB, no React.
 *
 * Win = 2 points, loss = 0. Ties on points are broken in this order:
 * head-to-head, then games won − games lost, then point difference.
 * Walkovers count as a win (2 points) with the games recorded as won without playing, but add
 * no round points, so they never touch the point difference.
 * A replacement entry (Entry.replacesId) shares one row with the entry it replaced.
 * Withdrawing from the event: under half of its matches played → every result involving it is
 * removed; otherwise played results stay and its unplayed matches become walkovers to opponents.
 */

import { gamesToWin, type GameScore } from "@/lib/scoring/types";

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
};

/** The first rule that put a row ahead of its neighbour on equal points. */
export type TieBreak = "HEAD_TO_HEAD" | "GAMES" | "POINTS" | "UNDECIDED";

const TIE_ORDER: TieBreak[] = ["HEAD_TO_HEAD", "GAMES", "POINTS", "UNDECIDED"];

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
  /** Has a match in progress (the "Live" tag). Live matches are not counted yet. */
  live: boolean;
  withdrawn: boolean;
};

type Row = Omit<StandingsRow, "rank" | "tieBreak" | "live"> & {
  index: number;
  total: number; // group matches involving this row, any status
  inProgress: boolean;
  removed: boolean;
};

type Result = {
  a: number; // row index
  b: number;
  winner: number;
  walkover: boolean;
  bestOf: number;
  games: GameScore[];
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
): StandingsRow[] {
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
    rows[a]!.total++;
    rows[b]!.total++;
    if (m.status === "LIVE") rows[a]!.inProgress = rows[b]!.inProgress = true;
  }

  // Withdrawn rows: under half played → drop all their results.
  for (const row of rows.filter((r) => r.withdrawn)) {
    const played = group.filter(
      ({ m, a, b }) => m.status === "DONE" && (a === row.index || b === row.index),
    ).length;
    row.removed = played * 2 < row.total;
  }

  const results: Result[] = [];
  for (const { m, a, b } of group) {
    const ra = rows[a]!;
    const rb = rows[b]!;
    if (ra.removed || rb.removed) continue;
    const finished = m.status === "DONE" || m.status === "WALKOVER";
    let winner: number | undefined;
    // A match a player couldn't finish counts like a walkover: a win, games recorded as won
    // without playing, no point difference (#15; requirements §9 walkover rule).
    let walkover = m.status === "WALKOVER" || !!(m.score as { retired?: unknown } | null)?.retired;
    if (finished) {
      winner = [a, b].find((i) => rows[i]!.entryIds.includes(m.winnerEntryId ?? ""));
    } else if (ra.withdrawn !== rb.withdrawn) {
      // The rest of a withdrawn row's matches go to its opponents.
      winner = ra.withdrawn ? b : a;
      walkover = true;
    }
    if (winner === undefined) continue;
    results.push({
      a,
      b,
      winner,
      walkover,
      bestOf: m.bestOf,
      games: walkover ? [] : finishedGames(m.score),
    });
  }

  for (const r of results) {
    const loser = r.winner === r.a ? r.b : r.a;
    const w = rows[r.winner]!;
    const l = rows[loser]!;
    w.played++;
    l.played++;
    w.won++;
    l.lost++;
    w.points += WIN_POINTS;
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
  for (const g of groups) {
    const inGroup = rows.filter((r) => r.group === g);
    const live = inGroup.filter((r) => !r.removed);
    const removed = inGroup.filter((r) => r.removed);
    const sorted: Row[] = [];
    const points = [...new Set(live.map((r) => r.points))].sort((x, y) => y - x);
    for (const p of points) {
      const tied = live.filter((r) => r.points === p);
      const h2h = new Map(tied.map((r) => [r.index, 0]));
      for (const r of results) {
        if (h2h.has(r.a) && h2h.has(r.b)) h2h.set(r.winner, h2h.get(r.winner)! + WIN_POINTS);
      }
      const level = (x: Row, y: Row): TieBreak =>
        h2h.get(x.index) !== h2h.get(y.index)
          ? "HEAD_TO_HEAD"
          : x.gamesDiff !== y.gamesDiff
            ? "GAMES"
            : x.pointDiff !== y.pointDiff
              ? "POINTS"
              : "UNDECIDED";
      tied.sort(
        (x, y) =>
          h2h.get(y.index)! - h2h.get(x.index)! ||
          y.gamesDiff - x.gamesDiff ||
          y.pointDiff - x.pointDiff ||
          x.index - y.index,
      );
      tied.forEach((row, i) => {
        const next = tied[i + 1];
        if (!next) return;
        const lv = level(row, next);
        for (const idx of [row.index, next.index]) {
          const prev = tieBreaks.get(idx);
          if (!prev || TIE_ORDER.indexOf(lv) > TIE_ORDER.indexOf(prev)) tieBreaks.set(idx, lv);
        }
      });
      sorted.push(...tied);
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
      live: row.inProgress,
      withdrawn: row.withdrawn,
    };
  });
}
