import { db } from "@/lib/db";
import { api } from "@/lib/backend/http";
export const GET = () =>
  api(async (actor) =>
    Response.json(
      await db.match.findMany({ where: { scorerId: actor }, orderBy: { scheduledAt: "asc" } }),
    ),
  );
