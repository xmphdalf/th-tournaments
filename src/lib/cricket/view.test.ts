import { describe, expect, it } from "vitest";
import { cricketRules, fromSummary, type InningsSummary } from "@/lib/scoring/cricket";
import { resultLine, shortLine, sideText } from "./view";

const rules = cricketRules({ target: 10, players: 8 });
const score = (list: InningsSummary[]) => ({
  games: [],
  cricket: fromSummary(rules, undefined, list),
});

describe("cricket score words", () => {
  it("says nothing before a ball, and 'yet to bat' for the side waiting", () => {
    expect(shortLine(null)).toBe("");
    expect(shortLine({ games: [] })).toBe("");
    expect(shortLine(score([{ batting: "B", runs: 54, wickets: 3, balls: 32 }]))).toBe(
      "yet to bat – 54/3",
    );
    expect(sideText(score([{ batting: "B", runs: 54, wickets: 3, balls: 32 }]), "B")).toBe(
      "54/3 (5.2)",
    );
  });

  it("gives the result by runs, by wickets, or by the super over", () => {
    const byRuns = score([
      { batting: "A", runs: 80, wickets: 6, balls: 60 },
      { batting: "B", runs: 68, wickets: 7, balls: 60 },
    ]);
    expect(shortLine(byRuns)).toBe("80/6 – 68/7");
    expect(resultLine(byRuns, "Lions", "Tigers")).toBe("Lions won by 12 runs");
    const byWickets = score([
      { batting: "A", runs: 80, wickets: 6, balls: 60 },
      { batting: "B", runs: 81, wickets: 6, balls: 59 },
    ]);
    expect(resultLine(byWickets, "Lions", "Tigers")).toBe(
      "Tigers won by 1 wicket with 1 ball to spare",
    );
    expect(resultLine(byWickets, "Lions", "Tigers", true)).toBe("Tigers won by 1 wicket");
    const superOver = score([
      { batting: "A", runs: 80, wickets: 6, balls: 60 },
      { batting: "B", runs: 80, wickets: 6, balls: 60 },
      { batting: "B", runs: 9, wickets: 1, balls: 6 },
      { batting: "A", runs: 10, wickets: 0, balls: 4 },
    ]);
    expect(shortLine(superOver)).toBe("80/6 – 80/6 · super over");
    expect(resultLine(superOver, "Lions", "Tigers")).toBe("Lions won the super over");
  });
});
