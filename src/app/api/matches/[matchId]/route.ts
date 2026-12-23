import { z } from "zod";
import { db } from "@/lib/db";
import { canReadMatch, visibilitySelect } from "@/lib/visibility";
import { api, ApiError, body } from "@/lib/backend/http";
import { verifySchedule } from "@/lib/backend/decisions";
import { lockTournament } from "@/lib/backend/fixtures";
type Context = { params: Promise<{ matchId: string }> };
export const GET = (request: Request, ctx: Context) =>
  api(request, "viewer", async (viewer) => {
    const found = await db.match.findUnique({
      where: { id: (await ctx.params).matchId },
      include: { game: { select: { tournament: { select: visibilitySelect } } } },
    });
    if (!found || !canReadMatch(viewer, found)) throw new ApiError(404, "Match not found.");
    const { game: _, ...match } = found;
    return Response.json(match);
  });
export const PATCH = (req: Request, ctx: Context) =>
  api(req, "admin", async () => {
    const { scorerId } = z
      .object({ scorerId: z.string().min(1).nullable() })
      .parse(await body(req));
    const id = (await ctx.params).matchId;
    return Response.json(
      await db.$transaction(async (tx) => {
        const ref = await tx.match.findUnique({
          where: { id },
          select: { game: { select: { tournamentId: true } } },
        });
        if (!ref) throw new ApiError(404, "Match not found.");
        await lockTournament(tx, ref.game.tournamentId);
        const m = await tx.match.findUniqueOrThrow({
          where: { id },
          include: {
            entryA: { include: { members: true } },
            entryB: { include: { members: true } },
          },
        });
        if (!["WAITING", "UPCOMING"].includes(m.status))
          throw new ApiError(409, "Match already started.");
        if (scorerId) {
          if (
            [...(m.entryA?.members ?? []), ...(m.entryB?.members ?? [])].some(
              (p) => p.personId === scorerId,
            )
          )
            throw new ApiError(409, "Players cannot score their own match.");
          if (!(await tx.person.findUnique({ where: { id: scorerId } })))
            throw new ApiError(404, "Scorer not found.");
        }
        const saved = await tx.match.update({ where: { id }, data: { scorerId } });
        await verifySchedule(tx, id, ref.game.tournamentId);
        return saved;
      }),
    );
  });
