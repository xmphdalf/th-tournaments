import { db } from "@/lib/db";
import { cricketScore } from "@/lib/cricket/view";
import {
  average,
  bestBowling,
  bestKnock,
  economy,
  mvp,
  oversBowled,
  playerOfMatch,
  playerStats,
  strikeRate,
  topMvp,
  type Mvp,
  type PlayerStats,
} from "@/lib/cricket/stats";
import { withHere, type ScorePlayer } from "@/lib/cricket/score";
import { decided, oversText } from "@/lib/scoring/cricket";
import { formatDate } from "@/lib/format";
import { canSeeTournament, visibilitySelect } from "@/lib/visibility";

/** One match on a player's stats page: what they did in it. */
export type PlayerMatch = {
  id: string;
  /** "v Tigers". */
  against: string;
  when: string;
  /** "24 (12)", "24* (12)", or "" when they didn't bat. */
  bat: string;
  /** "2-0-14-1" overs, maidens, runs, wickets, or "". */
  bowl: string;
  /** "1 catch", "1 run out". */
  field: string;
  /** "Won", "Lost", "Live". */
  result: string;
  pom: boolean;
  points: number;
  /** Scored in Simple: team totals only, nobody's runs or wickets. */
  simple: boolean;
};

/** One tournament's cricket for the player. */
export type PlayerTournament = {
  gameId: string;
  name: string;
  team: string;
  stats: PlayerStats;
  mvp: Mvp;
  /** Their place in the tournament's MVP ranking, null without points. */
  rank: number | null;
  pom: number;
  matches: PlayerMatch[];
};

export type CricketPlayerPage = {
  id: string;
  name: string;
  /** The person looking is this player: their career totals and rating show. */
  own: boolean;
  tournaments: PlayerTournament[];
  /** Over every tournament shown. */
  total: PlayerStats | null;
  /** Their own page only: the imported history with the app's matches added. */
  career: (ScorePlayer & { here: number }) | null;
};

/** Words for the numbers on the page (and its tests). */
export function statLines(p: PlayerStats) {
  const outs = p.innings - p.notOuts;
  return {
    batting: [
      { l: "Matches", v: String(p.matches) },
      { l: "Innings", v: String(p.innings) },
      { l: "Runs", v: String(p.runs) },
      { l: "Balls", v: String(p.ballsFaced) },
      { l: "Average", v: average(p.runs, outs) },
      { l: "Strike rate", v: strikeRate(p.runs, p.ballsFaced) },
      { l: "Highest", v: bestKnock(p) },
      { l: "30s / 50s", v: `${p.thirties - p.fifties} / ${p.fifties}` },
      { l: "Fours", v: String(p.fours) },
      { l: "Sixes", v: String(p.sixes) },
    ],
    bowling: [
      { l: "Overs", v: oversBowled(p) },
      { l: "Maidens", v: String(p.maidens) },
      { l: "Runs", v: String(p.runsConceded) },
      { l: "Wickets", v: String(p.wickets) },
      { l: "Economy", v: economy(p.runsConceded, p.ballsBowled) },
      { l: "Average", v: p.wickets ? (p.runsConceded / p.wickets).toFixed(1) : "–" },
      { l: "Best", v: bestBowling(p) },
    ],
    fielding: [
      { l: "Catches", v: String(p.catches) },
      { l: "Run outs", v: String(p.runOuts) },
      { l: "Stumpings", v: String(p.stumpings) },
    ],
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function sum(list: PlayerStats[], id: string): PlayerStats | null {
  if (!list.length) return null;
  const t: PlayerStats = { ...list[0]!, id };
  for (const p of list.slice(1)) {
    for (const k of [
      "matches",
      "innings",
      "runs",
      "ballsFaced",
      "notOuts",
      "fours",
      "sixes",
      "wickets",
      "ballsBowled",
      "runsConceded",
      "catches",
      "runOuts",
      "stumpings",
      "maidens",
      "thirties",
      "fifties",
      "ducks",
      "threeFors",
    ] as const)
      t[k] += p[k];
    if (p.highest !== null && (t.highest === null || p.highest > t.highest)) {
      t.highest = p.highest;
      t.highestNotOut = p.highestNotOut;
    }
    if (
      p.best &&
      (!t.best ||
        p.best.wickets > t.best.wickets ||
        (p.best.wickets === t.best.wickets && p.best.runs < t.best.runs))
    )
      t.best = p.best;
  }
  return t;
}

/**
 * A player's cricket stats page (25 Dec): every tournament the viewer can see that they played
 * cricket in, newest first, with match-by-match lines, MVP points and player of the match. Their
 * imported history (rating and career) shows only to themselves, as on their score card.
 */
export async function getCricketPlayerPage(
  personId: string,
  viewer: { isAdmin: boolean; personId: string | null },
  now = new Date(),
): Promise<CricketPlayerPage | null> {
  const person = await db.person.findUnique({
    where: { id: personId },
    select: { id: true, name: true },
  });
  if (!person) return null;
  const member = { select: { personId: true, person: { select: { name: true } } } } as const;
  const games = await db.game.findMany({
    where: {
      sport: "CRICKET",
      status: { not: "COMING_SOON" },
      entries: { some: { members: { some: { personId } } } },
    },
    select: {
      id: true,
      tournament: { select: { name: true, ...visibilitySelect } },
      entries: { select: { id: true, name: true, members: member } },
      matches: {
        where: { status: { in: ["LIVE", "DONE"] } },
        orderBy: [{ finishedAt: "asc" }, { scheduledAt: "asc" }],
        select: {
          id: true,
          status: true,
          score: true,
          scheduledAt: true,
          finishedAt: true,
          entryAId: true,
          entryBId: true,
          winnerEntryId: true,
        },
      },
    },
  });
  const own = viewer.personId === personId;
  const tournaments: PlayerTournament[] = [];
  for (const g of games) {
    if (!canSeeTournament(viewer, g.tournament, now)) continue;
    const mine = g.entries.find((e) => e.members.some((m) => m.personId === personId));
    if (!mine) continue;
    const teamName = (id: string | null) => g.entries.find((e) => e.id === id)?.name ?? "";
    const theirs = g.matches.filter((m) => m.entryAId === mine.id || m.entryBId === mine.id);
    const all = playerStats(g.matches.map((m) => cricketScore(m.score)));
    const ranking = topMvp(all, "total", all.size);
    const rankAt = ranking.findIndex((p) => p.id === personId);
    let pom = 0;
    const matches: PlayerMatch[] = theirs.map((m) => {
      const c = cricketScore(m.score);
      const p = playerStats([c]).get(personId) ?? null;
      const side = m.entryAId === mine.id ? "A" : "B";
      const winnerSide = c && m.status === "DONE" ? decided(c) : null;
      const winners =
        winnerSide === null
          ? []
          : (g.entries
              .find((e) => e.id === (winnerSide === "A" ? m.entryAId : m.entryBId))
              ?.members.map((x) => x.personId ?? "") ?? []);
      const isPom = m.status === "DONE" && playerOfMatch(c, winners) === personId;
      if (isPom) pom++;
      const bowl = c?.innings.flatMap((i) => i.bowlers).filter((w) => w.id === personId) ?? [];
      const balls = bowl.reduce((n, w) => n + w.balls, 0);
      return {
        id: m.id,
        against: `v ${teamName(side === "A" ? m.entryBId : m.entryAId)}`,
        when: m.finishedAt || m.scheduledAt ? formatDate((m.finishedAt ?? m.scheduledAt)!) : "",
        bat:
          p && p.innings ? `${p.runs}${p.notOuts === p.innings ? "*" : ""} (${p.ballsFaced})` : "",
        bowl: balls
          ? `${oversText(balls)}-${bowl.reduce((n, w) => n + w.maidens, 0)}-${bowl.reduce((n, w) => n + w.runs, 0)}-${bowl.reduce((n, w) => n + w.wickets, 0)}`
          : "",
        field: p
          ? [
              p.catches && plural(p.catches, "catch", "catches"),
              p.runOuts && plural(p.runOuts, "run out"),
              p.stumpings && plural(p.stumpings, "stumping"),
            ]
              .filter(Boolean)
              .join(" · ")
          : "",
        result:
          m.status === "LIVE"
            ? "Live"
            : m.winnerEntryId === mine.id
              ? "Won"
              : m.winnerEntryId
                ? "Lost"
                : "",
        pom: isPom,
        points: p ? mvp(p).total : 0,
        simple: !!c && c.innings.every((i) => i.batters.length === 0 && i.bowlers.length === 0),
      };
    });
    const line = all.get(personId) ?? {
      id: personId,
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
    };
    // Matches are the team's matches played, also those scored in Simple (no card for anyone).
    const counted = { ...line, matches: Math.max(line.matches, theirs.length) };
    tournaments.push({
      gameId: g.id,
      name: g.tournament.name,
      team: mine.name ?? "",
      stats: counted,
      mvp: mvp(line),
      rank: rankAt >= 0 ? rankAt + 1 : null,
      pom,
      matches,
    });
  }
  tournaments.sort(
    (x, y) =>
      (games.find((g) => g.id === y.gameId)?.tournament.startsOn.getTime() ?? 0) -
      (games.find((g) => g.id === x.gameId)?.tournament.startsOn.getTime() ?? 0),
  );
  const total = sum(
    tournaments.map((t) => t.stats),
    personId,
  );

  let career: CricketPlayerPage["career"] = null;
  if (own) {
    const history = await db.cricketPlayer.findUnique({
      where: { personId },
      select: {
        rating: true,
        matches: true,
        seasons: true,
        runs: true,
        ballsFaced: true,
        highest: true,
        highestNotOut: true,
        sixes: true,
        wickets: true,
        ballsBowled: true,
        runsConceded: true,
        catches: true,
      },
    });
    if (history)
      career = {
        ...(total?.matches ? withHere(history, total) : history),
        here: total?.matches ?? 0,
      };
  }
  return {
    id: person.id,
    name: person.name,
    own,
    tournaments,
    total,
    career,
  };
}
