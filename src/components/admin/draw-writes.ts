/**
 * Hand edits to a game after its fixtures (requirements §13, 8 Dec): swap two players or pairs
 * in the draw, add a match, delete a match, redo the draw. Each runs in the caller's
 * transaction after the admin check; the rules they follow are in src/lib/draw-edits.ts.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import {
  NOT_STARTED,
  planSwap,
  whyNotDelete,
  whyNotRedo,
  type DrawMatch,
  type SwapChange,
} from "@/lib/draw-edits";
import { rulesOf, type RuleSport } from "@/lib/scoring/rules";
import { entryName } from "./names";
import { AdminError } from "./writes";

type Tx = Prisma.TransactionClient;

const entrySelect = {
  select: {
    id: true,
    group: true,
    withdrawnAt: true,
    members: { select: { personId: true, person: { select: { name: true } } } },
  },
} as const;

/** The game's matches in the shape the draw rules read, with the entries' names. */
export async function loadDraw(tx: Tx, gameId: string, lock = true) {
  // One edit of a draw at a time (a preview only reads).
  if (lock) await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${gameId} FOR UPDATE`;
  const [game, rows, entries] = await Promise.all([
    tx.game.findUnique({
      where: { id: gameId },
      select: { id: true, sport: true, format: true, rules: true, status: true },
    }),
    tx.match.findMany({
      where: { gameId },
      select: {
        id: true,
        stage: true,
        round: true,
        slot: true,
        status: true,
        label: true,
        entryAId: true,
        entryBId: true,
        nextMatchId: true,
        noShowAt: true,
        added: true,
        scorerId: true,
        _count: { select: { feeders: true } },
      },
    }),
    tx.entry.findMany({ where: { gameId, replacedBy: null }, ...entrySelect }),
  ]);
  if (!game || game.sport === "CRICKET") throw new AdminError("This game doesn't exist.");
  const matches: (DrawMatch & { round: number; slot: number; scorerId: string | null })[] =
    rows.map((m) => ({ ...m, fed: m._count.feeders > 0 }));
  const names = new Map(entries.map((e) => [e.id, entryName(e)]));
  return { game, matches, entries, names };
}

export type SwapLine = { label: string; before: string; after: string; note?: string };

function sideText(names: Map<string, string>, a: string | null, b: string | null) {
  return `${(a && names.get(a)) ?? "?"} vs ${(b && names.get(b)) ?? "?"}`;
}

/** What a swap changes, without saving: "What changes". */
export async function planSwapFor(
  tx: Tx,
  matchId: string,
  side: "A" | "B",
  otherId: string,
  lock = true,
) {
  const match = await tx.match.findUnique({ where: { id: matchId }, select: { gameId: true } });
  if (!match) throw new AdminError("This match doesn't exist.");
  const draw = await loadDraw(tx, match.gameId, lock);
  const m = draw.matches.find((x) => x.id === matchId)!;
  if (!NOT_STARTED.has(m.status)) throw new AdminError("This match has started.");
  if (m.added)
    throw new AdminError("An added match isn't part of the draw. Delete it and add another.");
  const x = side === "A" ? m.entryAId : m.entryBId;
  if (!x) throw new AdminError("That side isn't known yet.");
  const other = draw.entries.find((e) => e.id === otherId);
  if (!other) throw new AdminError("Pick someone in this game.");
  if (other.withdrawnAt) throw new AdminError("They've withdrawn from this game.");
  const xGroup = draw.entries.find((e) => e.id === x)?.group ?? null;
  if (m.stage === "GROUP" && xGroup === other.group) {
    throw new AdminError(
      other.group
        ? `They're both in Group ${other.group}, so they already play the same people.`
        : "Everyone plays everyone, so swapping changes nobody's matches.",
    );
  }
  const plan = planSwap(draw.matches, m.stage, x, otherId);
  if ("error" in plan) throw new AdminError(plan.error);
  const membersOf = new Map(draw.entries.map((e) => [e.id, e.members]));
  // A scorer who'd now play in a match loses it (§3: players never score their own match).
  const loseScorer = new Map<string, string>();
  for (const c of plan.changes) {
    const d = draw.matches.find((x) => x.id === c.id)!;
    const now = [c.entryAId, c.entryBId].flatMap((e) => (e ? (membersOf.get(e) ?? []) : []));
    const hit = now.find((p) => p.personId === d.scorerId);
    if (hit) loseScorer.set(c.id, hit.person.name.split(" ")[0]!);
  }
  const lines: SwapLine[] = plan.changes.map((c) => {
    const before = draw.matches.find((d) => d.id === c.id)!;
    const who = loseScorer.get(c.id);
    return {
      label: before.label ?? "",
      before: sideText(draw.names, before.entryAId, before.entryBId),
      after: sideText(draw.names, c.entryAId, c.entryBId),
      note: who ? `${who} would be playing, so it needs a new scorer` : undefined,
    };
  });
  const xEntry = draw.entries.find((e) => e.id === x)!;
  return { draw, m, x: xEntry, y: other, changes: plan.changes, lines, loseScorer };
}

/** Swap two entries' places in the draw (§13 "swap in the draw"). */
export async function writeSwap(tx: Tx, matchId: string, side: "A" | "B", otherId: string) {
  const { m, x, y, changes, loseScorer } = await planSwapFor(tx, matchId, side, otherId);
  for (const c of changes as SwapChange[]) {
    // Checked again here: only matches still not started change.
    await tx.match.updateMany({
      where: { id: c.id, status: { in: ["UPCOMING", "WAITING"] } },
      data: {
        entryAId: c.entryAId,
        entryBId: c.entryBId,
        ...(loseScorer.has(c.id) ? { scorerId: null } : {}),
      },
    });
  }
  // In a group stage they trade groups too, so each takes the other's row.
  if (m.stage === "GROUP" && x.group !== y.group) {
    await tx.entry.update({ where: { id: x.id }, data: { group: y.group } });
    await tx.entry.update({ where: { id: y.id }, data: { group: x.group } });
  }
  return changes.length;
}

export type AddInput = {
  gameId: string;
  entryAId: string;
  entryBId: string;
  counts: boolean;
  at: Date | null;
  venue: string | null;
  scorerId: string | null;
};

/** Add a match by hand: a play-off that counts in the table, or a friendly that doesn't. */
export async function writeAddMatch(tx: Tx, input: AddInput) {
  const draw = await loadDraw(tx, input.gameId);
  if (draw.game.status === "NOT_SET_UP") throw new AdminError("Set the game up first.");
  if (input.entryAId === input.entryBId) throw new AdminError("Pick two different sides.");
  const a = draw.entries.find((e) => e.id === input.entryAId);
  const b = draw.entries.find((e) => e.id === input.entryBId);
  if (!a || !b) throw new AdminError("Pick two sides from this game.");
  if (a.withdrawnAt || b.withdrawnAt) throw new AdminError("One of them has withdrawn.");
  const hasTable = draw.game.format !== "KNOCKOUT";
  if (input.counts && !hasTable) throw new AdminError("A knockout has no table to count in.");
  if (input.counts && a.group !== b.group) {
    throw new AdminError("A match that counts must be between two of the same group.");
  }
  const playing = new Set([...a.members, ...b.members].map((p) => p.personId));
  if (input.scorerId) {
    if (playing.has(input.scorerId))
      throw new AdminError("Someone playing in the match can't score it.");
    const s = await tx.person.findUnique({
      where: { id: input.scorerId },
      select: { isScorer: true, isAdmin: true },
    });
    if (!s || !(s.isScorer || s.isAdmin)) throw new AdminError("Pick someone from the scorers.");
  }
  if (!input.at) throw new AdminError("Pick a day and time.");
  const rules = rulesOf(draw.game.sport as RuleSport, draw.game.rules);
  const { bestOf, ...perMatch } = rules;
  const round =
    Math.max(0, ...draw.matches.filter((x) => x.stage === "GROUP").map((x) => x.round)) + 1;
  const slot = draw.matches.filter((x) => x.added).length;
  const id = `m-${draw.game.id.replace(/^g-/, "")}-${randomUUID().slice(0, 8)}`;
  await tx.match.create({
    data: {
      id,
      gameId: draw.game.id,
      stage: "GROUP",
      round,
      slot,
      label: input.counts ? (a.group ? `Play-off · Group ${a.group}` : "Play-off") : "Friendly",
      bestOf: bestOf.group,
      rules: perMatch,
      entryAId: a.id,
      entryBId: b.id,
      status: "UPCOMING",
      scheduledAt: input.at,
      venue: input.venue,
      scorerId: input.scorerId,
      added: true,
      counts: input.counts,
    },
  });
  return id;
}

/** Delete a match not started, outside a bracket (§13). Its no-show report goes with it. */
export async function writeDeleteMatch(tx: Tx, matchId: string) {
  const row = await tx.match.findUnique({ where: { id: matchId }, select: { gameId: true } });
  if (!row) throw new AdminError("This match doesn't exist.");
  const draw = await loadDraw(tx, row.gameId);
  const m = draw.matches.find((x) => x.id === matchId)!;
  const why = whyNotDelete(m);
  if (why) throw new AdminError(why);
  const gone = await tx.match.deleteMany({
    where: { id: matchId, status: { in: ["UPCOMING", "WAITING"] } },
  });
  if (!gone.count) throw new AdminError("This match has started.");
  return draw.game.id;
}

/** Redo the draw while nothing has been played: matches and entries go; set-up opens again. */
export async function writeRedo(tx: Tx, gameId: string) {
  const draw = await loadDraw(tx, gameId);
  const why = whyNotRedo(draw.matches);
  if (why) throw new AdminError(why);
  const started = await tx.matchEvent.count({
    where: { match: { gameId }, type: { in: ["START", "WALKOVER", "PUBLISH", "EDIT"] } },
  });
  if (started)
    throw new AdminError("A match has been started or decided, so the draw can't be redone.");
  // Next-match links first, so deleting a round never trips over a later one.
  await tx.match.updateMany({ where: { gameId }, data: { nextMatchId: null } });
  await tx.match.deleteMany({ where: { gameId } });
  await tx.entry.updateMany({ where: { gameId }, data: { replacesId: null } });
  await tx.entry.deleteMany({ where: { gameId } });
  await tx.game.update({
    where: { id: gameId },
    data: { status: "NOT_SET_UP", format: null },
  });
  return draw.matches.length;
}
