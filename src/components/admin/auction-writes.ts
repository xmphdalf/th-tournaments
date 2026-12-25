/**
 * Saving the cricket auction (25 Dec). The rules are src/lib/cricket/auction.ts; this checks the
 * game, keeps one auction per game, and saves each step against the version it was made on, so
 * two screens can't both sell the same player.
 */
import type { Prisma } from "@/generated/prisma/client";
import {
  act,
  auctionOf,
  AuctionError,
  startAuction,
  type Auction,
  type AuctionAction,
  type AuctionSettings,
  type AuctionTeam,
} from "@/lib/cricket/auction";
import { AdminError } from "./writes";

type Tx = Prisma.TransactionClient;

/** The game must be cricket that isn't set up yet: once fixtures exist, teams are fixed. */
async function cricketGame(tx: Tx, gameId: string) {
  const game = await tx.game.findUnique({
    where: { id: gameId },
    select: {
      id: true,
      sport: true,
      entryType: true,
      status: true,
      _count: { select: { matches: true } },
    },
  });
  if (!game || game.sport !== "CRICKET" || game.entryType !== "TEAM")
    throw new AdminError("Only cricket has an auction.");
  if (game.status !== "NOT_SET_UP" || game._count.matches > 0)
    throw new AdminError("This game is already set up, so its teams are fixed.");
  return game;
}

/** Everyone who signed up for the game, in sign-up order. */
async function pool(tx: Tx, gameId: string): Promise<string[]> {
  const rows = await tx.registrationGame.findMany({
    where: { gameId },
    select: { registration: { select: { personId: true } } },
    orderBy: { registration: { submittedAt: "asc" } },
  });
  return rows.map((r) => r.registration.personId);
}

const asAdmin = (e: unknown): never => {
  if (e instanceof AuctionError) throw new AdminError(e.message);
  throw e;
};

export async function writeStartAuction(
  tx: Tx,
  input: { gameId: string; settings: AuctionSettings; teams: AuctionTeam[] },
): Promise<Auction> {
  await cricketGame(tx, input.gameId);
  const existing = await tx.cricketAuction.findUnique({ where: { gameId: input.gameId } });
  if (existing)
    throw new AdminError("This game already has an auction. Start over to make a new one.");
  let a: Auction;
  try {
    a = startAuction(input.settings, input.teams, await pool(tx, input.gameId));
  } catch (e) {
    return asAdmin(e);
  }
  await tx.cricketAuction.create({ data: { gameId: input.gameId, state: a } });
  return a;
}

/** One step, made on `version`: refused when someone saved a newer one first. */
export async function writeAuctionStep(
  tx: Tx,
  input: { gameId: string; version: number; action: AuctionAction },
): Promise<{ auction: Auction; version: number }> {
  await cricketGame(tx, input.gameId);
  // Lock the row, so two steps at once are taken one after the other.
  const rows = await tx.$queryRaw<{ version: number }[]>`
    SELECT "version" FROM "CricketAuction" WHERE "gameId" = ${input.gameId} FOR UPDATE`;
  if (!rows.length) throw new AdminError("This game has no auction.");
  if (rows[0]!.version !== input.version)
    throw new AdminError("The auction moved on in another window. It's up to date now.");
  const row = await tx.cricketAuction.findUniqueOrThrow({ where: { gameId: input.gameId } });
  const now = auctionOf(row.state);
  if (!now) throw new AdminError("This auction can't be read. Start over.");
  let next: Auction;
  try {
    next = act(now, input.action);
  } catch (e) {
    return asAdmin(e);
  }
  // A player who left the sign-ups since can't be called up.
  if (input.action.type === "CALL" && !(await pool(tx, input.gameId)).includes(input.action.id))
    throw new AdminError("That player isn't signed up any more.");
  const saved = await tx.cricketAuction.update({
    where: { gameId: input.gameId },
    data: { state: next, version: { increment: 1 } },
  });
  return { auction: next, version: saved.version };
}

/** Start over: the auction is removed, nothing else changes. */
export async function writeDeleteAuction(tx: Tx, gameId: string) {
  await cricketGame(tx, gameId);
  await tx.cricketAuction.deleteMany({ where: { gameId } });
}
