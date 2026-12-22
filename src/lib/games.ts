import type { EntryType, Sport } from "@/generated/prisma/client";

/** The four sports in the order the mocks list them (Cricket is "Coming soon"). */
export const SPORT_ORDER: Sport[] = ["TABLE_TENNIS", "PICKLEBALL", "FOOSBALL", "CARROM", "CRICKET"];

export const SPORT_NAME: Record<Sport, string> = {
  TABLE_TENNIS: "Table Tennis",
  PICKLEBALL: "Pickleball",
  FOOSBALL: "Foosball",
  CARROM: "Carrom",
  CRICKET: "Cricket",
};

const ENTRY_NAME: Record<EntryType, string> = {
  SINGLES: "singles",
  DOUBLES: "doubles",
  TEAM: "team",
};

/** "Table Tennis singles", "Carrom doubles". */
export function gameName(sport: Sport, entry: EntryType): string {
  return `${SPORT_NAME[sport]} ${ENTRY_NAME[entry]}`;
}

/** Sports an admin ticks on a tournament (cricket is always there as "Coming soon"). */
export const PLAYABLE_SPORTS = ["TABLE_TENNIS", "CARROM", "FOOSBALL", "PICKLEBALL"] as const;
export type PlayableSport = (typeof PLAYABLE_SPORTS)[number];

/**
 * What each sport can run (requirements §4). With one kind the sport's set-up skips the choice;
 * with two the admin picks Singles, Doubles or both, and can add the other later.
 */
export const SPORT_ENTRY_TYPES: Record<PlayableSport, ("SINGLES" | "DOUBLES")[]> = {
  TABLE_TENNIS: ["SINGLES", "DOUBLES"],
  CARROM: ["SINGLES", "DOUBLES"],
  FOOSBALL: ["SINGLES", "DOUBLES"],
  PICKLEBALL: ["DOUBLES"],
};

export const isPlayableSport = (s: string): s is PlayableSport =>
  (PLAYABLE_SPORTS as readonly string[]).includes(s);
