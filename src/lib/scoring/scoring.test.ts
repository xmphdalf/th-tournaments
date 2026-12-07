import { describe, expect, it } from "vitest";
import { matchWinner } from "./types";
import * as tt from "./table-tennis";
import * as fb from "./foosball";
import * as pb from "./pickleball";
import * as carrom from "./carrom";

describe("table tennis", () => {
  it("needs 11 and a 2-point lead", () => {
    expect(tt.isGameWon({ a: 11, b: 8 })).toBe("A");
    expect(tt.isGameWon({ a: 11, b: 10 })).toBeNull();
    expect(tt.isGameWon({ a: 12, b: 14 })).toBe("B");
  });
  it("flags deuce from 10–10", () => {
    expect(tt.isDeuce({ a: 10, b: 10 })).toBe(true);
    expect(tt.isDeuce({ a: 10, b: 9 })).toBe(false);
  });
  it("changes serve every 2 points and alternates the first server each game", () => {
    expect(tt.server("A", 0, { a: 0, b: 0 })).toBe("A");
    expect(tt.server("A", 0, { a: 1, b: 1 })).toBe("B");
    expect(tt.server("A", 1, { a: 0, b: 0 })).toBe("B");
    expect(tt.server("A", 0, { a: 10, b: 10 })).toBe("A");
    expect(tt.server("A", 0, { a: 11, b: 10 })).toBe("B");
  });
  it("decides best of 3", () => {
    expect(
      matchWinner(
        [
          { a: 11, b: 8 },
          { a: 9, b: 11 },
          { a: 11, b: 6 },
        ],
        { bestOf: 3 },
      ),
    ).toBe("A");
    expect(matchWinner([{ a: 11, b: 8 }], { bestOf: 3 })).toBeNull();
  });
});

describe("foosball", () => {
  it("is first to 5 in normal games", () => {
    expect(fb.isGameWon({ a: 5, b: 4 }, false)).toBe("A");
  });
  it("needs 2 clear in the decider, capped at 8", () => {
    expect(fb.isGameWon({ a: 5, b: 4 }, true)).toBeNull();
    expect(fb.isGameWon({ a: 6, b: 4 }, true)).toBe("A");
    expect(fb.isGameWon({ a: 7, b: 8 }, true)).toBe("B");
  });
});

describe("pickleball side-out scoring", () => {
  it("starts 0-0-2 and only the serving team scores", () => {
    let s = pb.start("A");
    expect(pb.scoreCall(s)).toBe("0-0-2");
    s = pb.rallyWon(s, "A");
    expect(pb.scoreCall(s)).toBe("1-0-2");
    s = pb.rallyWon(s, "B"); // first server-2 fault → side out
    expect(s.serving).toBe("B");
    expect(pb.scoreCall(s)).toBe("0-1-1");
    s = pb.rallyWon(s, "A"); // server 1 loses → server 2
    expect(pb.scoreCall(s)).toBe("0-1-2");
  });
});

describe("carrom", () => {
  it("scores coins left plus queen", () => {
    const d = carrom.roundPoints(
      { winner: "A", coinsLeft: 3, queenCoveredByWinner: true, foulsA: 0, foulsB: 1 },
      { a: 14, b: 9 },
    );
    expect(d).toEqual({ a: 6, b: -1 });
    expect(carrom.applyRound({ a: 14, b: 9 }, d)).toEqual({ a: 20, b: 8 });
  });
  it("gives no queen points from 22", () => {
    expect(
      carrom.roundPoints(
        { winner: "A", coinsLeft: 2, queenCoveredByWinner: true, foulsA: 0, foulsB: 0 },
        { a: 22, b: 5 },
      ),
    ).toEqual({ a: 2, b: 0 });
  });
  it("ends when someone reaches 25", () => {
    expect(carrom.isGameWon({ a: 25, b: 13 })).toBe("A");
    expect(carrom.isGameWon({ a: 18, b: 24 })).toBeNull();
  });
  it("simple mode gives the same stored delta as detailed for the same round", () => {
    const detailed = carrom.roundPoints(
      { winner: "A", coinsLeft: 3, queenCoveredByWinner: true, foulsA: 0, foulsB: 0 },
      { a: 14, b: 9 },
    );
    expect(carrom.simpleRound("A", 6)).toEqual(detailed);
  });
});

describe("event rule overrides", () => {
  it("uses the event target and alternates at custom deuce", () => {
    expect(tt.isGameWon({ a: 7, b: 5 }, 7)).toBe("A");
    expect(tt.server("A", 0, { a: 5, b: 5 }, 6)).toBe("B");
    expect(tt.server("A", 0, { a: 6, b: 5 }, 6)).toBe("A");
    expect(fb.isGameWon({ a: 7, b: 6 }, true, 5, 7)).toBe("A");
  });
});
