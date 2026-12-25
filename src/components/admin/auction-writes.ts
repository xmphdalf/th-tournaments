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
  canBid,
  modeOf,
  nextBid,
  startAuction,
  tick,
  type Auction,
  type AuctionAction,
  type AuctionSettings,
  type AuctionTeam,
} from "@/lib/cricket/auction";
import { AdminError } from "./writes";

type Tx = Prisma.TransactionClient;
/** A step's result. `refused` says why it wasn't taken (anything the clock moved is saved). */
type Step = { auction: Auction; version: number; refused?: string };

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
    a = startAuction(input.settings, input.teams, await pool(tx, input.gameId), Date.now());
  } catch (e) {
    return asAdmin(e);
  }
  await tx.cricketAuction.create({ data: { gameId: input.gameId, state: a } });
  return a;
}

/** Locks the auction row and reads it, with any captains' clock that ran out applied. */
async function locked(tx: Tx, gameId: string, now: number) {
  // Lock the row, so two steps at once are taken one after the other.
  const rows = await tx.$queryRaw<{ version: number }[]>`
    SELECT "version" FROM "CricketAuction" WHERE "gameId" = ${gameId} FOR UPDATE`;
  if (!rows.length) throw new AdminError("This game has no auction.");
  const row = await tx.cricketAuction.findUniqueOrThrow({ where: { gameId } });
  const stored = auctionOf(row.state);
  if (!stored) throw new AdminError("This auction can't be read. Start over.");
  let ticked: Auction;
  try {
    ticked = tick(stored, now);
  } catch (e) {
    return asAdmin(e);
  }
  return { version: row.version, stored, auction: ticked, moved: ticked !== stored };
}

async function save(tx: Tx, gameId: string, auction: Auction) {
  const saved = await tx.cricketAuction.update({
    where: { gameId },
    data: { state: auction, version: { increment: 1 } },
  });
  return { auction, version: saved.version };
}

/**
 * One step, made on `version`: refused when someone saved a newer one first. A captains'
 * clock that ran out counts as a newer one, so the host sees what happened before acting.
 */
export async function writeAuctionStep(
  tx: Tx,
  input: { gameId: string; version: number; action: AuctionAction },
  now = Date.now(),
): Promise<Step> {
  await cricketGame(tx, input.gameId);
  const l = await locked(tx, input.gameId, now);
  if (l.version !== input.version || l.moved) {
    // Kept (not thrown) so the clock's move is saved with the transaction.
    const kept = l.moved ? await save(tx, input.gameId, l.auction) : l;
    return { ...kept, refused: "The auction moved on in another window. It's up to date now." };
  }
  let next: Auction;
  try {
    next = act(l.auction, input.action, now);
  } catch (e) {
    return asAdmin(e);
  }
  // A player who left the sign-ups since can't be called up.
  if (input.action.type === "CALL" && !(await pool(tx, input.gameId)).includes(input.action.id))
    throw new AdminError("That player isn't signed up any more.");
  return save(tx, input.gameId, next);
}

/** Moves a captains' auction on when its clock has run out. Safe for anyone to call. */
export async function writeAuctionTick(tx: Tx, gameId: string, now = Date.now()) {
  const exists = await tx.cricketAuction.findUnique({
    where: { gameId },
    select: { gameId: true },
  });
  if (!exists) return null;
  const l = await locked(tx, gameId, now);
  return l.moved ? save(tx, gameId, l.auction) : { auction: l.auction, version: l.version };
}

/**
 * A captain's bid from their own phone (captains' auction). The server works out the amount, so
 * two captains bidding at once get one bid each in turn, never the same amount twice; a bid
 * meant for a player whose bidding has closed, or at an amount someone already beat, is refused.
 */
export async function writeCaptainBid(
  tx: Tx,
  input: { gameId: string; personId: string; playerId: string; amount: number },
  now = Date.now(),
): Promise<Step> {
  await cricketGame(tx, input.gameId);
  const l = await locked(tx, input.gameId, now);
  const a = l.auction;
  // A refused bid still saves a clock that ran out (it isn't thrown, so nothing rolls back).
  const refuse = async (refused: string): Promise<Step> => ({
    ...(l.moved ? await save(tx, input.gameId, a) : l),
    refused,
  });
  if (modeOf(a) !== "CAPTAINS") throw new AdminError("A host takes the bids in this auction.");
  const team = a.teams.findIndex((t) => t.captain === input.personId);
  if (team < 0) throw new AdminError("Only the captains bid.");
  if (a.status !== "LIVE") return refuse("The auction is over.");
  if (a.paused) return refuse("The auction is paused.");
  if (!a.current || a.current.id !== input.playerId)
    return refuse("Bidding on that player has closed.");
  if (nextBid(a) !== input.amount)
    return refuse(`Someone bid first. The next bid is ${nextBid(a)}.`);
  const can = canBid(a, team);
  if (!can.ok) return refuse(`You can't bid: ${can.why.toLowerCase()}.`);
  let next: Auction;
  try {
    next = act(a, { type: "BID", team }, now);
  } catch (e) {
    return asAdmin(e);
  }
  return save(tx, input.gameId, next);
}

/** Start over: the auction is removed, nothing else changes. */
export async function writeDeleteAuction(tx: Tx, gameId: string) {
  await cricketGame(tx, gameId);
  await tx.cricketAuction.deleteMany({ where: { gameId } });
}

/**
 * Adds a player to someone's own shortlist, or takes them off (25 Dec). Anyone in the auction
 * (signed up for this cricket) and admins keep one; nobody else sees it.
 */
export async function writeToggleShortlist(
  tx: Tx,
  input: { gameId: string; ownerId: string; isAdmin: boolean; playerId: string },
): Promise<boolean> {
  await cricketGame(tx, input.gameId);
  const players = await pool(tx, input.gameId);
  if (!input.isAdmin && !players.includes(input.ownerId))
    throw new AdminError("Only people in the auction keep a shortlist.");
  if (!players.includes(input.playerId)) throw new AdminError("That player isn't in the auction.");
  const key = { gameId: input.gameId, ownerId: input.ownerId, playerId: input.playerId };
  const had = await tx.auctionShortlist.findUnique({ where: { gameId_ownerId_playerId: key } });
  if (had) {
    await tx.auctionShortlist.delete({ where: { gameId_ownerId_playerId: key } });
    return false;
  }
  await tx.auctionShortlist.create({ data: key });
  return true;
}
