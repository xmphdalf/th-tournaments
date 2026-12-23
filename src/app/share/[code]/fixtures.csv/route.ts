import { fixturesCsv, fixturesFileName, pickFixtures } from "@/lib/fixtures-csv";
import { getTournamentFixtures } from "@/lib/queries/site";
import { isShareCode } from "@/lib/share-link";

type Context = { params: Promise<{ code: string }> };

/**
 * GET /share/:code/fixtures.csv: the fixtures as a CSV, for anyone with the view-only link
 * (21 Dec). The code is the only key; "New link" or "Turn off" makes this stop working.
 * `?game=table-tennis-doubles` gives one game and `?game=today` today's matches (23 Dec).
 */
export async function GET(request: Request, ctx: Context) {
  const { code } = await ctx.params;
  const data = isShareCode(code) ? await getTournamentFixtures({ shareCode: code }) : null;
  if (!data) return new Response("This link doesn't work any more.", { status: 404 });
  const part = new URL(request.url).searchParams.get("game");
  const picked = part ? pickFixtures(data, part) : data;
  if (!picked) return new Response("There's no such game in this tournament.", { status: 404 });
  return new Response(fixturesCsv(picked), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${fixturesFileName(data.name, part ?? undefined)}"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
