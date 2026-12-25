import { matchRulesOf } from "@/lib/scoring/rules";
import { db } from "@/lib/db";
import { gameName } from "@/lib/games";
import { localDayKey } from "@/lib/format";
import { matchInfoOf, toReducerEvent } from "@/lib/match-events";
import { shortLine, liveLine } from "@/lib/cricket/view";
import { isParkedCricket } from "@/lib/games";
import { canReadMatch, visibilitySelect } from "@/lib/visibility";
import { reduce, type MatchEvent, type MatchInfo, type Sport } from "@/lib/scoring/reduce";
import { firstName as shortName } from "@/components/admin/names";
import { endOfDay, startOfDay } from "@/lib/zone";

/** Data for the scorer screens (stream B). Server only. */

const entrySelect = {
  select: { name: true, members: { select: { person: { select: { id: true, name: true } } } } },
} as const;

type EntryRow = {
  name?: string | null;
  members: { person: { id: string; name: string } }[];
} | null;

const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

/** Members' first names, as the scorer mocks show them: "Dev", "Meera & Aditya". */
function memberNames(entry: EntryRow): string[] {
  return (entry?.members ?? []).map((m) => firstName(m.person.name));
}

/** "Winner of QF 2", "1st in Group A", "2nd in the table" for a side that isn't known yet. */
function sourceName(seed: string | null, feederLabel: string | undefined): string {
  if (feederLabel) return `Winner of ${feederLabel}`;
  const m = seed?.match(/^([A-Z]?)(\d+)$/);
  if (!m) return "To be decided";
  const n = Number(m[2]);
  const place = n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
  return m[1] ? `${place} in Group ${m[1]}` : `${place} in the table`;
}

const matchSelect = {
  id: true,
  label: true,
  stage: true,
  bestOf: true,
  rules: true,
  venue: true,
  scheduledAt: true,
  status: true,
  score: true,
  seedA: true,
  seedB: true,
  scorerId: true,
  scorer: { select: { name: true } },
  finishedAt: true,
  noShowAt: true,
  winnerEntryId: true,
  entryAId: true,
  entryBId: true,
  game: {
    select: {
      sport: true,
      entryType: true,
      status: true,
      defaultScoringMode: true,
      tournament: { select: visibilitySelect },
    },
  },
  entryA: entrySelect,
  entryB: entrySelect,
  feeders: { select: { label: true, nextSide: true, status: true, winnerEntryId: true } },
} as const;

type MatchRow = Awaited<ReturnType<typeof loadMatch>>;

async function loadMatch(matchId: string) {
  return db.match.findUnique({
    where: { id: matchId },
    select: { ...matchSelect, events: { orderBy: { seq: "asc" } } },
  });
}

function sides(m: Omit<NonNullable<MatchRow>, "events">) {
  const feeder = (s: "A" | "B") => m.feeders.find((f) => f.nextSide === s)?.label ?? undefined;
  // A double walkover sends nobody through (§9, 9 Dec).
  const nobody = (s: "A" | "B") => {
    const f = m.feeders.find((x) => x.nextSide === s);
    return f?.status === "WALKOVER" && !f.winnerEntryId ? `No one from ${f.label ?? "it"}` : null;
  };
  const a = memberNames(m.entryA);
  const b = memberNames(m.entryB);
  // A cricket team goes by its own name.
  const named = (e: EntryRow, names: string[]) =>
    e?.name ?? (names.length ? names.join(" & ") : null);
  return {
    nameA: named(m.entryA, a) ?? nobody("A") ?? sourceName(m.seedA, feeder("A")),
    nameB: named(m.entryB, b) ?? nobody("B") ?? sourceName(m.seedB, feeder("B")),
    membersA: a,
    membersB: b,
  };
}

/** "Winners of SF 1 and SF 2" or "Dev vs Isha". */
function who(m: Omit<NonNullable<MatchRow>, "events">): string {
  const { nameA, nameB } = sides(m);
  const fa = m.feeders.find((f) => f.nextSide === "A")?.label;
  const fb = m.feeders.find((f) => f.nextSide === "B")?.label;
  if (!m.entryAId && !m.entryBId && fa && fb) return `Winners of ${fa} and ${fb}`;
  return `${nameA} vs ${nameB}`;
}

/** "semis", "quarterfinals", "groups": what a Waiting match waits for. */
function waitingFor(m: Omit<NonNullable<MatchRow>, "events">): string {
  const labels = m.feeders.map((f) => f.label ?? "");
  if (labels.some((l) => l.startsWith("SF"))) return "semis";
  if (labels.some((l) => l.startsWith("QF"))) return "quarterfinals";
  if (m.seedA || m.seedB) return m.stage === "KNOCKOUT" ? "groups" : "the table";
  return "players";
}

type Score = { games?: { a: number; b: number }[]; current?: { a: number; b: number } | null };

function gamesWon(score: Score | null): [number, number] {
  let a = 0;
  let b = 0;
  for (const g of score?.games ?? []) {
    if (g.a > g.b) a++;
    else if (g.b > g.a) b++;
  }
  return [a, b];
}

export type HomeMatch = {
  id: string;
  game: string;
  /** "QF 4" for knockout matches; group matches show the game only. */
  label: string | null;
  venue: string | null;
  scheduledAt: Date | null;
  who: string;
};

type LiveScore = {
  games: [number, number];
  current: { a: number; b: number } | null;
  /** Cricket: "Lions 54/3 (5.2) · need 23 off 16 balls" in place of rounds. */
  cricket: string | null;
};

export type ScorerHome = {
  live: (HomeMatch & LiveScore)[];
  /** `reported`: a no-show is with the admin, so it waits for their decision (requirements §9.2). */
  upNext: (HomeMatch & { startable: boolean; waitingFor: string | null; reported: boolean })[];
  doneToday: (HomeMatch & {
    winner: string;
    loser: string;
    games: [number, number];
    /** Cricket: "54/3 – 32/1". */
    cricket: string | null;
  })[];
  /**
   * Other scorers' matches today, and ones with no scorer (21 Dec): any scorer may start one
   * (it becomes theirs) or take over a live one. `scorer` is the first name, null for none.
   */
  others: (HomeMatch & { scorer: string | null; startable: boolean; reported: boolean } & (
      ({ live: true } & LiveScore) | { live: false }
    ))[];
};

function liveScore(m: Omit<NonNullable<MatchRow>, "events">): LiveScore {
  const score = m.score as Score | null;
  // Carrom scored by picking the winner has no in-round score (10 Dec).
  const pick = m.game.sport === "CARROM" && Boolean(matchRulesOf("CARROM", m.rules).pickWinner);
  const { nameA, nameB } = sides(m);
  return {
    games: gamesWon(score),
    current: pick ? null : (score?.current ?? null),
    cricket: m.game.sport === "CRICKET" ? liveLine(m.score, nameA, nameB) || "Started" : null,
  };
}

/** The day `key` ("2026-12-21") in the app's time zone as an instant range. */
function localDay(key: string): { gte: Date; lt: Date } {
  return { gte: startOfDay(key), lt: endOfDay(key) };
}

/** My matches: live first, then up next (today's first), then the ones done today. */
export async function getScorerHome(
  viewer: { personId: string; isAdmin: boolean },
  now = new Date(),
): Promise<ScorerHome> {
  const { personId } = viewer;
  const rows = await db.match.findMany({
    where: {
      scorerId: personId,
      // A match they now play in isn't theirs to score (requirements §3); the admin reassigns it.
      NOT: {
        OR: [
          { entryA: { members: { some: { personId } } } },
          { entryB: { members: { some: { personId } } } },
        ],
      },
    },
    select: matchSelect,
    orderBy: [{ scheduledAt: "asc" }, { slot: "asc" }],
  });
  const today = localDayKey(now);
  const base = (m: (typeof rows)[number]): HomeMatch => ({
    id: m.id,
    game: gameName(m.game.sport, m.game.entryType),
    label: m.stage === "KNOCKOUT" ? m.label : null,
    venue: m.venue,
    scheduledAt: m.scheduledAt,
    who: who(m),
  });
  const home: ScorerHome = { live: [], upNext: [], doneToday: [], others: [] };
  for (const m of rows) {
    if (isParkedCricket(m.game)) continue;
    const score = m.score as Score | null;
    if (m.status === "LIVE") {
      home.live.push({ ...base(m), ...liveScore(m) });
    } else if (m.status === "UPCOMING" || m.status === "WAITING") {
      const isToday = !!m.scheduledAt && localDayKey(m.scheduledAt) === today;
      const reported = !!m.noShowAt;
      home.upNext.push({
        ...base(m),
        startable: m.status === "UPCOMING" && isToday && !reported,
        waitingFor: m.status === "WAITING" ? waitingFor(m) : null,
        reported,
      });
    } else if (m.status === "DONE" && m.finishedAt && localDayKey(m.finishedAt) === today) {
      const { nameA, nameB } = sides(m);
      const aWon = m.winnerEntryId === m.entryAId;
      const [ga, gb] = gamesWon(score);
      home.doneToday.push({
        ...base(m),
        winner: aWon ? nameA : nameB,
        loser: aWon ? nameB : nameA,
        games: aWon ? [ga, gb] : [gb, ga],
        cricket: m.game.sport === "CRICKET" ? shortLine(m.score) : null,
      });
    }
  }
  // Today's matches first, then the later ones (already in time order).
  home.upNext.sort((x, y) => Number(y.startable) - Number(x.startable));

  // Everyone else's matches today, live first, in a running tournament (21 Dec).
  const others = await db.match.findMany({
    where: {
      OR: [{ scorerId: null }, { scorerId: { not: personId } }],
      game: { tournament: { endedAt: null } },
      AND: [
        { OR: [{ status: "LIVE" }, { status: "UPCOMING", scheduledAt: localDay(today) }] },
        // Never a match they play in (requirements §3).
        {
          NOT: {
            OR: [
              { entryA: { members: { some: { personId } } } },
              { entryB: { members: { some: { personId } } } },
            ],
          },
        },
      ],
    },
    select: matchSelect,
    orderBy: [{ scheduledAt: "asc" }, { slot: "asc" }],
  });
  for (const m of others) {
    // Started before a private tournament is shown (a rehearsal): only its own scorer has it.
    if (!canReadMatch(viewer, m, now)) continue;
    const scorer = m.scorer ? firstName(m.scorer.name) : null;
    const reported = !!m.noShowAt;
    home.others.push(
      m.status === "LIVE"
        ? { ...base(m), scorer, startable: false, reported, live: true, ...liveScore(m) }
        : { ...base(m), scorer, startable: !reported, reported, live: false },
    );
  }
  home.others.sort((x, y) => Number(y.live) - Number(x.live));
  return home;
}

/** A match event as sent to the pad (dates as ISO strings). */
export type PadEvent = Omit<MatchEvent, "at"> & { at: string };

export type ScorerMatch = {
  id: string;
  sport: Sport;
  info: MatchInfo;
  game: string;
  label: string | null;
  venue: string | null;
  scheduledAt: Date | null;
  defaultMode: "SIMPLE" | "DETAILED";
  nameA: string;
  nameB: string;
  membersA: string[];
  membersB: string[];
  /** Cricket: each squad with short names, for picking batters, bowlers and fielders. */
  squadA: { id: string; name: string }[];
  squadB: { id: string; name: string }[];
  events: PadEvent[];
  status: string;
  noShowOpen: boolean;
  scorerId: string | null;
  /** First name of the match's scorer, null for none. */
  scorerName: string | null;
  playerIds: string[];
} & LiveScore;

export async function getScorerMatch(
  matchId: string,
  viewer: { personId: string | null; isAdmin: boolean },
): Promise<ScorerMatch | null> {
  const m = await loadMatch(matchId);
  if (!m || isParkedCricket(m.game) || !canReadMatch(viewer, m)) return null;
  const info: MatchInfo = matchInfoOf({
    ...m,
    entryA: m.entryA && { members: m.entryA.members.map((x) => ({ personId: x.person.id })) },
    entryB: m.entryB && { members: m.entryB.members.map((x) => ({ personId: x.person.id })) },
  });
  const squad = (e: EntryRow) =>
    (e?.members ?? []).map((x) => ({ id: x.person.id, name: shortName(x.person.name) }));
  const events = m.events.map(toReducerEvent);
  const projection = reduce(info, events);
  const s = sides(m);
  return {
    id: m.id,
    sport: info.sport,
    info,
    game: gameName(m.game.sport, m.game.entryType),
    label: m.label,
    venue: m.venue,
    scheduledAt: m.scheduledAt,
    defaultMode: m.game.defaultScoringMode,
    ...s,
    squadA: squad(m.entryA),
    squadB: squad(m.entryB),
    events: events.map((e) => ({ ...e, at: e.at.toISOString() })),
    status: projection.status,
    noShowOpen: !!projection.noShowAt,
    scorerId: m.scorerId,
    scorerName: m.scorer ? firstName(m.scorer.name) : null,
    ...liveScore(m),
    playerIds: [...(m.entryA?.members ?? []), ...(m.entryB?.members ?? [])].map((x) => x.person.id),
  };
}
