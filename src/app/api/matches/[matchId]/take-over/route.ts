import { api } from "@/lib/backend/http";
import { takeOverMatch } from "@/lib/backend/events";

type Context = { params: Promise<{ matchId: string }> };

/**
 * POST /api/matches/:matchId/take-over: a scorer takes over a live match from its scorer
 * (21 Dec). Any scorer or admin, never someone playing in it. The old scorer's taps are then
 * refused with 409, so two phones never score one match.
 */
export const POST = (request: Request, ctx: Context) =>
  api(request, "scorer", async (viewer) =>
    Response.json(await takeOverMatch((await ctx.params).matchId, viewer)),
  );
