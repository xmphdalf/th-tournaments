import { z } from "zod";
import { db } from "@/lib/db";
import { canSeeTournament, forViewer } from "@/lib/visibility";
import { api, body, ApiError } from "@/lib/backend/http";
import { loadTournament } from "@/lib/backend/tournaments";
import { lockTournament } from "@/lib/backend/fixtures";
type Context = { params: Promise<{ id: string }> };
export const GET = (request: Request, ctx: Context) =>
  api(request, "viewer", async (viewer) => {
    const t = await loadTournament((await ctx.params).id);
    if (!canSeeTournament(viewer, t)) throw new ApiError(404, "Tournament not found.");
    return Response.json(forViewer(viewer, t));
  });
export const PATCH = (request: Request, ctx: Context) =>
  api(request, "admin", async () => {
    const id = (await ctx.params).id;
    const changes = z
      .object({
        name: z.string().trim().min(1).max(200).optional(),
        startsOn: z.iso.date().optional(),
        endsOn: z.iso.date().optional(),
      })
      .strict()
      .parse(await body(request));
    return Response.json(
      await db.$transaction(async (tx) => {
        await tx.$executeRaw`LOCK TABLE "Tournament" IN SHARE ROW EXCLUSIVE MODE`;
        await loadTournament(id, tx);
        const old = await lockTournament(tx, id);
        const startsOn = changes.startsOn ? new Date(changes.startsOn) : old.startsOn,
          endsOn = changes.endsOn ? new Date(changes.endsOn) : old.endsOn;
        if (endsOn < startsOn) throw new ApiError(400, "End date precedes start date.");
        if (
          await tx.tournament.count({
            where: { id: { not: id }, startsOn: { lte: endsOn }, endsOn: { gte: startsOn } },
          })
        )
          throw new ApiError(409, "Tournament dates overlap.");
        const from = new Date(startsOn.getTime() - 19800000),
          until = new Date(endsOn.getTime() + 86400000 - 19800000);
        if (
          await tx.match.count({
            where: {
              game: { tournamentId: id },
              OR: [{ scheduledAt: { lt: from } }, { scheduledAt: { gte: until } }],
            },
          })
        )
          throw new ApiError(409, "Existing matches fall outside these dates.");
        return tx.tournament.update({
          where: { id },
          data: { name: changes.name, startsOn, endsOn },
        });
      }),
    );
  });
