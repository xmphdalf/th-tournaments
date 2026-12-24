/**
 * Sign-up form CSV → registrations (requirements §5). Pure functions: no DB access.
 * The server action reads the file, calls `parseRegistrations`, shows the summary and issues,
 * then upserts by email in one transaction.
 */

import { z } from "zod";

export type EventKey =
  | "TT_SINGLES"
  | "TT_DOUBLES"
  | "CARROM_SINGLES"
  | "CARROM_DOUBLES"
  | "FOOSBALL_SINGLES"
  | "FOOSBALL_DOUBLES"
  | "PICKLEBALL_DOUBLES"
  | "CRICKET";

export const DOUBLES: EventKey[] = [
  "TT_DOUBLES",
  "CARROM_DOUBLES",
  "FOOSBALL_DOUBLES",
  "PICKLEBALL_DOUBLES",
];

const DOUBLES_NAME: Partial<Record<EventKey, string>> = {
  TT_DOUBLES: "Table Tennis doubles",
  CARROM_DOUBLES: "Carrom doubles",
  FOOSBALL_DOUBLES: "Foosball doubles",
  PICKLEBALL_DOUBLES: "Pickleball doubles",
};

type Field =
  | "timestamp"
  | "name"
  | "email"
  | "phone"
  | "gender"
  | "games"
  | "partner_TT_DOUBLES"
  | "partner_CARROM_DOUBLES"
  | "partner_FOOSBALL_DOUBLES"
  | "partner_PICKLEBALL_DOUBLES"
  | "cricketOwner";

/** Matches form question headers to fields. Order matters: partner questions before "games". */
const HEADER_RULES: [Field, RegExp][] = [
  ["timestamp", /^timestamp$/],
  ["email", /work e-?mail|^e-?mail/],
  ["name", /full name|^name/],
  ["phone", /phone/],
  ["gender", /gender/],
  ["partner_TT_DOUBLES", /table tennis.*partner|tt.*partner/],
  ["partner_CARROM_DOUBLES", /carrom.*partner/],
  ["partner_FOOSBALL_DOUBLES", /foosball.*partner/],
  ["partner_PICKLEBALL_DOUBLES", /pickleball.*partner/],
  ["cricketOwner", /own.*cricket|cricket.*own/],
  ["games", /^games?\b|which games/],
];

/** Form option text → event. Unknown options are reported, not dropped silently. */
export function matchGameOption(option: string): EventKey | null {
  const o = option.toLowerCase();
  const doubles = /double|pair/.test(o);
  if (/table tennis|ping ?pong|\btt\b/.test(o)) return doubles ? "TT_DOUBLES" : "TT_SINGLES";
  if (/carrom/.test(o)) return doubles ? "CARROM_DOUBLES" : "CARROM_SINGLES";
  if (/foosball/.test(o)) return doubles ? "FOOSBALL_DOUBLES" : "FOOSBALL_SINGLES";
  if (/pickle/.test(o)) return "PICKLEBALL_DOUBLES";
  if (/cricket/.test(o)) return "CRICKET";
  return null;
}

/** Minimal RFC 4180 CSV parser (quoted fields, doubled quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

export type Issue = {
  email: string;
  name: string;
  kind: "PAIR_CONFLICT" | "NO_PARTNER" | "PARTNER_NOT_FOUND" | "OUTSIDE_DOMAIN" | "UNKNOWN_GAME";
  event?: EventKey;
  detail: string;
};

export type ParsedPerson = {
  email: string;
  name: string;
  phone: string | null;
  gender: string | null;
  submittedAt: string;
  events: EventKey[];
  partners: Partial<Record<EventKey, string>>;
  cricketOwner: boolean | null;
  raw: Record<string, string>;
  /** The sheet row this answer came from (header is row 1), for messages. */
  row?: number;
};

export type ParseResult = {
  columnMap: { question: string; field: Field | null }[];
  invalidRows: { row: number; name: string; reason: string }[];
  responses: number;
  people: ParsedPerson[];
  pairs: Record<string, [string, string][]>; // event → [emailA, emailB]
  issues: Issue[];
};

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * The one person a partner answer names: by email (or an earlier email), full name or first
 * name, ignoring case and spaces. Nobody if it matches no one or more than one person.
 */
export function namedPerson<T extends { name: string; email: string; aliases?: string[] }>(
  text: string,
  people: T[],
): T | undefined {
  const t = norm(text);
  const matches = people.filter(
    (q) =>
      q.email === t ||
      (q.aliases ?? []).includes(t) ||
      norm(q.name) === t ||
      norm(q.name).split(" ")[0] === t,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * Doubles pairs: two people pair up only when each names the other (requirements §5.3). The
 * import preview and game set-up both use this, so they always agree.
 */
export function mutualPairs<
  T extends { id: string; name: string; email: string; aliases?: string[]; partner: string | null },
>(people: T[]): [T, T][] {
  const used = new Set<string>();
  const pairs: [T, T][] = [];
  for (const p of people) {
    if (used.has(p.id) || !p.partner) continue;
    const q = namedPerson(p.partner, people);
    if (!q || q.id === p.id || used.has(q.id) || !q.partner) continue;
    if (namedPerson(q.partner, people)?.id !== p.id) continue;
    used.add(p.id).add(q.id);
    pairs.push([p, q]);
  }
  return pairs;
}

export function parseRegistrations(csv: string, allowedDomain: string): ParseResult {
  const [header = [], ...rows] = parseCsv(csv);
  const columnMap = header.map((q) => ({
    question: q,
    field: (HEADER_RULES.find(([, re]) => re.test(norm(q)))?.[0] ?? null) as Field | null,
  }));
  const col = (f: Field) => columnMap.findIndex((c) => c.field === f);
  const get = (r: string[], f: Field) => {
    const i = col(f);
    return i >= 0 ? (r[i] ?? "").trim() : "";
  };

  // Latest submission per email wins.
  const byEmail = new Map<string, ParsedPerson>();
  const issues: Issue[] = [];
  const invalidRows: ParseResult["invalidRows"] = [];
  for (const [index, r] of rows.entries()) {
    const email = get(r, "email").toLowerCase();

    const submittedAt = get(r, "timestamp");
    const valid = z
      // Name and timestamp are checked by planImport (parseSubmittedAt reads Google's local formats).
      .object({ email: z.email() })
      .safeParse({ email });
    if (!valid.success) {
      invalidRows.push({
        row: index + 2,
        name: get(r, "name"),
        reason: valid.error.issues.map((i) => i.path.join(".")).join(", "),
      });
      continue;
    }
    const prev = byEmail.get(email);
    if (prev && Date.parse(prev.submittedAt) > Date.parse(submittedAt)) continue;
    const events: EventKey[] = [];
    for (const opt of get(r, "games")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)) {
      const ev = matchGameOption(opt);
      if (ev && !events.includes(ev)) events.push(ev);
      if (!ev)
        issues.push({
          email,
          name: get(r, "name"),
          kind: "UNKNOWN_GAME",
          detail: `"${opt}" isn't a known game`,
        });
    }
    const partners: ParsedPerson["partners"] = {};
    for (const ev of DOUBLES) {
      const p = get(r, `partner_${ev}` as Field);
      if (p) partners[ev] = p;
    }
    const owner = get(r, "cricketOwner");
    byEmail.set(email, {
      row: index + 2,
      email,
      name: get(r, "name"),
      phone: get(r, "phone") || null,
      gender: get(r, "gender") || null,
      submittedAt,
      events,
      partners,
      cricketOwner: owner ? /^y/i.test(owner) : null,
      raw: Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])),
    });
  }
  const people = [...byEmail.values()];

  for (const p of people) {
    if (allowedDomain && !p.email.endsWith(`@${allowedDomain.toLowerCase()}`)) {
      issues.push({
        email: p.email,
        name: p.name,
        kind: "OUTSIDE_DOMAIN",
        detail: `${p.email} isn't on ${allowedDomain.toLowerCase()}, so they can't sign in`,
      });
    }
  }

  // Pair people who name each other (by name or email).
  const find = (text: string, ev: EventKey) =>
    namedPerson(
      text,
      people.filter((q) => q.events.includes(ev)),
    );
  const pairs: ParseResult["pairs"] = {};
  for (const ev of DOUBLES) {
    const done = new Set<string>();
    pairs[ev] = [];
    for (const p of people.filter((x) => x.events.includes(ev))) {
      if (done.has(p.email)) continue;
      const text = p.partners[ev];
      if (!text) {
        issues.push({
          email: p.email,
          name: p.name,
          kind: "NO_PARTNER",
          event: ev,
          detail: "no partner named",
        });
        continue;
      }
      const q = find(text, ev);
      if (!q) {
        issues.push({
          email: p.email,
          name: p.name,
          kind: "PARTNER_NOT_FOUND",
          event: ev,
          // Named someone who filled in the form but didn't tick this game: say so, not "isn't on the form".
          detail: (() => {
            const other = namedPerson(text, people);
            return other
              ? `${other.name} didn't sign up for ${DOUBLES_NAME[ev]}`
              : `partner "${text}" isn't on the form`;
          })(),
        });
        continue;
      }
      const back = q.partners[ev] ? find(q.partners[ev]!, ev) : undefined;
      if (q.email !== p.email && back?.email === p.email) {
        pairs[ev].push([p.email, q.email]);
        done.add(p.email);
        done.add(q.email);
      } else
        issues.push({
          email: p.email,
          name: p.name,
          kind: "PAIR_CONFLICT",
          event: ev,
          detail: `${p.name} named ${q.name}, ${q.name} named ${q.partners[ev] ?? "nobody"}`,
        });
    }
  }

  return { columnMap, invalidRows, responses: rows.length, people, pairs, issues };
}
