/**
 * Turns a sign-up form's CSV into what the importer will save and what the admin sees first
 * (requirements §5). Pure: no DB access. `apply.ts` does the writes.
 */

import { z } from "zod";
import {
  DOUBLES,
  parseRegistrations,
  type EventKey,
  type Issue,
  type ParseResult,
} from "./registrations";
import { offsetMinutes } from "@/lib/zone";

/** Each form event as a Game row: unique per tournament by (sport, entryType). */
export const EVENT_GAMES: Record<
  EventKey,
  { sport: "TABLE_TENNIS" | "CARROM" | "FOOSBALL" | "PICKLEBALL" | "CRICKET"; entryType: string }
> = {
  TT_SINGLES: { sport: "TABLE_TENNIS", entryType: "SINGLES" },
  TT_DOUBLES: { sport: "TABLE_TENNIS", entryType: "DOUBLES" },
  CARROM_SINGLES: { sport: "CARROM", entryType: "SINGLES" },
  CARROM_DOUBLES: { sport: "CARROM", entryType: "DOUBLES" },
  FOOSBALL_SINGLES: { sport: "FOOSBALL", entryType: "SINGLES" },
  FOOSBALL_DOUBLES: { sport: "FOOSBALL", entryType: "DOUBLES" },
  PICKLEBALL_DOUBLES: { sport: "PICKLEBALL", entryType: "DOUBLES" },
  CRICKET: { sport: "CRICKET", entryType: "TEAM" },
};

export const EVENT_KEYS = Object.keys(EVENT_GAMES) as EventKey[];

export type PlanPerson = {
  email: string;
  name: string;
  phone: string | null;
  gender: string | null;
  submittedAt: Date;
  cricketOwner: boolean | null;
  games: { event: EventKey; partnerText: string | null }[];
};

export type BadRow = { email: string; name: string; reason: string };

/** One line of the "Signed up / Ready" table. */
export type EventSummary = {
  event: EventKey;
  signedUp: number;
  /** Doubles: complete pairs. */
  pairs: number;
  /** Rows flagged for this event (pair conflict, no partner, partner not on the form). */
  needLook: number;
};

export type ImportPlan = {
  columnMap: ParseResult["columnMap"];
  responses: number;
  people: PlanPerson[];
  /** Rows that failed validation; they are skipped, the rest of the file still imports. */
  badRows: BadRow[];
  issues: Issue[];
  summary: EventSummary[];
  /** "Want to own a team" answers, saved for cricket later. */
  cricketOwners: number;
};

/**
 * Form exports write "2026/11/30 10:15:30 AM GMT+5:30". A time with no zone is in the app's time
 * zone.
 */
export function parseSubmittedAt(text: string): Date | null {
  const t = text.trim();
  if (!t) return null;
  const hasZone = /(z|gmt|utc|[+-]\d{2}:?\d{2})$/i.test(t);
  if (hasZone) {
    const date = new Date(t);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const wall = new Date(`${t} GMT`);
  if (Number.isNaN(wall.getTime())) return null;
  const at = new Date(wall.getTime() - offsetMinutes(wall) * 60_000);
  return new Date(wall.getTime() - offsetMinutes(at) * 60_000);
}

const rowSchema = z.object({
  email: z.email(),
  name: z.string().trim().min(1, "No name"),
  submittedAt: z.date(),
});

export function planImport(csv: string, allowedDomain: string): ImportPlan {
  const parsed = parseRegistrations(csv, allowedDomain);
  const people: PlanPerson[] = [];
  // Rows without a valid email never become people; list them so nothing is lost silently.
  const badRows: BadRow[] = parsed.invalidRows.map((r) => ({
    email: "",
    name: r.name ? `${r.name} (row ${r.row})` : `Row ${r.row}`,
    reason: "No valid email",
  }));

  for (const p of parsed.people) {
    const result = rowSchema.safeParse({
      email: p.email,
      name: p.name,
      submittedAt: parseSubmittedAt(p.submittedAt) ?? undefined,
    });
    if (!result.success) {
      const reason = result.error.issues
        .map((i) => (i.path[0] === "submittedAt" ? "No valid timestamp" : i.message))
        .join(", ");
      // Same shape as the other bad rows: "Name (row 31)" or "email (row 31)" (#7).
      const who = p.name || p.email;
      badRows.push({ email: p.email, name: p.row ? `${who} (row ${p.row})` : who, reason });
      continue;
    }
    people.push({
      email: result.data.email,
      name: result.data.name,
      phone: p.phone,
      gender: p.gender,
      submittedAt: result.data.submittedAt,
      cricketOwner: p.cricketOwner,
      games: p.events.map((event) => ({ event, partnerText: p.partners[event] ?? null })),
    });
  }

  const kept = new Set(people.map((p) => p.email));
  const issues = parsed.issues.filter((i) => kept.has(i.email));
  const summary = EVENT_KEYS.map((event) => ({
    event,
    signedUp: people.filter((p) => p.games.some((g) => g.event === event)).length,
    pairs: DOUBLES.includes(event)
      ? (parsed.pairs[event] ?? []).filter(([a, b]) => kept.has(a) && kept.has(b)).length
      : 0,
    needLook: issues.filter((i) => i.event === event).length,
  }));

  return {
    columnMap: parsed.columnMap,
    responses: parsed.responses,
    people,
    badRows,
    issues,
    summary,
    cricketOwners: people.filter((p) => p.cricketOwner).length,
  };
}

/** A sport's form events, singles first: CARROM → CARROM_SINGLES, CARROM_DOUBLES. */
export const sportEvents = (sport: string): EventKey[] =>
  EVENT_KEYS.filter((k) => EVENT_GAMES[k].sport === sport);

/** The form event for a game. */
export const eventOf = (sport: string, entryType: string): EventKey | undefined =>
  EVENT_KEYS.find((k) => EVENT_GAMES[k].sport === sport && EVENT_GAMES[k].entryType === entryType);
