/**
 * What the view-only link shows (mocks: Share-Fixtures, M-Share-Fixtures, Share-Print, 23 Dec):
 * a "Today" tab, then a tab per game, each with its line, live matches and matches by day; and
 * "Find a player" (Share-Print-Player), which shows one person's matches across every game.
 * Pure: every word is made here on the server, so the page only switches tabs and days.
 */
import type { MatchStatus, Sport } from "@/generated/prisma/client";
import { playersOf, playingToday, slug, type FixtureItem } from "@/lib/fixtures-csv";
import { formatCalendarDate, formatDate, formatTime, localDayKey } from "@/lib/format";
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
  /** Matches of several games together: rows name their game, and there are no day buttons. */
  mixed: boolean;
  days: ShareDay[];
  live: ShareLive[];
  /** Said in place of the list when the tab has no matches. */
  empty: string;
  /** Print the place beside the round, when the game plays in more than one. */
  places: boolean;
  /** The words on Download CSV and Print, and the phone's shorter ones. */
  exports: { csv: string; print: string; csvShort: string; printShort: string };
};

/** One name in "Find a player". Its matches are the tabs' own rows, by id, so none is sent twice. */
export type SharePlayer = {
  key: string;
  name: string;
  /** "TT doubles · Carrom doubles", under the name in the list. */
  games: string;
  /** "TT doubles with Satyam · Carrom doubles with Tejas". */
  line: string;
  matches: string[];
  /** A later round may still come: they're in the knockout, or the groups can send them there. */
  more: boolean;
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

/** "TT doubles", "Carrom singles", "Cricket". */
function tagOf(g: FixtureGame): ShareTag {
  if (g.sport === "CRICKET") return { text: SPORT_NAME.CRICKET, sport: g.sport };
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
    // The score is shown beside it already: "2–1", or cricket's "54/3 – 32/1".
    note: /^\d+–\d+$/.test(tail) || tail === m.score ? "" : tail,
    tag: tagOf(g),
  };
}

function liveOf(m: FixtureRow, g: FixtureGame): ShareLive {
  const [scoreA = "0", scoreB = "0"] = (m.score ?? "").split("–").map((x) => x.trim());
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
    const key = it.m.scheduledAt ? localDayKey(it.m.scheduledAt) : "";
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
  return [
    g.format ? FORMAT[g.format] : "",
    g.entryType === "DOUBLES" ? `${g.entries} ${g.entries === 1 ? "pair" : "pairs"}` : "",
    g.playLine,
    placesOf(g).join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The tabs, in order: only games with fixtures, so nobody opens an empty one. None at all until
 * the first fixtures are out. "Today" goes once the tournament has ended.
 */
export function shareTabs(t: TournamentFixtures, now = new Date()): ShareTab[] {
  const today = localDayKey(now);
  const games = t.games
    .filter((g) => g.matches.length > 0)
    .sort((x, y) => TAB_ORDER.indexOf(x.sport) - TAB_ORDER.indexOf(y.sport));
  if (games.length === 0) return [];
  const tabs: ShareTab[] = [];

  if (t.status !== "ENDED") {
    const all = games.flatMap((g) => g.matches.map((m) => ({ m, g })));
    const next = all
      .map((it) => it.m.scheduledAt)
      .filter((d): d is Date => d !== null && localDayKey(d) > today)
      .sort((x, y) => x.getTime() - y.getTime())[0];
    tabs.push({
      key: "today",
      label: "Today",
      title: `Today · ${formatDate(now)}`,
      line: "Every game playing today, by time.",
      mixed: true,
      days: daysOf(playingToday(games, now), today),
      live: all.filter((it) => it.m.status === "LIVE").map(({ m, g }) => liveOf(m, g)),
      empty: `No matches today.${next ? ` The next is ${formatDate(next)}, ${formatTime(next)}.` : ""}`,
      places: true,
      exports: {
        csv: "Download CSV · today",
        print: "Print today",
        csvShort: "CSV · today",
        printShort: "Print today",
      },
    });
  }

  for (const g of games) {
    tabs.push({
      key: slug(g.name),
      label: g.name,
      title: g.name,
      line: lineOf(g),
      mixed: false,
      days: daysOf(
        g.matches.map((m) => ({ m, g })),
        today,
      ),
      live: g.matches.filter((m) => m.status === "LIVE").map((m) => liveOf(m, g)),
      empty: "",
      places: placesOf(g).length > 1,
      exports: {
        csv: "Download CSV · this game",
        print: "Print this game",
        csvShort: "CSV · this game",
        printShort: "Print this game",
      },
    });
  }
  return tabs;
}

/** Everyone who can be found, by name. */
export function sharePlayers(t: TournamentFixtures): SharePlayer[] {
  const games = [...t.games].sort(
    (x, y) => TAB_ORDER.indexOf(x.sport) - TAB_ORDER.indexOf(y.sport),
  );
  return playersOf(games).map((p) => {
    // Their games in tab order, each with their partner's name.
    const partners = new Map<FixtureGame, Set<string>>();
    for (const g of games) {
      for (const { m } of p.items.filter((it) => it.g === g)) {
        const side = m.peopleA.some((x) => x.id === p.id) ? m.peopleA : m.peopleB;
        const with_ = partners.get(g) ?? new Set<string>();
        for (const x of side) if (x.id !== p.id) with_.add(x.name);
        partners.set(g, with_);
      }
    }
    const list = [...partners.entries()];
    return {
      key: p.key,
      name: p.name,
      games: list.map(([g]) => tagOf(g).text).join(" · "),
      line: list
        .map(([g, w]) => tagOf(g).text + (w.size ? ` with ${[...w].join(" and ")}` : ""))
        .join(" · "),
      matches: p.items.map((it) => it.m.id),
      more:
        t.status !== "ENDED" &&
        p.items.some(({ m, g }) => {
          const me = [...m.peopleA, ...m.peopleB].find((x) => x.id === p.id);
          if (me?.out || !m.counts) return false;
          // In a group: the knockout waits until every group match is played.
          if (m.stage === "GROUP") return g.matches.some((x) => x.seedOpen);
          return m.status !== "DONE" && m.status !== "WALKOVER" && m.round !== "Final";
        }),
    };
  });
}

/** One player's page: the same shape as a tab, put together from the game tabs' rows. */
export function playerTab(p: SharePlayer, tabs: ShareTab[]): ShareTab {
  const games = tabs.filter((t) => !t.mixed);
  const rows = new Map(
    games.flatMap((t) => t.days).flatMap((d) => d.rows.map((r) => [r.id, { d, r }])),
  );
  const days = new Map<string, ShareDay>();
  for (const id of p.matches) {
    const it = rows.get(id);
    if (!it) continue;
    const day = days.get(it.d.key) ?? { ...it.d, rows: [] };
    day.rows.push(it.r);
    days.set(it.d.key, day);
  }
  const mine = new Set(p.matches);
  return {
    key: p.key,
    label: p.name,
    title: p.name,
    line: p.line,
    mixed: true,
    days: [...days.values()],
    live: games.flatMap((t) => t.live).filter((m) => mine.has(m.id)),
    empty: "",
    places: true,
    exports: {
      csv: `Download CSV · ${p.name}`,
      print: `Print ${p.name}'s matches`,
      csvShort: `CSV · ${p.name}`,
      printShort: "Print matches",
    },
  };
}

/** What's found for the letters typed: names that start with them, ignoring capitals and accents. */
export function findPlayers(players: SharePlayer[], typed: string): SharePlayer[] {
  const plain = (s: string) =>
    s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");
  const q = plain(typed.trim());
  return q ? players.filter((p) => plain(p.name).startsWith(q)) : [];
}

/** Said in place of the tabs while no game has fixtures. */
export function noFixturesText(t: TournamentFixtures, now = new Date()): string {
  if (t.games.length === 0) return "No games are set up yet.";
  // startsOn is a calendar date (midnight UTC), so its own day is read, not the app time zone's.
  const starts = t.startsOn.toISOString().slice(0, 10) >= localDayKey(now);
  return `Fixtures aren't out yet.${starts ? ` It starts ${formatCalendarDate(t.startsOn)}.` : ""}`;
}

/** The tab to open: the one in the address, else Today when something plays, else the first game. */
export function firstTab(tabs: ShareTab[], asked?: string): string {
  if (asked && tabs.some((t) => t.key === asked)) return asked;
  const open = tabs.find((t) => t.days.length > 0 || t.live.length > 0) ?? tabs[0];
  return open?.key ?? "";
}
