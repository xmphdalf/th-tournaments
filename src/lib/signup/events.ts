/**
 * A registration's games, as the sign-up link reads them. `Registration.events` holds the form's
 * answers (since 8 Dec), and `RegistrationGame` holds the games that exist, which game set-up and
 * the game pages use and change. Older registrations, people added on a game's page, and the seed
 * have rows but no events, so the two are merged: a game row wins for its game.
 */
import type { EventKey } from "@/lib/import/registrations";
import { EVENT_GAMES } from "@/lib/import/plan";

export type FormEvent = { event: EventKey; partnerText: string | null };

export const registrationEventsSelect = {
  events: true,
  games: {
    select: { partnerText: true, game: { select: { sport: true, entryType: true } } },
  },
} as const;

const keyOf = (g: { sport: string; entryType: string }): EventKey | undefined =>
  (Object.keys(EVENT_GAMES) as EventKey[]).find(
    (e) => EVENT_GAMES[e].sport === g.sport && EVENT_GAMES[e].entryType === g.entryType,
  );

export function registrationEvents(r: {
  events: unknown;
  games?: { partnerText: string | null; game: { sport: string; entryType: string } }[];
}): FormEvent[] {
  const out: FormEvent[] = [];
  for (const e of Array.isArray(r.events) ? (r.events as FormEvent[]) : []) {
    if (e && EVENT_GAMES[e.event] && !out.some((x) => x.event === e.event))
      out.push({ event: e.event, partnerText: e.partnerText ?? null });
  }
  for (const row of r.games ?? []) {
    const event = keyOf(row.game);
    if (!event) continue;
    const i = out.findIndex((x) => x.event === event);
    if (i >= 0) out[i] = { event, partnerText: row.partnerText };
    else out.push({ event, partnerText: row.partnerText });
  }
  return out;
}
