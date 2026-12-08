import { api, body } from "@/lib/backend/http";
import { withdraw } from "@/lib/backend/decisions";
export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  api(req, "admin", async (actor) =>
    Response.json(await withdraw((await ctx.params).id, actor.personId!, await body(req))),
  );
