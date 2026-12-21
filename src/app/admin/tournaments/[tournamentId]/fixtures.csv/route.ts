import { fixturesCsv, fixturesFileName } from "@/lib/fixtures-csv";
import { getViewer } from "@/lib/permissions";
import { getTournamentFixtures } from "@/lib/queries/site";

type Context = { params: Promise<{ tournamentId: string }> };

/** GET /admin/tournaments/:id/fixtures.csv: the fixtures as a CSV for an admin (21 Dec). */
export async function GET(_request: Request, ctx: Context) {
  const viewer = await getViewer();
  if (!viewer) return new Response("Sign in first.", { status: 401 });
  if (!viewer.isAdmin) return new Response("Only admins can do that.", { status: 403 });
  const { tournamentId } = await ctx.params;
  const data = await getTournamentFixtures({ id: tournamentId });
  if (!data) return new Response("This tournament isn't there any more.", { status: 404 });
  return new Response(fixturesCsv(data), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${fixturesFileName(data.name)}"`,
      "cache-control": "private, no-store",
    },
  });
}
