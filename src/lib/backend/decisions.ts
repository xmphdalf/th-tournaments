import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ApiError } from "./http";
import { lockTournament } from "./fixtures";
import { advance, changeSlot, type Reset } from "./results";
import * as tt from "@/lib/scoring/table-tennis";
import * as pb from "@/lib/scoring/pickleball";
import * as fb from "@/lib/scoring/foosball";
import * as carrom from "@/lib/scoring/carrom";
import { matchWinner } from "@/lib/scoring/types";
const side = z.enum(["A", "B"]);
const points = z.number().int().nonnegative().max(10000);
const decision = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("EDIT"),
    games: z
      .array(z.object({ a: points, b: points }))
      .min(1)
      .max(5),
  }),
  z.object({ type: z.literal("WALKOVER"), missing: side }),
  z.object({
    type: z.literal("RESCHEDULE"),
    scheduledAt: z.iso.datetime({ offset: true }),
    venue: z.string().trim().min(1).max(80).optional(),
  }),
  z.object({
    type: z.literal("REPLACE"),
    side,
    outPersonId: z.string().min(1),
    inPersonId: z.string().min(1),
  }),
]);
const input = z.object({
  expectedSeq: z.number().int().nonnegative(),
  preview: z.boolean().default(true),
  decision,
});
type Result = {
  matchId: string;
  status: string;
  winnerEntryId: string | null;
  entryAId: string | null;
  entryBId: string | null;
  venue: string | null;
  scheduledAt: Date | null;
  scorerId: string | null;
  resets: Reset[];
};
class Preview {
  constructor(readonly result: Result) {}
}
export async function decide(id: string, actor: string, raw: unknown) {
  const { expectedSeq, preview, decision: d } = input.parse(raw);
  try {
    return await db.$transaction(
      async (tx) => {
        const ref = await tx.match.findUnique({
          where: { id },
          select: { game: { select: { tournamentId: true } } },
        });
        if (!ref) throw new ApiError(404, "Match not found.");
        const tournament = await lockTournament(tx, ref.game.tournamentId);
        const m = await tx.match.findUniqueOrThrow({
          where: { id },
          include: { game: true, events: { orderBy: { seq: "desc" } } },
        });
        if ((m.events[0]?.seq ?? 0) !== expectedSeq)
          throw new ApiError(409, "Match changed. Refresh the preview.");
        if (!m.entryAId || !m.entryBId) throw new ApiError(409, "Waiting for both entries.");
        const resets: Reset[] = [];
        let update: Prisma.MatchUncheckedUpdateInput = { noShowAt: null };
        if (d.type === "EDIT") {
          const scores = d.games;
          for (const [i, g] of scores.entries()) {
            const winner =
              m.game.sport === "TABLE_TENNIS"
                ? tt.isGameWon(g)
                : m.game.sport === "CARROM"
                  ? carrom.isGameWon(g)
                  : m.game.sport === "FOOSBALL"
                    ? fb.isGameWon(g, i === m.bestOf - 1)
                    : pb.isGameWon({ ...g, serving: "A", serverNumber: 2 });
            if (!winner || matchWinner(scores.slice(0, i), { bestOf: m.bestOf }))
              throw new ApiError(400, "Invalid finished games.");
          }
          const winner = matchWinner(scores, { bestOf: m.bestOf });
          if (!winner) throw new ApiError(400, "Result requires a match winner.");
          update = {
            ...update,
            score: { games: scores, winner },
            status: "DONE",
            winnerEntryId: winner === "A" ? m.entryAId : m.entryBId,
            finishedAt: new Date(),
          };
        } else if (d.type === "WALKOVER") {
          const report = m.noShowAt ? m.events.find((e) => e.type === "NO_SHOW") : null;
          const absent = (report?.payload as { missing?: string[] } | null)?.missing;
          if (absent && (absent.length !== 1 || !absent.includes(d.missing)))
            throw new ApiError(409, "Walkover must match the no-show report.");
          update = {
            ...update,
            status: "WALKOVER",
            score: Prisma.DbNull,
            winnerEntryId: d.missing === "A" ? m.entryBId : m.entryAId,
            finishedAt: new Date(),
          };
        } else if (d.type === "RESCHEDULE") {
          if (m.status !== "UPCOMING")
            throw new ApiError(409, "Only upcoming matches can be rescheduled.");
          const time = new Date(d.scheduledAt),
            day = time.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
          if (
            day < tournament.startsOn.toISOString().slice(0, 10) ||
            day > tournament.endsOn.toISOString().slice(0, 10)
          )
            throw new ApiError(400, "Date is outside the tournament.");
          update = { ...update, scheduledAt: time, venue: d.venue ?? m.venue };
        } else {
          if (m.status !== "UPCOMING")
            throw new ApiError(409, "Only upcoming entries can be replaced.");
          const report = m.noShowAt ? m.events.find((e) => e.type === "NO_SHOW") : null;
          const missing = (report?.payload as { missing?: string[] } | null)?.missing;
          if (missing && (missing.length !== 1 || !missing.includes(d.side)))
            throw new ApiError(409, "Replacement must match the no-show report.");
          const out = d.side === "A" ? m.entryAId : m.entryBId;
          const previous = await tx.entry.findUniqueOrThrow({
            where: { id: out },
            include: { members: true },
          });
          if (
            !previous.members.some((p) => p.personId === d.outPersonId) ||
            m.scorerId === d.inPersonId
          )
            throw new ApiError(400, "Invalid replacement.");
          if (!(await tx.person.findUnique({ where: { id: d.inPersonId } })))
            throw new ApiError(404, "Replacement person not found.");
          const already = await tx.entry.findFirst({
            where: {
              gameId: m.gameId,
              members: { some: { personId: d.inPersonId } },
              withdrawnAt: null,
            },
          });
          let replacement: string;
          if (already) {
            const feeder = await tx.match.findFirst({
              where: {
                nextMatchId: m.id,
                nextSide: d.side,
                winnerEntryId: out,
                OR: [{ entryAId: already.id }, { entryBId: already.id }],
              },
            });
            if (!feeder || already.id === out || previous.members.length !== 1)
              throw new ApiError(409, "Replacement already plays in this event.");
            replacement = already.id;
          } else {
            const entry = await tx.entry.create({
              data: {
                gameId: m.gameId,
                group: previous.group,
                replacesId: out,
                members: {
                  create: previous.members.map((p) => ({
                    personId: p.personId === d.outPersonId ? d.inPersonId : p.personId,
                  })),
                },
              },
            });
            replacement = entry.id;
          }
          await tx.entry.update({ where: { id: out }, data: { withdrawnAt: new Date() } });
          const remaining = await tx.match.findMany({
            where: {
              gameId: m.gameId,
              status: { in: ["UPCOMING", "WAITING", "LIVE"] },
              OR: [{ entryAId: out }, { entryBId: out }],
            },
          });
          for (const row of remaining) {
            if (row.status === "LIVE" || row.scorerId === d.inPersonId)
              throw new ApiError(
                409,
                "Resolve an active match or scorer conflict before replacing.",
              );
            await changeSlot(
              tx,
              row.id,
              row.entryAId === out ? "A" : "B",
              replacement,
              actor,
              resets,
            );
          }
        }
        const saved = await tx.match.update({ where: { id }, data: update });
        if (d.type === "RESCHEDULE" || d.type === "REPLACE") {
          const affected = d.type === "REPLACE" ? resets.map((r) => r.id) : [id];
          for (const matchId of affected) await verifySchedule(tx, matchId, tournament.id);
        }
        const latest = await tx.matchEvent.aggregate({
          where: { matchId: id },
          _max: { seq: true },
        });
        await tx.matchEvent.create({
          data: {
            matchId: id,
            type: d.type,
            byId: actor,
            seq: (latest._max.seq ?? 0) + 1,
            payload: d,
          },
        });
        if (d.type === "EDIT" || d.type === "WALKOVER") await advance(tx, saved, actor, resets);
        const result = {
          matchId: id,
          status: saved.status,
          winnerEntryId: saved.winnerEntryId,
          entryAId: saved.entryAId,
          entryBId: saved.entryBId,
          venue: saved.venue,
          scheduledAt: saved.scheduledAt,
          scorerId: saved.scorerId,
          resets,
        };
        if (preview) throw new Preview(result);
        return result;
      },
      { timeout: 60000 },
    );
  } catch (error) {
    if (error instanceof Preview) return error.result;
    throw error;
  }
}

export async function verifySchedule(
  tx: Prisma.TransactionClient,
  id: string,
  tournamentId: string,
) {
  const rows = await tx.match.findMany({
    where: { game: { tournamentId }, scheduledAt: { not: null } },
    include: {
      game: true,
      entryA: { include: { members: true } },
      entryB: { include: { members: true } },
    },
  });
  const current = rows.find((m) => m.id === id);
  if (!current) return;
  const people = (m: typeof current) =>
    [...(m.entryA?.members ?? []), ...(m.entryB?.members ?? [])]
      .map((p) => p.personId)
      .concat(m.scorerId ? [m.scorerId] : []);
  const start = (m: typeof current) => m.scheduledAt!.getTime();
  const end = (m: typeof current) =>
    start(m) + ((m.game.rules as { slotMinutes?: number } | null)?.slotMinutes ?? 30) * 60000;
  const participants = people(current);
  for (const m of rows)
    if (
      m.id !== id &&
      start(m) < end(current) &&
      end(m) > start(current) &&
      ((current.venue && current.venue === m.venue) ||
        people(m).some((p) => participants.includes(p)))
    )
      throw new ApiError(409, "A player, scorer or venue is already booked at this time.");
}

export async function withdraw(gameId: string, actor: string, raw: unknown) {
  const { entryId, preview } = z
    .object({ entryId: z.string().min(1), preview: z.boolean().default(true) })
    .parse(raw);
  return db.$transaction(async (tx) => {
    const game = await tx.game.findUnique({ where: { id: gameId } });
    if (!game) throw new ApiError(404, "Game not found.");
    await lockTournament(tx, game.tournamentId);
    const entry = await tx.entry.findFirst({ where: { id: entryId, gameId } });
    if (!entry) throw new ApiError(404, "Entry not found.");
    const matches = await tx.match.findMany({
      where: { gameId, stage: "GROUP", OR: [{ entryAId: entryId }, { entryBId: entryId }] },
    });
    if (!matches.length || entry.withdrawnAt)
      throw new ApiError(409, "Entry unavailable for group withdrawal.");
    if (
      await tx.match.count({
        where: { gameId, stage: "KNOCKOUT", OR: [{ entryAId: entryId }, { entryBId: entryId }] },
      })
    )
      throw new ApiError(409, "This entry has reached the knockout stage.");
    const remaining = matches.filter((m) => m.status !== "DONE" && m.status !== "WALKOVER");
    const keepPlayed = matches.filter((m) => m.status === "DONE").length * 2 >= matches.length;
    const result = { entryId, keepPlayed, remaining: remaining.map((m) => m.id) };
    if (preview) return result;
    const now = new Date();
    await tx.entry.update({ where: { id: entryId }, data: { withdrawnAt: now } });
    for (const m of remaining) {
      const winner = m.entryAId === entryId ? m.entryBId : m.entryAId;
      const last = await tx.matchEvent.aggregate({ where: { matchId: m.id }, _max: { seq: true } });
      await tx.matchEvent.create({
        data: {
          matchId: m.id,
          byId: actor,
          seq: (last._max.seq ?? 0) + 1,
          type: "WALKOVER",
          payload: { withdrawnEntryId: entryId, excludedFromStandings: !keepPlayed },
        },
      });
      await tx.match.update({
        where: { id: m.id },
        data: {
          status: "WALKOVER",
          winnerEntryId: winner,
          score: Prisma.DbNull,
          noShowAt: null,
          finishedAt: now,
        },
      });
    }
    await advance(tx, matches[0]!, actor, []);
    return result;
  });
}
