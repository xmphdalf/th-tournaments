import { z } from "zod";
import { getViewer, type Viewer } from "@/lib/permissions";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Access = "viewer" | "admin" | "scorer" | "person";
export async function api(
  request: Request,
  access: Access,
  action: (viewer: Viewer) => Promise<Response>,
) {
  try {
    const viewer = await getViewer(request.headers);
    if (!viewer) throw new ApiError(401, "Sign in to continue.");
    if (access !== "viewer" && !viewer.personId)
      throw new ApiError(403, "Roster identity required.");
    if (access === "admin" && !viewer.isAdmin) throw new ApiError(403, "Admin access required.");
    if (access === "scorer" && !viewer.isAdmin && !viewer.isScorer)
      throw new ApiError(403, "Scorer access required.");
    if (!["GET", "HEAD"].includes(request.method)) {
      const origin = request.headers.get("origin");
      if (origin && origin !== new URL(process.env.BETTER_AUTH_URL ?? request.url).origin)
        throw new ApiError(403, "Untrusted origin.");
    }
    const response = await action(viewer);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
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
