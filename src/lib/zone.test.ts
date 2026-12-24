import { describe, expect, it } from "vitest";
import {
  dayKey,
  endOfDay,
  minutesOfDay,
  offsetMinutes,
  startOfDay,
  zonedTime,
  zoneLabel,
} from "./zone";

describe("zone helpers in Asia/Kolkata (the default)", () => {
  it("match the old fixed +5:30 arithmetic", () => {
    const day = "2026-12-28";
    const utcMidnight = Date.parse(`${day}T00:00:00Z`);
    for (const minutes of [0, 450, 1080, 1320, 1439]) {
      expect(zonedTime(day, minutes).getTime()).toBe(utcMidnight + (minutes - 330) * 60_000);
    }
    expect(startOfDay(new Date(utcMidnight)).getTime()).toBe(utcMidnight - 330 * 60_000);
    expect(endOfDay(new Date(utcMidnight)).getTime()).toBe(utcMidnight + (1440 - 330) * 60_000);
    const at = new Date("2026-12-28T13:05:00Z");
    expect(offsetMinutes(at)).toBe(330);
    expect(minutesOfDay(at)).toBe(((at.getTime() + 330 * 60_000) % 86_400_000) / 60_000);
    expect(dayKey(new Date("2026-12-27T18:30:00Z"))).toBe("2026-12-28");
    expect(dayKey(new Date("2026-12-27T18:29:59Z"))).toBe("2026-12-27");
    expect(zoneLabel()).toBe("IST");
  });
});

describe("zone helpers in a zone with daylight saving", () => {
  const zone = "Europe/London";
  it("follow the clock across the change", () => {
    expect(zonedTime("2026-01-15", 18 * 60, zone).toISOString()).toBe("2026-01-15T18:00:00.000Z");
    expect(zonedTime("2026-07-15", 18 * 60, zone).toISOString()).toBe("2026-07-15T17:00:00.000Z");
    // 29 Mar 2026: clocks go forward at 1:00, so that day is 23 hours long.
    expect(endOfDay("2026-03-29", zone).getTime() - startOfDay("2026-03-29", zone).getTime()).toBe(
      23 * 3_600_000,
    );
    expect(dayKey(new Date("2026-07-15T23:30:00Z"), zone)).toBe("2026-07-16");
  });
});
