import { describe, expect, it } from "vitest";
import {
  formatDateRange,
  formatTime,
  formatWhen,
  localDayKey,
  tournamentStatus,
  formatCalendarDate,
  initials,
} from "./format";

// 2026-12-01 is a Tuesday. 12:00 UTC = 17:30 IST.
const now = new Date("2026-12-01T12:00:00Z");

describe("IST formatting", () => {
  it("formats times like the mocks", () => {
    expect(formatTime(new Date("2026-12-03T07:30:00Z"))).toBe("1:00 pm");
    expect(formatTime(new Date("2026-12-01T06:00:00Z"))).toBe("11:30 am");
    expect(formatTime(new Date("2026-12-01T18:35:00Z"))).toBe("12:05 am");
  });
  it("says Today for the same IST day", () => {
    expect(formatWhen(new Date("2026-12-01T12:00:00Z"), now)).toBe("Today, 5:30 pm");
    // 20:00 UTC is already 1:30 am on 2 Dec in IST
    expect(formatWhen(new Date("2026-12-01T20:00:00Z"), now)).toBe("Wed 2 Dec, 1:30 am");
  });
  it("shows the weekday and date otherwise", () => {
    expect(formatWhen(new Date("2026-12-03T07:30:00Z"), now)).toBe("Thu 3 Dec, 1:00 pm");
  });
  it("finds the IST day", () => {
    expect(localDayKey(new Date("2026-12-01T19:00:00Z"))).toBe("2026-12-02");
  });
  it("formats calendar dates without shifting a day", () => {
    const a = new Date("2026-11-30T00:00:00Z");
    const b = new Date("2026-12-18T00:00:00Z");
    expect(formatDateRange(a, b)).toBe("30 Nov – 18 Dec");
    expect(formatCalendarDate(new Date("2026-12-07T00:00:00Z"))).toBe("Mon 7 Dec");
  });
  it("derives tournament status from IST dates", () => {
    const t = {
      startsOn: new Date("2026-11-30T00:00:00Z"),
      endsOn: new Date("2026-12-18T00:00:00Z"),
    };
    expect(tournamentStatus(t, now)).toBe("RUNNING");
    expect(tournamentStatus(t, new Date("2026-12-18T18:00:00Z"))).toBe("RUNNING"); // 11:30 pm IST on the 18th
    expect(tournamentStatus(t, new Date("2026-12-18T19:00:00Z"))).toBe("ENDED"); // 00:30 IST on the 19th
    expect(tournamentStatus(t, new Date("2026-11-29T12:00:00Z"))).toBe("UPCOMING");
  });
  it("makes avatar initials", () => {
    expect(initials("Kaushik Shah")).toBe("KS");
    expect(initials("neha")).toBe("N");
  });
});
