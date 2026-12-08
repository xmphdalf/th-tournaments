import { api } from "@/lib/backend/http";
import { getStandings } from "@/lib/backend/results";
export const GET = (request: Request, ctx: { params: Promise<{ id: string }> }) =>
  api(request, "viewer", async () => Response.json(await getStandings((await ctx.params).id)));
