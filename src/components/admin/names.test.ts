import { describe, expect, it } from "vitest";
import { gameProgress, shortNames } from "./names";

describe("shortNames", () => {
  it("uses first names, with the surname's initial only where they clash", () => {
    const short = shortNames(["Isha Verma", "Isha Rao", "Neha Joshi"]);
    expect(short("Isha Verma")).toBe("Isha V.");
    expect(short("Isha Rao")).toBe("Isha R.");
    expect(short("Neha Joshi")).toBe("Neha");
  });
});

describe("gameProgress", () => {
  it("names a round by the bracket, not by the matches left after byes", () => {
    // 13 players: 5 matches in the last 16, then QF, SF, Final.
    const ko = (round: number, n: number) =>
      Array.from({ length: n }, () => ({
        stage: "KNOCKOUT" as const,
        round,
        status: "UPCOMING" as const,
      }));
    const p = gameProgress("KNOCKOUT", [...ko(1, 5), ...ko(2, 4), ...ko(3, 2), ...ko(4, 1)]);
    expect(p.text).toBe("Round of 16 · 0 of 5");
  });
});
