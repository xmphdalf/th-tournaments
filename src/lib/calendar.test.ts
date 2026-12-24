import { describe, expect, it } from "vitest";
import {
  googleCalendarUrl,
  icsFeed,
  icsFile,
  subscribeLinks,
  type CalendarEvent,
} from "./calendar";

const ev: CalendarEvent = {
  uid: "m1@tournaments",
  title: "Table Tennis singles · QF 2 · Kaushik vs Mihir",
  // Thu 3 Dec, 1:00 pm IST
  start: new Date("2026-12-03T07:30:00Z"),
  minutes: 30,
  location: "Table 1",
  details: "Times can change, so check the match page:\nhttps://example.test/matches/m1",
};

describe("googleCalendarUrl", () => {
  it("fills the template with UTC start and end", () => {
    const u = new URL(googleCalendarUrl(ev));
    expect(u.origin).toBe("https://calendar.google.com");
    expect(u.searchParams.get("action")).toBe("TEMPLATE");
    expect(u.searchParams.get("text")).toBe(ev.title);
    expect(u.searchParams.get("dates")).toBe("20261203T073000Z/20261203T080000Z");
    expect(u.searchParams.get("location")).toBe("Table 1");
  });
  it("leaves out an unknown venue", () => {
    expect(new URL(googleCalendarUrl({ ...ev, location: null })).searchParams.has("location")).toBe(
      false,
    );
  });
});

describe("icsFile", () => {
  const ics = icsFile(ev, new Date("2026-12-01T00:00:00Z"));
  it("is one event with CRLF lines", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("DTSTART:20261203T073000Z\r\n");
    expect(ics).toContain("DTEND:20261203T080000Z\r\n");
    expect(ics).toContain("UID:m1@tournaments\r\n");
  });
  it("escapes semicolons", () => {
    expect(icsFile({ ...ev, location: "Table 1; near the lift" })).toContain(
      "LOCATION:Table 1\\; near the lift\r\n",
    );
  });
  it("escapes text and folds long lines", () => {
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain(
      "DESCRIPTION:Times can change\\, so check the match page:\\nhttps://",
    );
    for (const line of ics.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
  });
});

describe("icsFeed", () => {
  it("holds every event under one calendar name", () => {
    const feed = icsFeed("Tournaments · Kaushik", [ev, { ...ev, uid: "m2@tournaments" }]);
    expect(feed.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(feed).toContain("X-WR-CALNAME:Tournaments · Kaushik\r\n");
    expect(feed).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT1H\r\n");
  });
  it("is still a calendar with no events", () => {
    expect(icsFeed("x", [])).toMatch(/BEGIN:VCALENDAR[\s\S]*END:VCALENDAR\r\n$/);
  });
});

describe("subscribeLinks", () => {
  it("uses webcal for Apple and Google's add-by-URL", () => {
    const l = subscribeLinks("https://play.example/api/calendar/abc");
    expect(l.apple).toBe("webcal://play.example/api/calendar/abc");
    expect(new URL(l.google).searchParams.get("cid")).toBe(
      "webcal://play.example/api/calendar/abc",
    );
  });
});
