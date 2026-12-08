/**
 * Set-up defaults for a game (requirements §6–7): the format suggested for the number of
 * entries, games per match, and the rules line. The rules editor has no mock yet, so these
 * are the sport defaults.
 */
import type { EntryType, GameFormat, Sport } from "@/generated/prisma/enums";

export type FormatChoice = { format: GameFormat; groupCount?: number; advancePerGroup?: number };

/** Everyone plays everyone + final up to 6, a knockout up to 8, groups of about 4 beyond. */
export function suggestFormat(n: number): FormatChoice {
  if (n >= 3 && n <= 6) return { format: "ROUND_ROBIN_THEN_FINAL" };
  if (n <= 8) return { format: "KNOCKOUT" };
  return { format: "GROUPS_THEN_KNOCKOUT", groupCount: Math.round(n / 4), advancePerGroup: 2 };
}

export function bestOfFor(sport: Sport): { group: number; knockout: number; final: number } {
  if (sport === "TABLE_TENNIS") return { group: 1, knockout: 3, final: 5 };
  return { group: 3, knockout: 3, final: 3 };
}

/** The "Rules & scoring" line, desktop and phone. */
export const RULES_TEXT: Record<Exclude<Sport, "CRICKET">, { long: string; short: string }> = {
  CARROM: {
    long: "Games to 25 · best of 3 · a foul costs 1 point",
    short: "To 25 · best of 3 · foul −1",
  },
  TABLE_TENNIS: {
    long: "Games to 11 · win by 2 · groups 1 game, knockout best of 3, final best of 5",
    short: "To 11 · win by 2 · best of 3, final 5",
  },
  FOOSBALL: {
    long: "Games to 5 · best of 3 · decider won by 2, up to 8",
    short: "To 5 · best of 3 · decider max 8",
  },
  PICKLEBALL: {
    long: "Games to 11 · win by 2 · best of 3 · side-out scoring",
    short: "To 11 · win by 2 · best of 3",
  },
};

/** "Carrom boards", "Tables", "Courts". */
export function venueLabel(sport: Sport): string {
  if (sport === "CARROM") return "Carrom boards";
  if (sport === "PICKLEBALL") return "Courts";
  if (sport === "FOOSBALL") return "Foosball tables";
  return "Tables";
}

export function entriesWord(t: EntryType): string {
  return t === "DOUBLES" ? "Pairs" : t === "TEAM" ? "Teams" : "Players";
}

/** "Table", "Board", "Court": the venue names for a sport ("Table 1"). */
export function venueNoun(sport: Sport): string {
  if (sport === "CARROM") return "Board";
  if (sport === "PICKLEBALL") return "Court";
  if (sport === "CRICKET") return "Ground";
  return "Table";
}
