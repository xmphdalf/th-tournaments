import { db } from "@/lib/db";
import { api, ApiError } from "@/lib/backend/http";
import { computeStandings } from "@/lib/standings";

/** GET /api/games/:id/standings: the same table the game page shows (requirements §6). */
export const GET = (request: Request, ctx: { params: Promise<{ id: string }> }) =>
  api(request, "viewer", async () => {
    const game = await db.game.findUnique({
      where: { id: (await ctx.params).id },
      select: {
        entries: { select: { id: true, group: true, withdrawnAt: true, replacesId: true } },
        matches: {
          where: { stage: "GROUP" },
          select: {
            stage: true,
            status: true,
            bestOf: true,
            entryAId: true,
            entryBId: true,
            winnerEntryId: true,
            score: true,
            counts: true,
            added: true,
          },
        },
      },
    });
    if (!game) throw new ApiError(404, "Game not found.");
    return Response.json(computeStandings(game.entries, game.matches));
  });
