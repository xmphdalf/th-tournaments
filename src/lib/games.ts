import type { EntryType, Sport } from "@/generated/prisma/client";

/** The sports in the order the mocks list them. */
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

/** "Table Tennis singles", "Carrom doubles", "Cricket" (teams only, so no kind). */
export function gameName(sport: Sport, entry: EntryType): string {
  if (sport === "CRICKET") return SPORT_NAME.CRICKET;
  return `${SPORT_NAME[sport]} ${ENTRY_NAME[entry]}`;
}

/** Sports an admin ticks on a tournament. */
export const PLAYABLE_SPORTS = [
  "TABLE_TENNIS",
  "CARROM",
  "FOOSBALL",
  "PICKLEBALL",
  "CRICKET",
] as const;
export type PlayableSport = (typeof PLAYABLE_SPORTS)[number];

/**
 * What each sport can run (requirements §4). With one kind the sport's set-up skips the choice;
 * with two the admin picks Singles, Doubles or both, and can add the other later.
 */
export const SPORT_ENTRY_TYPES: Record<PlayableSport, ("SINGLES" | "DOUBLES" | "TEAM")[]> = {
  TABLE_TENNIS: ["SINGLES", "DOUBLES"],
  CARROM: ["SINGLES", "DOUBLES"],
  FOOSBALL: ["SINGLES", "DOUBLES"],
  PICKLEBALL: ["DOUBLES"],
  // Cricket is played by teams the admin makes from everyone who signed up for it (25 Dec).
  CRICKET: ["TEAM"],
};

/**
 * A cricket game left from before cricket was built ("Coming soon"): the tournament never
 * ticked cricket, so it's not shown anywhere. Ticking cricket turns it into a real game.
 */
export const isParkedCricket = (g: { sport: Sport; status: string }) =>
  g.sport === "CRICKET" && g.status === "COMING_SOON";

export const isPlayableSport = (s: string): s is PlayableSport =>
  (PLAYABLE_SPORTS as readonly string[]).includes(s);
