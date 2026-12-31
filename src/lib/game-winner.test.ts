import { describe, expect, it } from "vitest";
import { gameWinner, type WinnerGame } from "./game-winner";

type M = WinnerGame["matches"][number];
const entry = (id: string) => ({ id, group: null, withdrawnAt: null, replacesId: null });
const match = (over: Partial<M>): M => ({
  stage: "KNOCKOUT",
  status: "DONE",
  label: "Final",
  bestOf: 1,
  entryAId: "a",
  entryBId: "b",
  winnerEntryId: "a",
  score: { mode: "SIMPLE", games: [{ a: 11, b: 5 }], current: null },
  counts: true,
  added: false,
  ...over,
});
const entries = ["a", "b", "c"].map(entry);
const league = (a: string, b: string, over: Partial<M> = {}) =>
  match({ stage: "GROUP", label: null, entryAId: a, entryBId: b, winnerEntryId: a, ...over });

describe("gameWinner", () => {
  it("is the final's winner, once the final is finished", () => {
    const semi = match({ label: "SF 1", winnerEntryId: "b" });
    expect(gameWinner({ format: "KNOCKOUT", entries, matches: [semi, match({})] })).toBe("a");
    for (const status of ["WAITING", "UPCOMING", "LIVE"] as const) {
      const final = match({ status, winnerEntryId: null });
      expect(gameWinner({ format: "KNOCKOUT", entries, matches: [semi, final] })).toBeNull();
    }
  });

  it("counts a final won by a walkover", () => {
    const final = match({ status: "WALKOVER", winnerEntryId: "b" });
    expect(gameWinner({ format: "KNOCKOUT", entries, matches: [final] })).toBe("b");
  });

  it("waits for the final after a league, whoever tops the table", () => {
    const matches = [league("a", "b"), match({ status: "UPCOMING", winnerEntryId: null })];
    expect(gameWinner({ format: "ROUND_ROBIN_THEN_FINAL", entries, matches })).toBeNull();
  });

  it("is the top of the table without a final, once every match that counts is finished", () => {
    const done = [league("a", "b"), league("a", "c"), league("b", "c")];
    const friendly = league("b", "a", { counts: false, status: "UPCOMING", winnerEntryId: null });
    expect(gameWinner({ format: "ROUND_ROBIN", entries, matches: [...done, friendly] })).toBe("a");
    const open = [...done.slice(0, 2), league("b", "c", { status: "LIVE", winnerEntryId: null })];
    expect(gameWinner({ format: "ROUND_ROBIN", entries, matches: open })).toBeNull();
  });

  it("passes over someone who withdrew after half their matches", () => {
    const gone = [{ ...entry("a"), withdrawnAt: new Date() }, entry("b"), entry("c")];
    const matches = [league("a", "b"), league("a", "c"), league("b", "c")];
    expect(gameWinner({ format: "ROUND_ROBIN", entries: gone, matches })).toBe("b");
  });

  it("has no winner while the top of the table is level", () => {
    const circle = [league("a", "b"), league("b", "c"), league("c", "a")];
    expect(gameWinner({ format: "ROUND_ROBIN", entries, matches: circle })).toBeNull();
  });

  it("has no winner without matches, or for groups on their own", () => {
    expect(gameWinner({ format: "KNOCKOUT", entries, matches: [] })).toBeNull();
    expect(gameWinner({ format: "GROUPS", entries, matches: [league("a", "b")] })).toBeNull();
  });
});
