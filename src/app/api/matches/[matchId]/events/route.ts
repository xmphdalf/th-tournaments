import { db } from "@/lib/db";
import { api, ApiError, body } from "@/lib/backend/http";
import { appendEvent } from "@/lib/backend/live";
type Context = { params: Promise<{ matchId: string }> };
export const POST = (req: Request, ctx: Context) =>
  api(req, "person", async (actor) =>
    Response.json(await appendEvent((await ctx.params).matchId, actor.personId!, await body(req))),
  );
export const GET = (request: Request, ctx: Context) =>
  api(request, "viewer", async () => {
    const match = await db.match.findUnique({
      where: { id: (await ctx.params).matchId },
      select: {
        status: true,
        score: true,
        noShowAt: true,
        winnerEntryId: true,
        events: { orderBy: { seq: "desc" }, take: 1, select: { seq: true } },
      },
    });
    if (!match) throw new ApiError(404, "Match not found.");
    const { events, ...summary } = match;
    return Response.json(
      { ...summary, seq: events[0]?.seq ?? 0 },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
