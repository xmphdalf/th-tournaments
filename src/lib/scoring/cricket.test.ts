import { describe, expect, it } from "vitest";
import {
  ballLabel,
  canBowl,
  cricketRules,
  decided,
  labelRuns,
  legalCount,
  margin,
  nextInningsKind,
  nrrParts,
  oversText,
  runRate,
  summaryProblem,
  summaryWinner,
  type Ball,
  type CricketScore,
} from "./cricket";
import {
  matchOverWinner,
  nextUndo,
  reduce,
  ScoringError,
  type MatchEvent,
  type MatchInfo,
  type Mode,
} from "./reduce";
import type { MatchRules } from "./rules";
import type { Side } from "./types";

const T0 = new Date("2026-12-01T13:00:00Z");
const A = ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"];
const B = ["b1", "b2", "b3", "b4", "b5", "b6", "b7", "b8"];

type Input = MatchEvent extends infer E
  ? E extends MatchEvent
    ? Omit<E, "seq" | "at">
    : never
  : never;

function match(rules: Partial<MatchRules> = {}, teams = { A, B }): MatchInfo {
  return {
    sport: "CRICKET",
    bestOf: 1,
    bothSidesKnown: true,
    rules: { target: 2, players: 8, bowlerOvers: 0, lastBatter: false, ...rules },
    teams,
  };
}

/** A scorer that appends events like the API does (UNDO targets the last step). */
function scorer(info: MatchInfo = match()) {
  const events: MatchEvent[] = [];
  const api = {
    info,
    events,
    add(e: Input) {
      const seq = events.length + 1;
      const event = { ...e, seq, at: new Date(T0.getTime() + seq * 1000) } as MatchEvent;
      reduce(info, [...events, event]);
      events.push(event);
      return api;
    },
    start(first: Side = "A", mode: Mode = "SIMPLE", toss?: Side) {
      return api.add({ type: "START", mode, first, ...(toss ? { toss } : {}) });
    },
    ball(b: Partial<Ball> = {}) {
      return api.add({ type: "BALL", runs: 0, ...b });
    },
    runs(...rs: number[]) {
      for (const runs of rs) api.ball({ runs });
      return api;
    },
    undo() {
      const undoesSeq = nextUndo(info, events);
      if (undoesSeq === null) throw new ScoringError("nothing to undo");
      return api.add({ type: "UNDO", undoesSeq });
    },
    get p() {
      return reduce(info, events);
    },
    get c(): CricketScore {
      return reduce(info, events).score!.cricket!;
    },
    get inn() {
      return api.c.innings.at(-1)!;
    },
  };
  return api;
}

describe("starting a cricket match", () => {
  it("needs who bats first, and records the toss", () => {
    const s = scorer();
    expect(() => s.add({ type: "START", mode: "SIMPLE" })).toThrow("Pick who bats first.");
    s.start("B", "SIMPLE", "A");
    expect(s.p.status).toBe("LIVE");
    expect(s.c.toss).toBe("A");
    expect(s.inn).toMatchObject({ batting: "B", runs: 0, wickets: 0, balls: 0, target: null });
    expect(s.inn.maxBalls).toBe(12);
    expect(s.inn.allOut).toBe(7);
    expect(s.p.score!.games).toEqual([]);
  });

  it("won't take points or carrom boards", () => {
    const s = scorer().start();
    expect(() => s.add({ type: "POINT", side: "A" })).toThrow("ball by ball");
    expect(() => s.add({ type: "ROUND", winner: "A", points: 3 })).toThrow(ScoringError);
  });

  it("won't take a ball in another sport, or before Start", () => {
    const tt: MatchInfo = { sport: "TABLE_TENNIS", bestOf: 3, bothSidesKnown: true };
    expect(() =>
      reduce(tt, [
        { type: "START", mode: "SIMPLE", seq: 1, at: T0 },
        { type: "BALL", runs: 1, seq: 2, at: T0 },
      ]),
    ).toThrow("Only cricket");
    expect(() => scorer().ball({ runs: 1 })).toThrow("Start the match first.");
  });
});

describe("runs, extras and overs (Simple)", () => {
  it("adds runs off the bat and counts legal balls into overs", () => {
    const s = scorer().start();
    s.runs(1, 4, 6, 0, 2, 3);
    expect(s.inn).toMatchObject({ runs: 16, balls: 6, wickets: 0 });
    expect(s.inn.overs).toEqual([["1", "4", "6", "0", "2", "3"]]);
    s.runs(1);
    expect(s.inn.overs).toEqual([["1", "4", "6", "0", "2", "3"], ["1"]]);
    expect(oversText(s.inn.balls)).toBe("1.1");
  });

  it("a wide and a no-ball give a run and are bowled again", () => {
    const s = scorer().start();
    s.ball({ runs: 0, extra: "WD" });
    s.ball({ runs: 4, extra: "NB" });
    s.ball({ runs: 0, extra: "WD", extraRuns: 2 });
    expect(s.inn).toMatchObject({ runs: 1 + 5 + 3, balls: 0 });
    expect(s.inn.extras).toEqual({ wd: 4, nb: 1, b: 0, lb: 0 });
    s.runs(0, 0, 0, 0, 0, 0);
    // Seven, eight… balls in the first over: the extras sit in the same over.
    expect(s.inn.overs[0]).toEqual(["wd", "nb+4", "wd+2", "0", "0", "0", "0", "0", "0"]);
    expect(s.inn.balls).toBe(6);
  });

  it("byes and leg byes go to the team as extras", () => {
    const s = scorer().start();
    s.ball({ runs: 0, extra: "B", extraRuns: 2 });
    s.ball({ runs: 0, extra: "LB", extraRuns: 1 });
    expect(s.inn).toMatchObject({ runs: 3, balls: 2 });
    expect(s.inn.extras).toEqual({ wd: 0, nb: 0, b: 2, lb: 1 });
    expect(s.inn.overs[0]).toEqual(["2b", "1lb"]);
  });

  it("refuses impossible balls", () => {
    const s = scorer().start();
    expect(() => s.ball({ runs: 8 })).toThrow("0 to 7");
    expect(() => s.ball({ runs: -1 })).toThrow("0 to 7");
    expect(() => s.ball({ runs: 1, extraRuns: 1 })).toThrow("need an extra");
    expect(() => s.ball({ runs: 1, extra: "B", extraRuns: 1 })).toThrow("not off the bat");
    expect(() => s.ball({ runs: 0, extra: "LB" })).toThrow("not off the bat");
    expect(() => s.ball({ runs: 2, extra: "WD" })).toThrow("A wide can't");
    expect(() => s.ball({ runs: 0, extra: "NB", wicket: { kind: "BOWLED" } })).toThrow(
      "only be run out",
    );
    expect(() => s.ball({ runs: 0, extra: "WD", wicket: { kind: "CAUGHT" } })).toThrow(
      "stumped, run out",
    );
    expect(() => s.ball({ runs: 0, extra: "B", extraRuns: 1, wicket: { kind: "LBW" } })).toThrow(
      "bye or leg bye",
    );
    expect(() => s.ball({ runs: 0, wicket: { kind: "CAUGHT", out: "NON_STRIKER" } })).toThrow(
      "non-striker",
    );
    expect(s.inn.balls).toBe(0);
  });
});

describe("innings end and the chase", () => {
  it("ends the innings after its overs, then the scorer starts innings 2 with a target", () => {
    const s = scorer().start();
    s.runs(1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2);
    expect(s.inn.closed).toBe(true);
    expect(() => s.ball({ runs: 1 })).toThrow("Start the next innings.");
    expect(nextInningsKind(s.c)).toBe("second");
    s.add({ type: "GAME_END" });
    expect(s.inn).toMatchObject({ batting: "B", target: 19, runs: 0, closed: false });
    expect(s.c.innings).toHaveLength(2);
  });

  it("the chase ends as soon as the target is reached: won by wickets", () => {
    const s = scorer().start();
    s.runs(6, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0).add({ type: "GAME_END" });
    s.ball({ runs: 0, wicket: { kind: "BOWLED" } });
    s.runs(6, 6);
    expect(s.inn.closed).toBe(false);
    s.runs(1);
    expect(s.inn).toMatchObject({ runs: 13, closed: true, wickets: 1, balls: 4 });
    expect(decided(s.c)).toBe("B");
    expect(matchOverWinner(s.p.score!, 1)).toBe("B");
    expect(margin(s.c)).toEqual({
      kind: "wickets",
      n: 6,
      winner: "B",
      balls: 8,
    });
    expect(() => s.ball({ runs: 1 })).toThrow("Finish & publish");
    expect(() => s.add({ type: "GAME_END" })).toThrow("no next innings");
    s.add({ type: "PUBLISH" });
    expect(s.p).toMatchObject({ status: "DONE", winner: "B" });
    expect(() => s.ball({ runs: 1 })).toThrow("published");
  });

  it("defending a total: won by runs, publish only once the second innings is done", () => {
    const s = scorer().start();
    s.runs(4, 4, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0).add({ type: "GAME_END" });
    expect(() => s.add({ type: "PUBLISH" })).toThrow("isn't over");
    s.runs(1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0);
    expect(s.inn.closed).toBe(true);
    expect(decided(s.c)).toBe("A");
    expect(margin(s.c)).toEqual({
      kind: "runs",
      n: 1,
      winner: "A",
    });
    s.add({ type: "PUBLISH" });
    expect(s.p.winner).toBe("A");
  });

  it("all out ends the innings: players per side less one", () => {
    const s = scorer(match({ players: 4 })).start();
    expect(s.inn.allOut).toBe(3);
    s.ball({ runs: 0, wicket: { kind: "BOWLED" } });
    s.ball({ runs: 0, wicket: { kind: "OUT" } });
    expect(s.inn.closed).toBe(false);
    s.ball({ runs: 2, wicket: { kind: "RUN_OUT" } });
    expect(s.inn).toMatchObject({ closed: true, wickets: 3, runs: 2 });
    expect(s.inn.overs[0]).toEqual(["W", "W", "2 RO"]);
    expect(s.inn.fow.map((f) => [f.wicket, f.runs, f.balls])).toEqual([
      [1, 0, 1],
      [2, 0, 2],
      [3, 2, 3],
    ]);
  });

  it("a smaller squad is all out sooner; the last batter can bat alone", () => {
    const small = { A: ["a1", "a2", "a3"], B };
    expect(scorer(match({}, small)).start().inn.allOut).toBe(2);
    expect(scorer(match({ lastBatter: true }, small)).start().inn.allOut).toBe(3);
    expect(scorer(match({ lastBatter: true })).start().inn.allOut).toBe(8);
  });
});

describe("a tie goes to a super over", () => {
  function tiedAfterTwo(info = match()) {
    const s = scorer(info).start("A");
    s.runs(1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0).add({ type: "GAME_END" });
    s.runs(0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1);
    return s;
  }

  it("level after both innings: no winner yet, the next innings is the super over", () => {
    const s = tiedAfterTwo();
    expect(s.inn.closed).toBe(true);
    expect(decided(s.c)).toBe(null);
    expect(() => s.add({ type: "PUBLISH" })).toThrow("isn't over");
    expect(nextInningsKind(s.c)).toBe("super");
    s.add({ type: "GAME_END" });
    // The side that batted second bats first, one over, two wickets.
    expect(s.inn).toMatchObject({ batting: "B", superOver: true, maxBalls: 6, allOut: 2 });
    s.ball({ runs: 0, wicket: { kind: "BOWLED" } })
      .ball({ runs: 6 })
      .ball({
        runs: 0,
        wicket: { kind: "CAUGHT" },
      });
    expect(s.inn.closed).toBe(true);
    expect(nextInningsKind(s.c)).toBe("super-second");
    s.add({ type: "GAME_END" });
    expect(s.inn).toMatchObject({ batting: "A", superOver: true, target: 7 });
    s.runs(4, 4);
    expect(decided(s.c)).toBe("A");
    expect(margin(s.c)).toMatchObject({
      kind: "super",
      winner: "A",
    });
    s.add({ type: "PUBLISH" });
    expect(s.p.winner).toBe("A");
  });

  it("a tied super over is played again", () => {
    const s = tiedAfterTwo();
    s.add({ type: "GAME_END" }).runs(1, 1, 1, 1, 1, 1);
    s.add({ type: "GAME_END" }).runs(1, 1, 1, 1, 1, 1);
    expect(nextInningsKind(s.c)).toBe("super");
    s.add({ type: "GAME_END" });
    // B batted first in the first super over, so A (second last time) bats first now.
    expect(s.inn).toMatchObject({ batting: "A", superOver: true });
    expect(s.c.innings).toHaveLength(5);
  });

  it("super overs don't count in the net run rate", () => {
    const s = tiedAfterTwo();
    s.add({ type: "GAME_END" }).runs(6);
    expect(nrrParts(s.c)).toEqual({ A: { runs: 6, balls: 12 }, B: { runs: 6, balls: 12 } });
  });
});

describe("Detailed: batters, bowlers and the cards", () => {
  const firstBall = { striker: "a1", nonStriker: "a2", bowler: "b1" };

  it("needs the batters and the bowler for each ball", () => {
    const s = scorer().start("A", "DETAILED");
    expect(() => s.ball({ runs: 1 })).toThrow("Pick who is on strike.");
    expect(() => s.ball({ runs: 1, striker: "a1", bowler: "b1" })).toThrow("other end");
    expect(() => s.ball({ runs: 1, striker: "a1", nonStriker: "a2" })).toThrow("bowling");
    expect(() => s.ball({ runs: 1, striker: "a1", nonStriker: "a1", bowler: "b1" })).toThrow(
      "two different",
    );
    expect(() => s.ball({ runs: 1, striker: "b1", nonStriker: "a2", bowler: "b2" })).toThrow(
      "batting side",
    );
    expect(() => s.ball({ runs: 1, striker: "a1", nonStriker: "a2", bowler: "a3" })).toThrow(
      "fielding side",
    );
    s.ball({ runs: 1, ...firstBall });
    expect(s.inn.batters.map((b) => b.id)).toEqual(["a1", "a2"]);
  });

  it("rotates the strike on odd runs and at the end of the over", () => {
    const s = scorer().start("A", "DETAILED");
    s.ball({ runs: 1, ...firstBall });
    expect(s.inn.crease).toMatchObject({ striker: "a2", nonStriker: "a1", bowler: "b1" });
    s.ball({ runs: 2, striker: "a2", nonStriker: "a1", bowler: "b1" });
    expect(s.inn.crease.striker).toBe("a2");
    s.ball({ runs: 0, extra: "LB", extraRuns: 1, striker: "a2", nonStriker: "a1", bowler: "b1" });
    expect(s.inn.crease.striker).toBe("a1");
    s.ball({ runs: 0, extra: "WD", extraRuns: 1, striker: "a1", nonStriker: "a2", bowler: "b1" });
    expect(s.inn.crease.striker).toBe("a2");
    for (let i = 0; i < 3; i++) s.ball({ runs: 0, striker: "a2", nonStriker: "a1", bowler: "b1" });
    // Six legal balls: the ends change and the next over needs a new bowler.
    expect(s.inn.balls).toBe(6);
    expect(s.inn.crease).toEqual({
      striker: "a1",
      nonStriker: "a2",
      bowler: null,
      lastBowler: "b1",
    });
    expect(() => s.ball({ runs: 0, striker: "a1", nonStriker: "a2", bowler: "b1" })).toThrow(
      "bowled the last over",
    );
    s.ball({ runs: 0, striker: "a1", nonStriker: "a2", bowler: "b2" });
  });

  it("builds the batting card: runs, balls, fours, sixes and how out", () => {
    const s = scorer().start("A", "DETAILED");
    s.ball({ runs: 4, ...firstBall });
    s.ball({ runs: 6, ...firstBall });
    s.ball({ runs: 0, extra: "WD", ...firstBall });
    s.ball({ runs: 2, extra: "NB", ...firstBall });
    s.ball({ runs: 0, ...firstBall, wicket: { kind: "CAUGHT", fielder: "b5" } });
    const [a1, a2] = s.inn.batters;
    expect(a1).toEqual({
      id: "a1",
      runs: 12,
      balls: 4, // the wide isn't a ball faced; the no-ball is
      fours: 1,
      sixes: 1,
      out: { kind: "CAUGHT", bowler: "b1", fielder: "b5" },
    });
    expect(a2).toMatchObject({ id: "a2", runs: 0, balls: 0, out: null });
    expect(s.inn.crease.striker).toBe(null);
    // 4 + 6 + wide 1 + no-ball 1 and 2 off the bat = 14.
    expect(s.inn.fow).toEqual([{ wicket: 1, runs: 14, balls: 3, batter: "a1" }]);
    expect(() => s.ball({ runs: 0, striker: "a1", nonStriker: "a2", bowler: "b1" })).toThrow(
      "already out",
    );
    s.ball({ runs: 1, striker: "a3", nonStriker: "a2", bowler: "b1" });
    expect(s.inn.batters.map((b) => b.id)).toEqual(["a1", "a2", "a3"]);
  });

  it("builds the bowling card: legal balls, runs charged, wickets, wides, no-balls", () => {
    const s = scorer().start("A", "DETAILED");
    s.ball({ runs: 1, ...firstBall });
    s.ball({ runs: 0, extra: "WD", extraRuns: 3, striker: "a2", nonStriker: "a1", bowler: "b1" });
    s.ball({ runs: 0, extra: "B", extraRuns: 4, striker: "a1", nonStriker: "a2", bowler: "b1" });
    s.ball({ runs: 1, extra: "NB", striker: "a1", nonStriker: "a2", bowler: "b1" });
    s.ball({ runs: 0, striker: "a2", nonStriker: "a1", bowler: "b1", wicket: { kind: "BOWLED" } });
    s.ball({
      runs: 0,
      striker: "a3",
      nonStriker: "a1",
      bowler: "b1",
      wicket: { kind: "RUN_OUT", out: "NON_STRIKER", fielder: "b2" },
    });
    expect(s.inn.bowlers).toEqual([
      // 1 + (1+3 wide) + 0 byes + (1 + 1 nb) = 7; the run out isn't the bowler's.
      { id: "b1", balls: 4, runs: 7, wickets: 1, maidens: 0, wides: 1, noBalls: 1 },
    ]);
    expect(s.inn.runs).toBe(1 + 4 + 4 + 2);
    expect(s.inn.batters.find((b) => b.id === "a1")!.out).toEqual({
      kind: "RUN_OUT",
      fielder: "b2",
    });
    expect(s.inn.crease).toMatchObject({ striker: "a3", nonStriker: null });
  });

  it("counts a maiden: six legal balls, nothing charged, one bowler", () => {
    const s = scorer().start("A", "DETAILED");
    for (let i = 0; i < 6; i++) s.ball({ runs: 0, ...(i % 2 ? firstBall : firstBall) });
    expect(s.inn.bowlers[0]!.maidens).toBe(1);
    // Byes don't spoil a maiden; a wide does.
    s.ball({ runs: 0, extra: "B", extraRuns: 1, striker: "a1", nonStriker: "a2", bowler: "b2" });
    for (let i = 0; i < 5; i++) s.ball({ runs: 0, striker: "a2", nonStriker: "a1", bowler: "b2" });
    expect(s.inn.bowlers.find((b) => b.id === "b2")!.maidens).toBe(1);
  });

  it("keeps to the overs-per-bowler limit unless nobody else may bowl", () => {
    const s = scorer(match({ target: 4, bowlerOvers: 1 }, { A, B: ["b1", "b2"] })).start(
      "A",
      "DETAILED",
    );
    const over = (bowler: string) => {
      for (let i = 0; i < 6; i++) s.ball({ runs: 0, striker: "a1", nonStriker: "a2", bowler });
    };
    over("b1");
    over("b2");
    // Both have bowled their one over; b2 can't bowl twice in a row, so b1 may go again.
    expect(canBowl(s.inn, cricketRules(s.info.rules), ["b1", "b2"], "b1")).toEqual({ ok: true });
    over("b1");
    expect(s.inn.balls).toBe(18);

    const t = scorer(match({ target: 4, bowlerOvers: 1 })).start("A", "DETAILED");
    for (let i = 0; i < 6; i++) t.ball({ runs: 0, striker: "a1", nonStriker: "a2", bowler: "b1" });
    for (let i = 0; i < 6; i++) t.ball({ runs: 0, striker: "a1", nonStriker: "a2", bowler: "b2" });
    expect(() => t.ball({ runs: 0, striker: "a1", nonStriker: "a2", bowler: "b1" })).toThrow(
      "has bowled 1 over",
    );
  });

  it("only the players per side bat; the last batter bats alone when the rule is on", () => {
    const s = scorer(match({ players: 3, lastBatter: true })).start("A", "DETAILED");
    s.ball({ runs: 0, ...firstBall, wicket: { kind: "BOWLED" } });
    s.ball({ runs: 0, striker: "a3", nonStriker: "a2", bowler: "b1", wicket: { kind: "LBW" } });
    expect(s.inn).toMatchObject({ wickets: 2, closed: false });
    expect(() => s.ball({ runs: 0, striker: "a4", nonStriker: "a2", bowler: "b1" })).toThrow(
      "Only 3 players a side bat.",
    );
    // a2 bats alone: no non-striker, and the strike stays with them.
    s.ball({ runs: 1, striker: "a2", bowler: "b1" });
    expect(s.inn.crease).toMatchObject({ striker: null, nonStriker: "a2" });
  });

  it("a Simple ball forgets who is in, so Detailed asks again; the team score is the same", () => {
    const d = scorer().start("A", "DETAILED");
    d.ball({ runs: 4, ...firstBall });
    d.add({ type: "MODE_CHANGE", mode: "SIMPLE" });
    d.ball({ runs: 1 });
    expect(d.inn.crease).toMatchObject({ striker: null, nonStriker: null, bowler: null });
    d.add({ type: "MODE_CHANGE", mode: "DETAILED" });
    expect(() => d.ball({ runs: 1 })).toThrow("Pick who is on strike.");

    const simple = scorer().start("A", "SIMPLE").runs(4, 1);
    expect(simple.inn.runs).toBe(d.inn.runs);
    expect(simple.inn.balls).toBe(d.inn.balls);
  });
});

describe("undo, can't continue, walkover and edits", () => {
  it("undo takes back balls, across the innings break", () => {
    const s = scorer().start();
    s.runs(1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 4);
    s.add({ type: "GAME_END" }).runs(2);
    s.undo();
    expect(s.inn).toMatchObject({ batting: "B", runs: 0, balls: 0 });
    s.undo(); // the innings start
    expect(s.c.innings).toHaveLength(1);
    s.undo(); // the last ball of innings 1
    expect(s.inn).toMatchObject({ runs: 11, balls: 11, closed: false });
    expect(s.inn.overs.at(-1)).toEqual(["1", "1", "1", "1", "1"]);
  });

  it("can't continue: the other team wins once published", () => {
    const s = scorer().start("A").runs(1, 2);
    s.add({ type: "RETIRE", side: "A" });
    expect(() => s.ball({ runs: 1 })).toThrow("couldn't continue");
    expect(matchOverWinner(s.p.score!, 1)).toBe("B");
    s.add({ type: "PUBLISH" });
    expect(s.p).toMatchObject({ status: "DONE", winner: "B" });
    expect(s.p.score!.retired).toBe("A");
  });

  it("a walkover clears the cricket score", () => {
    const s = scorer();
    s.add({ type: "WALKOVER", withdrew: "B" });
    expect(s.p).toMatchObject({ status: "WALKOVER", winner: "A" });
    expect(s.p.score!.cricket).toBeUndefined();
  });

  it("an admin edit stores each innings' totals and the winner", () => {
    const s = scorer(match({ target: 10 }))
      .start("A")
      .runs(1);
    s.add({
      type: "EDIT",
      games: [{ a: 80, b: 81 }],
      winner: "B",
      innings: [
        { batting: "A", runs: 80, wickets: 7, balls: 60 },
        { batting: "B", runs: 81, wickets: 3, balls: 50 },
      ],
    });
    expect(s.p).toMatchObject({ status: "DONE", winner: "B" });
    expect(s.p.score!.games).toEqual([]);
    expect(s.c.innings.map((i) => [i.batting, i.runs, i.wickets, i.balls, i.target])).toEqual([
      ["A", 80, 7, 60, null],
      ["B", 81, 3, 50, 81],
    ]);
    // A were all out (7 of 8), so they count their full 10 overs.
    expect(nrrParts(s.c)).toEqual({ A: { runs: 80, balls: 60 }, B: { runs: 81, balls: 50 } });
  });

  it("an edit from the API without innings reads the runs from games", () => {
    const s = scorer();
    s.add({ type: "EDIT", games: [{ a: 50, b: 40 }], winner: "A" });
    expect(s.c.innings.map((i) => [i.batting, i.runs])).toEqual([
      ["A", 50],
      ["B", 40],
    ]);
  });
});

describe("helpers", () => {
  it("labels balls", () => {
    expect(ballLabel({ runs: 0 })).toBe("0");
    expect(ballLabel({ runs: 6 })).toBe("6");
    expect(ballLabel({ runs: 0, extra: "WD" })).toBe("wd");
    expect(ballLabel({ runs: 0, extra: "WD", extraRuns: 4 })).toBe("wd+4");
    expect(ballLabel({ runs: 0, extra: "NB" })).toBe("nb");
    expect(ballLabel({ runs: 6, extra: "NB" })).toBe("nb+6");
    expect(ballLabel({ runs: 0, extra: "LB", extraRuns: 2 })).toBe("2lb");
    expect(ballLabel({ runs: 0, wicket: { kind: "BOWLED" } })).toBe("W");
    expect(ballLabel({ runs: 1, wicket: { kind: "RUN_OUT" } })).toBe("1 RO");
    expect(ballLabel({ runs: 0, extra: "WD", wicket: { kind: "STUMPED" } })).toBe("wd W");
  });

  it("reads the runs and the legal balls back from the labels", () => {
    const over = ["1", "wd", "4", "nb+6", "2lb", "W", "wd+2", "0", "1 RO"];
    expect(over.map(labelRuns)).toEqual([1, 1, 4, 7, 2, 0, 3, 0, 1]);
    expect(legalCount(over)).toBe(6);
  });

  it("formats overs and run rates", () => {
    expect(oversText(0)).toBe("0");
    expect(oversText(6)).toBe("1");
    expect(oversText(32)).toBe("5.2");
    expect(runRate(34, 32)).toBe("6.38");
    expect(runRate(0, 0)).toBe("0.00");
  });

  it("reads rules with box cricket defaults", () => {
    expect(cricketRules()).toEqual({ overs: 10, players: 8, bowlerOvers: 2, lastBatter: false });
    expect(cricketRules({ target: 6, players: 6, bowlerOvers: 0, lastBatter: true })).toEqual({
      overs: 6,
      players: 6,
      bowlerOvers: 0,
      lastBatter: true,
    });
  });

  it("counts a side bowled out as batting its full overs in the run rate", () => {
    const s = scorer(match({ players: 2 })).start("A");
    s.ball({ runs: 3, wicket: { kind: "OUT" } });
    s.add({ type: "GAME_END" }).runs(4);
    expect(nrrParts(s.c)).toEqual({ A: { runs: 3, balls: 12 }, B: { runs: 4, balls: 1 } });
  });

  it("works with no squads known (API matches): any ids, no squad checks", () => {
    const s = scorer({ ...match(), teams: undefined }).start("A", "DETAILED");
    s.ball({ runs: 1, striker: "x", nonStriker: "y", bowler: "z" });
    expect(s.inn.crease.striker).toBe("y");
  });
});

describe("admin result edit: summary checks", () => {
  const rules = cricketRules({ target: 10, players: 8 });
  it("finds the winner from innings totals", () => {
    expect(
      summaryWinner(rules, undefined, [
        { batting: "A", runs: 80, wickets: 6, balls: 60 },
        { batting: "B", runs: 70, wickets: 7, balls: 60 },
      ]),
    ).toBe("A");
    expect(
      summaryWinner(rules, undefined, [
        { batting: "B", runs: 80, wickets: 6, balls: 60 },
        { batting: "A", runs: 81, wickets: 2, balls: 44 },
      ]),
    ).toBe("A");
  });
  it("says what's wrong", () => {
    expect(summaryProblem(rules, undefined, [])).toBe("Enter both innings.");
    expect(
      summaryProblem(rules, undefined, [
        { batting: "A", runs: 80, wickets: 6, balls: 61 },
        { batting: "B", runs: 70, wickets: 7, balls: 60 },
      ]),
    ).toBe("That's more than 10 overs in innings 1.");
    expect(
      summaryProblem(rules, undefined, [
        { batting: "A", runs: 80, wickets: 8, balls: 60 },
        { batting: "B", runs: 70, wickets: 7, balls: 60 },
      ]),
    ).toBe("Only 7 wickets can fall in innings 1.");
    expect(
      summaryProblem(rules, undefined, [
        { batting: "A", runs: 80, wickets: 1, balls: 60 },
        { batting: "B", runs: 70, wickets: 7, balls: 0 },
      ]),
    ).toBe("Enter the overs for innings 2.");
    const level = [
      { batting: "A" as const, runs: 80, wickets: 1, balls: 60 },
      { batting: "B" as const, runs: 80, wickets: 7, balls: 60 },
    ];
    expect(summaryProblem(rules, undefined, level)).toBe(
      "The scores are level. Enter the super over.",
    );
    expect(
      summaryProblem(rules, undefined, [
        ...level,
        { batting: "B", runs: 7, wickets: 0, balls: 7 },
        { batting: "A", runs: 3, wickets: 2, balls: 4 },
      ]),
    ).toBe("That's more than 1 over in the super over.");
    expect(
      summaryWinner(rules, undefined, [
        ...level,
        { batting: "B", runs: 7, wickets: 0, balls: 6 },
        { batting: "A", runs: 3, wickets: 2, balls: 4 },
      ]),
    ).toBe("B");
  });
});
