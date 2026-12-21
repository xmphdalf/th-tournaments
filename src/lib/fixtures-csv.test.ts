import { describe, expect, it } from "vitest";
import { csvCell, fixturesCsv, fixturesFileName } from "./fixtures-csv";
import type { FixtureRow, TournamentFixtures } from "./queries/site";

const row = (over: Partial<FixtureRow>): FixtureRow => ({
  id: "m",
  a: "Dev",
  b: "Neha",
  round: "QF 1",
  venue: "TT table 1",
  // 12:30 UTC = 6:00 pm IST, Mon 28 Dec 2026
  scheduledAt: new Date("2026-12-28T12:30:00Z"),
  status: "UPCOMING",
  statusText: "Upcoming",
  score: null,
  liveNow: null,
  winner: null,
  ...over,
});

const data = (matches: FixtureRow[]): TournamentFixtures => ({
  id: "t",
  name: "TH Khel Mahakumbh 2026",
  startsOn: new Date("2026-12-28"),
  endsOn: new Date("2026-12-31"),
  status: "RUNNING",
  anyLive: false,
  games: [
    {
      id: "g",
      name: "Table Tennis singles",
      sport: "TABLE_TENNIS",
      entryType: "SINGLES",
      status: "RUNNING",
      format: "KNOCKOUT",
      startsOn: null,
      matches,
    },
  ],
});

const lines = (csv: string) =>
  csv
    .replace(/^\uFEFF/, "")
    .trimEnd()
    .split("\r\n");

describe("fixtures CSV", () => {
  it("starts with a byte order mark and a header", () => {
    const csv = fixturesCsv(data([]));
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(lines(csv)).toEqual([
      "Game,Round,Day,Date,Time (IST),Place,Side A,Side B,Status,Rounds,Winner,Note",
    ]);
  });

  it("writes one row per match, times in IST", () => {
    expect(lines(fixturesCsv(data([row({})])))[1]).toBe(
      "Table Tennis singles,QF 1,Mon,2026-12-28,6:00 pm,TT table 1,Dev,Neha,Upcoming,,,",
    );
  });

  it("gives the result, the winner and a walkover's reason", () => {
    const csv = lines(
      fixturesCsv(
        data([
          row({ status: "DONE", statusText: "Done · 2–1", score: "2–1", winner: "Dev" }),
          row({ status: "WALKOVER", statusText: "Walkover · Neha withdrew", winner: "Dev" }),
          row({
            status: "LIVE",
            statusText: "Live · 1–0",
            score: "1–0",
            liveNow: "Round 2 · 7–5",
          }),
          row({
            status: "DONE",
            statusText: "Done · Neha couldn't continue",
            score: "1–0",
            winner: "Dev",
          }),
        ]),
      ),
    );
    expect(csv[1]).toMatch(/,Done,2–1,Dev,$/);
    expect(csv[2]).toMatch(/,Walkover,,Dev,Neha withdrew$/);
    expect(csv[3]).toMatch(/,Live,1–0,,Round 2 · 7–5$/);
    expect(csv[4]).toMatch(/,Done,1–0,Dev,Neha couldn't continue$/);
  });

  it("leaves the time empty for a match without one", () => {
    expect(lines(fixturesCsv(data([row({ scheduledAt: null, venue: null })])))[1]).toBe(
      "Table Tennis singles,QF 1,,,,,Dev,Neha,Upcoming,,,",
    );
  });

  it("quotes commas and quotes, and never lets a cell run as a formula", () => {
    expect(csvCell('Meera "M" & Aditya')).toBe('"Meera ""M"" & Aditya"');
    expect(csvCell("Winner of QF 1, QF 2")).toBe('"Winner of QF 1, QF 2"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("@sum")).toBe("'@sum");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell(null)).toBe("");
  });

  it("names the file after the tournament", () => {
    expect(fixturesFileName("TH Office Games · Dec 2026")).toBe(
      "th-office-games-dec-2026-fixtures.csv",
    );
    expect(fixturesFileName("···")).toBe("tournament-fixtures.csv");
  });
});
