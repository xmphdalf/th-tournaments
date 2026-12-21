/**
 * The fixtures as a CSV file (21 Dec): one row per match, for Excel, Google Sheets or a print-out.
 * Same facts as the view-only link: first names, times and places in IST, and results.
 */
import { formatDate, formatTime, istDayKey } from "@/lib/format";
import type { TournamentFixtures } from "@/lib/queries/site";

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

/** "th-office-games-dec-2026-fixtures.csv" */
export function fixturesFileName(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "tournament"}-fixtures.csv`;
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
