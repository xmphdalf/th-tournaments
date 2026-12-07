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
