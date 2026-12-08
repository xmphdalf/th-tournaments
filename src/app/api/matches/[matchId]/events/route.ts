import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { appendMatchEvent, EventInput } from "@/lib/match-events";
import { canScoreMatch, getViewer } from "@/lib/permissions";
import { ScoringError } from "@/lib/scoring/reduce";

/**
 * POST /api/matches/:matchId/events: append one scoring event (requirements §8).
 * Only the match's assigned scorer, or an admin, and never someone playing in it.
 * Returns the rebuilt projection; the site picks it up within about 5 s.
 */
export async function POST(request: Request, { params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const match = await db.match.findUnique({
    where: { id: matchId },
    select: {
      scorerId: true,
      entryA: { select: { members: { select: { personId: true } } } },
      entryB: { select: { members: { select: { personId: true } } } },
    },
  });
  if (!match) return NextResponse.json({ error: "Match not found." }, { status: 404 });
  const playerIds = [...(match.entryA?.members ?? []), ...(match.entryB?.members ?? [])].map(
    (m) => m.personId,
  );
  if (!viewer.personId || !canScoreMatch(viewer, { scorerId: match.scorerId, playerIds })) {
    return NextResponse.json({ error: "You can't score this match." }, { status: 403 });
  }

  const body = EventInput.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid event." }, { status: 400 });

  const byId = viewer.personId;
  try {
    const result = await db.$transaction((tx) => appendMatchEvent(tx, matchId, byId, body.data));
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ScoringError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (isUniqueViolation(error)) {
      return NextResponse.json(
        { error: "The score changed at the same time. Try again." },
        { status: 409 },
      );
    }
    throw error;
  }
}

/** Two taps racing for the same seq: the unique (matchId, seq) rejects the second one. */
function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}
