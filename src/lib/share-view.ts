/**
 * What the view-only link shows (mocks: Share-Fixtures, M-Share-Fixtures, Share-Print, 23 Dec):
 * a "Today" tab, then a tab per game, each with its line, live matches and matches by day.
 * Pure: every word is made here on the server, so the page only switches tabs and days.
 */
import type { MatchStatus, Sport } from "@/generated/prisma/client";
import { playingToday, slug, type FixtureItem } from "@/lib/fixtures-csv";
import { formatCalendarDate, formatDate, formatTime, istDayKey } from "@/lib/format";
import { SPORT_NAME } from "@/lib/games";
import type { FixtureGame, FixtureRow, TournamentFixtures } from "@/lib/queries/site";

export type ShareTag = { text: string; sport: Sport };

export type ShareRow = {
  id: string;
  time: string;
  a: string;
  b: string;
  /** Bold: a known side that hasn't lost. */
  boldA: boolean;
  boldB: boolean;
  round: string;
  venue: string;
  status: MatchStatus;
  /** "2–1" once live or done. */
  score: string;
  /** "Kabir withdrew", "Nirav couldn't continue". */
  note: string;
  tag: ShareTag;
};

export type ShareLive = {
  id: string;
  a: string;
  b: string;
  scoreA: string;
  scoreB: string;
  where: string;
  /** "Round 2 · 7–5", "Round 1 in play". */
  now: string;
  tag: ShareTag;
};

export type ShareDay = {
  key: string;
  /** The day button: "Today", "Tue 29". */
  chip: string;
  /** "Today · Mon 28 Dec", "Tue 29 Dec", "Time to be set". */
  title: string;
  /** "Mon 28 Dec", for the print-out. */
  date: string;
  rows: ShareRow[];
};

export type ShareTab = {
  key: string;
  label: string;
  title: string;
  line: string;
  today: boolean;
  days: ShareDay[];
  live: ShareLive[];
  /** Said in place of the list when the tab has no matches. */
  empty: string;
  /** Print the place beside the round, when the game plays in more than one. */
  places: boolean;
};

const FORMAT: Record<string, string> = {
  KNOCKOUT: "Knockout",
  GROUPS_THEN_KNOCKOUT: "Groups, then knockout",
  ROUND_ROBIN: "Everyone plays everyone",
  ROUND_ROBIN_THEN_FINAL: "Everyone plays everyone, top 2 in a final",
  GROUPS: "Groups",
};

/** The order of the tabs in the mock. */
const TAB_ORDER: Sport[] = ["TABLE_TENNIS", "CARROM", "FOOSBALL", "PICKLEBALL"];

const STATUS_WORD: Record<MatchStatus, string> = {
  LIVE: "Live",
  UPCOMING: "Upcoming",
  WAITING: "Waiting",
  DONE: "Done",
  WALKOVER: "Walkover",
};
export const statusWord = (s: MatchStatus) => STATUS_WORD[s];

/** "TT doubles", "Carrom singles". */
function tagOf(g: FixtureGame): ShareTag {
  const sport = g.sport === "TABLE_TENNIS" ? "TT" : SPORT_NAME[g.sport];
  return { text: `${sport} ${g.entryType.toLowerCase()}`, sport: g.sport };
}

/** "Final · best of 5" when the final is longer than the matches before it. */
function roundOf(m: FixtureRow, g: FixtureGame): string {
  const longer = m.round === "Final" && g.matches.some((x) => x.bestOf < m.bestOf);
  return longer ? `Final · best of ${m.bestOf}` : m.round;
}

function rowOf(m: FixtureRow, g: FixtureGame): ShareRow {
  const cut = m.statusText.indexOf(" · ");
  const tail = cut < 0 ? "" : m.statusText.slice(cut + 3);
  const decided = m.status === "DONE" || m.status === "WALKOVER";
  return {
    id: m.id,
    time: m.scheduledAt ? formatTime(m.scheduledAt) : "",
    a: m.a,
    b: m.b,
    boldA: m.knownA && (!decided || m.winnerSide === "A"),
    boldB: m.knownB && (!decided || m.winnerSide === "B"),
    round: roundOf(m, g),
    venue: m.venue ?? "",
    status: m.status,
    score: m.score ?? "",
    note: /^\d+–\d+$/.test(tail) ? "" : tail,
    tag: tagOf(g),
  };
}

function liveOf(m: FixtureRow, g: FixtureGame): ShareLive {
  const [scoreA = "0", scoreB = "0"] = (m.score ?? "").split("–");
  const now = m.liveNow ?? "";
  return {
    id: m.id,
    a: m.a,
    b: m.b,
    scoreA: scoreA || "0",
    scoreB,
    where: [roundOf(m, g), m.venue].filter(Boolean).join(" · "),
    now: now && !now.includes(" · ") ? `${now} in play` : now,
    tag: tagOf(g),
  };
}

function daysOf(items: FixtureItem[], today: string): ShareDay[] {
  const days = new Map<string, FixtureItem[]>();
  for (const it of items) {
    const key = it.m.scheduledAt ? istDayKey(it.m.scheduledAt) : "";
    days.set(key, [...(days.get(key) ?? []), it]);
  }
  return [...days.entries()].map(([key, rows]) => {
    const date = key ? formatDate(rows[0]!.m.scheduledAt!) : "Time to be set";
    return {
      key: key || "later",
      chip: !key ? "No time yet" : key === today ? "Today" : date.split(" ").slice(0, 2).join(" "),
      title: key && key === today ? `Today · ${date}` : date,
      date,
      rows: rows.map(({ m, g }) => rowOf(m, g)),
    };
  });
}

const placesOf = (g: FixtureGame) =>
  [...new Set(g.matches.map((m) => m.venue).filter((v): v is string => Boolean(v)))].sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  );

function lineOf(g: FixtureGame): string {
  if (g.matches.length === 0) return "";
  return [
    g.format ? FORMAT[g.format] : "",
    g.entryType === "DOUBLES" ? `${g.entries} ${g.entries === 1 ? "pair" : "pairs"}` : "",
    g.playLine,
    placesOf(g).join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The tabs, in order. "Today" goes once the tournament has ended. */
export function shareTabs(t: TournamentFixtures, now = new Date()): ShareTab[] {
  const today = istDayKey(now);
  const games = [...t.games].sort(
    (x, y) => TAB_ORDER.indexOf(x.sport) - TAB_ORDER.indexOf(y.sport),
  );
  if (games.length === 0) return [];
  const tabs: ShareTab[] = [];

  if (t.status !== "ENDED") {
    const all = games.flatMap((g) => g.matches.map((m) => ({ m, g })));
    const next = all
      .map((it) => it.m.scheduledAt)
      .filter((d): d is Date => d !== null && istDayKey(d) > today)
      .sort((x, y) => x.getTime() - y.getTime())[0];
    tabs.push({
      key: "today",
      label: "Today",
      title: `Today · ${formatDate(now)}`,
      line: "Every game playing today, by time.",
      today: true,
      days: daysOf(playingToday(games, now), today),
      live: all.filter((it) => it.m.status === "LIVE").map(({ m, g }) => liveOf(m, g)),
      empty: `No matches today.${next ? ` The next is ${formatDate(next)}, ${formatTime(next)}.` : ""}`,
      places: true,
    });
  }

  for (const g of games) {
    tabs.push({
      key: slug(g.name),
      label: g.name,
      title: g.name,
      line: lineOf(g),
      today: false,
      days: daysOf(
        g.matches.map((m) => ({ m, g })),
        today,
      ),
      live: g.matches.filter((m) => m.status === "LIVE").map((m) => liveOf(m, g)),
      empty: `Fixtures aren't out yet${g.startsOn ? `. It starts ${formatCalendarDate(g.startsOn)}.` : "."}`,
      places: placesOf(g).length > 1,
    });
  }
  return tabs;
}

/** The tab to open: the one in the address, else Today when something plays, else the first game. */
export function firstTab(tabs: ShareTab[], asked?: string): string {
  if (asked && tabs.some((t) => t.key === asked)) return asked;
  const open = tabs.find((t) => t.days.length > 0 || t.live.length > 0) ?? tabs[0];
  return open?.key ?? "";
}
