import { icsFeed } from "@/lib/calendar";
import { feedFor } from "@/lib/calendar-feed";

type Context = { params: Promise<{ key: string }> };

/**
 * GET /api/calendar/:key(.ics): a person's matches as a calendar to subscribe to (requirements
 * §13, decided 9 Dec). Calendar apps can't sign in, so the private key in the link is the
 * access; a reset makes a new one. No phone numbers, only names, times and places.
 */
export async function GET(request: Request, ctx: Context) {
  const { key } = await ctx.params;
  const origin = new URL(process.env.BETTER_AUTH_URL ?? request.url).origin;
  const feed = await feedFor(key.replace(/\.ics$/, ""), origin);
  if (!feed) return new Response("This calendar link doesn't work any more.", { status: 404 });
  return new Response(icsFeed(feed.name, feed.events), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="th-tournaments.ics"',
      "cache-control": "private, max-age=300",
    },
  });
}
