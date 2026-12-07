import { api } from "@/lib/backend/http";
import { getStandings } from "@/lib/backend/results";
export const GET = (_: Request, ctx: { params: Promise<{ id: string }> }) =>
  api(async () => Response.json(await getStandings((await ctx.params).id)));
