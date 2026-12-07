import { db } from "@/lib/db";
import { api, body } from "@/lib/backend/http";
import { createTournament } from "@/lib/backend/tournaments";

export const GET = () =>
  api(async () => Response.json(await db.tournament.findMany({ orderBy: { startsOn: "desc" } })));
export const POST = (request: Request) =>
  api(async () => Response.json(await createTournament(await body(request)), { status: 201 }));
