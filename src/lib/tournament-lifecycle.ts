/**
 * End, Reopen and Delete a tournament (decided 10 Dec, requirements §13).
 * - End: marks it ended now (endedAt). It shows as Ended, its matches are read-only, and the
 *   next tournament can be made. The dates stay, so Reopen puts it back exactly.
 * - Reopen: clears endedAt, while no other tournament is open and its end date hasn't passed.
 * - Delete: removes it with its games, matches, results and registrations (the database
 *   cascades). People and logins stay. The admin types "delete <name>" to confirm.
 * - Reset (17 Dec): takes a running tournament back to just after it was made. Every game that
 *   was set up goes back to Not set up, with its matches, results, draw, replacements and
 *   withdrawals removed (Redo the draw for every game, played or not). The tournament, its
 *   dates, people, registrations and each game's rules and set-up choices stay. The admin types
 *   "reset <name>" to confirm.
 * The server actions in src/app/admin/tournaments/actions.ts check the admin.
 */
import type { Prisma } from "@/generated/prisma/client";
import {
  confirmsDelete,
  confirmsReset,
  deletePhrase,
  resetPhrase,
} from "@/lib/tournament-lifecycle-words";
import { localToday, openTournament } from "@/lib/tournament-rules";

export { confirmsDelete, confirmsReset, deletePhrase, resetPhrase };

export class LifecycleError extends Error {}

type Tx = Prisma.TransactionClient;

async function find(tx: Tx, id: string) {
  const t = await tx.tournament.findUnique({
    where: { id },
    select: { id: true, name: true, endsOn: true, endedAt: true },
  });
  if (!t) throw new LifecycleError("This tournament doesn't exist any more.");
  return t;
}

export async function endTournament(tx: Tx, id: string, now = new Date()): Promise<void> {
  const t = await find(tx, id);
  if (t.endedAt) throw new LifecycleError(`${t.name} has already ended.`);
  if (t.endsOn < localToday(now)) throw new LifecycleError(`${t.name} has already ended.`);
  await tx.tournament.update({ where: { id }, data: { endedAt: now } });
}

/** Why it can't be reopened, or null. Shared by the page (to show the note) and the action. */
export async function whyNoReopen(tx: Pick<Tx, "tournament">, id: string, now = new Date()) {
  const t = await tx.tournament.findUnique({
    where: { id },
    select: { name: true, endsOn: true, endedAt: true },
  });
  if (!t) return "This tournament doesn't exist any more.";
  if (!t.endedAt) return `${t.name} is still running.`;
  if (t.endsOn < localToday(now)) return "Its end date has passed, so it stays ended.";
  const other = await openTournament(tx, now, id);
  if (other)
    return `${other.name} is open now, and only one tournament runs at a time. End or delete it first.`;
  return null;
}

export async function reopenTournament(tx: Tx, id: string, now = new Date()): Promise<void> {
  // One change at a time, so two admins can't open two tournaments at once.
  await tx.$executeRaw`LOCK TABLE "Tournament" IN SHARE ROW EXCLUSIVE MODE`;
  const why = await whyNoReopen(tx, id, now);
  if (why) throw new LifecycleError(why);
  await tx.tournament.update({ where: { id }, data: { endedAt: null } });
}

export async function deleteTournament(tx: Tx, id: string, typed: string): Promise<string> {
  const t = await find(tx, id);
  if (!confirmsDelete(typed, t.name)) {
    throw new LifecycleError(`Type "${deletePhrase(t.name)}" to delete it.`);
  }
  await tx.tournament.delete({ where: { id } });
  return t.name;
}

/** What a delete removes, for the confirm dialog. */
export async function deleteSummary(tx: Pick<Tx, "game" | "match" | "registration">, id: string) {
  const where = { game: { tournamentId: id } };
  const [games, matches, played, registrations] = await Promise.all([
    tx.game.count({ where: { tournamentId: id, status: { not: "COMING_SOON" } } }),
    tx.match.count({ where }),
    tx.match.count({ where: { ...where, status: { in: ["LIVE", "DONE", "WALKOVER"] } } }),
    tx.registration.count({ where: { tournamentId: id } }),
  ]);
  return { games, matches, played, registrations };
}

/** What a reset removes, for the confirm dialog: games set up, their matches and results. */
export async function resetSummary(tx: Pick<Tx, "game" | "match">, id: string) {
  const where = { game: { tournamentId: id } };
  const [games, matches, played] = await Promise.all([
    tx.game.count({ where: { tournamentId: id, status: { in: ["RUNNING", "ENDED"] } } }),
    tx.match.count({ where }),
    tx.match.count({ where: { ...where, status: { in: ["LIVE", "DONE", "WALKOVER"] } } }),
  ]);
  return { games, matches, played };
}

/** Reset: every game back to Not set up. Returns how many games went back. */
export async function resetTournament(
  tx: Tx,
  id: string,
  typed: string,
  now = new Date(),
): Promise<number> {
  // One change at a time: no draw edit, set-up or second reset on these games meanwhile.
  await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${id} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "Game" WHERE "tournamentId" = ${id} FOR UPDATE`;
  const t = await find(tx, id);
  if (t.endedAt || t.endsOn < localToday(now)) {
    throw new LifecycleError(`${t.name} has ended, so it can't be reset.`);
  }
  if (!confirmsReset(typed, t.name)) {
    throw new LifecycleError(`Type "${resetPhrase(t.name)}" to reset it.`);
  }
  const games = await tx.game.findMany({
    where: { tournamentId: id, status: { not: "COMING_SOON" } },
    select: { id: true, status: true },
  });
  const ids = games.map((g) => g.id);
  const setUp = games.filter((g) => g.status !== "NOT_SET_UP").length;
  const matches = await tx.match.count({ where: { gameId: { in: ids } } });
  if (!setUp && !matches) {
    throw new LifecycleError("No game is set up yet, so there's nothing to reset.");
  }
  // Same order as Redo the draw: next-match links first, then matches (their events and
  // no-show reports go with them), then entries, whose replacement links point at each other.
  await tx.match.updateMany({ where: { gameId: { in: ids } }, data: { nextMatchId: null } });
  await tx.match.deleteMany({ where: { gameId: { in: ids } } });
  await tx.entry.updateMany({ where: { gameId: { in: ids } }, data: { replacesId: null } });
  await tx.entry.deleteMany({ where: { gameId: { in: ids } } });
  await tx.game.updateMany({
    where: { id: { in: ids } },
    data: { status: "NOT_SET_UP", format: null },
  });
  // Back to just after it was made: the new draw isn't shown until an admin says so.
  await tx.tournament.update({ where: { id }, data: { isPublic: false } });
  return setUp;
}
