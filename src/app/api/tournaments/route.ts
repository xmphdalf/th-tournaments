import { db } from "@/lib/db";
import { canSeeTournament, forViewer } from "@/lib/visibility";
import { api, body } from "@/lib/backend/http";
import { createTournament } from "@/lib/backend/tournaments";

export const GET = (request: Request) =>
  api(request, "viewer", async (viewer) => {
    const all = await db.tournament.findMany({ orderBy: { startsOn: "desc" } });
    return Response.json(
      all.filter((t) => canSeeTournament(viewer, t)).map((t) => forViewer(viewer, t)),
    );
  });
export const POST = (request: Request) =>
  api(request, "admin", async () =>
    Response.json(await createTournament(await body(request)), { status: 201 }),
  );
