import { describe, expect, it } from "vitest";
import { ballsOf, draftOf, inningsOf, needsSuper } from "./cricket-result";

describe("Edit match: cricket result", () => {
  it("reads overs as overs and balls", () => {
    expect(ballsOf("10")).toBe(60);
    expect(ballsOf("9.4")).toBe(58);
    expect(ballsOf(" 0.5 ")).toBe(5);
    expect(ballsOf("9.6")).toBeNull();
    expect(ballsOf("abc")).toBeNull();
    expect(ballsOf("")).toBeNull();
  });

  it("starts from the saved innings, the last super over included", () => {
    const d = draftOf([
      { batting: "B", runs: 60, wickets: 4, balls: 60 },
      { batting: "A", runs: 60, wickets: 7, balls: 60 },
      { batting: "A", runs: 8, wickets: 1, balls: 6 },
      { batting: "B", runs: 8, wickets: 0, balls: 6 },
      { batting: "B", runs: 5, wickets: 2, balls: 4 },
      { batting: "A", runs: 6, wickets: 0, balls: 3 },
    ]);
    expect(d.first).toBe("B");
    expect(d.main.A).toEqual({ runs: "60", wickets: "7", overs: "10" });
    expect(d.super.B).toEqual({ runs: "5", wickets: "2", overs: "0.4" });
    expect(d.super.A.overs).toBe("0.3");
    expect(needsSuper(d)).toBe(true);
  });

  it("gives the innings in batting order, with the super over when level", () => {
    const d = draftOf([]);
    expect(d.first).toBe("A");
    expect(inningsOf(d)).toEqual({ problem: "Enter both innings' runs and overs." });
    d.main.A = { runs: "72", wickets: "5", overs: "10" };
    d.main.B = { runs: "73", wickets: "", overs: "8.2" };
    expect(inningsOf(d)).toEqual({
      innings: [
        { batting: "A", runs: 72, wickets: 5, balls: 60 },
        { batting: "B", runs: 73, wickets: 0, balls: 50 },
      ],
    });
    d.main.B.runs = "72";
    expect(needsSuper(d)).toBe(true);
    expect(inningsOf(d)).toEqual({
      problem: "Enter the super over's runs and overs for both sides.",
    });
    d.super.A = { runs: "9", wickets: "1", overs: "1" };
    d.super.B = { runs: "10", wickets: "0", overs: "0.5" };
    expect(inningsOf(d)).toEqual({
      innings: [
        { batting: "A", runs: 72, wickets: 5, balls: 60 },
        { batting: "B", runs: 72, wickets: 0, balls: 50 },
        { batting: "B", runs: 10, wickets: 0, balls: 5 },
        { batting: "A", runs: 9, wickets: 1, balls: 6 },
      ],
    });
    d.main.A.overs = "9.7";
    expect(inningsOf(d)).toEqual({ problem: "Write overs like 9.4 (9 overs and 4 balls)." });
  });
});
