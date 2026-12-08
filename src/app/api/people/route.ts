import { db } from "@/lib/db";
import { api, body, ApiError } from "@/lib/backend/http";
import { AddScorerInput, addScorer } from "@/lib/people";
const select = { id: true, name: true, isScorer: true };
export const GET = (request: Request) =>
  api(request, "admin", async () =>
    Response.json(await db.person.findMany({ select, orderBy: { name: "asc" } })),
  );
/** Add a scorer, or make an existing person (same work email) a scorer. Same rules as People. */
export const POST = (req: Request) =>
  api(req, "admin", async () => {
    const parsed = AddScorerInput.safeParse(await body(req));
    if (!parsed.success)
      throw new ApiError(400, parsed.error.issues[0]?.message ?? "Invalid input");
    const id = await db.$transaction((tx) => addScorer(tx, parsed.data));
    return Response.json(await db.person.findUniqueOrThrow({ where: { id }, select }));
  });
