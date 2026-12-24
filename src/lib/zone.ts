/**
 * The one time zone the app shows and plans in (APP_TIME_ZONE, default Asia/Kolkata). Instants are
 * stored in UTC; calendar days ("YYYY-MM-DD") and minutes after midnight are read on this zone's
 * clock. Shared by server and browser code: the root layout passes the zone to the browser
 * through BrandProvider, so both sides agree.
 */

export const DEFAULT_TIME_ZONE = "Asia/Kolkata";

declare global {
  // Set in the browser by BrandProvider (src/components/brand.tsx) from the server's setting.
  var __APP_TIME_ZONE__: string | undefined;
}

function valid(zone: string | undefined): zone is string {
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The configured IANA time zone, e.g. "Asia/Kolkata" or "Europe/London". */
export function timeZone(): string {
  const fromPage = globalThis.__APP_TIME_ZONE__;
  if (valid(fromPage)) return fromPage;
  const fromEnv = typeof process !== "undefined" ? process.env.APP_TIME_ZONE?.trim() : undefined;
  return valid(fromEnv) ? fromEnv : DEFAULT_TIME_ZONE;
}

const formats = new Map<string, Intl.DateTimeFormat>();
function clock(zone: string): Intl.DateTimeFormat {
  let f = formats.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formats.set(zone, f);
  }
  return f;
}

function wallClock(at: Date, zone = timeZone()) {
  const out: Record<string, number> = {};
  for (const p of clock(zone).formatToParts(at))
    if (p.type !== "literal") out[p.type] = Number(p.value);
  return {
    year: out.year!,
    month: out.month!,
    day: out.day!,
    hour: out.hour! % 24,
    minute: out.minute!,
    second: out.second!,
  };
}

/** Minutes the zone is ahead of UTC at an instant (330 for India). */
export function offsetMinutes(at: Date, zone = timeZone()): number {
  const w = wallClock(at, zone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/** The zone's calendar day of an instant, as "YYYY-MM-DD". */
export function dayKey(at: Date, zone = timeZone()): string {
  const w = wallClock(at, zone);
  return `${w.year}-${String(w.month).padStart(2, "0")}-${String(w.day).padStart(2, "0")}`;
}

/** Minutes after midnight on the zone's clock at an instant (0 to 1439). */
export function minutesOfDay(at: Date, zone = timeZone()): number {
  const w = wallClock(at, zone);
  return w.hour * 60 + w.minute;
}

/**
 * The instant the zone's clock reads `minutes` after midnight on `day` ("YYYY-MM-DD", or a
 * `@db.Date` value at UTC midnight). Minutes may run past 1440 into the next day.
 */
export function zonedTime(day: string | Date, minutes = 0, zone = timeZone()): Date {
  const key = typeof day === "string" ? day : day.toISOString().slice(0, 10);
  const wall = Date.parse(`${key}T00:00:00Z`) + minutes * 60_000;
  let at = wall - offsetMinutes(new Date(wall), zone) * 60_000;
  // Second pass for a day when the offset changes (daylight saving); a no-op elsewhere.
  at = wall - offsetMinutes(new Date(at), zone) * 60_000;
  return new Date(at);
}

/** Midnight at the start of a calendar day on the zone's clock. */
export function startOfDay(day: string | Date, zone = timeZone()): Date {
  return zonedTime(day, 0, zone);
}

/** Midnight at the end of a calendar day (the start of the next one) on the zone's clock. */
export function endOfDay(day: string | Date, zone = timeZone()): Date {
  const key = typeof day === "string" ? day : day.toISOString().slice(0, 10);
  const next = new Date(Date.parse(`${key}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return zonedTime(next, 0, zone);
}

/** The zone's short name for labels such as "times in IST" ("IST", "GMT+1", "GST"). */
export function zoneLabel(at: Date = new Date(), zone = timeZone()): string {
  const part = new Intl.DateTimeFormat("en-IN", { timeZone: zone, timeZoneName: "short" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? zone;
}

/** In the browser: use the server's zone from now on (called by BrandProvider while it renders). */
export function setBrowserTimeZone(zone: string | undefined): void {
  if (typeof window !== "undefined" && valid(zone)) globalThis.__APP_TIME_ZONE__ = zone;
}
