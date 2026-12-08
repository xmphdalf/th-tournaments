/**
 * One scorer action over the API, through the same reducer as the scorer pads
 * (src/lib/match-events.ts). API clients send `{ requestId, expectedSeq, event }`: a retried tap
 * with the same requestId is answered without saving it twice, and a stale expectedSeq gets 409.
 * The scorer pads send the bare event.
 */
import { db } from "@/lib/db";
import { ApiError } from "./http";
import { appendMatchEvent, EventCommand, EventInput } from "@/lib/match-events";
import { canScoreMatch, type Viewer } from "@/lib/permissions";
import { ScoringError } from "@/lib/scoring/reduce";

function parse(raw: unknown) {
  if (raw && typeof raw === "object" && "event" in raw) return EventCommand.parse(raw);
  return { requestId: undefined, expectedSeq: undefined, event: EventInput.parse(raw) };
}

export async function appendEvent(
  matchId: string,
  viewer: Pick<Viewer, "personId" | "isAdmin">,
  raw: unknown,
) {
  const { requestId, expectedSeq, event } = parse(raw);
  const byId = viewer.personId;
  if (!byId) throw new ApiError(403, "Roster identity required.");
  try {
    return await db.$transaction(async (tx) => {
      // Lock first, so the retry and expectedSeq checks see the latest events.
      await tx.$queryRaw`SELECT id FROM "Match" WHERE id = ${matchId} FOR UPDATE`;
      const match = await tx.match.findUnique({
        where: { id: matchId },
        select: {
          scorerId: true,
          scheduledAt: true,
          status: true,
          score: true,
          winnerEntryId: true,
          entryA: { select: { members: { select: { personId: true } } } },
          entryB: { select: { members: { select: { personId: true } } } },
          events: { orderBy: { seq: "asc" }, select: { seq: true, byId: true, payload: true } },
        },
      });
      if (!match) throw new ApiError(404, "Match not found.");
      const playerIds = [...(match.entryA?.members ?? []), ...(match.entryB?.members ?? [])].map(
        (m) => m.personId,
      );
      if (!canScoreMatch(viewer, { scorerId: match.scorerId, playerIds }))
        throw new ApiError(403, "You can't score this match.");

      const seq = match.events.at(-1)?.seq ?? 0;
      if (requestId) {
        const retry = match.events.find(
          (e) => (e.payload as { requestId?: string } | null)?.requestId === requestId,
        );
        if (retry) {
          if (retry.byId !== byId) throw new ApiError(409, "Request ID already used.");
          return {
            seq,
            status: match.status,
            score: match.score,
            winnerEntryId: match.winnerEntryId,
          };
        }
      }
      // "The scorer waits 10 minutes after the start time" before reporting (requirements §9).
      if (
        event.type === "NO_SHOW" &&
        (!match.scheduledAt || Date.now() < match.scheduledAt.getTime() + 10 * 60_000)
      )
        throw new ApiError(409, "Wait 10 minutes after the start time before reporting.");
      if (expectedSeq !== undefined && expectedSeq !== seq)
        throw new ApiError(409, "The match changed. Reload before retrying.");

      const projection = await appendMatchEvent(tx, matchId, byId, event, { requestId });
      return { ...projection, seq: seq + 1 };
    });
  } catch (error) {
    if (error instanceof ScoringError) throw new ApiError(409, error.message);
    // Two taps racing for the same seq: the unique (matchId, seq) rejects the second one.
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002")
      throw new ApiError(409, "The score changed at the same time. Try again.");
    throw error;
  }
}
