import { isAllowedAddress } from "@/lib/people";
import type { EntryType, MatchStatus, Sport } from "@/generated/prisma/client";
import type { CalendarEvent } from "@/lib/calendar";
import { db } from "@/lib/db";
import {
  agree,
  formatCalendarDate,
  formatDate,
  formatDay,
  formatTime,
  formatWhen,
  initials,
  localDayKey,
  tournamentStatus,
} from "@/lib/format";
import { SPORT_NAME, SPORT_ORDER, gameName, isParkedCricket } from "@/lib/games";
import {
  cricketScore,
  liveLine,
  rates,
  resultLine,
  shortLine,
  sideTotals,
} from "@/lib/cricket/view";
import {
  BALLS_PER_OVER,
  decided,
  labelRuns,
  legalCount,
  oversText,
  runRate,
  WICKET_NAME,
  type CricketScore,
  type Innings,
} from "@/lib/scoring/cricket";
import { firstName } from "@/components/admin/names";
import { auctionOf } from "@/lib/cricket/auction";
import { canSeeTournament, isOnSite, visibilitySelect } from "@/lib/visibility";
import { refreshNameContext } from "@/lib/name-context";
import { matchRulesOf, playLine, rulesOf, rulesText } from "@/lib/scoring/rules";
import type { CarromRound, Score } from "@/lib/scoring/reduce";
import { computeStandings, nrrText, type StandingsRow } from "@/lib/standings";
import {
  bestBowling,
  bestKnock,
  economy,
  oversBowled,
  playerStats,
  strikeRate,
  teamStats,
  topBatters,
  topBowlers,
  playerOfMatch,
  topBy,
  topEconomy,
  topKnocks,
  topMvp,
  topSpells,
  topStrikeRates,
  type PlayerStats,
} from "@/lib/cricket/stats";

/** Data for the public site (stream A): home, game, match, cricket. Server only. */

// ───────────── names ─────────────

type Member = { personId?: string; person: { name: string } };
type EntryRow = { id: string; name?: string | null; members: Member[] } | null;

/** "Dev", "Meera & Aditya": members' first names, as the mocks show them; a team's own name. */
export function entryName(entry: EntryRow): string | null {
  if (entry?.name) return entry.name;
  if (!entry?.members.length) return null;
  return entry.members.map((m) => firstName(m.person.name)).join(" & ");
}

/** Avatar initials: "DM" for Dev Malhotra, "MA" for a pair, "RS" for Royal Strikers. */
function entryInitials(entry: EntryRow): string {
  if (entry?.name) return initials(entry.name);
  if (!entry?.members.length) return "";
  if (entry.members.length === 1) return initials(entry.members[0]!.person.name);
  return entry.members
    .map((m) => m.person.name[0] ?? "")
    .join("")
    .toUpperCase();
}

/** "Winner of QF 2", "1st in Group A", "2nd in the table" for a side that isn't known yet. */
function sourceName(seed: string | null, feederLabel: string | null | undefined): string {
  if (feederLabel) return `Winner of ${feederLabel}`;
  const m = seed?.match(/^([A-Z]?)(\d+)$/);
  if (!m) return "To be decided";
  const n = Number(m[2]);
  const place = n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
  return m[1] ? `${place} in Group ${m[1]}` : `${place} in the table`;
}

/** "Dec 2026" from "Club Games · Dec 2026". */
export function shortName(name: string): string {
  const i = name.lastIndexOf(" · ");
  return i >= 0 ? name.slice(i + 3) : name;
}

// ───────────── scores ─────────────

function scoreOf(raw: unknown): Score {
  const s = (raw ?? {}) as Partial<Score>;
  return {
    mode: s.mode ?? null,
    games: s.games ?? [],
    current: s.current ?? null,
    serving: s.serving ?? null,
    rounds: s.rounds,
    retired: s.retired,
    walkover: s.walkover,
    cricket: s.cricket,
  };
}

function gamesWon(score: Score): [number, number] {
  let a = 0;
  let b = 0;
  for (const g of score.games) {
    if (g.a > g.b) a++;
    else if (g.b > g.a) b++;
  }
  return [a, b];
}

const isFinished = (s: MatchStatus) => s === "DONE" || s === "WALKOVER";

// ───────────── tournaments ─────────────

export type TournamentSummary = {
  id: string;
  name: string;
  shortName: string;
  startsOn: Date;
  endsOn: Date;
  status: "UPCOMING" | "RUNNING" | "ENDED";
  /** Sports ticked on the tournament, games chosen or not (#53). */
  sports: Sport[];
  /** False while only admins see it (src/lib/visibility.ts). */
  onSite: boolean;
};

/** Who asks: admins also see a tournament that is still private. */
export type SiteViewer = { isAdmin: boolean };

async function tournaments(now: Date): Promise<TournamentSummary[]> {
  const rows = await db.tournament.findMany({ orderBy: { startsOn: "desc" } });
  return rows.map((t) => ({
    id: t.id,
    name: t.name,
    shortName: shortName(t.name),
    startsOn: t.startsOn,
    endsOn: t.endsOn,
    status: tournamentStatus(t, now),
    sports: t.sports,
    onSite: isOnSite(t, now),
  }));
}

/** The tournament running today (app time zone), or null. Only one runs at a time. */
export async function getCurrentTournament(now = new Date()) {
  return (await tournaments(now)).find((t) => t.status === "RUNNING") ?? null;
}

// ───────────── shared match pieces ─────────────

const entrySelect = {
  select: {
    id: true,
    name: true,
    members: { select: { personId: true, person: { select: { name: true } } } },
  },
} as const;

const matchSelect = {
  id: true,
  stage: true,
  round: true,
  slot: true,
  label: true,
  bestOf: true,
  status: true,
  score: true,
  venue: true,
  scheduledAt: true,
  startedAt: true,
  finishedAt: true,
  noShowAt: true,
  counts: true,
  added: true,
  seedA: true,
  seedB: true,
  entryAId: true,
  entryBId: true,
  winnerEntryId: true,
  entryA: entrySelect,
  entryB: entrySelect,
  feeders: { select: { label: true, nextSide: true, status: true, winnerEntryId: true } },
  rules: true,
  nextMatchId: true,
  nextSide: true,
} as const;

/** Carrom scored by picking each round's winner (10 Dec): no in-round score to show. */
function picks(sport: Sport, rules: unknown): boolean {
  return sport === "CARROM" && Boolean(matchRulesOf("CARROM", rules).pickWinner);
}

type MatchBase = {
  counts?: boolean;
  rules?: unknown;
  nextMatchId?: string | null;
  nextSide?: "A" | "B" | null;
  id: string;
  stage: "GROUP" | "KNOCKOUT";
  round: number;
  slot: number;
  label: string | null;
  bestOf: number;
  status: MatchStatus;
  score: unknown;
  venue: string | null;
  scheduledAt: Date | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  noShowAt: Date | null;
  seedA: string | null;
  seedB: string | null;
  entryAId: string | null;
  entryBId: string | null;
  winnerEntryId: string | null;
  entryA: EntryRow;
  entryB: EntryRow;
  feeders: {
    label: string | null;
    nextSide: "A" | "B" | null;
    status?: string;
    winnerEntryId?: string | null;
  }[];
};

function sideNames(m: MatchBase) {
  const from = (s: "A" | "B") => m.feeders.find((f) => f.nextSide === s);
  const feeder = (s: "A" | "B") => from(s)?.label;
  // A double walkover sends nobody through (§9, 9 Dec).
  const nobody = (s: "A" | "B") => {
    const f = from(s);
    return f?.status === "WALKOVER" && !f.winnerEntryId ? `No one from ${f.label ?? "it"}` : null;
  };
  const a = entryName(m.entryA);
  const b = entryName(m.entryB);
  return {
    a: a ?? nobody("A") ?? sourceName(m.seedA, feeder("A")),
    b: b ?? nobody("B") ?? sourceName(m.seedB, feeder("B")),
    aKnown: a !== null,
    bKnown: b !== null,
  };
}

/** The side that withdrew in a walkover. */
function withdrewName(m: MatchBase): string {
  const score = scoreOf(m.score);
  const { a, b } = sideNames(m);
  const side = score.walkover?.withdrew ?? (m.winnerEntryId === m.entryAId ? "B" : "A");
  return side === "A" ? a : side === "B" ? b : `${a} and ${b}`;
}

/**
 * How a walkover reads: "Kabir withdrew"; "Neither turned up" (a double walkover, both lose);
 * "Bye" when the other side never came through (§9, decided 9 Dec).
 */
function walkoverWords(m: MatchBase): string {
  const w = scoreOf(m.score).walkover;
  if (w?.withdrew === "BOTH") return "Neither turned up";
  if (w?.bye) return "Bye";
  return `${withdrewName(m)} withdrew`;
}

/** A row in a "Matches" list. */
export type MatchRow = {
  id: string;
  a: string;
  b: string;
  /** "QF 4" or "Group A" (knockout games), "Carrom 1" (table games). */
  round: string;
  venue: string | null;
  /** "Started 2:40 pm", "Thu 3 Dec, 1:00 pm", "Mon 30 Nov", "Kabir withdrew". */
  when: string;
  status: MatchStatus;
  /** "Live · 1–0", "Upcoming", "Done · 2–1", "Walkover". */
  statusText: string;
};

function matchRow(m: MatchBase, now: Date): MatchRow {
  const { a, b } = sideNames(m);
  const [ga, gb] = gamesWon(scoreOf(m.score));
  // Cricket shows runs and wickets, A then B: "Live · 54/3 – 32/1".
  const cricket = cricketScore(m.score) ? shortLine(m.score) : null;
  const tally = cricket ?? `${ga}–${gb}`;
  let when = "";
  if (m.status === "LIVE") when = m.startedAt ? `Started ${formatTime(m.startedAt)}` : "Started";
  else if (m.status === "WALKOVER") when = walkoverWords(m);
  else if (m.status === "DONE") {
    const at = m.scheduledAt ?? m.finishedAt;
    when = at ? (formatDay(at, now) === "Today" ? formatWhen(at, now) : formatDate(at)) : "";
  } else when = m.scheduledAt ? formatWhen(m.scheduledAt, now) : "";
  const statusText =
    m.status === "LIVE"
      ? `Live · ${tally}`
      : m.status === "DONE"
        ? scoreOf(m.score).retired
          ? `Done · ${scoreOf(m.score).retired === "A" ? a : b} couldn't continue`
          : `Done · ${tally}`
        : m.status === "WALKOVER"
          ? "Walkover"
          : m.status === "UPCOMING"
            ? "Upcoming"
            : "Waiting";
  return {
    id: m.id,
    a,
    b,
    round: m.label ?? "",
    venue: m.venue,
    when,
    status: m.status,
    statusText,
  };
}

/** Live first, then upcoming by time, then finished (knockout rounds latest first, then groups). */
function listOrder(x: MatchBase, y: MatchBase): number {
  const rank = (m: MatchBase) =>
    m.status === "LIVE" ? 0 : m.status === "UPCOMING" ? 1 : isFinished(m.status) ? 2 : 3;
  const r = rank(x) - rank(y);
  if (r) return r;
  const t = (m: MatchBase) => m.scheduledAt?.getTime() ?? 0;
  if (rank(x) === 2) {
    if (x.stage !== y.stage) return x.stage === "KNOCKOUT" ? -1 : 1;
    if (x.stage === "KNOCKOUT") return y.round - x.round || x.slot - y.slot;
    return t(y) - t(x) || x.slot - y.slot;
  }
  return t(x) - t(y) || x.slot - y.slot;
}

// ───────────── home ─────────────

export type SportCard = {
  sport: Sport;
  name: string;
  status: string;
  live: boolean;
  /** Null while the sport's games aren't chosen yet: there's no game page to open. */
  href: string | null;
};

export type LiveRow = {
  id: string;
  /** "Table Tennis singles · QF 4", "Carrom singles · Carrom 1". */
  title: string;
  a: string;
  b: string;
  games: string;
  /** "Round 2 · 7–5", "Round 3 · Board 5 · 12–9". */
  now: string;
};

export type MyMatch = {
  id: string;
  title: string;
  opponent: string;
  when: string;
  venue: string | null;
  calendar: Omit<CalendarEvent, "details"> | null;
};

export type Home = {
  tournament: TournamentSummary | null;
  sports: SportCard[];
  live: LiveRow[];
  mine: MyMatch[];
  past: TournamentSummary[];
  /** Some game has its matches. */
  hasFixtures: boolean;
};

const ROUND_WORD: Record<string, { short: string; long: string }> = {
  R16: { short: "last 16", long: "last 16" },
  QF: { short: "QF", long: "quarterfinals" },
  SF: { short: "SF", long: "semifinals" },
  Final: { short: "final", long: "final" },
};
const roundKey = (label: string | null) => (label ?? "").split(" ")[0] ?? "";

const ENTRY_WORD: Record<EntryType, string> = {
  SINGLES: "Singles",
  DOUBLES: "Doubles",
  TEAM: "Team",
};

/** Where a game is: "QF" / "quarterfinals", "groups", "live", "from 7 Dec". */
function gameStage(
  g: {
    status: string;
    format: string | null;
    startsOn: Date | null;
    matches: Pick<MatchBase, "stage" | "status" | "label" | "round">[];
  },
  long: boolean,
): string {
  if (g.status === "NOT_SET_UP") {
    return g.startsOn ? `from ${formatCalendarDate(g.startsOn).slice(4)}` : "not set up";
  }
  if (g.status === "ENDED") return "ended";
  const open = g.matches.filter((m) => !isFinished(m.status));
  if (!open.length) return "ended";
  const group = open.filter((m) => m.stage === "GROUP");
  if (group.length) {
    if (g.format === "ROUND_ROBIN" || g.format === "ROUND_ROBIN_THEN_FINAL") {
      return group.some((m) => m.status === "LIVE") ? "live" : "league";
    }
    return "groups";
  }
  const round = Math.min(...open.map((m) => m.round));
  const word = ROUND_WORD[roundKey(open.find((m) => m.round === round)?.label ?? null)];
  return word ? (long ? word.long : word.short) : "knockout";
}

/**
 * Home: the running tournament, else the next one if this person may see it (23 Dec), or with `pastId` an ended one, read-only (requirements §2:
 * past tournaments stay viewable). A past one has no live or "your matches".
 */
export async function getHome(
  viewer: SiteViewer & { personId: string | null },
  now = new Date(),
  pastId?: string,
): Promise<Home> {
  const { personId } = viewer;
  const all = (await tournaments(now)).filter((t) => t.onSite || viewer.isAdmin);
  const viewing = pastId ? all.find((t) => t.id === pastId && t.status === "ENDED") : undefined;
  const tournament =
    viewing ??
    all.find((t) => t.status === "RUNNING") ??
    all.filter((t) => t.status === "UPCOMING").at(-1) ?? // latest first, so the last is the next one
    null;
  const upcoming = tournament?.status === "UPCOMING";
  const past = all.filter((t) => t.status === "ENDED" && t.id !== viewing?.id);
  if (!tournament)
    return {
      tournament,
      sports: [],
      live: [],
      mine: [],
      past,
      hasFixtures: false,
    };

  const games = (
    await db.game.findMany({
      where: { tournamentId: tournament.id },
      select: {
        id: true,
        sport: true,
        entryType: true,
        status: true,
        format: true,
        startsOn: true,
        matches: { select: matchSelect },
        _count: { select: { registrations: true } },
      },
    })
  ).filter((g) => !isParkedCricket(g)); // left from before cricket was built: not shown
  const hasFixtures = games.some((g) => g.matches.length > 0);
  const entryOrder: EntryType[] = ["SINGLES", "DOUBLES", "TEAM"];
  games.sort((x, y) => entryOrder.indexOf(x.entryType) - entryOrder.indexOf(y.entryType));

  const sports: SportCard[] = [];
  for (const sport of SPORT_ORDER) {
    const all = games.filter((g) => g.sport === sport);
    const gs = all.filter((g) => !nobodyIn(g) || all.every(nobodyIn));
    // Before it starts, a sport shows once it has fixtures (or while none has).
    if (upcoming && hasFixtures && !gs.some((g) => g.matches.length)) continue;
    if (!gs.length) {
      // Ticked, but singles or doubles isn't picked yet (#53).
      if (tournament.sports.includes(sport)) {
        sports.push({
          sport,
          name: SPORT_NAME[sport],
          status: "Not set up",
          live: false,
          href: null,
        });
      }
      continue;
    }
    const status = upcoming
      ? `Starts ${startOf(gs, tournament.startsOn)}`
      : gs.length === 1
        ? sport === "CRICKET"
          ? capital(gameStage(gs[0]!, true)) // "Teams" says nothing: "League", "Semifinals"
          : `${ENTRY_WORD[gs[0]!.entryType]} · ${gameStage(gs[0]!, true)}`
        : gs
            .map((g, i) => {
              const entry = ENTRY_WORD[g.entryType];
              return `${i ? entry.toLowerCase() : entry} ${gameStage(g, false)}`;
            })
            .join(" · ");
    const target = gs.find((g) => g.status !== "NOT_SET_UP") ?? gs[0]!;
    sports.push({
      sport,
      name: SPORT_NAME[sport],
      status,
      live: gs.some((g) => g.matches.some((m) => m.status === "LIVE")),
      href: `/games/${target.id}`,
    });
  }
  // No cricket in this tournament: the tile still opens everyone's own cricket card (25 Dec).
  if (!sports.some((s) => s.sport === "CRICKET") && !tournament.sports.includes("CRICKET")) {
    sports.push({
      sport: "CRICKET",
      name: SPORT_NAME.CRICKET,
      status: "Your cricket card",
      live: false,
      href: "/cricket",
    });
  }

  const live: LiveRow[] = [];
  for (const g of viewing ? [] : games) {
    for (const m of g.matches.filter((x) => x.status === "LIVE")) {
      if (g.sport === "CRICKET") {
        const where = m.stage === "KNOCKOUT" ? m.label : m.venue;
        live.push(
          cricketLive(m, [gameName(g.sport, g.entryType), where].filter(Boolean).join(" · ")),
        );
        continue;
      }
      const score = scoreOf(m.score);
      const [ga, gb] = gamesWon(score);
      const { a, b } = sideNames(m);
      const cur = score.current ?? score.games.at(-1) ?? { a: 0, b: 0 };
      const gameNo = score.current ? score.games.length + 1 : score.games.length;
      const pick = picks(g.sport, m.rules);
      const round =
        g.sport === "CARROM" && !pick ? `Board ${(score.rounds?.length ?? 0) + 1} · ` : "";
      live.push({
        id: m.id,
        title: `${gameName(g.sport, g.entryType)} · ${m.stage === "KNOCKOUT" ? m.label : m.venue}`,
        a,
        b,
        // The score is the hero (design.md §1): the game in play big, the games count small.
        games: pick ? `${ga} – ${gb}` : `${cur.a} – ${cur.b}`,
        now: `Round ${gameNo} · ${round}rounds ${ga}–${gb}`,
      });
    }
  }

  const mine: MyMatch[] = [];
  if (personId && !viewing) {
    const rows = await db.match.findMany({
      where: {
        game: { tournamentId: tournament.id },
        status: { in: ["LIVE", "UPCOMING"] },
        OR: [
          { entryA: { members: { some: { personId } } } },
          { entryB: { members: { some: { personId } } } },
        ],
      },
      select: {
        ...matchSelect,
        game: { select: { sport: true, entryType: true, matchMinutes: true } },
        entryA: {
          select: {
            ...entrySelect.select,
            name: true,
            members: { select: { personId: true, person: { select: { name: true } } } },
          },
        },
        entryB: {
          select: {
            ...entrySelect.select,
            name: true,
            members: { select: { personId: true, person: { select: { name: true } } } },
          },
        },
      },
    });
    rows.sort(
      (x, y) =>
        Number(y.status === "LIVE") - Number(x.status === "LIVE") ||
        (x.scheduledAt?.getTime() ?? 0) - (y.scheduledAt?.getTime() ?? 0),
    );
    for (const m of rows) {
      const sides = sideNames(m as unknown as MatchBase);
      const meA = m.entryA?.members.some((x) => x.personId === personId);
      const opponent = entryName(meA ? m.entryB : m.entryA);
      if (!opponent) continue;
      mine.push({
        id: m.id,
        title: `${gameName(m.game.sport, m.game.entryType)}${m.stage === "KNOCKOUT" && m.label ? ` · ${m.label}` : ""}`,
        opponent,
        when: m.scheduledAt ? formatWhen(m.scheduledAt, now) : "",
        venue: m.venue,
        calendar: calendarFor(m, gameName(m.game.sport, m.game.entryType), sides.a, sides.b),
      });
    }
  }

  return {
    tournament,
    sports,
    live,
    mine,
    past,
    hasFixtures,
  };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A live cricket match on Home: the batting side's score big, the chase under it. */
function cricketLive(m: MatchBase, title: string): LiveRow {
  const { a, b } = sideNames(m);
  const t = sideTotals(m.score);
  // Both have batted: "54/3 – 32/1" under the names; else the one score, named on the line.
  const games = t.A && t.B ? `${t.A.score} – ${t.B.score}` : ((t.A ?? t.B)?.score ?? "0/0");
  return { id: m.id, title, a, b, games, now: liveLine(m.score, a, b) };
}

/** Not set up and nobody signed up for it: there's nothing to say about it yet. */
const nobodyIn = (g: { status: string; _count: { registrations: number } }) =>
  g.status === "NOT_SET_UP" && g._count.registrations === 0;

/** "Mon 28 Dec": a sport's first match, or the day it's meant to start. */
function startOf(
  games: { startsOn: Date | null; matches: { scheduledAt: Date | null }[] }[],
  tournamentStart: Date,
): string {
  const times = games.flatMap((g) => g.matches.flatMap((m) => m.scheduledAt?.getTime() ?? []));
  if (times.length) return formatDate(new Date(Math.min(...times)));
  const days = games.flatMap((g) => g.startsOn?.getTime() ?? []);
  // A game keeps its dates when the tournament moves later, so never say a day before it.
  const first = days.length ? Math.min(...days) : 0;
  return formatCalendarDate(new Date(Math.max(first, tournamentStart.getTime())));
}

// ───────────── game ─────────────

export type BracketCard = {
  id: string;
  rows: { name: string; score: string; tone: "win" | "lose" | "tbd" | "plain" }[];
  note: string;
  live: boolean;
  /** Where it sits in the draw: round 1 is the first column, slots count from 1. */
  round: number;
  slot: number;
  /** Finished, and someone goes on from it: the line to the next match is the winner's. */
  won: boolean;
  /** Phone, before it's decided: "Winner plays Rohan in SF 1" (10 Dec). */
  next: string | null;
};

export type BracketColumn = {
  /** "Quarterfinals" */
  title: string;
  /** "Semis" on the phone's round tabs */
  tab: string;
  round: number;
  cards: BracketCard[];
  /** First scheduled time in this round. */
  startsAt: Date | null;
  /** Every match in the round is finished. */
  done: boolean;
};

export type TableRow = StandingsRow & { name: string; /** Cricket: "+1.250". */ nrrText: string };

/** One line of a cricket leaderboard: "Asha · Lions · 112 runs · best 45* · SR 150". */
export type Leader = {
  /** The person, for their stats page (/cricket/players/:id). */
  id: string;
  name: string;
  team: string;
  value: string;
  detail: string;
  /** A record from one match (highest score, best bowling) links to it. */
  matchId?: string;
};

/** One row of the team stats table. */
export type TeamLine = {
  id: string;
  name: string;
  matches: number;
  /** "412/31" runs and wickets lost. */
  scored: string;
  runRate: string;
  /** Runs per over given away. */
  against: string;
  highest: string;
  lowest: string;
  sixes: number;
};

/** Cricket's own parts of a game page (25 Dec): squads, MVPs, leaderboards and team stats. */
export type CricketGame = {
  teams: { id: string; name: string; players: { id: string; name: string }[]; out: boolean }[];
  mvp: Leader[];
  mvpBat: Leader[];
  mvpBall: Leader[];
  batting: Leader[];
  bowling: Leader[];
  knocks: Leader[];
  spells: Leader[];
  strikeRates: Leader[];
  economies: Leader[];
  sixes: Leader[];
  fours: Leader[];
  fielding: Leader[];
  teamTable: TeamLine[];
  /** Any match scored in Detailed: the leaderboards have something to show. */
  scored: boolean;
};

export type GamePage = {
  id: string;
  sport: Sport;
  /** The game's rules line (requirements §7), from its own rules. */
  rulesLine: string;
  entryType: EntryType;
  name: string;
  backLabel: string;
  /** Home, or the past tournament's read-only view once it has ended. */
  backHref: string;
  status: string;
  format: string | null;
  entries: number;
  entryWord: string;
  /** Pills for the sport's games (Singles / Doubles · 8 pairs). */
  events: { label: string; href: string; current: boolean }[];
  layout: "bracket" | "table" | "not-set-up";
  startsOn: Date | null;
  bracket: BracketColumn[];
  tables: { group: string | null; rows: TableRow[] }[];
  played: number;
  groupTotal: number;
  /** Final date for "Top 2 play the final on Fri 11 Dec". */
  finalAt: Date | null;
  hasGroups: boolean;
  matches: MatchRow[];
  anyLive: boolean;
  cricket: CricketGame | null;
  /**
   * Cricket before set-up: the auction's board link. "SOON" before one starts (the players
   * going in, to shortlist), then on ("LIVE") or done.
   */
  auction: "SOON" | "LIVE" | "DONE" | null;
};

const COLUMN: Record<string, { title: string; tab: string }> = {
  R16: { title: "Last 16", tab: "Last 16" },
  QF: { title: "Quarterfinals", tab: "Quarterfinals" },
  SF: { title: "Semifinals", tab: "Semis" },
  Final: { title: "Final", tab: "Final" },
};

function bracketCard(m: MatchBase, defaultBestOf: number, now: Date): BracketCard {
  const { a, b, aKnown, bKnown } = sideNames(m);
  const score = scoreOf(m.score);
  const [ga, gb] = gamesWon(score);
  const showGames = m.status === "LIVE" || m.status === "DONE";
  const winA = isFinished(m.status) && m.winnerEntryId === m.entryAId;
  const winB = isFinished(m.status) && m.winnerEntryId === m.entryBId;
  const tone = (known: boolean, win: boolean, lose: boolean) =>
    win ? "win" : lose ? "lose" : known ? "plain" : "tbd";
  let what = "";
  if (m.status === "DONE") what = "Done";
  else if (m.status === "WALKOVER") what = `Walkover · ${walkoverWords(m)}`;
  else if (m.status === "LIVE" && score.cricket) {
    what = "Live";
  } else if (m.status === "LIVE") {
    const cur = score.current ?? { a: 0, b: 0 };
    // Only carrom rules carry pickWinner, so reading them as carrom is safe for any sport.
    what = picks("CARROM", m.rules)
      ? `Live · round ${score.games.length + 1}`
      : `Live · round ${score.games.length + 1}, ${cur.a}–${cur.b}`;
  } else if (m.noShowAt) what = "Waiting for the organiser";
  else if (m.scheduledAt) what = formatWhen(m.scheduledAt, now);
  const extra = m.bestOf !== defaultBestOf && !isFinished(m.status) ? ` · best of ${m.bestOf}` : "";
  // Cricket: each side's runs and wickets ("54/3"), not rounds won.
  const runs = score.cricket ? sideTotals(m.score) : null;
  const cell = (side: "A" | "B", rounds: number) =>
    !showGames ? "" : runs ? (runs[side]?.score ?? "") : String(rounds);
  return {
    id: m.id,
    rows: [
      { name: a, score: cell("A", ga), tone: tone(aKnown, winA, winB) },
      { name: b, score: cell("B", gb), tone: tone(bKnown, winB, winA) },
    ],
    note: [m.label, what].filter(Boolean).join(" · ") + extra,
    live: m.status === "LIVE",
    round: m.round,
    slot: m.slot,
    won: isFinished(m.status) && !!m.winnerEntryId,
    next: null,
  };
}

/** "Winner plays Rohan in SF 1", "Winner goes to the final" (phone bracket, 10 Dec). */
function nextWords(m: MatchBase, next: MatchBase | undefined): string | null {
  if (!next || isFinished(m.status)) return null;
  const where = roundKey(next.label) === "Final" ? "the final" : (next.label ?? "the next round");
  const other = m.nextSide === "A" ? next.entryB : next.entryA;
  const name = entryName(other);
  return name ? `Winner plays ${name} in ${where}` : `Winner goes to ${where}`;
}

/** Null too while the tournament is private and the viewer isn't an admin. */
export async function getGamePage(
  gameId: string,
  viewer: SiteViewer,
  now = new Date(),
): Promise<GamePage | null> {
  const g = await db.game.findUnique({
    where: { id: gameId },
    select: {
      id: true,
      sport: true,
      entryType: true,
      status: true,
      format: true,
      startsOn: true,
      rules: true,
      tournament: { select: { id: true, name: true, endsOn: true, ...visibilitySelect } },
      entries: {
        select: { group: true, withdrawnAt: true, replacesId: true, ...entrySelect.select },
      },
      matches: { select: matchSelect },
    },
  });
  if (!g || isParkedCricket(g) || !canSeeTournament(viewer, g.tournament, now)) return null;

  const siblings = await db.game.findMany({
    where: { tournamentId: g.tournament.id, sport: g.sport },
    select: {
      id: true,
      entryType: true,
      status: true,
      startsOn: true,
      _count: { select: { entries: { where: { replacedBy: null } }, registrations: true } },
    },
    orderBy: { entryType: "asc" },
  });
  const countWord = (t: EntryType, n: number) =>
    t === "DOUBLES"
      ? `${n} pair${n === 1 ? "" : "s"}`
      : t === "TEAM"
        ? `${n} team${n === 1 ? "" : "s"}`
        : `${n} player${n === 1 ? "" : "s"}`;
  const events = siblings
    .filter((s) => s.id === g.id || !nobodyIn(s))
    .map((s) => {
      const current = s.id === g.id;
      const detail =
        s.status === "NOT_SET_UP"
          ? s.startsOn
            ? `from ${formatCalendarDate(s.startsOn)}`
            : "not set up"
          : countWord(s.entryType, s._count.entries);
      return {
        label: current ? ENTRY_WORD[s.entryType] : `${ENTRY_WORD[s.entryType]} · ${detail}`,
        href: `/games/${s.id}`,
        current,
      };
    });

  const replaced = new Set(g.entries.map((e) => e.replacesId).filter(Boolean));
  const current = g.entries.filter((e) => !replaced.has(e.id));
  const matches = g.matches as MatchBase[];
  const knockout = matches.filter((m) => m.stage === "KNOCKOUT");
  // Friendlies added by hand are listed with the matches but never in a table (§13).
  const group = matches.filter(
    (m) => m.stage === "GROUP" && (m as { counts?: boolean }).counts !== false,
  );

  const layout: GamePage["layout"] =
    g.status === "NOT_SET_UP" || !g.format
      ? "not-set-up"
      : g.format === "KNOCKOUT" || g.format === "GROUPS_THEN_KNOCKOUT"
        ? "bracket"
        : "table";

  const bestOfCount = new Map<number, number>();
  for (const m of knockout) bestOfCount.set(m.bestOf, (bestOfCount.get(m.bestOf) ?? 0) + 1);
  const defaultBestOf = [...bestOfCount.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? 3;
  const rounds = [...new Set(knockout.map((m) => m.round))].sort((x, y) => x - y);
  const bracket: BracketColumn[] = rounds.map((round) => {
    const ms = knockout.filter((m) => m.round === round).sort((x, y) => x.slot - y.slot);
    const key = roundKey(ms[0]?.label ?? null);
    const times = ms.map((m) => m.scheduledAt).filter((d): d is Date => !!d);
    return {
      title: COLUMN[key]?.title ?? `Round ${round}`,
      tab: COLUMN[key]?.tab ?? `Round ${round}`,
      round,
      cards: ms.map((m) => ({
        ...bracketCard(m, defaultBestOf, now),
        next: nextWords(
          m,
          knockout.find((n) => n.id === m.nextMatchId),
        ),
      })),
      startsAt: times.length ? new Date(Math.min(...times.map((d) => d.getTime()))) : null,
      done: ms.every((m) => m.status === "DONE" || m.status === "WALKOVER"),
    };
  });

  const names = new Map(g.entries.map((e) => [e.id, entryName(e) ?? ""]));
  const standings = computeStandings(
    g.entries.map((e) => ({
      id: e.id,
      group: e.group,
      withdrawnAt: e.withdrawnAt,
      replacesId: e.replacesId,
    })),
    group,
    { cricket: g.sport === "CRICKET" },
  );
  const groups = [...new Set(standings.map((r) => r.group))];
  const tables = groups.map((grp) => ({
    group: grp,
    rows: standings
      .filter((r) => r.group === grp)
      .map((r) => ({ ...r, name: names.get(r.entryId) ?? "", nrrText: nrrText(r.nrr) })),
  }));

  const final = knockout.find((m) => roundKey(m.label) === "Final");
  return {
    id: g.id,
    sport: g.sport,
    rulesLine: rulesText(g.sport, rulesOf(g.sport, g.rules), g.format).long,
    entryType: g.entryType,
    name: SPORT_NAME[g.sport],
    backLabel: shortName(g.tournament.name),
    backHref: tournamentStatus(g.tournament) === "ENDED" ? `/?t=${g.tournament.id}` : "/",
    status: g.status,
    format: g.format,
    entries: current.length,
    entryWord: countWord(g.entryType, current.length),
    events,
    layout,
    startsOn: g.startsOn,
    bracket,
    tables,
    played: group.filter((m) => isFinished(m.status)).length,
    groupTotal: group.length,
    finalAt: final?.scheduledAt ?? null,
    hasGroups: g.format === "GROUPS_THEN_KNOCKOUT" || g.format === "GROUPS",
    matches: matches
      .filter((m) => m.status !== "WAITING")
      .sort(listOrder)
      .map((m) => matchRow(m, now)),
    anyLive: matches.some((m) => m.status === "LIVE"),
    cricket: g.sport === "CRICKET" ? cricketGame(g.entries, current, matches) : null,
    // The auction's live board, while teams are being made (25 Dec).
    auction:
      g.sport === "CRICKET" && g.status === "NOT_SET_UP"
        ? ((auctionOf(
            (
              await db.cricketAuction.findUnique({
                where: { gameId: g.id },
                select: { state: true },
              })
            )?.state,
          )?.status ?? "SOON") as "SOON" | "LIVE" | "DONE")
        : null,
  };
}

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** Squads, MVPs, leaderboards and team stats from every scored cricket match of the game. */
function cricketGame(
  all: NonNullable<EntryRow>[],
  current: NonNullable<EntryRow>[],
  matches: MatchBase[],
): CricketGame {
  const who = new Map<string, { name: string; team: string }>();
  for (const e of all)
    for (const m of e.members)
      if (m.personId)
        who.set(m.personId, { name: firstName(m.person.name), team: entryName(e) ?? "" });
  const played = matches.filter((m) => isFinished(m.status) || m.status === "LIVE");
  const scores = played.map((m) => cricketScore(m.score));
  const stats = playerStats(scores);
  const leader = (id: string, value: string, detail: string, matchId?: string): Leader => ({
    id,
    name: who.get(id)?.name ?? "",
    team: who.get(id)?.team ?? "",
    value,
    detail,
    ...(matchId ? { matchId } : {}),
  });
  const batLine = (p: PlayerStats) =>
    `${n(p.innings, "innings", "innings")} · best ${bestKnock(p)} · SR ${strikeRate(p.runs, p.ballsFaced)}`;
  const bowlLine = (p: PlayerStats) =>
    `${n(Number(oversBowled(p)) || 0, "over")} · best ${bestBowling(p)} · econ ${economy(p.runsConceded, p.ballsBowled)}`;
  // "v Tigers": the other side from the player's team.
  const vs = (i: number, id: string) => {
    const m = played[i]!;
    const mine = who.get(id)?.team;
    const a = entryName(m.entryA) ?? "";
    const b = entryName(m.entryB) ?? "";
    return `v ${a === mine ? b : b === mine ? a : [a, b].filter(Boolean).join(" & ")}`;
  };
  const currentIds = new Set(current.map((e) => e.id));
  const teamsBy = teamStats(
    played.map((m, i) => ({ score: scores[i] ?? null, a: m.entryAId, b: m.entryBId })),
  );
  const rpo = (runs: number, balls: number) =>
    balls ? ((runs / balls) * BALLS_PER_OVER).toFixed(2) : "–";
  return {
    teams: all
      .filter((e) => currentIds.has(e.id))
      .map((e) => ({
        id: e.id,
        name: entryName(e) ?? "",
        players: e.members.map((m) => ({ id: m.personId ?? "", name: firstName(m.person.name) })),
        out: !!(e as { withdrawnAt?: Date | null }).withdrawnAt,
      }))
      .sort((x, y) => x.name.localeCompare(y.name)),
    mvp: topMvp(stats, "total").map((p) =>
      leader(
        p.id,
        `${p.mvp.total} pts`,
        `bat ${p.mvp.bat} · ball ${p.mvp.ball} · field ${p.mvp.field}`,
      ),
    ),
    mvpBat: topMvp(stats, "bat").map((p) =>
      leader(
        p.id,
        `${p.mvp.bat} pts`,
        `${n(p.runs, "run")} · ${n(p.fours, "four")} · ${n(p.sixes, "six", "sixes")}`,
      ),
    ),
    mvpBall: topMvp(stats, "ball").map((p) =>
      leader(
        p.id,
        `${p.mvp.ball} pts`,
        `${n(p.wickets, "wicket")} · ${n(p.maidens, "maiden")} · econ ${economy(p.runsConceded, p.ballsBowled)}`,
      ),
    ),
    batting: topBatters(stats).map((p) => leader(p.id, n(p.runs, "run"), batLine(p))),
    bowling: topBowlers(stats).map((p) => leader(p.id, n(p.wickets, "wicket"), bowlLine(p))),
    knocks: topKnocks(scores).map((k) =>
      leader(
        k.id,
        `${k.runs}${k.out ? "" : "*"}`,
        `${n(k.balls, "ball")} · ${vs(k.match, k.id)}`,
        played[k.match]!.id,
      ),
    ),
    spells: topSpells(scores).map((w) =>
      leader(
        w.id,
        `${w.wickets}/${w.runs}`,
        `${n(Number(oversText(w.balls)) || 0, "over")} · ${vs(w.match, w.id)}`,
        played[w.match]!.id,
      ),
    ),
    strikeRates: topStrikeRates(stats).map((p) =>
      leader(
        p.id,
        strikeRate(p.runs, p.ballsFaced),
        `${n(p.runs, "run")} off ${n(p.ballsFaced, "ball")}`,
      ),
    ),
    economies: topEconomy(stats).map((p) =>
      leader(
        p.id,
        economy(p.runsConceded, p.ballsBowled),
        `${n(p.runsConceded, "run")} off ${oversBowled(p)} overs · ${n(p.wickets, "wicket")}`,
      ),
    ),
    sixes: topBy(stats, (p) => p.sixes).map((p) =>
      leader(
        p.id,
        n(p.sixes, "six", "sixes"),
        `${n(p.runs, "run")} · ${n(p.innings, "innings", "innings")}`,
      ),
    ),
    fours: topBy(stats, (p) => p.fours).map((p) =>
      leader(
        p.id,
        n(p.fours, "four"),
        `${n(p.runs, "run")} · ${n(p.innings, "innings", "innings")}`,
      ),
    ),
    fielding: topBy(stats, (p) => p.catches + p.runOuts + p.stumpings).map((p) =>
      leader(
        p.id,
        n(p.catches + p.runOuts + p.stumpings, "dismissal"),
        [
          p.catches && n(p.catches, "catch", "catches"),
          p.runOuts && n(p.runOuts, "run out"),
          p.stumpings && n(p.stumpings, "stumping"),
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    ),
    teamTable: all
      .filter((e) => currentIds.has(e.id))
      .map((e) => {
        const t = teamsBy.get(e.id);
        return {
          id: e.id,
          name: entryName(e) ?? "",
          matches: t?.matches ?? 0,
          scored: t ? `${t.runs}/${t.wickets}` : "–",
          runRate: t ? rpo(t.runs, t.balls) : "–",
          against: t ? rpo(t.conceded, t.ballsBowled) : "–",
          highest: t?.highest == null ? "–" : String(t.highest),
          lowest: t?.lowest == null ? "–" : String(t.lowest),
          sixes: t?.sixes ?? 0,
        };
      })
      .sort((x, y) => y.matches - x.matches || x.name.localeCompare(y.name)),
    scored: stats.size > 0,
  };
}

// ───────────── shared fixtures ─────────────

/** "Rahul", or "Sam N." when another person is also called Sam. `out`: withdrew or was replaced. */
export type FixturePerson = { id: string; name: string; out: boolean };

/** One match on the view-only link and in the CSV download (21 Dec). Names, times, places, scores. */
export type FixtureRow = {
  id: string;
  a: string;
  b: string;
  /** "QF 4", "Group A", "Final", or "" for a league match. */
  round: string;
  venue: string | null;
  scheduledAt: Date | null;
  status: MatchStatus;
  /** "Upcoming", "Live · 1–0", "Done · 2–1", "Walkover · Kabir withdrew", "Waiting". */
  statusText: string;
  /** Rounds won, "2–1", once a match is live or done. */
  score: string | null;
  /** A live match's round in play and its points: "Round 2 · 7–5" ("Round 2" for pick-the-winner carrom). */
  liveNow: string | null;
  winner: string | null;
  winnerSide: "A" | "B" | null;
  /** False while a side is still "Winner of QF 2". */
  knownA: boolean;
  knownB: boolean;
  /** Who plays on each side, empty while it isn't known. The ids stay on the server. */
  peopleA: FixturePerson[];
  peopleB: FixturePerson[];
  stage: "GROUP" | "KNOCKOUT";
  /** False for a friendly, which leads nowhere. */
  counts: boolean;
  /** A knockout place still waiting for the groups to finish. */
  seedOpen: boolean;
  bestOf: number;
};

export type FixtureGame = {
  id: string;
  /** "Table Tennis singles". */
  name: string;
  sport: Sport;
  entryType: EntryType;
  status: string;
  format: string | null;
  startsOn: Date | null;
  /** Players or pairs in the draw. */
  entries: number;
  /** "best of 3 rounds, final best of 5", "pick the winner · 1 round, …" (the link's game line). */
  playLine: string;
  matches: FixtureRow[];
};

export type TournamentFixtures = {
  id: string;
  name: string;
  startsOn: Date;
  endsOn: Date;
  status: "UPCOMING" | "RUNNING" | "ENDED";
  games: FixtureGame[];
  anyLive: boolean;
};

/** Schedule order: by time (unscheduled last), then the draw's order. */
function fixtureOrder(x: MatchBase, y: MatchBase): number {
  const t = (m: MatchBase) => m.scheduledAt?.getTime() ?? Number.POSITIVE_INFINITY;
  return (
    t(x) - t(y) ||
    Number(x.stage === "KNOCKOUT") - Number(y.stage === "KNOCKOUT") ||
    x.round - y.round ||
    x.slot - y.slot
  );
}

function peopleOf(entry: EntryRow, out: Set<string>): FixturePerson[] {
  return (entry?.members ?? []).map((m) => ({
    id: m.personId ?? "",
    name: firstName(m.person.name),
    out: out.has(entry!.id),
  }));
}

function fixtureRow(m: MatchBase, sport: Sport, now: Date, out: Set<string>): FixtureRow {
  const row = matchRow(m, now);
  const score = scoreOf(m.score);
  const [ga, gb] = gamesWon(score);
  let liveNow: string | null = null;
  const cricket = cricketScore(m.score);
  if (m.status === "LIVE" && cricket) {
    liveNow = liveLine(m.score, row.a, row.b);
  } else if (m.status === "LIVE") {
    // As on Home's "Live now": the round in play, and its points unless carrom picks the winner.
    const cur = score.current ?? score.games.at(-1) ?? { a: 0, b: 0 };
    const roundNo = score.current ? score.games.length + 1 : Math.max(score.games.length, 1);
    liveNow = picks(sport, m.rules) ? `Round ${roundNo}` : `Round ${roundNo} · ${cur.a}–${cur.b}`;
  }
  const winnerSide = !isFinished(m.status)
    ? null
    : m.winnerEntryId && m.winnerEntryId === m.entryAId
      ? "A"
      : m.winnerEntryId && m.winnerEntryId === m.entryBId
        ? "B"
        : null;
  return {
    id: m.id,
    a: row.a,
    b: row.b,
    round: row.round,
    venue: m.venue,
    scheduledAt: m.scheduledAt,
    status: m.status,
    statusText:
      m.status === "WALKOVER"
        ? `Walkover · ${walkoverWords(m)}`
        : m.status === "UPCOMING" && m.noShowAt
          ? "Upcoming · Waiting for the organiser" // §9: until the admin decides a no-show
          : row.statusText,
    score:
      m.status === "LIVE" || m.status === "DONE"
        ? cricket
          ? shortLine(m.score)
          : `${ga}–${gb}`
        : null,
    liveNow,
    winner: winnerSide && (winnerSide === "A" ? row.a : row.b),
    winnerSide,
    knownA: m.entryAId !== null,
    knownB: m.entryBId !== null,
    peopleA: peopleOf(m.entryA, out),
    peopleB: peopleOf(m.entryB, out),
    stage: m.stage,
    counts: m.counts !== false,
    seedOpen:
      m.stage === "KNOCKOUT" &&
      ((m.seedA !== null && m.entryAId === null) || (m.seedB !== null && m.entryBId === null)),
    bestOf: m.bestOf,
  };
}

/**
 * Every game's fixtures and results, for the view-only link (`/share/[code]`) and the CSV
 * download (21 Dec). Only what the signed-in site already shows: first names, times, places
 * and scores. No emails or phone numbers. Cricket while "Coming soon" is left out.
 */
export async function getTournamentFixtures(
  where: { id: string } | { shareCode: string },
  now = new Date(),
): Promise<TournamentFixtures | null> {
  await refreshNameContext(); // the link is opened without signing in: "Sam N." here too
  const t = await db.tournament.findUnique({
    where,
    select: {
      id: true,
      name: true,
      startsOn: true,
      endsOn: true,
      endedAt: true,
      games: {
        select: {
          id: true,
          sport: true,
          entryType: true,
          status: true,
          format: true,
          rules: true,
          startsOn: true,
          matches: { select: matchSelect },
          // Only the ones out of the game: withdrawn, or someone took their place.
          entries: {
            where: { OR: [{ withdrawnAt: { not: null } }, { replacedBy: { isNot: null } }] },
            select: { id: true },
          },
        },
      },
    },
  });
  if (!t) return null;
  const entryOrder: EntryType[] = ["SINGLES", "DOUBLES", "TEAM"];
  const games = t.games
    .filter((g) => g.status !== "COMING_SOON")
    .sort(
      (x, y) =>
        SPORT_ORDER.indexOf(x.sport) - SPORT_ORDER.indexOf(y.sport) ||
        entryOrder.indexOf(x.entryType) - entryOrder.indexOf(y.entryType),
    )
    .map((g) => ({
      id: g.id,
      name: gameName(g.sport, g.entryType),
      sport: g.sport,
      entryType: g.entryType,
      status: g.status,
      format: g.format,
      startsOn: g.startsOn,
      entries: new Set(g.matches.flatMap((m) => [m.entryAId, m.entryBId]).filter(Boolean)).size,
      playLine: playLine(g.sport, rulesOf(g.sport, g.rules), g.format),
      matches: (g.matches as MatchBase[])
        .sort(fixtureOrder)
        .map((m) => fixtureRow(m, g.sport, now, new Set(g.entries.map((e) => e.id)))),
    }));
  return {
    id: t.id,
    name: t.name,
    startsOn: t.startsOn,
    endsOn: t.endsOn,
    status: tournamentStatus(t, now),
    games,
    anyLive: games.some((g) => g.matches.some((m) => m.status === "LIVE")),
  };
}

// ───────────── match ─────────────

export type MatchPage = {
  id: string;
  sport: Sport;
  gameId: string;
  gameName: string;
  status: MatchStatus;
  /** "QF 4 · Table 2 · Best of 3" */
  info: string;
  infoShort: string;
  a: string;
  b: string;
  initialsA: string;
  initialsB: string;
  /** 700 or 500 */
  boldA: boolean;
  boldB: boolean;
  noteA: string;
  noteB: string;
  /** Big numbers (current game, or games won when done). */
  scoreline: { a: number; b: number } | null;
  /** "Thu 3 Dec · 1:00 pm" or "Walkover" when there is no score to show. */
  big: string | null;
  bigLines: string[] | null;
  sub: string;
  games: {
    n: string;
    a: number | null;
    b: number | null;
    winner: "a" | "b" | null;
    status: string;
    tone: "ink" | "live" | "muted";
  }[];
  /** Carrom scored by picking each round's winner: rounds have no score to show (10 Dec). */
  pick: boolean;
  /** Carrom: rounds of the current (or last) game. */
  rounds: { title: string; rows: { n: string; text: string }[] } | null;
  /** Cricket (25 Dec): the scores instead of `scoreline`, and the scorecards. */
  cricket: CricketMatch | null;
  foot: string;
  /** Upcoming, with a time and both sides known: "Add to calendar" (§13). Details need the origin. */
  calendar: Omit<CalendarEvent, "details"> | null;
};

/** One innings' scorecard. Batting and bowling only when it was scored in Detailed. */
export type CricketCard = {
  /** "Lions", "Super over · Lions". */
  title: string;
  total: string;
  /** "6 overs", "5.2 overs". */
  overs: string;
  runRate: string;
  batting: {
    /** The person, for their stats page. */
    id: string;
    name: string;
    /** "c Ravi b Neha", "not out", "batting". */
    how: string;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    sr: string;
    /** At the crease now. */
    batting: boolean;
  }[];
  /** "5 (wd 3, nb 1, b 1)". */
  extras: string;
  /** Squad members who haven't batted: "Yet to bat" while it's on, "Did not bat" after. */
  rest: { title: string; names: string[] } | null;
  bowling: {
    id: string;
    name: string;
    overs: string;
    maidens: number;
    runs: number;
    wickets: number;
    econ: string;
  }[];
  /** "12-1 (Asha, 2.1), 30-2 (Ravi, 4.3)". */
  fow: string;
  /** Over by over: "Over 1 · 1 4 wd 0 W 2 · 8 runs". */
  overList: { n: number; balls: string[]; runs: number }[];
  /** Scored in Simple: only the totals. */
  simple: boolean;
};

export type CricketMatch = {
  /** The big numbers, A then B: "54/3", or "–" before a side bats. */
  a: string;
  b: string;
  /** While it's live and in Detailed: who is in, and the over so far. */
  now: {
    batters: { name: string; runs: number; balls: number; strike: boolean }[];
    bowler: string | null;
    over: string[];
    rates: string;
  } | null;
  cards: CricketCard[];
  /** "Lions won the toss and batted first." */
  toss: string | null;
  /** Once it's decided and scored in Detailed: the most MVP points in the match. */
  pom: { id: string; name: string; line: string } | null;
};

function cricketMatch(
  c: CricketScore,
  names: Map<string, string>,
  squads: { A: string[]; B: string[] },
  a: string,
  b: string,
  live: boolean,
  score: unknown,
): CricketMatch {
  const team = (s: "A" | "B") => (s === "A" ? a : b);
  const who = (id: string | null | undefined) => (id ? (names.get(id) ?? "") : "");
  const t = sideTotals(score);
  const last = c.innings.at(-1);
  const how = (inn: Innings, line: Innings["batters"][number]): string => {
    const o = line.out;
    if (!o) {
      const inNow =
        live &&
        !inn.closed &&
        (inn.crease.striker === line.id || inn.crease.nonStriker === line.id);
      return inNow ? "batting" : "not out";
    }
    const bw = o.bowler ? `b ${who(o.bowler)}` : "";
    switch (o.kind) {
      case "CAUGHT":
        return o.fielder && o.fielder === o.bowler
          ? `c & b ${who(o.bowler)}`
          : [o.fielder && `c ${who(o.fielder)}`, bw].filter(Boolean).join(" ");
      case "BOWLED":
        return bw;
      case "LBW":
        return `lbw ${bw}`;
      case "STUMPED":
        return [o.fielder && `st ${who(o.fielder)}`, bw].filter(Boolean).join(" ");
      case "HIT_WICKET":
        return `hit wicket ${bw}`;
      case "RUN_OUT":
        return o.fielder ? `run out (${who(o.fielder)})` : "run out";
      default:
        return WICKET_NAME[o.kind].toLowerCase();
    }
  };
  const cards: CricketCard[] = c.innings.map((inn) => {
    const ex = inn.extras;
    const parts = [
      ex.wd && `wd ${ex.wd}`,
      ex.nb && `nb ${ex.nb}`,
      ex.b && `b ${ex.b}`,
      ex.lb && `lb ${ex.lb}`,
    ].filter(Boolean);
    const extras = ex.wd + ex.nb + ex.b + ex.lb;
    const batted = new Set(inn.batters.map((x) => x.id));
    const rest = inn.batters.length
      ? squads[inn.batting]
          .filter((id) => !batted.has(id))
          .map(who)
          .filter(Boolean)
      : [];
    return {
      title: `${inn.superOver ? "Super over · " : ""}${team(inn.batting)}`,
      total: `${inn.runs}/${inn.wickets}`,
      overs: `${oversText(inn.balls)} ${inn.balls === 6 ? "over" : "overs"}`,
      runRate: runRate(inn.runs, inn.balls),
      batting: inn.batters.map((x) => ({
        id: x.id,
        name: who(x.id),
        how: how(inn, x),
        runs: x.runs,
        balls: x.balls,
        fours: x.fours,
        sixes: x.sixes,
        sr: x.balls ? String(Math.round((x.runs / x.balls) * 100)) : "–",
        batting:
          live && !inn.closed && (inn.crease.striker === x.id || inn.crease.nonStriker === x.id),
      })),
      extras: `${extras}${parts.length ? ` (${parts.join(", ")})` : ""}`,
      rest: rest.length ? { title: inn.closed ? "Did not bat" : "Yet to bat", names: rest } : null,
      bowling: inn.bowlers.map((w) => ({
        id: w.id,
        name: who(w.id),
        overs: oversText(w.balls),
        maidens: w.maidens,
        runs: w.runs,
        wickets: w.wickets,
        econ: w.balls ? ((w.runs / w.balls) * 6).toFixed(2) : "–",
      })),
      fow: inn.fow
        .map(
          (f) =>
            `${f.runs}-${f.wicket}${f.batter ? ` (${who(f.batter)}, ${oversText(f.balls)})` : ` (${oversText(f.balls)})`}`,
        )
        .join(", "),
      overList: inn.overs.map((balls, i) => ({
        n: i + 1,
        balls,
        runs: balls.reduce((sum, l) => sum + labelRuns(l), 0),
      })),
      simple: inn.batters.length === 0 && inn.bowlers.length === 0,
    };
  });
  let now: CricketMatch["now"] = null;
  if (live && last && !last.closed) {
    const lines = last.batters.filter(
      (x) => x.id === last.crease.striker || x.id === last.crease.nonStriker,
    );
    const r = rates(score);
    now = {
      batters: lines.map((x) => ({
        name: who(x.id),
        runs: x.runs,
        balls: x.balls,
        strike: x.id === last.crease.striker,
      })),
      bowler: (() => {
        const id = last.crease.bowler;
        const w = id ? last.bowlers.find((x) => x.id === id) : null;
        return w ? `${who(w.id)} ${oversText(w.balls)}-${w.maidens}-${w.runs}-${w.wickets}` : null;
      })(),
      // A finished over is history: the next over hasn't started.
      over: legalCount(last.overs.at(-1) ?? []) >= BALLS_PER_OVER ? [] : (last.overs.at(-1) ?? []),
      rates: r ? `Run rate ${r.now}${r.need ? ` · needed ${r.need}` : ""}` : "",
    };
  }
  const first = c.innings[0]?.batting;
  const won = live ? null : decided(c);
  const pomId = won ? playerOfMatch(c, squads[won]) : null;
  let pom: CricketMatch["pom"] = null;
  if (pomId) {
    const p = playerStats([c]).get(pomId)!;
    const line = [
      p.innings && `${p.runs}${p.notOuts === p.innings ? "*" : ""} off ${p.ballsFaced}`,
      p.ballsBowled && `${p.wickets}/${p.runsConceded}`,
      p.catches && `${p.catches} ${p.catches === 1 ? "catch" : "catches"}`,
    ]
      .filter(Boolean)
      .join(" · ");
    pom = { id: pomId, name: who(pomId), line };
  }
  return {
    a: t.A?.score ?? "–",
    b: t.B?.score ?? "–",
    now,
    cards,
    pom,
    toss:
      c.toss && first
        ? `${team(c.toss)} won the toss and ${c.toss === first ? "batted" : "bowled"} first.`
        : null,
  };
}

function roundText(r: CarromRound, a: string, b: string): string {
  const parts = [`${r.winner === "A" ? a : b} +${r.points}`];
  if (r.queen) parts[0] += " · queen";
  if (r.foulsA) parts.push(`${a} foul −${r.foulsA}`);
  if (r.foulsB) parts.push(`${b} foul −${r.foulsB}`);
  return parts.join(" · ");
}

/** The calendar entry for a match that is upcoming, timed, and has both sides (§13). */
function calendarFor(
  m: {
    id: string;
    status: string;
    stage: string;
    label: string | null;
    scheduledAt: Date | null;
    noShowAt: Date | null;
    venue: string | null;
    game: { matchMinutes: number };
  },
  game: string,
  a: string,
  b: string,
): Omit<CalendarEvent, "details"> | null {
  if (m.status !== "UPCOMING" || !m.scheduledAt || m.noShowAt) return null;
  return {
    uid: `${m.id}@tournaments`,
    title: [game, m.stage === "KNOCKOUT" ? m.label : null, `${a} vs ${b}`]
      .filter(Boolean)
      .join(" · "),
    start: m.scheduledAt,
    // One fixture slot: the game's match length (src/lib/fixtures.ts).
    minutes: m.game.matchMinutes,
    location: m.venue,
  };
}

/** Null too while the tournament is private and the viewer isn't an admin. */
export async function getMatchPage(
  matchId: string,
  viewer: SiteViewer,
  now = new Date(),
): Promise<MatchPage | null> {
  const m = await db.match.findUnique({
    where: { id: matchId },
    select: {
      ...matchSelect,
      rules: true,
      game: {
        select: {
          id: true,
          sport: true,
          entryType: true,
          status: true,
          matchMinutes: true,
          tournament: { select: visibilitySelect },
        },
      },
      scorer: { select: { name: true } },
      nextMatch: {
        select: {
          label: true,
          entryAId: true,
          entryBId: true,
          seedA: true,
          seedB: true,
          entryA: entrySelect,
          entryB: entrySelect,
          feeders: {
            select: { id: true, label: true, nextSide: true, status: true, winnerEntryId: true },
          },
        },
      },
      nextSide: true,
      events: {
        where: { type: { in: ["WALKOVER", "EDIT", "RESET"] } },
        orderBy: { seq: "asc" },
        select: { type: true, createdAt: true, by: { select: { name: true } } },
      },
    },
  });
  if (!m || isParkedCricket(m.game) || !canSeeTournament(viewer, m.game.tournament, now))
    return null;
  const base = m as unknown as MatchBase;
  const sport = m.game.sport;
  const score = scoreOf(m.score);
  const { a, b } = sideNames(base);
  const [ga, gb] = gamesWon(score);
  const carrom = sport === "CARROM";
  const knockout = m.stage === "KNOCKOUT";
  const scorer = m.scorer ? firstName(m.scorer.name) : null;

  const played = matchRulesOf(sport, m.rules);
  const cricket = sport === "CRICKET";
  const infoParts = [
    knockout ? m.label : null,
    m.venue,
    // Cricket: "10 overs a side", never rounds.
    cricket
      ? `${played.target} ${played.target === 1 ? "over" : "overs"} a side`
      : m.bestOf === 1
        ? "1 round"
        : `Best of ${m.bestOf}`,
  ];
  const target = played.target;
  // Carrom scored by picking each round's winner (10 Dec): rounds only, no points.
  const pick = carrom && Boolean(played.pickWinner);
  const info = [...infoParts, carrom && !pick ? `rounds to ${target}` : null]
    .filter(Boolean)
    .join(" · ");
  const infoShort = [...infoParts, carrom && !pick ? `to ${target}` : null]
    .filter(Boolean)
    .join(" · ");

  const page: MatchPage = {
    id: m.id,
    sport,
    gameId: m.game.id,
    gameName: gameName(sport, m.game.entryType),
    status: m.status,
    info,
    infoShort,
    a,
    b,
    initialsA: entryInitials(m.entryA),
    initialsB: entryInitials(m.entryB),
    boldA: true,
    boldB: true,
    noteA: "",
    noteB: "",
    scoreline: null,
    big: null,
    bigLines: null,
    sub: "",
    games: [],
    pick,
    rounds: null,
    cricket: null,
    foot: "",
    calendar: null,
  };

  // Last admin action after the latest reset.
  const resets = m.events.map((e) => e.type).lastIndexOf("RESET");
  const after = m.events.slice(resets + 1).reverse();
  const edit = after.find((e) => e.type === "EDIT");
  const walkover = after.find((e) => e.type === "WALKOVER");

  const gameRows = (inPlay: boolean) => {
    const rows: MatchPage["games"] = score.games.map((g, i) => {
      const w = g.a > g.b ? "a" : g.b > g.a ? "b" : null;
      return {
        n: `Round ${i + 1}`,
        a: pick ? null : g.a,
        b: pick ? null : g.b,
        winner: w,
        status: w === "a" ? a : w === "b" ? b : "",
        tone: "ink",
      };
    });
    if (inPlay) {
      if (score.current) {
        rows.push({
          n: `Round ${rows.length + 1}`,
          a: pick ? null : score.current.a,
          b: pick ? null : score.current.b,
          winner: null,
          status: "In play",
          tone: "live",
        });
      }
      const need = Math.floor(m.bestOf / 2) + 1;
      const decided = Math.max(ga, gb) >= need;
      while (!decided && rows.length < m.bestOf) {
        rows.push({
          n: `Round ${rows.length + 1}`,
          a: null,
          b: null,
          winner: null,
          status: "If needed",
          tone: "muted",
        });
      }
    }
    return rows;
  };

  const cric = cricket ? cricketScore(m.score) : null;
  if (cric && (m.status === "LIVE" || m.status === "DONE")) {
    // Cricket (25 Dec): each side's runs and wickets, the chase or the result, and the cards.
    const names = new Map<string, string>();
    const squad = (e: EntryRow) =>
      (e?.members ?? []).flatMap((x) => {
        if (!x.personId) return [];
        names.set(x.personId, firstName(x.person.name));
        return [x.personId];
      });
    const squads = { A: squad(m.entryA), B: squad(m.entryB) };
    const live = m.status === "LIVE";
    page.cricket = cricketMatch(cric, names, squads, a, b, live, m.score);
    const totals = sideTotals(m.score);
    const last = cric.innings.at(-1);
    const overs = (side: "A" | "B") => {
      const t = totals[side];
      return t ? `${t.overs} ${t.balls === 6 ? "over" : "overs"}` : "Yet to bat";
    };
    if (live) {
      const batting = last && !last.closed ? last.batting : null;
      page.noteA = batting === "A" ? `Batting · ${overs("A")}` : overs("A");
      page.noteB = batting === "B" ? `Batting · ${overs("B")}` : overs("B");
      page.sub = score.retired
        ? `${score.retired === "A" ? a : b} couldn't continue`
        : liveLine(m.score, a, b);
      page.foot = [
        scorer ? `Scored live by ${scorer}` : null,
        m.startedAt ? `started ${formatTime(m.startedAt)}` : null,
      ]
        .filter(Boolean)
        .join(" · ");
    } else {
      const aWon = m.winnerEntryId === m.entryAId;
      page.boldA = aWon;
      page.boldB = !aWon;
      page.noteA = aWon ? `Winner · ${overs("A")}` : overs("A");
      page.noteB = aWon ? overs("B") : `Winner · ${overs("B")}`;
      page.sub = score.retired
        ? `${score.retired === "A" ? a : b} couldn't continue`
        : (resultLine(m.score, a, b) ?? `${aWon ? a : b} ${agree(aWon ? a : b, "wins", "win")}`);
      const fin = m.finishedAt
        ? `finished ${formatTime(m.finishedAt)} ${localDayKey(m.finishedAt) === localDayKey(now) ? "today" : `on ${formatDate(m.finishedAt)}`}`
        : null;
      page.foot = [
        scorer ? `Scored by ${scorer}` : null,
        fin,
        edit ? `Result edited by ${firstName(edit.by.name)}` : null,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    if (page.cricket.toss) page.foot = [page.cricket.toss, page.foot].filter(Boolean).join(" ");
  } else if (m.status === "LIVE") {
    const cur = score.current ?? score.games.at(-1) ?? { a: 0, b: 0 };
    const gameNo = score.current ? score.games.length + 1 : score.games.length;
    page.scoreline = pick ? { a: ga, b: gb } : { a: cur.a, b: cur.b };
    if (score.serving && !carrom && score.current) {
      if (score.serving === "A") page.noteA = "Serving";
      else page.noteB = "Serving";
    }
    const tally =
      ga === gb
        ? ga
          ? ` · rounds ${ga}–${gb}`
          : ""
        : ` · ${ga > gb ? a : b} ${agree(ga > gb ? a : b, "leads", "lead")} ${Math.max(ga, gb)}–${Math.min(ga, gb)} in rounds`;
    page.sub = pick
      ? score.current
        ? `Round ${gameNo} in play · rounds won`
        : `Round ${gameNo} over · rounds won`
      : carrom
        ? `Round ${gameNo} · Board ${(score.rounds?.length ?? 0) + 1} in play · rounds ${ga}–${gb}`
        : `Round ${gameNo}${tally}`;
    page.games = gameRows(true);
    page.foot = [
      scorer ? `Scored live by ${scorer}` : null,
      m.startedAt ? `started ${formatTime(m.startedAt)}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  } else if (m.status === "DONE") {
    const aWon = m.winnerEntryId === m.entryAId;
    // A one-game match shows that game's score, not "1:0" in games (#26).
    const only =
      m.bestOf === 1 && score.games.length === 1 && !score.retired && !pick
        ? score.games[0]!
        : null;
    page.scoreline = only ? { a: only.a, b: only.b } : { a: ga, b: gb };
    page.boldA = aWon;
    page.boldB = !aWon;
    if (aWon) page.noteA = "Winner";
    else page.noteB = "Winner";
    page.sub = score.retired
      ? `${score.retired === "A" ? a : b} couldn't continue`
      : only
        ? `${aWon ? a : b} ${agree(aWon ? a : b, "wins", "win")}`
        : `${aWon ? a : b} ${agree(aWon ? a : b, "wins", "win")} ${Math.max(ga, gb)}–${Math.min(ga, gb)} in rounds`;
    page.games = gameRows(false);
    const fin = m.finishedAt
      ? `finished ${formatTime(m.finishedAt)} ${localDayKey(m.finishedAt) === localDayKey(now) ? "today" : `on ${formatDate(m.finishedAt)}`}`
      : null;
    page.foot = [
      scorer ? `Scored by ${scorer}` : null,
      fin,
      edit ? `Result edited by ${firstName(edit.by.name)}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  } else if (m.status === "WALKOVER") {
    // A double walkover has no winner (§9, decided 9 Dec).
    const aWon = !!m.winnerEntryId && m.winnerEntryId === m.entryAId;
    const bWon = !!m.winnerEntryId && m.winnerEntryId === m.entryBId;
    page.boldA = aWon;
    page.boldB = bWon;
    // A final has nowhere to go through to: the walkover winner is the Winner (#49).
    const note = knockout && m.nextMatch ? "Goes through" : "Winner";
    if (aWon) page.noteA = note;
    else if (bWon) page.noteB = note;
    page.big = "Walkover";
    page.bigLines = ["Walkover"];
    page.sub = `${walkoverWords(base)} · ${cricket ? "no balls bowled" : "no rounds played"}`;
    page.foot = walkover
      ? `Recorded by ${firstName(walkover.by.name)} (admin) on ${formatDate(walkover.createdAt)}`
      : "";
  } else {
    // Upcoming or waiting.
    if (m.scheduledAt) {
      page.big = `${formatDay(m.scheduledAt, now)} · ${formatTime(m.scheduledAt)}`;
      page.bigLines = [formatDay(m.scheduledAt, now), formatTime(m.scheduledAt)];
    }
    page.calendar = calendarFor(m, page.gameName, a, b);
    if (m.noShowAt) page.sub = "Waiting for the organiser";
    else if (m.nextMatch) {
      const nm = m.nextMatch;
      const otherSide = m.nextSide === "A" ? "B" : "A";
      const otherEntry = otherSide === "A" ? nm.entryA : nm.entryB;
      const from = nm.feeders.find((f) => f.nextSide === otherSide);
      const feeder = from?.label;
      // The other side was a double walkover: nobody is coming, so it's a bye (§9, 9 Dec).
      const bye = !otherEntry && from?.status === "WALKOVER" && !from.winnerEntryId;
      const other =
        entryName(otherEntry) ??
        sourceName(otherSide === "A" ? nm.seedA : nm.seedB, feeder).replace(/^W/, "the w");
      page.sub = bye ? `Winner gets a bye in ${nm.label}` : `Winner plays ${other} in ${nm.label}`;
    }
    page.foot = m.noShowAt
      ? scorer
        ? `Scorer: ${scorer}.`
        : ""
      : scorer
        ? `Scorer: ${scorer}. The live score shows here as soon as ${scorer} starts the match.`
        : "The live score shows here as soon as the match starts.";
  }

  if (carrom && score.rounds?.length && (m.status === "LIVE" || m.status === "DONE")) {
    const n = score.current ? score.games.length + 1 : score.games.length;
    page.rounds = {
      title: `Boards in round ${n}`,
      rows: score.rounds.map((r, i) => ({ n: `Board ${i + 1}`, text: roundText(r, a, b) })),
    };
  }
  return page;
}

// ───────────── people (admin only: includes phone numbers) ─────────────

const GAME_SHORT: Record<Sport, string> = {
  TABLE_TENNIS: "TT",
  PICKLEBALL: "Pickleball",
  FOOSBALL: "Foosball",
  CARROM: "Carrom",
  CRICKET: "Cricket",
};
const ENTRY_ORDER: EntryType[] = ["SINGLES", "DOUBLES", "TEAM"];
const ROLE_ORDER = { Admin: 0, Scorer: 1, Player: 2, Viewer: 3 } as const;

export type PersonRow = {
  id: string;
  name: string;
  initials: string;
  email: string;
  phone: string | null;
  /** Player only when in a game of this tournament (requirements §3); otherwise Viewer. */
  role: "Admin" | "Scorer" | "Player" | "Viewer";
  /** "TT singles, Carrom doubles" in the current tournament. */
  games: string[];
  /** Not on the allowed domain: they can't sign in until it's fixed (requirements §5.4). */
  outsideDomain: boolean;
};

/** Everyone on the people list, admins first, then scorers, then players. Call only after an admin check. */
export async function getPeople(q: string | undefined, now = new Date(), gameId?: string) {
  const tournament = await getCurrentTournament(now);
  // "Players" on a game's admin page: only the people registered for that game.
  const game = gameId
    ? await db.game.findUnique({
        where: { id: gameId },
        select: { id: true, sport: true, entryType: true },
      })
    : null;
  const people = await db.person.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      isAdmin: true,
      isScorer: true,
      registrations: {
        where: { tournamentId: tournament?.id ?? "" },
        select: { games: { select: { game: { select: { sport: true, entryType: true } } } } },
      },
    },
  });
  const all: PersonRow[] = people.map((p) => {
    const games = p.registrations
      .flatMap((r) => r.games.map((g) => g.game))
      // A cricket game left from before cricket was built isn't one anyone plays in.
      .filter((g) => g.sport !== "CRICKET" || tournament?.sports.includes("CRICKET"))
      .sort(
        (a, b) =>
          SPORT_ORDER.indexOf(a.sport) - SPORT_ORDER.indexOf(b.sport) ||
          ENTRY_ORDER.indexOf(a.entryType) - ENTRY_ORDER.indexOf(b.entryType),
      )
      .map((g) => `${GAME_SHORT[g.sport]} ${g.entryType.toLowerCase()}`);
    return {
      id: p.id,
      name: p.name,
      initials: initials(p.name),
      email: p.email,
      phone: p.phone,
      role: p.isAdmin ? "Admin" : p.isScorer ? "Scorer" : games.length ? "Player" : "Viewer",
      games,
      outsideDomain: !isAllowedAddress(p.email),
    };
  });
  all.sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
  const counts = {
    people: all.length,
    admins: all.filter((p) => p.role === "Admin").length,
    scorers: people.filter((p) => p.isScorer).length,
  };
  const needle = q?.trim().toLowerCase();
  const inGame = game
    ? new Set(
        (
          await db.registrationGame.findMany({
            where: { gameId: game.id },
            select: { registration: { select: { personId: true } } },
          })
        ).map((r) => r.registration.personId),
      )
    : null;
  const rows = all.filter(
    (p) =>
      (!inGame || inGame.has(p.id)) &&
      (!needle || p.name.toLowerCase().includes(needle) || p.email.includes(needle)),
  );
  const gameLabel = game ? `${GAME_SHORT[game.sport]} ${game.entryType.toLowerCase()}` : null;
  return { counts, rows, gameLabel };
}

// ───────────── cricket ─────────────

/**
 * The signed-in person's own cricket history, for their score card. Found by the
 * link the import made, else by their sign-in email. Nobody else's row is ever read here.
 */
export async function getMyCricketPlayer(viewer: { personId: string | null; email: string }) {
  const select = {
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
  } as const;
  const linked = viewer.personId
    ? await db.cricketPlayer.findUnique({ where: { personId: viewer.personId }, select })
    : null;
  return (
    linked ?? db.cricketPlayer.findUnique({ where: { email: viewer.email.toLowerCase() }, select })
  );
}

/**
 * The signed-in person's own totals from cricket scored in the app (25 Dec), for their score
 * card: finished matches they played in. Only their own line is returned.
 */
export async function getMyCricketHere(personId: string | null) {
  if (!personId) return null;
  const rows = await db.match.findMany({
    where: {
      status: "DONE",
      game: { sport: "CRICKET" },
      OR: [
        { entryA: { members: { some: { personId } } } },
        { entryB: { members: { some: { personId } } } },
      ],
    },
    select: { score: true },
  });
  return playerStats(rows.map((r) => cricketScore(r.score))).get(personId) ?? null;
}

/** This tournament's cricket game, for the cricket page's link (25 Dec). */
export async function getCricketGame(tournamentId: string | undefined) {
  if (!tournamentId) return null;
  const g = await db.game.findFirst({
    where: { tournamentId, sport: "CRICKET", status: { not: "COMING_SOON" } },
    select: { id: true, status: true, startsOn: true, _count: { select: { entries: true } } },
  });
  return g;
}
