import { fixturesCsv, fixturesFileName } from "@/lib/fixtures-csv";
import { getTournamentFixtures } from "@/lib/queries/site";
import { isShareCode } from "@/lib/share-link";

type Context = { params: Promise<{ code: string }> };

/**
 * GET /share/:code/fixtures.csv: the fixtures as a CSV, for anyone with the view-only link
 * (21 Dec). The code is the only key; "New link" or "Turn off" makes this stop working.
 */
export async function GET(_request: Request, ctx: Context) {
  const { code } = await ctx.params;
  const data = isShareCode(code) ? await getTournamentFixtures({ shareCode: code }) : null;
  if (!data) return new Response("This link doesn't work any more.", { status: 404 });
  return new Response(fixturesCsv(data), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${fixturesFileName(data.name)}"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
