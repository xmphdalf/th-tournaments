import { headers } from "next/headers";
import { googleCalendarUrl, matchDetails, type CalendarEvent } from "./calendar";

export type CalendarLinks = { google: string; ics: string };

/** The two ways to add a match: Google Calendar, or the .ics file (served by the API). */
export async function calendarLinks(
  matchId: string,
  event: Omit<CalendarEvent, "details">,
): Promise<CalendarLinks> {
  const h = await headers();
  const origin = new URL(
    process.env.BETTER_AUTH_URL ??
      `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`,
  ).origin;
  return {
    google: googleCalendarUrl({
      ...event,
      details: matchDetails(`${origin}/matches/${matchId}`),
    }),
    ics: `/api/matches/${matchId}/calendar`,
  };
}
