import { api, ApiError } from "@/lib/backend/http";
import { db } from "@/lib/db";
import { canSeeTournament, visibilitySelect } from "@/lib/visibility";
export const GET = (request: Request, ctx: { params: Promise<{ id: string }> }) =>
  api(request, "viewer", async (viewer) => {
    const game = await db.game.findUnique({
      where: { id: (await ctx.params).id },
      include: {
        tournament: { select: visibilitySelect },
        entries: {
          include: {
            members: { select: { person: { select: { id: true, name: true } } } },
          },
        },
        matches: { orderBy: [{ round: "asc" }, { slot: "asc" }] },
      },
    });
    if (!game || !canSeeTournament(viewer, game.tournament))
      throw new ApiError(404, "Game not found.");
    const { tournament: _, ...rest } = game;
    return Response.json(rest);
  });
