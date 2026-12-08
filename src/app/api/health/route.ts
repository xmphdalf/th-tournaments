import { db } from "@/lib/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    // Fails until migrations have run, so a deploy without its tables never goes live.
    await db.$queryRaw`SELECT 1 FROM "Tournament" LIMIT 1`;
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
