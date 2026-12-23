import { describe, expect, it } from "vitest";
import { canSeeTournament, isOnSite } from "./visibility";

const t = { isPublic: false, startsOn: new Date("2026-12-28"), endedAt: null };
const before = new Date("2026-12-27T18:29:00Z"); // 11:59 pm IST, Sun 27 Dec
const firstDay = new Date("2026-12-27T18:31:00Z"); // 12:01 am IST, Mon 28 Dec

describe("who sees a tournament", () => {
  it("private until its first day in India, then public by itself", () => {
    expect(isOnSite(t, before)).toBe(false);
    expect(isOnSite(t, firstDay)).toBe(true);
    expect(isOnSite(t, new Date("2027-02-01"))).toBe(true);
  });

  it("public early when an admin says so, and private again if they change it back", () => {
    expect(isOnSite({ ...t, isPublic: true }, before)).toBe(true);
    expect(isOnSite({ ...t, isPublic: false }, before)).toBe(false);
  });

  it("one ended before it began never shows, unless it was public", () => {
    const off = { ...t, endedAt: new Date("2026-12-24T10:00:00Z") };
    expect(isOnSite(off, new Date("2027-01-10"))).toBe(false);
    expect(isOnSite({ ...off, isPublic: true }, new Date("2027-01-10"))).toBe(true);
    // Ended on its first day or later: a past tournament like any other.
    expect(isOnSite({ ...t, endedAt: firstDay }, new Date("2027-01-10"))).toBe(true);
  });

  it("admins always see it; nobody else does while it's private", () => {
    expect(canSeeTournament({ isAdmin: true }, t, before)).toBe(true);
    expect(canSeeTournament({ isAdmin: false }, t, before)).toBe(false);
    expect(canSeeTournament(null, t, before)).toBe(false);
  });
});
