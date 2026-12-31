import { describe, expect, it } from "vitest";
import {
  isFresh,
  matchOverWinner,
  nextUndo,
  reduce,
  ScoringError,
  type MatchEvent,
  type MatchInfo,
  type Sport,
} from "./reduce";
import type { Side } from "./types";

type Input = MatchEvent extends infer E
  ? E extends MatchEvent
    ? Omit<E, "seq" | "at">
    : never
  : never;

const T0 = new Date("2026-12-01T09:10:00Z");

/** A tiny scorer: appends events the way the API does (UNDO targets the last step). */
function scorer(sport: Sport, bestOf = 3, bothSidesKnown = true) {
  const match: MatchInfo = { sport, bestOf, bothSidesKnown };
  const events: MatchEvent[] = [];
  const api = {
    match,
    events,
    add(e: Input) {
      const seq = events.length + 1;
      const event = { ...e, seq, at: new Date(T0.getTime() + seq * 1000) } as MatchEvent;
      reduce(match, [...events, event]); // throws like the API would
      events.push(event);
      return api;
    },
    points(...sides: Side[]) {
      for (const side of sides) api.add({ type: "POINT", side });
      return api;
    },
    many(side: Side, n: number) {
      return api.points(...Array<Side>(n).fill(side));
    },
    undo() {
      const undoesSeq = nextUndo(match, events);
      if (undoesSeq === null) throw new ScoringError("nothing to undo");
      return api.add({ type: "UNDO", undoesSeq });
    },
    get p() {
      return reduce(match, events);
    },
  };
  return api;
}

describe("before the match", () => {
  it("is Upcoming with both sides known, Waiting otherwise, with no score", () => {
    expect(reduce({ sport: "TABLE_TENNIS", bestOf: 3, bothSidesKnown: true }, [])).toEqual({
      status: "UPCOMING",
      winner: null,
      score: null,
      startedAt: null,
      finishedAt: null,
      noShowAt: null,
    });
    expect(scorer("TABLE_TENNIS", 3, false).p.status).toBe("WAITING");
  });

  it("can't start a Waiting match or score before Start", () => {
    expect(() => scorer("TABLE_TENNIS", 3, false).add({ type: "START", mode: "SIMPLE" })).toThrow(
      ScoringError,
    );
    expect(() => scorer("TABLE_TENNIS").points("A")).toThrow("Start the match first.");
  });

  it("asks who starts first, except TT Simple and foosball", () => {
    expect(() => scorer("TABLE_TENNIS").add({ type: "START", mode: "DETAILED" })).toThrow(
      "Pick who starts first.",
    );
    expect(() => scorer("PICKLEBALL").add({ type: "START", mode: "SIMPLE" })).toThrow();
    expect(() => scorer("CARROM").add({ type: "START", mode: "SIMPLE" })).toThrow();
    expect(scorer("TABLE_TENNIS").add({ type: "START", mode: "SIMPLE" }).p.status).toBe("LIVE");
    expect(scorer("FOOSBALL").add({ type: "START", mode: "SIMPLE" }).p.score?.serving).toBeNull();
  });

  it("goes Live at Start with 0–0 and the start time", () => {
    const s = scorer("TABLE_TENNIS").add({ type: "START", mode: "DETAILED", first: "B" });
    expect(s.p.status).toBe("LIVE");
    expect(s.p.startedAt).toEqual(new Date(T0.getTime() + 1000));
    expect(s.p.score).toEqual({
      mode: "DETAILED",
      games: [],
      current: { a: 0, b: 0 },
      serving: "B",
    });
    expect(() => s.add({ type: "START", mode: "SIMPLE" })).toThrow("already started");
  });
});

describe("no-show report", () => {
  it("records the report and blocks Start until the admin decides", () => {
    const s = scorer("FOOSBALL").add({ type: "NO_SHOW", missing: ["B"] });
    expect(s.p.status).toBe("UPCOMING");
    expect(s.p.noShowAt).toEqual(new Date(T0.getTime() + 1000));
    expect(() => s.add({ type: "START", mode: "SIMPLE" })).toThrow("waiting for the organiser");
    expect(() => s.add({ type: "NO_SHOW", missing: ["A", "B"] })).toThrow();
  });

  it("is closed by Reschedule or Replace", () => {
    const r = scorer("FOOSBALL")
      .add({ type: "NO_SHOW", missing: ["B"] })
      .add({ type: "RESCHEDULE" });
    expect(r.p.noShowAt).toBeNull();
    expect(r.add({ type: "START", mode: "SIMPLE" }).p.status).toBe("LIVE");
    const p = scorer("FOOSBALL")
      .add({ type: "NO_SHOW", missing: ["A"] })
      .add({ type: "REPLACE" });
    expect(p.p.noShowAt).toBeNull();
  });

  it("can't be reported once the match has started", () => {
    const s = scorer("FOOSBALL").add({ type: "START", mode: "SIMPLE" });
    expect(() => s.add({ type: "NO_SHOW", missing: ["A"] })).toThrow();
  });
});

describe("table tennis", () => {
  const start = (mode: "SIMPLE" | "DETAILED" = "DETAILED", bestOf = 3) =>
    scorer("TABLE_TENNIS", bestOf).add({ type: "START", mode, first: "A" });

  it("wins a game 11–9 and waits for Start game 2", () => {
    const s = start().many("A", 9).many("B", 9).many("A", 2);
    expect(s.p.score?.games).toEqual([{ a: 11, b: 9 }]);
    expect(s.p.score?.current).toBeNull();
    expect(s.p.score?.serving).toBeNull();
    expect(s.p.status).toBe("LIVE");
    expect(() => s.points("A")).toThrow("Start the next round.");
    s.add({ type: "GAME_END" });
    expect(s.p.score?.current).toEqual({ a: 0, b: 0 });
  });

  it("plays deuce to 14–12", () => {
    const s = start().many("A", 10).many("B", 10).points("A", "B", "A", "B", "A", "A");
    expect(s.p.score?.games).toEqual([{ a: 14, b: 12 }]);
  });

  it("changes serve every 2 points, every point from 10–10, and alternates each game", () => {
    const s = start();
    expect(s.p.score?.serving).toBe("A");
    s.points("A");
    expect(s.p.score?.serving).toBe("A");
    s.points("B");
    expect(s.p.score?.serving).toBe("B");
    s.many("A", 9).many("B", 9); // 10–10
    expect(s.p.score?.serving).toBe("A");
    s.points("A");
    expect(s.p.score?.serving).toBe("B");
    s.points("A").add({ type: "GAME_END" });
    expect(s.p.score?.serving).toBe("B"); // game 2: B serves first
  });

  it("decides best of 3, then Finish & publish makes it Done with the winner", () => {
    const s = start()
      .many("A", 11)
      .add({ type: "GAME_END" })
      .many("B", 11)
      .add({ type: "GAME_END" })
      .many("A", 11);
    expect(s.p.score?.games).toEqual([
      { a: 11, b: 0 },
      { a: 0, b: 11 },
      { a: 11, b: 0 },
    ]);
    expect(s.p.status).toBe("LIVE");
    expect(s.p.winner).toBeNull();
    expect(matchOverWinner(s.p.score!, 3)).toBe("A");
    expect(() => s.add({ type: "GAME_END" })).toThrow("no next round");
    expect(() => s.points("A")).toThrow("Finish & publish");
    s.add({ type: "PUBLISH" });
    expect(s.p.status).toBe("DONE");
    expect(s.p.winner).toBe("A");
    expect(s.p.finishedAt).toEqual(s.events.at(-1)!.at);
  });

  it("plays a group match of 1 game and a best-of-5 final", () => {
    expect(start("SIMPLE", 1).many("B", 11).add({ type: "PUBLISH" }).p.winner).toBe("B");
    const f = start("SIMPLE", 5);
    for (let g = 0; g < 2; g++) f.many("A", 11).add({ type: "GAME_END" });
    expect(() => f.add({ type: "PUBLISH" })).toThrow("isn't over yet");
    f.many("A", 11);
    expect(f.add({ type: "PUBLISH" }).p.winner).toBe("A");
  });

  it("can't publish before the match is over or score after publishing", () => {
    const s = start("SIMPLE", 1);
    expect(() => s.add({ type: "PUBLISH" })).toThrow("isn't over yet");
    s.many("A", 11).add({ type: "PUBLISH" });
    expect(() => s.points("A")).toThrow("Only an admin can change it.");
    expect(() => s.undo()).toThrow();
    expect(() => s.add({ type: "MODE_CHANGE", mode: "SIMPLE" })).toThrow();
  });

  it("gives the same result in Simple and Detailed, and switching keeps the score", () => {
    const rallies: Side[] = ["A", "B", "B", "A", "A", "A", "B", "A", "A", "A", "A", "B", "A", "A"];
    const simple = scorer("TABLE_TENNIS")
      .add({ type: "START", mode: "SIMPLE" })
      .points(...rallies);
    const detailed = start().points(...rallies);
    const switched = start().points(...rallies.slice(0, 5));
    switched.add({ type: "MODE_CHANGE", mode: "SIMPLE" }).points(...rallies.slice(5));
    expect(simple.p.score?.games).toEqual(detailed.p.score?.games);
    expect(simple.p.score?.current).toEqual(detailed.p.score?.current);
    expect(switched.p.score?.games).toEqual(detailed.p.score?.games);
    expect(switched.p.score?.mode).toBe("SIMPLE");
  });
});

describe("undo", () => {
  it("takes back points one by one", () => {
    const s = scorer("TABLE_TENNIS").add({ type: "START", mode: "SIMPLE" }).points("A", "B", "A");
    s.undo();
    expect(s.p.score?.current).toEqual({ a: 1, b: 1 });
    s.undo().undo();
    expect(s.p.score?.current).toEqual({ a: 0, b: 0 });
    expect(nextUndo(s.match, s.events)).toBeNull();
    expect(() => s.undo()).toThrow();
    expect(s.p.status).toBe("LIVE"); // Start itself is not undone
  });

  it("works across a game boundary: Start game 2, then the winning point", () => {
    const s = scorer("TABLE_TENNIS")
      .add({ type: "START", mode: "DETAILED", first: "A" })
      .many("A", 10)
      .many("B", 8);
    const before = s.p;
    s.points("A").add({ type: "GAME_END" }).points("B");
    s.undo(); // last point of game 2
    expect(s.p.score?.current).toEqual({ a: 0, b: 0 });
    s.undo(); // "Start game 2" → back to "Game 1 over"
    expect(s.p.score?.current).toBeNull();
    expect(s.p.score?.games).toEqual([{ a: 11, b: 8 }]);
    s.undo(); // the winning point → back in game 1
    expect(s.p).toEqual(before);
    s.points("B");
    expect(s.p.score?.current).toEqual({ a: 10, b: 9 });
  });

  it("restores exactly after mode changes in between", () => {
    const s = scorer("TABLE_TENNIS").add({ type: "START", mode: "SIMPLE" }).points("A");
    s.add({ type: "MODE_CHANGE", mode: "DETAILED" }).points("B").undo();
    expect(s.p.score).toMatchObject({ mode: "DETAILED", current: { a: 1, b: 0 } });
  });

  it("takes back a Can't continue", () => {
    const s = scorer("FOOSBALL").add({ type: "START", mode: "SIMPLE" }).points("A");
    s.add({ type: "RETIRE", side: "B" }).undo();
    expect(s.p.score?.retired).toBeUndefined();
    s.points("A");
    expect(s.p.score?.current).toEqual({ a: 2, b: 0 });
  });

  it("rejects an UNDO that doesn't take back the last step", () => {
    const s = scorer("TABLE_TENNIS").add({ type: "START", mode: "SIMPLE" }).points("A", "B");
    expect(() => s.add({ type: "UNDO", undoesSeq: 2 })).toThrow("last step");
  });
});

describe("foosball", () => {
  const start = () => scorer("FOOSBALL").add({ type: "START", mode: "SIMPLE" });

  it("is first to 5 in normal games", () => {
    const s = start().many("B", 4).many("A", 5);
    expect(s.p.score?.games).toEqual([{ a: 5, b: 4 }]);
  });

  it("needs 2 clear in the decider, capped at 8", () => {
    const s = start().many("A", 5).add({ type: "GAME_END" }).many("B", 5).add({ type: "GAME_END" });
    s.many("A", 4).many("B", 4).points("A");
    expect(s.p.score?.current).toEqual({ a: 5, b: 4 }); // 5–4 doesn't win the decider
    s.points("B", "B", "A", "A", "B");
    expect(s.p.score?.current).toEqual({ a: 7, b: 7 });
    s.points("B");
    expect(s.p.score?.games.at(-1)).toEqual({ a: 7, b: 8 }); // 8–7 wins at the cap
    expect(s.add({ type: "PUBLISH" }).p.winner).toBe("B");
  });

  it("wins the decider by 2 before the cap", () => {
    const s = start().many("A", 5).add({ type: "GAME_END" }).many("B", 5).add({ type: "GAME_END" });
    s.many("A", 4).many("B", 4).points("A", "A");
    expect(s.p.score?.games.at(-1)).toEqual({ a: 6, b: 4 });
  });
});

describe("pickleball", () => {
  const start = (first: Side = "A") =>
    scorer("PICKLEBALL").add({ type: "START", mode: "DETAILED", first });

  it("starts 0-0-2 and only the serving team scores", () => {
    const s = start();
    expect(s.p.score).toMatchObject({ current: { a: 0, b: 0 }, serving: "A", serverNumber: 2 });
    s.points("A");
    expect(s.p.score).toMatchObject({ current: { a: 1, b: 0 }, serving: "A", serverNumber: 2 });
    s.points("B"); // side out on the first turn
    expect(s.p.score).toMatchObject({ current: { a: 1, b: 0 }, serving: "B", serverNumber: 1 });
    s.points("A"); // server 1 faults → server 2
    expect(s.p.score).toMatchObject({ current: { a: 1, b: 0 }, serving: "B", serverNumber: 2 });
    s.points("B");
    expect(s.p.score).toMatchObject({ current: { a: 1, b: 1 }, serving: "B", serverNumber: 2 });
  });

  it("wins to 11 by 2, and the other team serves first in game 2", () => {
    const s = start().many("A", 10).points("B", "B", "A", "A");
    expect(s.p.score).toMatchObject({ current: { a: 10, b: 1 }, serving: "A", serverNumber: 1 });
    s.points("A");
    expect(s.p.score?.games).toEqual([{ a: 11, b: 1 }]);
    s.add({ type: "GAME_END" });
    expect(s.p.score).toMatchObject({ current: { a: 0, b: 0 }, serving: "B", serverNumber: 2 });
  });

  it("gives the same score in Simple and Detailed", () => {
    const rallies: Side[] = ["A", "B", "B", "A", "B", "B", "A", "A", "B", "A"];
    const simple = scorer("PICKLEBALL").add({ type: "START", mode: "SIMPLE", first: "A" });
    simple.points(...rallies);
    expect(simple.p.score?.current).toEqual(start().points(...rallies).p.score?.current);
  });

  it("undoes a rally including the server", () => {
    const s = start().points("A", "B");
    s.undo();
    expect(s.p.score).toMatchObject({ current: { a: 1, b: 0 }, serving: "A", serverNumber: 2 });
  });
});

describe("carrom", () => {
  const start = (mode: "SIMPLE" | "DETAILED" = "DETAILED") =>
    scorer("CARROM").add({ type: "START", mode, first: "A" });
  const round = (winner: Side, coinsLeft: number, queen = false, foulsA = 0, foulsB = 0) =>
    ({ type: "ROUND", winner, coinsLeft, queenCoveredByWinner: queen, foulsA, foulsB }) as const;

  it("scores coins left plus the queen, and fouls cost 1", () => {
    const s = start().add(round("A", 3, true, 0, 1));
    expect(s.p.score?.current).toEqual({ a: 6, b: 0 });
    expect(s.p.score?.rounds).toEqual([
      { winner: "A", points: 6, queen: true, foulsA: 0, foulsB: 1 },
    ]);
    expect(s.p.score?.serving).toBe("A"); // A breaks in game 1
  });

  it("applies the queen only below 22", () => {
    const s = start()
      .add(round("A", 9, true))
      .add(round("A", 7)); // 12, 19
    s.add(round("A", 0, true)); // 19 < 22 → +3 = 22
    expect(s.p.score?.current).toEqual({ a: 22, b: 0 });
    s.add(round("A", 2, true)); // 22 → no queen: 24
    expect(s.p.score?.current).toEqual({ a: 24, b: 0 });
    expect(s.p.score?.rounds?.at(-1)).toMatchObject({ points: 2, queen: false });
  });

  it("never goes below 0", () => {
    const s = start().add(round("B", 2, false, 3, 0));
    expect(s.p.score?.current).toEqual({ a: 0, b: 2 });
  });

  it("has no round limit and ends at 25", () => {
    const s = start("SIMPLE");
    for (let i = 0; i < 12; i++) s.add({ type: "ROUND", winner: i % 2 ? "A" : "B", points: 2 });
    expect(s.p.score?.rounds).toHaveLength(12);
    expect(s.p.score?.current).toEqual({ a: 12, b: 12 });
    s.add({ type: "ROUND", winner: "A", points: 12 }).add({
      type: "ROUND",
      winner: "A",
      points: 1,
    });
    expect(s.p.score?.games).toEqual([{ a: 25, b: 12 }]);
    expect(s.p.score?.current).toBeNull();
    expect(s.p.score?.rounds).toHaveLength(14); // kept for "Game 1 over" until game 2 starts
    s.add({ type: "GAME_END" });
    expect(s.p.score).toMatchObject({ current: { a: 0, b: 0 }, rounds: [], serving: "B" });
  });

  it("gives the same result for the same round in Simple and Detailed", () => {
    const simple = start("SIMPLE").add({ type: "ROUND", winner: "A", points: 6 });
    const detailed = start().add(round("A", 3, true));
    expect(simple.p.score?.current).toEqual(detailed.p.score?.current);
  });

  it("asks for the points in Simple and rejects taps", () => {
    expect(() => start("SIMPLE").add({ type: "ROUND", winner: "A" })).toThrow();
    expect(() => start().points("A")).toThrow("boards");
    expect(() =>
      scorer("TABLE_TENNIS").add({ type: "START", mode: "SIMPLE" }).add(round("A", 3)),
    ).toThrow();
  });

  it("undoes the game-winning round from Game over", () => {
    const s = start("SIMPLE");
    s.add({ type: "ROUND", winner: "A", points: 12 }).add({
      type: "ROUND",
      winner: "A",
      points: 12,
    });
    s.add({ type: "ROUND", winner: "A", points: 3 });
    expect(s.p.score?.games).toHaveLength(1);
    s.undo();
    expect(s.p.score).toMatchObject({ games: [], current: { a: 24, b: 0 } });
    expect(s.p.score?.rounds).toHaveLength(2);
  });
});

describe("can't continue", () => {
  it("the other side wins once published", () => {
    const s = scorer("TABLE_TENNIS").add({ type: "START", mode: "SIMPLE" }).many("A", 11);
    s.add({ type: "GAME_END" }).many("A", 3).add({ type: "RETIRE", side: "A" });
    expect(s.p.status).toBe("LIVE");
    expect(s.p.score).toMatchObject({ retired: "A", current: { a: 3, b: 0 }, serving: null });
    expect(matchOverWinner(s.p.score!, 3)).toBe("B");
    expect(() => s.points("B")).toThrow("couldn't continue");
    expect(() => s.add({ type: "RETIRE", side: "B" })).toThrow();
    s.add({ type: "PUBLISH" });
    expect(s.p).toMatchObject({ status: "DONE", winner: "B" });
  });
});

describe("admin events", () => {
  it("records a walkover with no games played", () => {
    const s = scorer("FOOSBALL").add({ type: "NO_SHOW", missing: ["B"] });
    s.add({ type: "WALKOVER", withdrew: "B" });
    expect(s.p).toMatchObject({
      status: "WALKOVER",
      winner: "A",
      noShowAt: null,
      score: { mode: null, games: [], current: null, serving: null, walkover: { withdrew: "B" } },
    });
    expect(s.p.finishedAt).toEqual(s.events.at(-1)!.at);
  });

  it("turns a Can't continue into a walkover", () => {
    const s = scorer("TABLE_TENNIS").add({ type: "START", mode: "SIMPLE" }).many("A", 4);
    s.add({ type: "RETIRE", side: "A" }).add({ type: "WALKOVER", withdrew: "A" });
    expect(s.p).toMatchObject({ status: "WALKOVER", winner: "B" });
    expect(s.p.score?.retired).toBeUndefined();
  });

  it("edits a published result and keeps the finish time", () => {
    const s = scorer("TABLE_TENNIS", 1).add({ type: "START", mode: "SIMPLE" }).many("A", 11);
    s.add({ type: "PUBLISH" });
    const finished = s.p.finishedAt;
    s.add({ type: "EDIT", games: [{ a: 9, b: 11 }], winner: "B" });
    expect(s.p).toMatchObject({ status: "DONE", winner: "B", finishedAt: finished });
    expect(s.p.score?.games).toEqual([{ a: 9, b: 11 }]);
  });

  it("records a double walkover: neither wins", () => {
    const s = scorer("FOOSBALL").add({ type: "NO_SHOW", missing: ["A", "B"] });
    s.add({ type: "WALKOVER", withdrew: "BOTH" });
    expect(s.p).toMatchObject({ status: "WALKOVER", winner: null, noShowAt: null });
    expect(s.p.score?.walkover).toEqual({ withdrew: "BOTH" });
  });

  it("takes a bye while the other side is still empty", () => {
    const s = scorer("FOOSBALL", 3, false);
    s.add({ type: "WALKOVER", withdrew: "B", bye: true });
    expect(s.p).toMatchObject({ status: "WALKOVER", winner: "A" });
  });

  it("can't decide a match whose players aren't known", () => {
    const s = scorer("FOOSBALL", 3, false);
    expect(() => s.add({ type: "WALKOVER", withdrew: "A" })).toThrow();
    expect(() => s.add({ type: "EDIT", games: [], winner: "A" })).toThrow();
  });
});

describe("reset", () => {
  it("clears a finished match back to Upcoming, with no winner or score", () => {
    const s = scorer("TABLE_TENNIS", 1).add({ type: "START", mode: "SIMPLE" }).many("A", 11);
    s.add({ type: "PUBLISH" }).add({ type: "RESET" });
    expect(s.p).toEqual({
      status: "UPCOMING",
      winner: null,
      score: null,
      startedAt: null,
      finishedAt: null,
      noShowAt: null,
    });
  });

  it("goes back to Waiting when a side isn't known", () => {
    const s = scorer("FOOSBALL", 3, false).add({ type: "RESET" });
    expect(s.p.status).toBe("WAITING");
  });

  it("counts a match as unplayed until something is played or decided in it", () => {
    const of = (...types: MatchEvent["type"][]) => isFresh(types.map((type) => ({ type })));
    expect(of()).toBe(true);
    // Moving a match isn't playing it, however often it moves (31 Dec).
    expect(of("RESCHEDULE")).toBe(true);
    expect(of("RESCHEDULE", "RESCHEDULE")).toBe(true);
    expect(of("START", "POINT", "RESET", "RESCHEDULE")).toBe(true);
    for (const type of ["START", "NO_SHOW", "REPLACE", "WALKOVER", "EDIT"] as const) {
      expect(of(type)).toBe(false);
      expect(of("RESCHEDULE", type)).toBe(false);
      expect(of(type, "RESCHEDULE")).toBe(false);
    }
  });

  it("ignores everything before the latest RESET, then scores from scratch", () => {
    const s = scorer("TABLE_TENNIS", 1)
      .add({ type: "START", mode: "SIMPLE" })
      .many("A", 11)
      .add({ type: "PUBLISH" })
      .add({ type: "RESET" });
    s.add({ type: "START", mode: "DETAILED", first: "B" }).many("B", 11).add({ type: "PUBLISH" });
    expect(s.p).toMatchObject({ status: "DONE", winner: "B" });
    expect(s.p.score?.games).toEqual([{ a: 0, b: 11 }]);
    expect(s.p.score?.mode).toBe("DETAILED");
  });

  it("uses only the latest RESET when there are two", () => {
    const s = scorer("FOOSBALL")
      .add({ type: "START", mode: "SIMPLE" })
      .many("A", 5)
      .add({ type: "RESET" })
      .add({ type: "START", mode: "SIMPLE" })
      .many("B", 3)
      .add({ type: "RESET" });
    expect(s.p).toMatchObject({ status: "UPCOMING", winner: null, score: null });
    expect(nextUndo(s.match, s.events)).toBeNull();
  });

  it("never lets Undo reach past a RESET", () => {
    const s = scorer("TABLE_TENNIS").add({ type: "START", mode: "SIMPLE" }).points("A", "B");
    s.add({ type: "RESET" });
    expect(nextUndo(s.match, s.events)).toBeNull();
    expect(() => s.undo()).toThrow("nothing to undo");
    s.add({ type: "START", mode: "SIMPLE" }).points("A");
    s.undo();
    expect(s.p.score?.current).toEqual({ a: 0, b: 0 });
    expect(nextUndo(s.match, s.events)).toBeNull();
    expect(() => s.undo()).toThrow();
    expect(s.p.status).toBe("LIVE");
  });

  it("clears a walkover and an open no-show", () => {
    const w = scorer("FOOSBALL").add({ type: "WALKOVER", withdrew: "B" }).add({ type: "RESET" });
    expect(w.p).toMatchObject({ status: "UPCOMING", winner: null, score: null, finishedAt: null });
    const n = scorer("FOOSBALL")
      .add({ type: "NO_SHOW", missing: ["A"] })
      .add({ type: "RESET" });
    expect(n.p.noShowAt).toBeNull();
  });
});
