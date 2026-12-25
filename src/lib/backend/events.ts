/**
 * One scorer action over the API, through the same reducer as the scorer pads
 * (src/lib/match-events.ts). API clients send `{ requestId, expectedSeq, event }`: a retried tap
 * with the same requestId is answered without saving it twice, and a stale expectedSeq gets 409.
 * The scorer pads send the bare event.
 */
import { db } from "@/lib/db";
import { ApiError } from "./http";
import { appendMatchEvent, EventCommand, EventInput } from "@/lib/match-events";
import { canScoreMatch, holdsMatch, type Viewer } from "@/lib/permissions";
import { canReadMatch, visibilitySelect } from "@/lib/visibility";
import { ScoringError } from "@/lib/scoring/reduce";

function parse(raw: unknown) {
  if (raw && typeof raw === "object" && "event" in raw) return EventCommand.parse(raw);
  return { requestId: undefined, expectedSeq: undefined, event: EventInput.parse(raw) };
}

export async function appendEvent(
  matchId: string,
  viewer: Pick<Viewer, "personId" | "isAdmin"> & { isScorer?: boolean },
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
          scorer: { select: { name: true } },
          scheduledAt: true,
          status: true,
          score: true,
          winnerEntryId: true,
          game: { select: { tournament: { select: visibilitySelect } } },
          entryA: { select: { name: true, members: { select: { personId: true } } } },
          entryB: { select: { name: true, members: { select: { personId: true } } } },
          events: { orderBy: { seq: "asc" }, select: { seq: true, byId: true, payload: true } },
        },
      });
      // While it's private, only its own scorer and admins know of it (23 Dec).
      if (!match || !canReadMatch(viewer, match)) throw new ApiError(404, "Match not found.");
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
      // A live match is held by its scorer: another scorer takes it over first (21 Dec).
      const holder = firstName(match.scorer?.name);
      if (match.status === "LIVE" && match.scorerId !== byId) {
        if (event.type === "START")
          throw new ApiError(409, `${holder ?? "Someone"} already started this match.`);
        if (!holdsMatch(viewer, match))
          throw new ApiError(
            409,
            `${holder} is scoring this match now. Take over to keep scoring.`,
          );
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
      // Whoever starts a match scores it, so the lists and Manage show who really does (21 Dec).
      // A live match nobody holds (started before then) goes to the first scorer who taps.
      if (
        match.scorerId !== byId &&
        (event.type === "START" || (match.status === "LIVE" && !match.scorerId && !viewer.isAdmin))
      )
        await tx.match.update({ where: { id: matchId }, data: { scorerId: byId } });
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

const firstName = (name: string | null | undefined) => name?.split(/\s+/)[0] ?? null;

/**
 * Take over a live match from its scorer (21 Dec): any scorer may, except someone playing in
 * it. From then on the old scorer's taps are refused, so two phones never score one match.
 */
export async function takeOverMatch(
  matchId: string,
  viewer: Pick<Viewer, "personId" | "isAdmin"> & { isScorer?: boolean },
) {
  const personId = viewer.personId;
  if (!personId) throw new ApiError(403, "Roster identity required.");
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Match" WHERE id = ${matchId} FOR UPDATE`;
    const match = await tx.match.findUnique({
      where: { id: matchId },
      select: {
        status: true,
        scorerId: true,
        game: { select: { sport: true, tournament: { select: visibilitySelect } } },
        entryA: { select: { name: true, members: { select: { personId: true } } } },
        entryB: { select: { name: true, members: { select: { personId: true } } } },
      },
    });
    if (!match || !canReadMatch(viewer, match)) throw new ApiError(404, "Match not found.");
    const playerIds = [...(match.entryA?.members ?? []), ...(match.entryB?.members ?? [])].map(
      (m) => m.personId,
    );
    if (!canScoreMatch(viewer, { scorerId: match.scorerId, playerIds }))
      throw new ApiError(403, "You can't score this match.");
    if (match.game.tournament.endedAt)
      throw new ApiError(409, "This tournament has ended. Reopen it to change its matches.");
    if (match.status !== "LIVE") throw new ApiError(409, "Only a live match can be taken over.");
    if (match.scorerId !== personId)
      await tx.match.update({ where: { id: matchId }, data: { scorerId: personId } });
    return { scorerId: personId };
  });
}
