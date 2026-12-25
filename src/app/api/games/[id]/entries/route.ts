import { z } from "zod";
import { db } from "@/lib/db";
import { api, body, ApiError } from "@/lib/backend/http";
import { lockTournament } from "@/lib/backend/fixtures";
import { teamsProblem } from "@/lib/cricket/teams";
export const PUT = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  api(req, "admin", async () => {
    const id = (await ctx.params).id;
    // Players or pairs as `groups`; cricket teams as `teams` with their names (25 Dec).
    const input = z
      .object({
        groups: z
          .array(z.array(z.string().min(1)).min(1).max(2))
          .max(200)
          .optional(),
        teams: z
          .array(
            z.object({ name: z.string().max(60), members: z.array(z.string().min(1)).max(40) }),
          )
          .max(64)
          .optional(),
      })
      .parse(await body(req));
    return Response.json(
      await db.$transaction(async (tx) => {
        const game = await tx.game.findUnique({ where: { id } });
        if (!game) throw new ApiError(404, "Game not found.");
        await lockTournament(tx, game.tournamentId);
        if (game.status === "COMING_SOON" || (await tx.match.count({ where: { gameId: id } })))
          throw new ApiError(409, "Game setup is closed.");
        const team = game.entryType === "TEAM";
        if (team ? !input.teams : !input.groups)
          throw new ApiError(400, team ? "Send the teams." : "Send the groups.");
        if (team) {
          const problem = teamsProblem(input.teams!);
          if (problem) throw new ApiError(400, problem);
        }
        const groups = team ? input.teams!.map((t) => t.members) : input.groups!;
        const people = groups.flat();
        if (
          new Set(people).size !== people.length ||
          (!team && groups.some((g) => g.length !== (game.entryType === "DOUBLES" ? 2 : 1)))
        )
          throw new ApiError(400, "Invalid entry size or duplicate player.");
        if (
          (await tx.registrationGame.count({
            where: { gameId: id, registration: { personId: { in: people } } },
          })) !== people.length
        )
          throw new ApiError(400, "Choose players registered for this game.");
        await tx.entry.deleteMany({ where: { gameId: id } });
        for (const [i, group] of groups.entries())
          await tx.entry.create({
            data: {
              gameId: id,
              name: team ? input.teams![i]!.name.trim() : null,
              members: { create: group.map((personId) => ({ personId })) },
            },
          });
        return { count: groups.length };
      }),
    );
  });
