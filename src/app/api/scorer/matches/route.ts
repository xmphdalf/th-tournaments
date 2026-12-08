import { db } from "@/lib/db";
import { api } from "@/lib/backend/http";
export const GET = (request: Request) =>
  api(request, "scorer", async (actor) =>
    Response.json(
      await db.match.findMany({
        where: { scorerId: actor.personId! },
        orderBy: { scheduledAt: "asc" },
      }),
    ),
  );
