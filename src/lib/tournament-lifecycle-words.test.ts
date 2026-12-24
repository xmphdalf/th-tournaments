import { describe, expect, it } from "vitest";
import {
  confirmsDelete,
  confirmsReset,
  deletePhrase,
  resetPhrase,
} from "./tournament-lifecycle-words";
import { tournamentStatus } from "./format";

const name = "Club Games · Dec 2026";

describe("Delete tournament confirm (10 Dec)", () => {
  it("asks for delete plus the name", () => {
    expect(deletePhrase(name)).toBe("delete Club Games · Dec 2026");
  });
  it("accepts the phrase without caring about capitals, spaces or the ·", () => {
    expect(confirmsDelete("delete Club Games · Dec 2026", name)).toBe(true);
    expect(confirmsDelete("  Delete club games dec 2026 ", name)).toBe(true);
    expect(confirmsDelete("delete Club Games - Dec 2026", name)).toBe(true);
  });
  it("refuses anything else", () => {
    expect(confirmsDelete("", name)).toBe(false);
    expect(confirmsDelete("delete", name)).toBe(false);
    expect(confirmsDelete("Club Games · Dec 2026", name)).toBe(false);
    expect(confirmsDelete("delete Club Games · Dec 2027", name)).toBe(false);
  });
});

describe("Reset tournament confirm (17 Dec)", () => {
  it("asks for reset plus the name", () => {
    expect(resetPhrase(name)).toBe("reset Club Games · Dec 2026");
  });
  it("accepts the phrase without caring about capitals, spaces or the ·", () => {
    expect(confirmsReset("reset Club Games · Dec 2026", name)).toBe(true);
    expect(confirmsReset(" RESET club games dec 2026", name)).toBe(true);
  });
  it("refuses the delete phrase and anything else", () => {
    expect(confirmsReset("delete Club Games · Dec 2026", name)).toBe(false);
    expect(confirmsDelete("reset Club Games · Dec 2026", name)).toBe(false);
    expect(confirmsReset("", name)).toBe(false);
    expect(confirmsReset("reset", name)).toBe(false);
    expect(confirmsReset("Club Games · Dec 2026", name)).toBe(false);
  });
});

describe("End tournament (10 Dec)", () => {
  const t = { startsOn: new Date("2026-12-01"), endsOn: new Date("2026-12-24") };
  const now = new Date("2026-12-10T06:00:00Z");
  it("is Running by its dates until an admin ends it", () => {
    expect(tournamentStatus(t, now)).toBe("RUNNING");
    expect(tournamentStatus({ ...t, endedAt: now }, now)).toBe("ENDED");
    expect(tournamentStatus({ ...t, endedAt: null }, now)).toBe("RUNNING");
  });
});
