import { api, ApiError } from "@/lib/backend/http";
import { db } from "@/lib/db";
export const GET = (request: Request, ctx: { params: Promise<{ id: string }> }) =>
  api(request, "viewer", async () => {
    const game = await db.game.findUnique({
      where: { id: (await ctx.params).id },
      include: {
        entries: {
          include: { members: { select: { person: { select: { id: true, name: true } } } } },
        },
        matches: { orderBy: [{ round: "asc" }, { slot: "asc" }] },
      },
    });
    if (!game) throw new ApiError(404, "Game not found.");
    return Response.json(game);
  });
