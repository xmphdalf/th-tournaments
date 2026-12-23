import { describe, expect, it } from "vitest";

/** The rules line before rules could be edited: the defaults must still read the same. */
const RULES_TEXT = {
  CARROM: {
    long: "Rounds to 25 · best of 3 · a foul costs 1 point",
    short: "To 25 · best of 3 · foul −1",
  },
  TABLE_TENNIS: {
    long: "Rounds to 11 · win by 2 · groups 1 round, knockout best of 3, final best of 5",
    short: "To 11 · win by 2 · best of 3, final 5",
  },
  FOOSBALL: {
    long: "Rounds to 5 · best of 3 · decider won by 2, up to 8",
    short: "To 5 · best of 3 · decider max 8",
  },
  PICKLEBALL: {
    long: "Rounds to 11 · win by 2 · best of 3 · side-out scoring",
    short: "To 11 · win by 2 · best of 3",
  },
};
import { reduce, type MatchInfo } from "./reduce";
import {
  defaultRules,
  matchRulesOf,
  newGameRules,
  pickRoundsOk,
  rulesOf,
  rulesSchema,
  rulesText,
  setupRulesOf,
  playLine,
} from "./rules";

const SPORTS = ["TABLE_TENNIS", "PICKLEBALL", "FOOSBALL", "CARROM"] as const;

describe("rules", () => {
  it("defaults read the same as the old fixed rules line", () => {
    for (const s of SPORTS) expect(rulesText(s, defaultRules(s))).toEqual(RULES_TEXT[s]);
  });

  it("reads stored rules tolerantly", () => {
    expect(rulesOf("CARROM", null)).toEqual(defaultRules("CARROM"));
    // The old API stored set-up settings here; they fall back to the defaults.
    expect(rulesOf("TABLE_TENNIS", { slotMinutes: 30, format: "KNOCKOUT" })).toEqual(
      defaultRules("TABLE_TENNIS"),
    );
    expect(rulesOf("TABLE_TENNIS", { target: 21, bestOf: { final: 7 } })).toEqual({
      target: 21,
      bestOf: { group: 1, knockout: 3, semi: 3, final: 7 },
    });
    // Out of range: defaults, never a broken match.
    expect(rulesOf("TABLE_TENNIS", { target: 200 })).toEqual(defaultRules("TABLE_TENNIS"));
  });

  it("refuses rules that don't hang together", () => {
    const fb = rulesSchema("FOOSBALL");
    expect(
      fb.safeParse({ target: 5, bestOf: { group: 3, knockout: 3, final: 3 }, deciderCap: 5 })
        .success,
    ).toBe(false);
    expect(fb.safeParse({ target: 5, bestOf: { group: 2, knockout: 3, final: 3 } }).success).toBe(
      false,
    );
    const c = rulesSchema("CARROM");
    expect(
      c.safeParse({ target: 21, bestOf: { group: 3, knockout: 3, final: 3 }, queenLimit: 22 })
        .success,
    ).toBe(false);
    expect(
      c.parse({ target: 21, bestOf: { group: 1, knockout: 3, final: 5 }, queenLimit: 18 }),
    ).toEqual({
      target: 21,
      bestOf: { group: 1, knockout: 3, semi: 3, final: 5 },
      queenLimit: 18,
      pickWinner: false,
    });
  });

  it("names changed rules in the line", () => {
    const r = {
      ...defaultRules("CARROM"),
      bestOf: { group: 3, knockout: 3, semi: 3, final: 3 },
      pickWinner: false,
      target: 21,
      queenLimit: 18,
    };
    expect(rulesText("CARROM", r).long).toBe(
      "Rounds to 21 · best of 3 · a foul costs 1 point · queen counts below 18",
    );
    const tt = { target: 21, bestOf: { group: 3, knockout: 3, semi: 3, final: 3 } };
    expect(rulesText("TABLE_TENNIS", tt).short).toBe("To 21 · win by 2 · best of 3");
  });
});

describe("live scoring follows the match's rules", () => {
  const ev = (seq: number, e: object) => ({ seq, at: new Date(seq * 1000), ...e }) as never;
  const points = (n: number, side: "A" | "B", from: number) =>
    Array.from({ length: n }, (_, i) => ev(from + i, { type: "POINT", side }));

  it("table tennis to 21: 11–0 doesn't end the game", () => {
    const info: MatchInfo = {
      sport: "TABLE_TENNIS",
      bestOf: 1,
      bothSidesKnown: true,
      rules: matchRulesOf("TABLE_TENNIS", { target: 21 }),
    };
    const start = ev(1, { type: "START", mode: "SIMPLE" });
    const at11 = reduce(info, [start, ...points(11, "A", 2)]);
    expect(at11.score!.current).toEqual({ a: 11, b: 0 });
    const at21 = reduce(info, [start, ...points(21, "A", 2)]);
    expect(at21.score!.games).toEqual([{ a: 21, b: 0 }]);
  });

  it("carrom: the queen stops counting at the match's limit", () => {
    const info: MatchInfo = {
      sport: "CARROM",
      bestOf: 3,
      bothSidesKnown: true,
      rules: { target: 25, queenLimit: 10 },
    };
    const round = (seq: number) =>
      ev(seq, {
        type: "ROUND",
        winner: "A",
        coinsLeft: 5,
        queenCoveredByWinner: true,
        foulsA: 0,
        foulsB: 0,
      });
    const p = reduce(info, [
      ev(1, { type: "START", mode: "DETAILED", first: "A" }),
      round(2),
      round(3),
    ]);
    // Two rounds of 5 + 3 for the queen (0 and 8 are both below 10): 16.
    expect(p.score!.current).toEqual({ a: 16, b: 0 });
    const q = reduce(info, [
      ev(1, { type: "START", mode: "DETAILED", first: "A" }),
      round(2),
      round(3),
      round(4),
    ]);
    // At 16 the queen no longer counts: only the 5 coins.
    expect(q.score!.current).toEqual({ a: 21, b: 0 });
  });
});

describe("custom rules, more sports", () => {
  const ev = (seq: number, e: object) => ({ seq, at: new Date(seq * 1000), ...e }) as never;
  let n = 0;
  const seq = () => ++n;
  const pts = (sides: string) => [...sides].map((s) => ev(seq(), { type: "POINT", side: s }));

  it("reads a stored target without its linked limit from that target", () => {
    expect(rulesOf("FOOSBALL", { target: 8 })).toMatchObject({ target: 8, deciderCap: 11 });
    expect(rulesOf("CARROM", { target: 21 })).toMatchObject({ target: 21, queenLimit: 18 });
    // The API path's own best-of keys.
    expect(
      rulesOf("TABLE_TENNIS", { knockoutBestOf: 5, finalBestOf: 3, groupBestOf: 3 }).bestOf,
    ).toEqual({ group: 3, knockout: 5, semi: 5, final: 3 });
  });

  it("pickleball to 15: 15–14 plays on, 16–14 wins", () => {
    n = 0;
    const info: MatchInfo = {
      sport: "PICKLEBALL",
      bestOf: 1,
      bothSidesKnown: true,
      rules: { target: 15 },
    };
    const start = ev(seq(), { type: "START", mode: "SIMPLE", first: "A" });
    // A serves and scores 14; side out to B (one server at 0-0-2), B scores 14, back to A.
    const a14 = pts("A".repeat(14));
    const toB = pts("B"); // 0-0-2 start: one fault is a side out
    const b14 = pts("B".repeat(14));
    const toA = pts("AA"); // B server 1, then server 2 fault: side out to A
    const a1 = pts("A");
    const at15 = reduce(info, [start, ...a14, ...toB, ...b14, ...toA, ...a1]);
    expect(at15.score!.current).toEqual({ a: 15, b: 14 });
    const won = reduce(info, [start, ...a14, ...toB, ...b14, ...toA, ...a1, ...pts("A")]);
    expect(won.score!.games).toEqual([{ a: 16, b: 14 }]);
  });

  it("foosball to 7, decider max 10: 10–9 wins the decider, undo goes back to 9–9", () => {
    n = 0;
    const info: MatchInfo = {
      sport: "FOOSBALL",
      bestOf: 1,
      bothSidesKnown: true,
      rules: { target: 7, deciderCap: 10 },
    };
    const start = ev(seq(), { type: "START", mode: "SIMPLE" });
    const nine = pts("AB".repeat(9));
    const tight = reduce(info, [start, ...nine, ...pts("A")]);
    n = 19; // replay the same 19 events, then a fresh last goal
    // 10 is the cap: the 10th goal wins the decider though it leads by only 1.
    expect(tight.score!.games).toEqual([{ a: 10, b: 9 }]);
    const last = pts("A");
    const lastSeq = n;
    const undone = reduce(info, [
      start,
      ...nine,
      ...last,
      ev(seq(), { type: "UNDO", undoesSeq: lastSeq }),
    ]);
    expect(undone.score!.current).toEqual({ a: 9, b: 9 });
  });

  it("an edited result is checked against the match's rules", async () => {
    const { finishedWinner } = await import("./event-rules");
    const to21 = matchRulesOf("TABLE_TENNIS", { target: 21 });
    expect(finishedWinner("TABLE_TENNIS", { a: 21, b: 19 }, false, to21)).toBe("A");
    expect(finishedWinner("TABLE_TENNIS", { a: 11, b: 5 }, false, to21)).toBeNull();
  });
});

describe("carrom: pick the winner and semi-finals (10 Dec)", () => {
  const ev = (seq: number, e: object) => ({ seq, at: new Date(seq * 1000), ...e }) as never;
  const pick: MatchInfo = {
    sport: "CARROM",
    bestOf: 3,
    bothSidesKnown: true,
    rules: matchRulesOf("CARROM", { ...newGameRules("CARROM") }),
  };

  it("rules stored before it keep points scoring; a match with none stored too", () => {
    expect(
      rulesOf("CARROM", { target: 25, bestOf: { group: 3, knockout: 3, final: 3 } }),
    ).toMatchObject({ pickWinner: false, bestOf: { semi: 3 } });
    expect(matchRulesOf("CARROM", null).pickWinner).toBe(false);
    // Nothing stored, or unreadable: points scoring, so a board-scored match still replays.
    expect(rulesOf("CARROM", null).pickWinner).toBe(false);
    expect(matchRulesOf("CARROM", { target: 200, queenLimit: 22 }).pickWinner).toBe(false);
  });

  it("only a game never set up starts with pick the winner", () => {
    expect(setupRulesOf("CARROM", { rules: null, startsOn: null }).pickWinner).toBe(true);
    const old = setupRulesOf("CARROM", { rules: null, startsOn: new Date() });
    expect(old.pickWinner).toBe(false);
    expect(old.bestOf.knockout).toBe(3);
    expect(setupRulesOf("TABLE_TENNIS", { rules: null, startsOn: null })).toEqual(
      defaultRules("TABLE_TENNIS"),
    );
  });

  it("the rules line leaves groups out for a knockout-only game", () => {
    expect(rulesText("CARROM", newGameRules("CARROM"), "KNOCKOUT")).toEqual({
      long: "Pick the winner · 1 round, semis and final best of 3",
      short: "Pick the winner · 1 round, semis and final best of 3",
    });
  });

  it("an edited result is 1–0 per round", () => {
    expect(
      pickRoundsOk([
        { a: 1, b: 0 },
        { a: 0, b: 1 },
      ]),
    ).toBe(true);
    expect(pickRoundsOk([{ a: 7, b: 0 }])).toBe(false);
    expect(pickRoundsOk([{ a: 1, b: 1 }])).toBe(false);
  });

  it("undo steps back across rounds", () => {
    const evs = [
      ev(1, { type: "START", mode: "SIMPLE" }),
      ev(2, { type: "POINT", side: "A" }),
      ev(3, { type: "GAME_END" }),
      ev(4, { type: "POINT", side: "B" }),
      ev(5, { type: "UNDO", undoesSeq: 4 }),
      ev(6, { type: "UNDO", undoesSeq: 3 }),
    ];
    const back = reduce(pick, evs);
    expect(back.score!.games).toEqual([{ a: 1, b: 0 }]);
    expect(back.score!.current).toBeNull();
  });

  it("one tap wins a round; best of 3 needs two", () => {
    const start = ev(1, { type: "START", mode: "SIMPLE" });
    const r1 = reduce(pick, [start, ev(2, { type: "POINT", side: "A" })]);
    expect(r1.score!.games).toEqual([{ a: 1, b: 0 }]);
    expect(r1.winner).toBeNull();
    const done = reduce(pick, [
      start,
      ev(2, { type: "POINT", side: "A" }),
      ev(3, { type: "GAME_END" }),
      ev(4, { type: "POINT", side: "B" }),
      ev(5, { type: "GAME_END" }),
      ev(6, { type: "POINT", side: "A" }),
      ev(7, { type: "PUBLISH" }),
    ]);
    expect(done.status).toBe("DONE");
    expect(done.winner).toBe("A");
  });

  it("no break-first choice, and no boards", () => {
    expect(() => reduce(pick, [ev(1, { type: "START", mode: "SIMPLE" })])).not.toThrow();
    expect(() =>
      reduce(pick, [
        ev(1, { type: "START", mode: "SIMPLE" }),
        ev(2, { type: "ROUND", winner: "A", points: 5 }),
      ]),
    ).toThrow();
    const points: MatchInfo = { ...pick, rules: matchRulesOf("CARROM", null) };
    expect(() =>
      reduce(points, [
        ev(1, { type: "START", mode: "SIMPLE", first: "A" }),
        ev(2, { type: "POINT", side: "A" }),
      ]),
    ).toThrow();
  });
});

describe("playLine: the view-only link's game line", () => {
  const line = (
    sport: Parameters<typeof newGameRules>[0],
    format: Parameters<typeof playLine>[2],
  ) => playLine(sport, newGameRules(sport), format);

  it("says how long matches are, per sport", () => {
    expect(line("TABLE_TENNIS", "KNOCKOUT")).toBe("best of 3 rounds, final best of 5");
    expect(line("CARROM", "KNOCKOUT")).toBe("pick the winner · 1 round, semis and final best of 3");
    expect(line("FOOSBALL", "KNOCKOUT")).toBe("best of 3, decider to 8");
  });

  it("leaves out picking the winner when carrom counts points", () => {
    expect(playLine("CARROM", defaultRules("CARROM"), "KNOCKOUT")).toBe("best of 3");
  });

  it("names the groups when the game has them", () => {
    expect(line("TABLE_TENNIS", "GROUPS_THEN_KNOCKOUT")).toMatch(/^groups 1 round, knockout /);
  });

  it("names only the stages the format has", () => {
    expect(line("TABLE_TENNIS", "ROUND_ROBIN")).toBe("1 round");
    expect(line("TABLE_TENNIS", "GROUPS")).toBe("1 round");
    expect(line("TABLE_TENNIS", "ROUND_ROBIN_THEN_FINAL")).toBe("1 round, final best of 5");
    expect(line("CARROM", "ROUND_ROBIN_THEN_FINAL")).toBe("pick the winner · best of 3");
  });

  it("says 1 round, never best of 1", () => {
    const bestOf = { group: 1, knockout: 1, semi: 1, final: 1 };
    for (const sport of ["TABLE_TENNIS", "FOOSBALL", "PICKLEBALL"] as const)
      expect(playLine(sport, { ...newGameRules(sport), bestOf }, "KNOCKOUT")).toBe("1 round");
  });
});
