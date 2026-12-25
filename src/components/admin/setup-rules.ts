/**
 * Set-up defaults for a game (requirements §6–7): the format suggested for the number of
 * entries and the venue words. Rules live in src/lib/scoring/rules.ts.
 */
import type { EntryType, GameFormat, Sport } from "@/generated/prisma/enums";

export type FormatChoice = { format: GameFormat; groupCount?: number; advancePerGroup?: number };

/** Everyone plays everyone + final up to 6, a knockout up to 8, groups of about 4 beyond. */
export function suggestFormat(n: number): FormatChoice {
  if (n >= 3 && n <= 6) return { format: "ROUND_ROBIN_THEN_FINAL" };
  if (n <= 8) return { format: "KNOCKOUT" };
  return { format: "GROUPS_THEN_KNOCKOUT", groupCount: Math.round(n / 4), advancePerGroup: 2 };
}

/** "Carrom boards", "Tables", "Courts". */
export function venueLabel(sport: Sport): string {
  if (sport === "CARROM") return "Carrom boards";
  if (sport === "PICKLEBALL") return "Courts";
  if (sport === "FOOSBALL") return "Foosball tables";
  if (sport === "CRICKET") return "Grounds";
  return "Tables";
}

export function entriesWord(t: EntryType): string {
  return t === "DOUBLES" ? "Pairs" : t === "TEAM" ? "Teams" : "Players";
}

/** "Table", "Carrom", "Court": the venue names for a sport ("Table 1", "Carrom 1"). */
export function venueNoun(sport: Sport): string {
  if (sport === "CARROM") return "Carrom";
  if (sport === "PICKLEBALL") return "Court";
  if (sport === "CRICKET") return "Ground";
  return "Table";
}
