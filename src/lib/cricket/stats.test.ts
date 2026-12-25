import { describe, expect, it } from "vitest";
import { reduce, type MatchEvent, type MatchInfo } from "@/lib/scoring/reduce";
import type { CricketScore } from "@/lib/scoring/cricket";
import {
  bestBowling,
  bestKnock,
  economy,
  playerStats,
  strikeRate,
  topBatters,
  topBowlers,
} from "./stats";

const info: MatchInfo = {
  sport: "CRICKET",
  bestOf: 1,
  bothSidesKnown: true,
  rules: { target: 1, players: 4, bowlerOvers: 0, lastBatter: false },
  teams: { A: ["a1", "a2", "a3", "a4"], B: ["b1", "b2", "b3", "b4"] },
};

type Input = MatchEvent extends infer E
  ? E extends MatchEvent
    ? Omit<E, "seq" | "at">
    : never
  : never;

/** A one-over-a-side match, scored in Detailed. */
function played(): CricketScore {
  const at = new Date("2026-12-01T13:00:00Z");
  const e: Input[] = [
    { type: "START", mode: "DETAILED", first: "A" },
    { type: "BALL", runs: 6, striker: "a1", nonStriker: "a2", bowler: "b1" },
    { type: "BALL", runs: 4, striker: "a1", nonStriker: "a2", bowler: "b1" },
    {
      type: "BALL",
      runs: 0,
      striker: "a1",
      nonStriker: "a2",
      bowler: "b1",
      wicket: { kind: "CAUGHT", fielder: "b2" },
    },
    { type: "BALL", runs: 1, striker: "a3", nonStriker: "a2", bowler: "b1" },
    { type: "BALL", runs: 0, extra: "WD", striker: "a2", nonStriker: "a3", bowler: "b1" },
    { type: "BALL", runs: 2, striker: "a2", nonStriker: "a3", bowler: "b1" },
    { type: "BALL", runs: 0, striker: "a2", nonStriker: "a3", bowler: "b1" },
    { type: "GAME_END" },
    { type: "BALL", runs: 1, striker: "b1", nonStriker: "b2", bowler: "a4" },
    {
      type: "BALL",
      runs: 0,
      striker: "b2",
      nonStriker: "b1",
      bowler: "a4",
      wicket: { kind: "STUMPED", fielder: "a1" },
    },
  ];
  const events = e.map((x, i) => ({ ...x, seq: i + 1, at }) as MatchEvent);
  return reduce(info, events).score!.cricket!;
}

describe("player totals from scored cricket", () => {
  it("adds up batting, bowling and fielding from the cards", () => {
    const stats = playerStats([played(), null]);
    expect(stats.get("a1")).toMatchObject({
      matches: 1,
      innings: 1,
      runs: 10,
      ballsFaced: 3,
      notOuts: 0,
      highest: 10,
      highestNotOut: false,
      fours: 1,
      sixes: 1,
      stumpings: 1,
    });
    expect(stats.get("a2")).toMatchObject({ runs: 2, ballsFaced: 2, notOuts: 1, highest: 2 });
    expect(stats.get("b1")).toMatchObject({
      wickets: 1,
      ballsBowled: 6,
      runsConceded: 14, // 6 + 4 + 1 + wide 1 + 2
      best: { wickets: 1, runs: 14 },
      runs: 1,
    });
    expect(stats.get("b2")).toMatchObject({ catches: 1, runs: 0, innings: 1 });
    expect(stats.get("a4")).toMatchObject({ wickets: 1, ballsBowled: 2, runsConceded: 1 });
  });

  it("adds a second match, keeping the best knock and the best bowling", () => {
    const stats = playerStats([played(), played()]);
    expect(stats.get("a1")).toMatchObject({ matches: 2, innings: 2, runs: 20, highest: 10 });
    expect(bestKnock(stats.get("a2")!)).toBe("2*");
    expect(bestBowling(stats.get("b1")!)).toBe("1/14");
  });

  it("ranks the leaders", () => {
    const stats = playerStats([played()]);
    expect(topBatters(stats).map((p) => p.id)).toEqual(["a1", "a2", "a3", "b1"]);
    // Same wickets: the cheaper bowler first.
    expect(topBowlers(stats).map((p) => p.id)).toEqual(["a4", "b1"]);
    expect(topBatters(new Map())).toEqual([]);
  });

  it("formats rates", () => {
    expect(strikeRate(10, 3)).toBe("333");
    expect(strikeRate(0, 0)).toBe("–");
    expect(economy(14, 6)).toBe("14.00");
    expect(economy(1, 0)).toBe("–");
  });
});
