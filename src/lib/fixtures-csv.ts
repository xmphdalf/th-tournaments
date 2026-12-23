/**
 * The fixtures as a CSV file (21 Dec): one row per match, for Excel, Google Sheets or a print-out.
 * Same facts as the view-only link: first names, times and places in IST, and results.
 */
import { formatDate, formatTime, istDayKey } from "@/lib/format";
import type { FixtureGame, FixtureRow, TournamentFixtures } from "@/lib/queries/site";

const STATUS: Record<string, string> = {
  LIVE: "Live",
  UPCOMING: "Upcoming",
  WAITING: "Waiting",
  DONE: "Done",
  WALKOVER: "Walkover",
};

const HEADER = [
  "Game",
  "Round",
  "Day",
  "Date",
  "Time (IST)",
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
 * Every game's matches today (IST), by time. A live match is always one of them, whichever day it
 * was set for: it can start early, or run past midnight.
 */
export function playingToday(games: FixtureGame[], now = new Date()): FixtureItem[] {
  const today = istDayKey(now);
  const at = (d: Date | null) => d?.getTime() ?? Infinity;
  return games
    .flatMap((g) => g.matches.map((m) => ({ m, g })))
    .filter(({ m }) => m.status === "LIVE" || (m.scheduledAt && istDayKey(m.scheduledAt) === today))
    .sort((x, y) => {
      const [a, b] = [at(x.m.scheduledAt), at(y.m.scheduledAt)];
      return a === b ? 0 : a - b;
    });
}

/**
 * One tab's fixtures on the view-only link (23 Dec): one game by its slug, or "today" (every game's
 * matches today, IST). Null when there's no such game.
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
  const rows: string[][] = [HEADER];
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
        at ? istDayKey(at) : "",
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
