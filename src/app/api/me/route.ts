import { api } from "@/lib/backend/http";
export const GET = (request: Request) =>
  api(request, "viewer", async (viewer) => Response.json(viewer));
