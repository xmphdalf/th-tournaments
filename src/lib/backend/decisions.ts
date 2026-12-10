/**
 * Organiser decisions over the API (POST /api/matches/:id/decisions, /api/games/:id/withdrawals).
 * Every change goes through the same event reducer and writers as the admin screens
 * (src/lib/match-events.ts, src/components/admin/writes.ts), so the site, the scorer pads and
 * the API always agree. Decisions default to a preview: the whole change runs in a transaction
 * that is rolled back, so the preview shows exactly what saving would do.
 */
import { pickRoundsOk, matchRulesOf, type RuleSport } from "@/lib/scoring/rules";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ApiError } from "./http";
import { lockTournament } from "./fixtures";
import {
  AdminError,
  computeResets,
  luckyLoser,
  writeNoShowDecision,
} from "@/components/admin/writes";
import { appendMatchEvent, fillGroupSeeds } from "@/lib/match-events";
import { finishedWinner } from "@/lib/scoring/event-rules";
import { ScoringError, type Sport } from "@/lib/scoring/reduce";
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
export const input = z.object({
  expectedSeq: z.number().int().nonnegative(),
  preview: z.boolean().default(true),
  decision,
});

export type Reset = { id: string; label: string | null; wasPlayed: boolean };

class Preview<T> {
  constructor(readonly result: T) {}
}

/** Runs `work` in a transaction; with preview it is rolled back and its result returned. */
async function run<T>(preview: boolean, work: (tx: Prisma.TransactionClient) => Promise<T>) {
  try {
    return await db.$transaction(
      async (tx) => {
        const result = await work(tx);
        if (preview) throw new Preview(result);
        return result;
      },
      { timeout: 60000 },
    );
  } catch (error) {
    if (error instanceof Preview) return error.result as T;
    if (error instanceof AdminError) throw new ApiError(409, error.message);
    if (error instanceof ScoringError) throw new ApiError(409, error.message);
    throw error;
  }
}

export async function decide(id: string, actor: string, raw: unknown) {
  const { expectedSeq, preview, decision: d } = input.parse(raw);
  return run(preview, async (tx) => {
    const ref = await tx.match.findUnique({
      where: { id },
      select: { game: { select: { tournamentId: true } } },
    });
    if (!ref) throw new ApiError(404, "Match not found.");
    const tournament = await lockTournament(tx, ref.game.tournamentId);
    const m = await tx.match.findUniqueOrThrow({
      where: { id },
      include: {
        game: true,
        entryA: { include: { members: true } },
        entryB: { include: { members: true } },
        events: { orderBy: { seq: "desc" }, take: 1, select: { seq: true } },
      },
    });
    if ((m.events[0]?.seq ?? 0) !== expectedSeq)
      throw new ApiError(409, "Match changed. Refresh the preview.");
    if (!m.entryAId || !m.entryBId) throw new ApiError(409, "Waiting for both entries.");
    let resets: Reset[] = [];

    if (d.type === "EDIT") {
      const rules = matchRulesOf(m.game.sport as RuleSport, m.rules);
      if (rules.pickWinner && !pickRoundsOk(d.games))
        throw new ApiError(400, "Invalid finished rounds.");
      // Carrom "pick the winner" rounds are recorded 1–0 (10 Dec).
      const played = rules.pickWinner ? { ...rules, target: 1 } : rules;
      for (const [i, g] of d.games.entries()) {
        const won = finishedWinner(m.game.sport, g, i === m.bestOf - 1, played);
        if (!won || matchWinner(d.games.slice(0, i), { bestOf: m.bestOf }))
          throw new ApiError(400, "Invalid finished rounds.");
      }
      const r = await computeResets(tx, id, d.games);
      if (!r.side) throw new ApiError(400, "Result requires a match winner.");
      resets = r.items.map((i) => ({ id: i.matchId, label: i.label, wasPlayed: i.wasPlayed }));
      await appendMatchEvent(tx, id, actor, {
        type: "EDIT",
        games: d.games,
        winner: r.side,
        resetMatchIds: resets.map((x) => x.id),
      });
    } else if (d.type === "WALKOVER") {
      if (m.status === "DONE")
        throw new ApiError(409, "This match has a result. Edit the rounds instead.");
      if (m.noShowAt) {
        const report = await tx.matchEvent.findFirst({
          where: { matchId: id, type: "NO_SHOW" },
          orderBy: { seq: "desc" },
          select: { payload: true },
        });
        const missing = (report?.payload as { missing?: string[] } | null)?.missing ?? [];
        if (missing.length !== 1 || missing[0] !== d.missing)
          throw new ApiError(409, "Walkover must match the no-show report.");
      }
      await appendMatchEvent(tx, id, actor, { type: "WALKOVER", withdrew: d.missing });
    } else if (d.type === "RESCHEDULE") {
      if (m.status !== "UPCOMING" && m.status !== "WAITING")
        throw new ApiError(409, "Only matches that haven't started can be rescheduled.");
      const time = new Date(d.scheduledAt);
      const day = time.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      if (
        day < tournament.startsOn.toISOString().slice(0, 10) ||
        day > tournament.endsOn.toISOString().slice(0, 10)
      )
        throw new ApiError(400, "Date is outside the tournament.");
      const venue = d.venue ?? m.venue;
      await tx.match.update({ where: { id }, data: { scheduledAt: time, venue } });
      await verifySchedule(tx, id, tournament.id);
      await appendMatchEvent(tx, id, actor, {
        type: "RESCHEDULE",
        scheduledAt: time.toISOString(),
        ...(venue ? { venue } : {}),
      });
    } else {
      // Replace is a no-show decision (requirements §9): the same rules as the admin screen.
      if (!m.noShowAt) throw new ApiError(409, "Replace a player from an open no-show report.");
      const out = d.side === "A" ? m.entryA : m.entryB;
      if (!out?.members.some((p) => p.personId === d.outPersonId))
        throw new ApiError(400, "That person isn't on that side.");
      const lucky = await luckyLoser(tx, m, d.side);
      const luckyMember =
        lucky &&
        (await tx.entryMember.findFirst({
          where: { entryId: lucky.entryId, personId: d.inPersonId },
        }));
      await writeNoShowDecision(
        tx,
        actor,
        luckyMember
          ? { matchId: id, choice: "REPLACE", inEntryId: lucky!.entryId }
          : {
              matchId: id,
              choice: "REPLACE",
              inPersonId: d.inPersonId,
              ...(m.game.entryType === "DOUBLES" ? { outPersonId: d.outPersonId } : {}),
            },
      );
    }

    const saved = await tx.match.findUniqueOrThrow({ where: { id } });
    return {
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
  });
}

/** Nobody (player or scorer) and no venue is booked twice at the same time in the tournament. */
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

/**
 * Withdrawing from a whole group or everyone-plays-everyone event (requirements §9.4).
 * The entry is marked withdrawn and its remaining matches become walkovers to the opponents.
 * The standings apply the half rule: fewer than half played → all its results are removed.
 */
export async function withdraw(gameId: string, actor: string, raw: unknown) {
  const { entryId, preview } = z
    .object({ entryId: z.string().min(1), preview: z.boolean().default(true) })
    .parse(raw);
  return run(preview, async (tx) => {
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
    if (matches.some((m) => m.status === "LIVE"))
      throw new ApiError(409, "Finish or stop the live match first.");
    const remaining = matches.filter((m) => m.status !== "DONE" && m.status !== "WALKOVER");
    const keepPlayed = matches.filter((m) => m.status === "DONE").length * 2 >= matches.length;

    await tx.entry.update({ where: { id: entryId }, data: { withdrawnAt: new Date() } });
    for (const m of remaining) {
      if (!m.entryAId || !m.entryBId) continue;
      await appendMatchEvent(tx, m.id, actor, {
        type: "WALKOVER",
        withdrew: m.entryAId === entryId ? "A" : "B",
      });
    }
    await fillGroupSeeds(
      tx,
      { sport: game.sport as Sport, bestOf: 1, bothSidesKnown: true },
      gameId,
    );
    return { entryId, keepPlayed, remaining: remaining.map((m) => m.id) };
  });
}
