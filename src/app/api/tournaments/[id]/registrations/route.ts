import { db } from "@/lib/db";
import { api, body } from "@/lib/backend/http";
import { importRegistrations, loadTournament } from "@/lib/backend/tournaments";

type Context = { params: Promise<{ id: string }> };
export const GET = (request: Request, ctx: Context) =>
  api(request, "admin", async () => {
    const { id } = await ctx.params;
    await loadTournament(id);
    return Response.json(
      await db.registration.findMany({
        where: { tournamentId: id },
        select: {
          person: { select: { id: true, name: true } },
          games: { select: { gameId: true } },
        },
      }),
    );
  });
export const POST = (request: Request, ctx: Context) =>
  api(request, "admin", async (actor) =>
    Response.json(
      await importRegistrations((await ctx.params).id, actor.personId!, await body(request)),
    ),
  );
