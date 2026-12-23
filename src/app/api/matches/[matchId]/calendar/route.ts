import { api, ApiError } from "@/lib/backend/http";
import { icsFile, matchDetails } from "@/lib/calendar";
import { getMatchPage } from "@/lib/queries/site";

type Context = { params: Promise<{ matchId: string }> };

/**
 * GET /api/matches/:matchId/calendar: the upcoming match as an .ics file, for Apple Calendar
 * and Outlook (requirements §13, "Add to calendar"). Any signed-in person, like the match page.
 */
export const GET = (request: Request, ctx: Context) =>
  api(request, "viewer", async (viewer) => {
    const { matchId } = await ctx.params;
    const page = await getMatchPage(matchId, viewer);
    if (!page) throw new ApiError(404, "Match not found.");
    // A page left open after the match moved on: show the match, not an error.
    if (!page.calendar)
      return new Response(null, {
        status: 303,
        headers: { location: new URL(`/matches/${matchId}`, request.url).toString() },
      });
    const origin = new URL(process.env.BETTER_AUTH_URL ?? request.url).origin;
    const ics = icsFile({
      ...page.calendar,
      details: matchDetails(`${origin}/matches/${matchId}`),
    });
    return new Response(ics, {
      headers: {
        "content-type": "text/calendar; charset=utf-8",
        // Inline lets iOS Safari offer "Add to Calendar" straight away; elsewhere it's a file.
        "content-disposition": `${new URL(request.url).searchParams.has("inline") ? "inline" : "attachment"}; filename="match-${matchId}.ics"`,
        "cache-control": "no-store",
      },
    });
  });
