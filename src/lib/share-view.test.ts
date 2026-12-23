import { describe, expect, it } from "vitest";
import type { FixtureGame, FixtureRow, TournamentFixtures } from "./queries/site";
import {
  findPlayers,
  firstTab,
  noFixturesText,
  playerTab,
  sharePlayers,
  shareTabs,
} from "./share-view";

const now = new Date("2026-12-28T13:00:00Z"); // 6:30 pm IST, Mon 28 Dec
const row = (over: Partial<FixtureRow>): FixtureRow => ({
  id: "m",
  a: "Rahul & Satyam",
  b: "Dhruman & Tilak",
  round: "R1 1",
  venue: "Table 1",
  scheduledAt: new Date("2026-12-28T12:30:00Z"),
  status: "UPCOMING",
  statusText: "Upcoming",
  score: null,
  liveNow: null,
  winner: null,
  winnerSide: null,
  knownA: true,
  knownB: true,
  peopleA: [],
  peopleB: [],
  stage: "KNOCKOUT",
  counts: true,
  seedOpen: false,
  bestOf: 3,
  ...over,
});
const game = (over: Partial<FixtureGame>): FixtureGame => ({
  id: "g",
  name: "Table Tennis doubles",
  sport: "TABLE_TENNIS",
  entryType: "DOUBLES",
  status: "RUNNING",
  format: "KNOCKOUT",
  startsOn: null,
  entries: 11,
  playLine: "best of 3 rounds, final best of 5",
  matches: [row({})],
  ...over,
});
const tour = (games: FixtureGame[], over: Partial<TournamentFixtures> = {}) => ({
  id: "t",
  name: "TH Khel Mahakumbh 2026",
  startsOn: new Date("2026-12-28"),
  endsOn: new Date("2026-12-31"),
  status: "RUNNING" as const,
  anyLive: false,
  games,
  ...over,
});
const carrom = (matches: FixtureRow[]) =>
  game({
    name: "Carrom doubles",
    sport: "CARROM",
    entries: 14,
    playLine: "pick the winner · 1 round, semis and final best of 3",
    matches,
  });

describe("view-only link tabs", () => {
  it("Today first, then a tab per game in the mock's order", () => {
    const foos = game({ name: "Foosball doubles", sport: "FOOSBALL" });
    expect(shareTabs(tour([foos, carrom([row({})]), game({})]), now).map((t) => t.label)).toEqual([
      "Today",
      "Table Tennis doubles",
      "Carrom doubles",
      "Foosball doubles",
    ]);
  });

  it("the game line names pairs, match length and every place once", () => {
    const [, tt, c] = shareTabs(
      tour([game({}), carrom([row({ venue: "Carrom 2" }), row({ venue: "Carrom 1" })])]),
      now,
    );
    expect(tt!.line).toBe("Knockout · 11 pairs · best of 3 rounds, final best of 5 · Table 1");
    expect(tt!.places).toBe(false);
    expect(c!.line).toBe(
      "Knockout · 14 pairs · pick the winner · 1 round, semis and final best of 3 · Carrom 1, Carrom 2",
    );
    expect(c!.places).toBe(true);
  });

  it("splits a game by day, with short day buttons", () => {
    const [today, tt] = shareTabs(
      tour([
        game({
          matches: [
            row({}),
            row({ scheduledAt: new Date("2026-12-29T12:30:00Z") }),
            row({ scheduledAt: null }),
          ],
        }),
      ]),
      now,
    );
    expect(tt!.days.map((d) => [d.chip, d.title])).toEqual([
      ["Today", "Today · Mon 28 Dec"],
      ["Tue 29", "Tue 29 Dec"],
      ["No time yet", "Time to be set"],
    ]);
    expect(today!.days.flatMap((d) => d.rows)).toHaveLength(1);
  });

  it("bold is for known sides that haven't lost", () => {
    const [, tt] = shareTabs(
      tour([
        game({
          matches: [
            row({
              status: "DONE",
              statusText: "Done · 2–0",
              score: "2–0",
              winner: "Rahul & Satyam",
              winnerSide: "A",
            }),
            row({ status: "WAITING", b: "Winner of R1 2", knownB: false }),
            row({
              status: "WALKOVER",
              statusText: "Walkover · Dhruman & Tilak withdrew",
              winner: "Rahul & Satyam",
              winnerSide: "A",
            }),
            row({ status: "WALKOVER", statusText: "Walkover · Neither turned up" }),
            row({ statusText: "Upcoming · Waiting for the organiser" }),
            row({ round: "Final", bestOf: 5 }),
          ],
        }),
      ]),
      now,
    );
    const rows = tt!.days[0]!.rows;
    expect(rows.map((r) => [r.boldA, r.boldB])).toEqual([
      [true, false],
      [true, false],
      [true, false],
      [false, false],
      [true, true],
      [true, true],
    ]);
    expect(rows.map((r) => r.note)).toEqual([
      "",
      "",
      "Dhruman & Tilak withdrew",
      "Neither turned up",
      "Waiting for the organiser",
      "",
    ]);
    expect(rows[5]!.round).toBe("Final · best of 5");
  });

  it("live cards split the score and say the round in play", () => {
    const live = { status: "LIVE" as const, score: "1–0" };
    const [today, tt, c] = shareTabs(
      tour([
        game({ matches: [row({ ...live, liveNow: "Round 2 · 7–5" })] }),
        carrom([row({ ...live, score: "0–0", liveNow: "Round 1" })]),
      ]),
      now,
    );
    expect(tt!.live[0]).toMatchObject({ scoreA: "1", scoreB: "0", now: "Round 2 · 7–5" });
    expect(c!.live[0]).toMatchObject({ scoreA: "0", scoreB: "0", now: "Round 1 in play" });
    expect(today!.live.map((m) => m.tag.text)).toEqual(["TT doubles", "Carrom doubles"]);
  });

  it("before it starts: Today says what's next, and the first game opens", () => {
    const tabs = shareTabs(tour([game({})]), new Date("2026-12-23T05:00:00Z"));
    expect(tabs[0]!.empty).toBe("No matches today. The next is Mon 28 Dec, 6:00 pm.");
    expect(firstTab(tabs)).toBe("table-tennis-doubles");
  });

  it("opens the tab in the address, else Today, and has no Today once ended", () => {
    const tabs = shareTabs(tour([game({}), carrom([row({})])]), now);
    expect(firstTab(tabs)).toBe("today");
    expect(firstTab(tabs, "carrom-doubles")).toBe("carrom-doubles");
    expect(firstTab(tabs, "nope")).toBe("today");
    expect(shareTabs(tour([game({})], { status: "ENDED" }), now)[0]!.label).toBe(
      "Table Tennis doubles",
    );
  });

  it("a game gets a tab once it has fixtures", () => {
    const none = game({ name: "Foosball singles", sport: "FOOSBALL", matches: [] });
    expect(shareTabs(tour([none, game({})]), now).map((t) => t.label)).toEqual([
      "Today",
      "Table Tennis doubles",
    ]);
    // Its old address opens the usual tab instead.
    expect(firstTab(shareTabs(tour([none, game({})]), now), "foosball-singles")).toBe("today");
  });

  it("no fixtures anywhere: no tabs, one line saying when it starts", () => {
    const t = tour([game({ matches: [] })]);
    const before = new Date("2026-12-23T08:00:00Z");
    expect(shareTabs(t, before)).toEqual([]);
    expect(noFixturesText(t, before)).toBe("Fixtures aren't out yet. It starts Mon 28 Dec.");
    // 7 pm UTC on the 28th is already the 29th in India: it has started.
    expect(noFixturesText(t, new Date("2026-12-28T19:00:00Z"))).toBe("Fixtures aren't out yet.");
    expect(noFixturesText(tour([]), before)).toBe("No games are set up yet.");
  });

  it("marks the winner by side, even when both sides read the same", () => {
    const raj = {
      status: "DONE" as const,
      a: "Raj",
      b: "Raj",
      winner: "Raj",
      winnerSide: "B" as const,
    };
    const [, tt] = shareTabs(tour([game({ matches: [row(raj)] })]), now);
    expect([tt!.days[0]!.rows[0]!.boldA, tt!.days[0]!.rows[0]!.boldB]).toEqual([false, true]);
  });

  it("a live match is in Today's list, whichever day it was set for", () => {
    const early = row({ status: "LIVE", scheduledAt: new Date("2026-12-29T12:30:00Z") });
    const [today] = shareTabs(tour([game({ matches: [early] })]), now);
    expect(today!.live).toHaveLength(1);
    expect(today!.days.map((d) => d.title)).toEqual(["Tue 29 Dec"]);
  });
});

describe("find a player", () => {
  const p = (name: string, id = name) => ({ id, name, out: false });
  const at = (day: number, h: number) => new Date(Date.UTC(2026, 11, day, h, 30));
  const tt = game({
    matches: [
      row({
        id: "tt1",
        status: "LIVE",
        score: "1–0",
        liveNow: "Round 2 · 7–5",
        peopleA: [p("Rahul"), p("Satyam")],
        peopleB: [p("Dhruman"), p("Tilak")],
        scheduledAt: at(28, 13),
      }),
      row({ id: "tt9", status: "WAITING", knownA: false, knownB: false, scheduledAt: at(30, 13) }),
    ],
  });
  const cd = carrom([
    row({ id: "cd2", peopleA: [p("Uzma")], peopleB: [p("Rahul"), p("Tejas")], scheduledAt: null }),
    row({
      id: "cd1",
      peopleA: [p("Rajesh")],
      peopleB: [p("Rahul"), p("Tejas")],
      scheduledAt: at(28, 12),
    }),
  ]);
  const t = tour([cd, tt]);
  const players = sharePlayers(t);
  const rahul = players.find((x) => x.key === "rahul")!;

  it("lists everyone once, by name, with their games and partners", () => {
    expect(players.map((x) => x.name)).toEqual([
      "Dhruman",
      "Rahul",
      "Rajesh",
      "Satyam",
      "Tejas",
      "Tilak",
      "Uzma",
    ]);
    expect(rahul.games).toBe("TT doubles · Carrom doubles");
    expect(rahul.line).toBe("TT doubles with Satyam · Carrom doubles with Tejas");
    expect(players.find((x) => x.key === "uzma")!.line).toBe("Carrom doubles");
  });

  it("shows only their matches, across games, by time, with no time last", () => {
    const tab = playerTab(rahul, shareTabs(t, now));
    expect(tab.days.map((d) => [d.title, d.rows.map((r) => r.id)])).toEqual([
      ["Today · Mon 28 Dec", ["cd1", "tt1"]],
      ["Time to be set", ["cd2"]],
    ]);
    expect(tab.live.map((m) => m.id)).toEqual(["tt1"]);
    expect(tab.mixed).toBe(true);
    expect(tab.exports.print).toBe("Print Rahul's matches");
  });

  it("finds by the start of the name, ignoring capitals, spaces and accents", () => {
    const names = (q: string) => findPlayers(players, q).map((x) => x.name);
    expect(names("ra")).toEqual(["Rahul", "Rajesh"]);
    expect(names("  RAH ")).toEqual(["Rahul"]);
    expect(names("hul")).toEqual([]);
    expect(names(" ")).toEqual([]);
    const [zoe] = sharePlayers(tour([game({ matches: [row({ peopleA: [p("Zoë")] })] })]));
    expect(findPlayers([zoe!], "zoe")).toHaveLength(1);
  });

  it("keeps two people apart: shared first names, and even the same full name", () => {
    const two = tour([
      game({
        matches: [
          row({ id: "a", peopleA: [p("Raj N.", "1")], peopleB: [p("Raj L.", "2")] }),
          row({ id: "b", peopleA: [p("Amit", "3")], peopleB: [p("Amit", "4")] }),
          row({ id: "c", peopleA: [p("Amit", "4")], peopleB: [p("राज", "5")] }),
        ],
      }),
    ]);
    expect(sharePlayers(two).map((x) => [x.key, x.matches])).toEqual([
      ["amit", ["b"]],
      ["amit-2", ["b", "c"]],
      ["raj-l", ["a"]],
      ["raj-n", ["a"]],
      ["player", ["c"]],
    ]);
  });

  it("says later rounds can come only while they can", () => {
    const more = (over: Partial<FixtureRow>, g: Partial<FixtureGame> = {}, ended = false) =>
      sharePlayers(
        tour([game({ ...g, matches: [row({ peopleA: [p("Rahul")], ...over })] })], {
          status: ended ? "ENDED" : "RUNNING",
        }),
      )[0]!.more;
    expect(more({})).toBe(true);
    expect(more({ status: "WAITING" })).toBe(true);
    expect(more({ status: "DONE" })).toBe(false);
    expect(more({ round: "Final" })).toBe(false);
    expect(more({}, {}, true)).toBe(false);
  });

  it("from a group, until the knockout is filled in, and never for a friendly", () => {
    const seed = row({ id: "sf", status: "WAITING", seedOpen: true });
    const more = (mine: Partial<FixtureRow>, rest: FixtureRow[], out = false) =>
      sharePlayers(
        tour([game({ matches: [row({ peopleA: [{ ...p("Rahul"), out }], ...mine }), ...rest] })]),
      )[0]!.more;
    // Their own group matches are played, others' aren't: they may still go through.
    expect(more({ stage: "GROUP", status: "DONE" }, [seed])).toBe(true);
    expect(more({ stage: "GROUP", status: "DONE" }, [seed], true)).toBe(false);
    expect(more({ stage: "GROUP" }, [])).toBe(false);
    expect(more({ counts: false, round: "Friendly" }, [])).toBe(false);
  });
});
