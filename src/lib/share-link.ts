/**
 * The view-only link (21 Dec): `/share/<code>` shows a tournament's fixtures and results to
 * anyone who has it, without signing in. An admin turns it on in Edit tournament; "New link"
 * makes the old one stop working, "Turn off" closes it. The code is the only key, like the
 * calendar feed's.
 */
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";

type Db = Pick<PrismaClient, "tournament">;

export type ShareChange = "on" | "new" | "off";

/** 32 characters, URL safe, about 192 bits: nobody guesses one. */
export const newShareCode = () => randomBytes(24).toString("base64url");

/** Only codes that could be ours reach the database. */
export const isShareCode = (code: string) => /^[A-Za-z0-9_-]{20,64}$/.test(code);

/**
 * Turn the link on (keeps an existing code), make a new one, or turn it off.
 * Returns the code now in use, or null when it's off. Throws if the tournament isn't there.
 */
export async function changeShareLink(
  db: Db,
  tournamentId: string,
  change: ShareChange,
): Promise<string | null> {
  const t = await db.tournament.findUniqueOrThrow({
    where: { id: tournamentId },
    select: { shareCode: true },
  });
  if (change === "off") {
    await db.tournament.update({ where: { id: tournamentId }, data: { shareCode: null } });
    return null;
  }
  if (change === "on" && t.shareCode) return t.shareCode;
  const code = newShareCode();
  await db.tournament.update({ where: { id: tournamentId }, data: { shareCode: code } });
  return code;
}
