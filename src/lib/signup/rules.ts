/**
 * Sign-up link (17 Dec): the rules, as pure functions. No DB, no React.
 * Mocks: design/mock/Signup-*.dc.html and M-Signup-*.dc.html (page "Sign-up link · parked").
 *
 * A pair is still two registrations naming each other (requirements §5.3, `mutualPairs`): the
 * link writes the partner's work email as `partnerText` when they accept, so game set-up pairs
 * link sign-ups and form answers the same way. A PartnerRequest row is only the ask and answer.
 */

import { formatDate, formatTime, tournamentStatus } from "@/lib/format";
import { gameName, SPORT_NAME, type PlayableSport } from "@/lib/games";
import { EVENT_GAMES } from "@/lib/import/plan";
import { DOUBLES, mutualPairs, type EventKey } from "@/lib/import/registrations";
import type { EntryType, Sport } from "@/generated/prisma/client";

/** The form events a sport offers, in the mocks' order (Box cricket shows as Coming soon). */
export const SIGNUP_EVENTS: EventKey[] = [
  "TT_SINGLES",
  "TT_DOUBLES",
  "CARROM_SINGLES",
  "CARROM_DOUBLES",
  "FOOSBALL_SINGLES",
  "FOOSBALL_DOUBLES",
  "PICKLEBALL_DOUBLES",
];

export const isDoubles = (e: EventKey) => DOUBLES.includes(e);

/** The events people can tick for these sports. Table Tennis and Carrom offer both kinds. */
export function eventsFor(sports: readonly string[]): EventKey[] {
  return SIGNUP_EVENTS.filter((e) => sports.includes(EVENT_GAMES[e].sport));
}

export function eventName(e: EventKey): string {
  const g = EVENT_GAMES[e];
  return gameName(g.sport as Sport, g.entryType as EntryType);
}

/** "Table Tennis, Carrom, Foosball and Pickleball" */
export function sportList(sports: readonly PlayableSport[]): string {
  const names = sports.map((s) => SPORT_NAME[s]);
  return names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
    : (names[0] ?? "");
}

const IST_OFFSET_MS = 330 * 60_000;

/** 6:00 pm IST on an IST calendar day ("YYYY-MM-DD") as an instant. */
export function sixPmIst(day: string): Date {
  return new Date(Date.parse(`${day}T18:00:00Z`) - IST_OFFSET_MS);
}

/** An IST day and time ("YYYY-MM-DD", minutes after midnight) as an instant. */
export function istInstant(day: string, minutes: number): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) + minutes * 60_000 - IST_OFFSET_MS);
}

/** Sign-ups close the day before the tournament starts, at 6:00 pm IST (15 Dec design). */
export function defaultClosesAt(startsOn: string): Date {
  const before = new Date(Date.parse(`${startsOn}T00:00:00Z`) - 86_400_000);
  return sixPmIst(before.toISOString().slice(0, 10));
}

/** "Sun 29 Nov, 6:00 pm" */
export function closingLabel(d: Date): string {
  return `${formatDate(d)}, ${formatTime(d)}`;
}

/** "6 pm" style for the Slack message ("6:00 pm" reads stiff in a chat). */
function shortTime(d: Date): string {
  return formatTime(d).replace(":00 ", " ");
}

export type SignupState = "NONE" | "OPEN" | "CLOSED";

/** Open while the link exists, the closing time is ahead, and the tournament hasn't ended. */
export function signupState(
  t: {
    signupCode: string | null;
    signupClosesAt: Date | null;
    startsOn: Date;
    endsOn: Date;
    endedAt?: Date | null;
  },
  now: Date = new Date(),
): SignupState {
  if (!t.signupCode) return "NONE";
  if (tournamentStatus(t, now) === "ENDED") return "CLOSED";
  return t.signupClosesAt && t.signupClosesAt > now ? "OPEN" : "CLOSED";
}

/** Short, easy to read aloud: no 0/o, 1/l/i. */
const CODE_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
export function newSignupCode(length = 6): string {
  const bytes = new Uint32Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

export const SIGNUP_CODE = /^[a-z0-9]{4,16}$/;

/** The text an organiser pastes in the Slack channel (Signup-Admin-List mock). */
export function slackMessage(input: {
  name: string;
  dates: string;
  sports: readonly PlayableSport[];
  link: string;
  closesAt: Date | null;
}): string {
  const close = input.closesAt
    ? ` Sign-ups close ${formatDate(input.closesAt)}, ${shortTime(input.closesAt)}.`
    : "";
  return `${input.name} is on, ${input.dates.replace(" – ", " to ")}. ${sportList(input.sports)}. Sign up on one page, it takes a minute: ${input.link}.${close}`;
}

// ───────────── who is paired, who is waiting ─────────────

export type SignupPerson = {
  id: string;
  name: string;
  email: string;
  aliases: string[];
  /** Ticked events, with the partner as written: an email from the link, a name from the form. */
  events: { event: EventKey; partnerText: string | null }[];
};

export type OpenRequest = {
  id: string;
  event: EventKey;
  fromId: string;
  toId: string | null;
  toEmail: string;
};

/** Pairs per doubles event, by the form's own rule. personId → partner's person. */
export function pairsByEvent(people: SignupPerson[]): Map<EventKey, Map<string, SignupPerson>> {
  const out = new Map<EventKey, Map<string, SignupPerson>>();
  for (const e of DOUBLES) {
    const list = people
      .map((p) => ({ p, partner: p.events.find((x) => x.event === e) }))
      .filter((x) => x.partner)
      .map(({ p, partner }) => ({ ...p, partner: partner!.partnerText }));
    const map = new Map<string, SignupPerson>();
    for (const [a, b] of mutualPairs(list)) {
      map.set(a.id, b);
      map.set(b.id, a);
    }
    out.set(e, map);
  }
  return out;
}

export type GameStatus =
  | { kind: "SINGLES" }
  | { kind: "PAIRED"; partner: { id: string; name: string } }
  | { kind: "WAITING"; requestId: string; partner: { id: string | null; name: string } }
  | { kind: "LOOKING" };

/** One person's state in one event they ticked: In, With X, Waiting for X, or no partner yet. */
export function gameStatus(input: {
  me: string;
  event: EventKey;
  pairs: Map<EventKey, Map<string, SignupPerson>>;
  requests: OpenRequest[];
  nameOf: (id: string | null, email: string) => string;
}): GameStatus {
  if (!isDoubles(input.event)) return { kind: "SINGLES" };
  const partner = input.pairs.get(input.event)?.get(input.me);
  if (partner) return { kind: "PAIRED", partner: { id: partner.id, name: partner.name } };
  const ask = input.requests.find((r) => r.fromId === input.me && r.event === input.event);
  if (ask)
    return {
      kind: "WAITING",
      requestId: ask.id,
      partner: { id: ask.toId, name: input.nameOf(ask.toId, ask.toEmail) },
    };
  return { kind: "LOOKING" };
}

/** "Rohan Mehta" → "Rohan"; an email → the part before the @. */
export function firstName(name: string): string {
  return name.includes("@") ? name.split("@")[0]! : (name.trim().split(/\s+/)[0] ?? name);
}

/** Where sign-in may send someone back to: only the sign-up pages. Anything else goes home. */
export function safeNext(value: unknown): string {
  return typeof value === "string" &&
    /^\/join\/([a-z0-9]{4,16}(\/done)?|request\/[a-z0-9]{10,40})$/.test(value)
    ? value
    : "/";
}
