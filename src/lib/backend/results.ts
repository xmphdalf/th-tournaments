import { Prisma, type Match, type Entry, type Side } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ApiError } from "./http";
import { type GameScore } from "@/lib/scoring/types";

type Standing = {
  entryId: string;
  group: string | null;
  played: number;
  points: number;
  gameDifference: number;
  pointDifference: number;
  headToHead: number;
  rank: number;
  tied: boolean;
};
export function standings(entries: Entry[], matches: Match[]) {
  const successor = new Map(
    entries.flatMap((e) => (e.replacesId ? [[e.replacesId, e.id] as const] : [])),
  );
  const current = (id: string) => {
    while (successor.has(id)) id = successor.get(id)!;
    return id;
  };
  const rows = new Map<string, Standing>(
    entries
      .filter((e) => !successor.has(e.id))
      .map((e) => [
        e.id,
        {
          entryId: e.id,
          group: e.group,
          played: 0,
          points: 0,
          gameDifference: 0,
          pointDifference: 0,
          headToHead: 0,
          rank: 0,
          tied: false,
        },
      ]),
  );
  const withdrawal = new Set(
    entries.filter((e) => e.withdrawnAt && !successor.has(e.id)).map((e) => e.id),
  );
  const ignored = new Set<string>();
  for (const id of withdrawal) {
    const scheduled = matches.filter(
      (m) => m.stage === "GROUP" && [m.entryAId, m.entryBId].some((e) => e && current(e) === id),
    );
    const left = entries.find((e) => e.id === id)!.withdrawnAt!;
    const played = scheduled.filter(
      (m) => m.finishedAt && m.finishedAt <= left && m.status === "DONE",
    ).length;
    if (played * 2 < scheduled.length) ignored.add(id);
  }
  const results: { winner: Standing; loser: Standing }[] = [];
  for (const m of matches) {
    if (
      m.stage !== "GROUP" ||
      !["DONE", "WALKOVER"].includes(m.status) ||
      !m.winnerEntryId ||
      !m.entryAId ||
      !m.entryBId
    )
      continue;
    const a = rows.get(current(m.entryAId)),
      b = rows.get(current(m.entryBId));
    if (!a || !b || ignored.has(a.entryId) || ignored.has(b.entryId)) continue;
    const [winner, loser] = m.winnerEntryId === m.entryAId ? [a, b] : [b, a];
    a.played++;
    b.played++;
    winner.points += 2;
    results.push({ winner, loser });
    if (m.status === "WALKOVER") {
      const n = Math.floor(m.bestOf / 2) + 1;
      winner.gameDifference += n;
      loser.gameDifference -= n;
    } else
      for (const g of (m.score as { games?: GameScore[] } | null)?.games ?? []) {
        const diff = g.a - g.b;
        a.pointDifference += diff;
        b.pointDifference -= diff;
        a.gameDifference += Math.sign(diff);
        b.gameDifference -= Math.sign(diff);
      }
  }
  for (const { winner, loser } of results)
    if (winner.points === loser.points) {
      winner.headToHead += 2;
    }
  const cmp = (a: Standing, b: Standing) =>
    b.points - a.points ||
    b.headToHead - a.headToHead ||
    b.gameDifference - a.gameDifference ||
    b.pointDifference - a.pointDifference;
  const sorted = [...rows.values()]
    .filter((r) => !withdrawal.has(r.entryId))
    .sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || cmp(a, b));
  let index = 0;
  for (const [i, row] of sorted.entries()) {
    const prev = sorted[i - 1];
    index = prev?.group === row.group ? index + 1 : 1;
    if (prev && prev.group === row.group && !cmp(prev, row)) {
      row.rank = prev.rank;
      prev.tied = row.tied = true;
    } else row.rank = index;
  }
  return sorted;
}
export async function getStandings(id: string, tx: Prisma.TransactionClient = db) {
  const game = await tx.game.findUnique({
    where: { id },
    include: { entries: true, matches: { where: { stage: "GROUP" } } },
  });
  if (!game) throw new ApiError(404, "Game not found.");
  return standings(game.entries, game.matches);
}

export type Reset = { id: string; label: string | null; previousStatus: string };
export async function changeSlot(
  tx: Prisma.TransactionClient,
  id: string,
  side: Side,
  entry: string | null,
  actor: string,
  resets: Reset[],
) {
  const m = await tx.match.findUniqueOrThrow({
    where: { id },
    include: { events: { orderBy: { seq: "desc" }, take: 1 } },
  });
  if ((side === "A" ? m.entryAId : m.entryBId) === entry) return;
  const a = side === "A" ? entry : m.entryAId,
    b = side === "B" ? entry : m.entryBId;
  const invalidScorer =
    m.scorerId &&
    (await tx.entryMember.findFirst({
      where: { personId: m.scorerId, entryId: { in: [a, b].filter((x): x is string => !!x) } },
    }));
  if (!resets.some((r) => r.id === id))
    resets.push({ id, label: m.label, previousStatus: m.status });
  await tx.match.update({
    where: { id },
    data: {
      entryAId: a,
      entryBId: b,
      status: a && b ? "UPCOMING" : "WAITING",
      score: Prisma.DbNull,
      startedAt: null,
      finishedAt: null,
      noShowAt: null,
      winnerEntryId: null,
      ...(invalidScorer ? { scorerId: null } : {}),
    },
  });
  await tx.matchEvent.create({
    data: {
      matchId: id,
      seq: (m.events[0]?.seq ?? 0) + 1,
      byId: actor,
      type: "EDIT",
      payload: { reset: true, side, entry },
    },
  });
  if (m.winnerEntryId && m.nextSide && m.nextMatchId)
    await changeSlot(tx, m.nextMatchId, m.nextSide, null, actor, resets);
}
export async function advance(
  tx: Prisma.TransactionClient,
  m: Match,
  actor: string,
  resets: Reset[],
) {
  if (m.nextMatchId && m.nextSide)
    await changeSlot(tx, m.nextMatchId, m.nextSide, m.winnerEntryId, actor, resets);
  if (m.stage !== "GROUP") return;
  const matches = await tx.match.findMany({ where: { gameId: m.gameId, stage: "GROUP" } });
  const entries = await tx.entry.findMany({ where: { gameId: m.gameId } });
  const table = standings(entries, matches);
  const pending = matches.some(
    (row) =>
      !["DONE", "WALKOVER"].includes(row.status) &&
      !entries.some((e) => e.withdrawnAt && [row.entryAId, row.entryBId].includes(e.id)),
  );
  if (pending) return;
  const seeded = await tx.match.findMany({
    where: { gameId: m.gameId, OR: [{ seedA: { not: null } }, { seedB: { not: null } }] },
  });
  for (const row of seeded)
    for (const [side, seed] of [
      ["A", row.seedA],
      ["B", row.seedB],
    ] as const) {
      if (!seed) continue;
      const parsed = /^([A-Z]?)(\d+)$/.exec(seed);
      if (!parsed) continue;
      const qualifier = table.find(
        (r) => r.group === (parsed[1] || null) && r.rank === Number(parsed[2]) && !r.tied,
      );
      await changeSlot(tx, row.id, side, qualifier?.entryId ?? null, actor, resets);
    }
}
