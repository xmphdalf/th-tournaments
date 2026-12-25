"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getViewer } from "@/lib/permissions";
import {
  writeAuctionTick,
  writeCaptainBid,
  writeToggleShortlist,
} from "@/components/admin/auction-writes";
import { AdminError } from "@/components/admin/writes";

// The auction's actions for everyone signed in (25 Dec): a captain's bid from their phone, the
// clock moving a captains' auction on, and each person's own shortlist. Admin steps are in
// admin-actions.ts.

export type AuctionResult = { error: string } | undefined;

async function person() {
  const viewer = await getViewer();
  if (!viewer?.personId)
    throw new AdminError("Sign in with an account that is on the people list.");
  return { personId: viewer.personId, isAdmin: viewer.isAdmin };
}

async function attempt(run: () => Promise<unknown>): Promise<AuctionResult> {
  try {
    await run();
  } catch (e) {
    if (e instanceof AdminError) return { error: e.message };
    throw e;
  }
}

const id = z.string().min(1).max(64);

/** A captain bids `amount` (the next bid they saw) on the player up now. */
export async function captainBid(body: {
  gameId: string;
  playerId: string;
  amount: number;
}): Promise<AuctionResult> {
  const input = z.object({ gameId: id, playerId: id, amount: z.number().int().min(1) }).parse(body);
  const result = await attempt(async () => {
    const me = await person();
    const r = await db.$transaction((tx) =>
      writeCaptainBid(tx, { ...input, personId: me.personId }),
    );
    if (r.refused) throw new AdminError(r.refused);
  });
  revalidatePath(`/games/${input.gameId}/auction`);
  return result;
}

/** Moves a captains' auction on when its clock runs out. Returns the version now. */
export async function auctionTick(gameId: string): Promise<number | null> {
  const g = id.parse(gameId);
  const viewer = await getViewer();
  if (!viewer) return null;
  try {
    const r = await db.$transaction((tx) => writeAuctionTick(tx, g));
    return r?.version ?? null;
  } catch (e) {
    if (e instanceof AdminError) return null;
    throw e;
  }
}

/** Adds a player to your own shortlist, or takes them off. */
export async function toggleShortlist(body: {
  gameId: string;
  playerId: string;
}): Promise<AuctionResult> {
  const input = z.object({ gameId: id, playerId: id }).parse(body);
  const result = await attempt(async () => {
    const me = await person();
    await db.$transaction((tx) =>
      writeToggleShortlist(tx, { ...input, ownerId: me.personId, isAdmin: me.isAdmin }),
    );
  });
  revalidatePath(`/games/${input.gameId}/auction`);
  revalidatePath(`/admin/games/${input.gameId}/auction`);
  return result;
}
