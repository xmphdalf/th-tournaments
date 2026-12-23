import { db } from "@/lib/db";
import { api, ApiError, body } from "@/lib/backend/http";
import { appendEvent } from "@/lib/backend/events";
import { canReadMatch, visibilitySelect } from "@/lib/visibility";

type Context = { params: Promise<{ matchId: string }> };

/**
 * POST /api/matches/:matchId/events: append one scorer action (requirements §8).
 * Any scorer or admin, never someone playing in it. START makes the caller the match's scorer;
 * while it's live, other scorers get 409 until they take it over (21 Dec).
 * Returns the rebuilt projection and the new seq.
 */
export const POST = (request: Request, ctx: Context) =>
  api(request, "person", async (viewer) =>
    Response.json(await appendEvent((await ctx.params).matchId, viewer, await body(request))),
  );

/** GET /api/matches/:matchId/events: the current score, for polling. */
export const GET = (request: Request, ctx: Context) =>
  api(request, "viewer", async (viewer) => {
    const match = await db.match.findUnique({
      where: { id: (await ctx.params).matchId },
      select: {
        scorerId: true,
        game: { select: { tournament: { select: visibilitySelect } } },
        status: true,
        score: true,
        noShowAt: true,
        winnerEntryId: true,
        events: { orderBy: { seq: "desc" }, take: 1, select: { seq: true } },
      },
    });
    if (!match || !canReadMatch(viewer, match)) throw new ApiError(404, "Match not found.");
    const { events, scorerId: _s, game: _g, ...summary } = match;
    return Response.json({ ...summary, seq: events[0]?.seq ?? 0 });
  });
