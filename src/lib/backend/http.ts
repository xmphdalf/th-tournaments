import { z } from "zod";
import { db } from "@/lib/db";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// Temporary local-only API access until the session-backed actor is wired in.
export async function api(action: (actorId: string) => Promise<Response>) {
  try {
    const email = process.env.LOCAL_API_ACTOR_EMAIL?.trim().toLowerCase();
    if (process.env.NODE_ENV === "production" || !email) {
      throw new ApiError(403, "Local API access is disabled.");
    }
    const actor = await db.person.findUnique({ where: { email }, select: { id: true } });
    if (!actor) throw new ApiError(403, "Local API actor does not exist.");
    return await action(actor.id);
  } catch (error) {
    if (error instanceof ApiError)
      return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError)
      return Response.json({ error: "Invalid input", issues: error.issues }, { status: 400 });
    throw error;
  }
}

export async function body(request: Request) {
  try {
    if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json")
      throw new ApiError(415, "Use application/json.");
    return await request.json();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "Expected JSON.");
  }
}
