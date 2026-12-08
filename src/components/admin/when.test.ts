import { describe, expect, it } from "vitest";
import { formatWhen } from "@/lib/format";
import { parseDay, parseWhen } from "./when";

const now = new Date("2026-12-07T08:00:00Z"); // Mon 7 Dec, 1:30 pm IST

describe("parseWhen", () => {
  it("reads today and tomorrow in IST", () => {
    expect(parseWhen("Today, 11:30 am", now)?.toISOString()).toBe("2026-12-07T06:00:00.000Z");
    expect(parseWhen("Tomorrow, 1 pm", now)?.toISOString()).toBe("2026-12-08T07:30:00.000Z");
  });
  it("reads a dated time and round-trips formatWhen", () => {
    const d = parseWhen("Thu 3 Dec, 1:00 pm", now)!;
    expect(d.toISOString()).toBe("2026-12-03T07:30:00.000Z");
    expect(formatWhen(d, now)).toBe("Thu 3 Dec, 1:00 pm");
    expect(parseWhen("12:15 am", now)).toBeNull();
  });
  it("picks the nearest year", () => {
    expect(parseWhen("Sat 2 Jan, 12:00 pm", now)?.toISOString()).toBe("2027-01-02T06:30:00.000Z");
  });
  it("rejects nonsense", () => {
    expect(parseWhen("soon", now)).toBeNull();
    expect(parseWhen("Today, 13:00 pm", now)).toBeNull();
  });
});

describe("parseDay", () => {
  it("reads a calendar date", () => {
    expect(parseDay("Mon 7 Dec", now)?.toISOString()).toBe("2026-12-07T00:00:00.000Z");
    expect(parseDay("11 Dec", now)?.toISOString()).toBe("2026-12-11T00:00:00.000Z");
    expect(parseDay("31 Feb", now)).toBeNull();
    expect(parseDay("tomorrow", now)).toBeNull();
  });
});
