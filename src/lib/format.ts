/**
 * Dates and times. Stored in UTC, shown in the app's time zone (APP_TIME_ZONE, src/lib/zone.ts),
 * in the mocks' style: "Thu 3 Dec, 1:00 pm", "Today, 5:30 pm", "30 Nov – 18 Dec". Pass `now` in tests.
 */
import { timeZone } from "@/lib/zone";

type Parts = {
  weekday: string;
  day: string;
  month: string;
  hour: string;
  minute: string;
  dayPeriod: string;
  year: string;
};

const partsFormats = new Map<string, Intl.DateTimeFormat>();
function partsFormat(): Intl.DateTimeFormat {
  const zone = timeZone();
  let f = partsFormats.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    partsFormats.set(zone, f);
  }
  return f;
}

function parts(d: Date): Parts {
  const out: Record<string, string> = {};
  for (const p of partsFormat().formatToParts(d)) out[p.type] = p.value;
  return {
    weekday: out.weekday ?? "",
    day: out.day ?? "",
    month: out.month ?? "",
    year: out.year ?? "",
    hour: out.hour ?? "",
    minute: out.minute ?? "",
    dayPeriod: (out.dayPeriod ?? "").toLowerCase(),
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The calendar day of an instant in the app's time zone, as "YYYY-MM-DD". */
export function localDayKey(d: Date): string {
  const p = parts(d);
  const m = MONTHS.findIndex((x) => x === p.month.slice(0, 3));
  return `${p.year}-${String(m + 1).padStart(2, "0")}-${p.day.padStart(2, "0")}`;
}

/** The calendar year of an instant in the app's time zone, e.g. 2026. The cricket page says "this year" with it. */
export function localYear(d: Date = new Date()): number {
  return Number(localDayKey(d).slice(0, 4));
}

/** "1:00 pm", "11:30 am" */
export function formatTime(d: Date): string {
  const p = parts(d);
  return `${p.hour}:${p.minute} ${p.dayPeriod}`;
}

/** "Thu 3 Dec" */
export function formatDate(d: Date): string {
  const p = parts(d);
  return `${p.weekday} ${p.day} ${p.month}`;
}

/** "Today" or "Thu 3 Dec" */
export function formatDay(d: Date, now: Date = new Date()): string {
  return localDayKey(d) === localDayKey(now) ? "Today" : formatDate(d);
}

/** "Today, 5:30 pm" or "Thu 3 Dec, 1:00 pm" */
export function formatWhen(d: Date, now: Date = new Date()): string {
  return `${formatDay(d, now)}, ${formatTime(d)}`;
}

/**
 * A `@db.Date` column (UTC midnight of a calendar date) as "3 Dec". These are calendar dates,
 * not instants, so they are read in UTC to avoid shifting a day.
 */
function calendarDay(d: Date): { day: number; month: string; weekday: string } {
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()] ?? "";
  return { day: d.getUTCDate(), month: MONTHS[d.getUTCMonth()] ?? "", weekday };
}

/** "30 Nov – 18 Dec" for a tournament or game's start and end dates. */
export function formatDateRange(startsOn: Date, endsOn: Date): string {
  const a = calendarDay(startsOn);
  const b = calendarDay(endsOn);
  return `${a.day} ${a.month} – ${b.day} ${b.month}`;
}

/** "Mon 7 Dec" for a `@db.Date` column. */
export function formatCalendarDate(d: Date): string {
  const c = calendarDay(d);
  return `${c.weekday} ${c.day} ${c.month}`;
}

/** Tournament status is derived from its dates in the app's time zone (requirements §2), never stored. */
export function tournamentStatus(
  t: { startsOn: Date; endsOn: Date; endedAt?: Date | null },
  now: Date = new Date(),
): "UPCOMING" | "RUNNING" | "ENDED" {
  // Ended early by an admin (End tournament, 10 Dec): ended whatever its dates say.
  if (t.endedAt) return "ENDED";
  const today = localDayKey(now);
  const start = t.startsOn.toISOString().slice(0, 10);
  const end = t.endsOn.toISOString().slice(0, 10);
  if (today < start) return "UPCOMING";
  if (today > end) return "ENDED";
  return "RUNNING";
}

/** Avatar initials: "Kaushik Shah" → "KS", "Neha" → "N". */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** The verb that agrees with a player or a pair: agree("Rohan & Kabir", "wins", "win"). */
export function agree(who: string, one: string, many: string): string {
  return who.includes(" & ") ? many : one;
}
