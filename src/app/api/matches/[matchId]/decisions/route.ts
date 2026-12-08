import { api, body } from "@/lib/backend/http";
import { decide } from "@/lib/backend/decisions";
export const POST = (req: Request, ctx: { params: Promise<{ matchId: string }> }) =>
  api(req, "admin", async (actor) =>
    Response.json(await decide((await ctx.params).matchId, actor.personId!, await body(req))),
  );
