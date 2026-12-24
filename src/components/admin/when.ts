/**
 * Reading back the dates and times the admin forms show ("Today, 11:30 am", "Thu 3 Dec, 1:00 pm",
 * "Mon 7 Dec"). Times are in the app's time zone; the year is the one that puts the date nearest to `now`.
 */
import { localDayKey } from "@/lib/format";
import { zonedTime } from "@/lib/zone";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function nearestYear(month: number, day: number, now: Date): number {
  const y = Number(localDayKey(now).slice(0, 4));
  const candidates = [y - 1, y, y + 1];
  const base = Date.UTC(y, Number(localDayKey(now).slice(5, 7)) - 1, Number(localDayKey(now).slice(8)));
  return candidates.reduce((best, c) =>
    Math.abs(Date.UTC(c, month, day) - base) < Math.abs(Date.UTC(best, month, day) - base)
      ? c
      : best,
  );
}

/** "Mon 7 Dec" or "7 Dec" → that calendar date at UTC midnight (a `@db.Date`), or null. */
export function parseDay(text: string, now: Date = new Date()): Date | null {
  const m = /^\s*(?:[a-z]{3,9},?\s+)?(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s*(\d{4})?\s*$/i.exec(text);
  if (!m) return null;
  const day = Number(m[1]);
  const month = MONTHS.indexOf(m[2]!.toLowerCase());
  if (month < 0 || day < 1 || day > 31) return null;
  const year = m[3] ? Number(m[3]) : nearestYear(month, day, now);
  const d = new Date(Date.UTC(year, month, day));
  return d.getUTCDate() === day ? d : null;
}

/** "Today, 11:30 am", "Tomorrow, 1 pm", "Thu 3 Dec, 1:00 pm" (app time zone) → the instant, or null. */
export function parseWhen(text: string, now: Date = new Date()): Date | null {
  const m = /^\s*(.+?)\s*,?\s+(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?\s*$/i.exec(text);
  if (!m) return null;
  const dayText = m[1]!.trim().toLowerCase();
  let date: Date | null;
  const today = localDayKey(now);
  const todayDate = new Date(`${today}T00:00:00Z`);
  if (dayText === "today") date = todayDate;
  else if (dayText === "tomorrow") date = new Date(todayDate.getTime() + 86_400_000);
  else date = parseDay(dayText, now);
  if (!date) return null;
  let hour = Number(m[2]);
  const minute = Number(m[3] ?? "0");
  if (hour < 1 || hour > 12 || minute > 59) return null;
  if (m[4]!.toLowerCase() === "p" && hour !== 12) hour += 12;
  if (m[4]!.toLowerCase() === "a" && hour === 12) hour = 0;
  return zonedTime(date, hour * 60 + minute);
}
