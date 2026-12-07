import { api, body } from "@/lib/backend/http";
import { decide } from "@/lib/backend/decisions";
export const POST = (req: Request, ctx: { params: Promise<{ matchId: string }> }) =>
  api(async (actor) =>
    Response.json(await decide((await ctx.params).matchId, actor, await body(req))),
  );
