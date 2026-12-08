import { api, body } from "@/lib/backend/http";
import { generateFixtures } from "@/lib/backend/fixtures";
export const POST = (request: Request, ctx: { params: Promise<{ id: string }> }) =>
  api(request, "admin", async () =>
    Response.json(await generateFixtures((await ctx.params).id, await body(request))),
  );
