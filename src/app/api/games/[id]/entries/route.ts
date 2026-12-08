import { z } from "zod";
import { db } from "@/lib/db";
import { api, body, ApiError } from "@/lib/backend/http";
import { lockTournament } from "@/lib/backend/fixtures";
export const PUT = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  api(req, "admin", async () => {
    const id = (await ctx.params).id;
    const { groups } = z
      .object({ groups: z.array(z.array(z.string().min(1)).min(1).max(2)).max(200) })
      .parse(await body(req));
    return Response.json(
      await db.$transaction(async (tx) => {
        const game = await tx.game.findUnique({ where: { id } });
        if (!game) throw new ApiError(404, "Game not found.");
        await lockTournament(tx, game.tournamentId);
        if (game.sport === "CRICKET" || (await tx.match.count({ where: { gameId: id } })))
          throw new ApiError(409, "Game setup is closed.");
        const people = groups.flat();
        if (
          new Set(people).size !== people.length ||
          groups.some((g) => g.length !== (game.entryType === "DOUBLES" ? 2 : 1))
        )
          throw new ApiError(400, "Invalid entry size or duplicate player.");
        if (
          (await tx.registrationGame.count({
            where: { gameId: id, registration: { personId: { in: people } } },
          })) !== people.length
        )
          throw new ApiError(400, "Choose players registered for this game.");
        await tx.entry.deleteMany({ where: { gameId: id } });
        for (const group of groups)
          await tx.entry.create({
            data: { gameId: id, members: { create: group.map((personId) => ({ personId })) } },
          });
        return { count: groups.length };
      }),
    );
  });
