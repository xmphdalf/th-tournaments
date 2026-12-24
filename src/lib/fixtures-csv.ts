/**
 * The fixtures as a CSV file (21 Dec): one row per match, for Excel, Google Sheets or a print-out.
 * Same facts as the view-only link: first names, times and places in the app's time zone, and results.
 */
import { formatDate, formatTime, localDayKey } from "@/lib/format";
import type { FixtureGame, FixtureRow, TournamentFixtures } from "@/lib/queries/site";
import { zoneLabel } from "@/lib/zone";

const STATUS: Record<string, string> = {
  LIVE: "Live",
  UPCOMING: "Upcoming",
  WAITING: "Waiting",
  DONE: "Done",
  WALKOVER: "Walkover",
};

const header = () => [
  "Game",
  "Round",
  "Day",
  "Date",
  `Time (${zoneLabel()})`,
  "Place",
  "Side A",
  "Side B",
  "Status",
  "Rounds",
  "Winner",
  "Note",
];

/**
 * One cell: quoted when it has a comma, quote or line break. A cell a spreadsheet would read as a
 * formula (=, +, -, @, tab) gets a leading apostrophe, so a name can never run as one.
 */
export function csvCell(value: string | null | undefined): string {
  let v = value ?? "";
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** "Table Tennis doubles" → "table-tennis-doubles". */
export function slug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** "th-office-games-dec-2026-fixtures.csv", or "…-table-tennis-doubles-fixtures.csv" for a part. */
export function fixturesFileName(name: string, part?: string): string {
  return `${[slug(name) || "tournament", part].filter(Boolean).join("-")}-fixtures.csv`;
}

export type FixtureItem = { m: FixtureRow; g: FixtureGame };

/**
 * Every game's matches today (app time zone), by time. A live match is always one of them, whichever day it
 * was set for: it can start early, or run past midnight.
 */
export function playingToday(games: FixtureGame[], now = new Date()): FixtureItem[] {
  const today = localDayKey(now);
  return games
    .flatMap((g) => g.matches.map((m) => ({ m, g })))
    .filter(
      ({ m }) => m.status === "LIVE" || (m.scheduledAt && localDayKey(m.scheduledAt) === today),
    )
    .sort(byTime);
}

const byTime = (x: FixtureItem, y: FixtureItem) => {
  const at = (d: Date | null) => d?.getTime() ?? Infinity;
  const [a, b] = [at(x.m.scheduledAt), at(y.m.scheduledAt)];
  return a === b ? 0 : a - b;
};

export type FixturePlayer = {
  /** In the address and file names: "rahul", "raj-n". */
  key: string;
  name: string;
  id: string;
  /** All their matches, across every game, by time. */
  items: FixtureItem[];
};

/**
 * Everyone with a match, by name, each with all their matches (find a player, 23 Dec). A round
 * they haven't reached yet isn't theirs until they're in it.
 */
export function playersOf(games: FixtureGame[]): FixturePlayer[] {
  const people = new Map<string, { name: string; items: FixtureItem[] }>();
  for (const g of games)
    for (const m of g.matches)
      for (const p of [...m.peopleA, ...m.peopleB]) {
        const one = people.get(p.id) ?? { name: p.name, items: [] };
        one.items.push({ m, g });
        people.set(p.id, one);
      }
  const used = new Map<string, number>();
  return [...people.entries()]
    .sort(([x, a], [y, b]) => a.name.localeCompare(b.name, "en") || (x < y ? -1 : 1))
    .map(([id, { name, items }]) => {
      const base = slug(name) || "player";
      // Two people whose full names are the same still get a page each.
      const n = (used.get(base) ?? 0) + 1;
      used.set(base, n);
      return { id, name, key: n > 1 ? `${base}-${n}` : base, items: items.sort(byTime) };
    });
}

/** One player's matches, one entry per match so the file reads by time. Null: nobody by that key. */
export function pickPlayer(data: TournamentFixtures, key: string): TournamentFixtures | null {
  const p = playersOf(data.games).find((x) => x.key === key);
  return p ? { ...data, games: p.items.map(({ m, g }) => ({ ...g, matches: [m] })) } : null;
}

/**
 * One tab's fixtures on the view-only link (23 Dec): one game by its slug, or "today" (every game's
 * matches today, app time zone). Null when there's no such game.
 */
export function pickFixtures(
  data: TournamentFixtures,
  part: string,
  now = new Date(),
): TournamentFixtures | null {
  if (part === "today") {
    // One entry per match, so the file reads by time, as the tab does.
    return {
      ...data,
      games: playingToday(data.games, now).map(({ m, g }) => ({ ...g, matches: [m] })),
    };
  }
  const games = data.games.filter((g) => slug(g.name) === part);
  return games.length ? { ...data, games } : null;
}

export function fixturesCsv(data: TournamentFixtures): string {
  const rows: string[][] = [header()];
  for (const g of data.games) {
    for (const m of g.matches) {
      const at = m.scheduledAt;
      // The status text's tail ("Kabir withdrew", "Nirav couldn't continue") goes in Note.
      const note = m.statusText.includes(" · ")
        ? m.statusText.slice(m.statusText.indexOf(" · ") + 3)
        : "";
      rows.push([
        g.name,
        m.round,
        at ? formatDate(at).split(" ")[0]! : "",
        at ? localDayKey(at) : "",
        at ? formatTime(at) : "",
        m.venue ?? "",
        m.a,
        m.b,
        STATUS[m.status] ?? m.status,
        m.score ?? "",
        m.winner ?? "",
        m.status === "LIVE" ? (m.liveNow ?? "") : /^\d+–\d+$/.test(note) ? "" : note,
      ]);
    }
  }
  // A byte order mark so Excel reads the names and the "–" in scores as UTF-8.
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
