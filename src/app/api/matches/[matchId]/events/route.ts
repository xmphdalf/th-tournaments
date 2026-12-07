import { NextResponse } from "next/server";

/**
 * POST /api/matches/:matchId/events: append one scoring event (requirements §8).
 *
 * To build:
 * 1. getViewer() and load the match with its players. If !canScoreMatch, return 403.
 * 2. Validate the body with EventInput (src/lib/match-events.ts).
 * 3. In one transaction: next seq = max(seq) + 1, insert the MatchEvent, and re-derive
 *    Match.summary with src/lib/scoring. Never update or delete earlier events.
 * 4. Return the new summary. The site picks it up by polling or SSE within about 5 s.
 */
export async function POST() {
  return NextResponse.json({ error: "Not implemented yet" }, { status: 501 });
}
