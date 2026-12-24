import { timeZone } from "@/lib/zone";
/**
 * "Add to calendar" for an upcoming match (decided 8 Dec, requirements §13): a Google Calendar
 * link and an .ics file for Apple Calendar and Outlook. Pure, so the format is tested.
 */

export type CalendarEvent = {
  /** Stable per match, so adding it twice updates the same entry where calendars allow. */
  uid: string;
  title: string;
  start: Date;
  minutes: number;
  location: string | null;
  details: string;
};

/** 20261208T053000Z */
function stamp(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

const end = (e: CalendarEvent) => new Date(e.start.getTime() + e.minutes * 60_000);

export function googleCalendarUrl(e: CalendarEvent): string {
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${stamp(e.start)}/${stamp(end(e))}`,
    details: e.details,
    ctz: timeZone(),
  });
  if (e.location) q.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${q}`;
}

/** RFC 5545 text: backslash, semicolon, comma and line breaks are escaped. */
function text(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 octets continue on the next line after a space (RFC 5545 §3.1). */
function fold(line: string): string {
  const bytes = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    const limit = out.length ? 74 : 75;
    if (bytes.encode(cur + ch).length > limit) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}

function eventLines(e: CalendarEvent, now: Date): string[] {
  return [
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(e.start)}`,
    `DTEND:${stamp(end(e))}`,
    `SUMMARY:${text(e.title)}`,
    ...(e.location ? [`LOCATION:${text(e.location)}`] : []),
    `DESCRIPTION:${text(e.details)}`,
    "END:VEVENT",
  ];
}

const HEAD = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//Tech Holding//TH Tournaments//EN",
  "CALSCALE:GREGORIAN",
  "METHOD:PUBLISH",
];

export function icsFile(e: CalendarEvent, now = new Date()): string {
  const lines = [...HEAD, ...eventLines(e, now), "END:VCALENDAR"];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/**
 * A subscribed calendar (requirements §13, decided 9 Dec): every match in it, under one name.
 * Calendar apps re-read it on their own schedule; the refresh hints ask for hourly.
 */
export function icsFeed(name: string, events: CalendarEvent[], now = new Date()): string {
  const lines = [
    ...HEAD,
    `X-WR-CALNAME:${text(name)}`,
    `X-WR-TIMEZONE:${timeZone()}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...events.flatMap((e) => eventLines(e, now)),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Subscribe links for a feed at `https://…/api/calendar/<key>`. */
export function subscribeLinks(feedUrl: string) {
  const webcal = feedUrl.replace(/^https?:/, "webcal:");
  return {
    feed: feedUrl,
    apple: webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
  };
}

/** What the calendar entry says: the match page, since a time can still move. */
export function matchDetails(matchUrl: string): string {
  return `Times can change, so check the match page before you go:\n${matchUrl}`;
}
