/**
 * Words for the admin screens: entry names, the sides of a match ("Ananya vs winner of QF 2"),
 * stage names and the "Quarterfinals · 2 of 4" progress line. Pure: no database.
 */
import type { EntryType, GameFormat, MatchStatus, Stage } from "@/generated/prisma/enums";
import { shortLine } from "@/lib/cricket/view";

/** A player, a pair, or a cricket team (which has its own `name`). */
export type NamedEntry = {
  id: string;
  name?: string | null;
  members: { person: { name: string } }[];
};

function plainFirst(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/**
 * First names shared by two or more people, each mapped to how to tell them apart:
 * "sam" → { "sam norwood": "Sam N.", "sam lowe": "Sam L." }. Filled from all People by
 * src/lib/name-context.ts on each signed-in request; empty (plain first names) until then.
 */
let shared = new Map<string, Map<string, string>>();

/** Works out the shared first names from everyone's full names. Pure apart from the cache. */
export function setNameContext(names: Iterable<string>): void {
  const byFirst = new Map<string, Set<string>>();
  for (const n of names) {
    const full = n.trim().replace(/\s+/g, " ");
    if (!full) continue;
    const f = plainFirst(full).toLowerCase();
    byFirst.set(f, (byFirst.get(f) ?? new Set()).add(full));
  }
  const next = new Map<string, Map<string, string>>();
  for (const [f, fulls] of byFirst) {
    if (fulls.size < 2) continue;
    const list = [...fulls];
    const initial = (n: string) => n.split(" ").at(-1)![0]!.toUpperCase();
    const initials = new Map<string, number>();
    for (const n of list) initials.set(initial(n), (initials.get(initial(n)) ?? 0) + 1);
    const out = new Map<string, string>();
    for (const n of list) {
      const words = n.split(" ");
      const last = words.length > 1 ? words.at(-1)! : "";
      // "Sam N."; if two also share that initial, the whole surname ("Sam Norwood").
      out.set(
        n.toLowerCase(),
        !last
          ? words[0]!
          : (initials.get(initial(n)) ?? 0) > 1
            ? `${words[0]} ${last}`
            : `${words[0]} ${initial(n)}.`,
      );
    }
    next.set(f, out);
  }
  shared = next;
}

/** "Kunal"; "Sam N." when another person is also called Sam. */
export function firstName(name: string): string {
  const f = plainFirst(name);
  const same = shared.get(f.toLowerCase());
  return same?.get(name.trim().replace(/\s+/g, " ").toLowerCase()) ?? f;
}

/** "Ananya", "Rahul & Vikram", or a cricket team's name ("Lions"). */
export function entryName(entry: NamedEntry | null | undefined): string {
  if (!entry) return "";
  if (entry.name) return entry.name;
  return entry.members.map((m) => firstName(m.person.name)).join(" & ");
}

const ORDINAL = ["1st", "2nd", "3rd"];
function ordinal(n: number): string {
  return ORDINAL[n - 1] ?? `${n}th`;
}

/** A side that isn't known yet: "winner of QF 2", "1st in Group A", "2nd in the table". */
export function sourceText(
  seed: string | null,
  feeder: { label: string | null; status?: string; winnerEntryId?: string | null } | undefined,
): string | null {
  // A double walkover sends nobody through (§9, 9 Dec).
  if (feeder?.status === "WALKOVER" && !feeder.winnerEntryId) {
    return `no one from ${feeder.label ?? "the previous match"}`;
  }
  if (feeder) return `winner of ${feeder.label ?? "the previous match"}`;
  if (!seed) return null;
  const grouped = /^([A-Z])(\d+)$/.exec(seed);
  if (grouped) return `${ordinal(Number(grouped[2]))} in Group ${grouped[1]}`;
  if (/^\d+$/.test(seed)) return `${ordinal(Number(seed))} in the table`;
  return seed;
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

type Side = { name: string } | { source: string } | null;

/** "Dev vs Isha", "Ananya vs winner of QF 2", "Winners of SF 1 and SF 2". */
export function sidesText(a: Side, b: Side): string {
  const words = (s: Side) => (!s ? "to be decided" : "name" in s ? s.name : s.source);
  if (a && b && "source" in a && "source" in b) {
    const wa = /^winner of (.+)$/.exec(a.source);
    const wb = /^winner of (.+)$/.exec(b.source);
    if (wa && wb) return `Winners of ${wa[1]} and ${wb[1]}`;
  }
  return capitalise(`${words(a)} vs ${words(b)}`);
}

export type SideMatch = {
  id: string;
  label: string | null;
  seedA: string | null;
  seedB: string | null;
  nextMatchId: string | null;
  nextSide: "A" | "B" | null;
  entryA: NamedEntry | null;
  entryB: NamedEntry | null;
};

/** The players line for a match, using the bracket to name unknown sides. */
export function matchPlayers(m: SideMatch, all: SideMatch[]): string {
  const side = (s: "A" | "B"): Side => {
    const entry = s === "A" ? m.entryA : m.entryB;
    if (entry) return { name: entryName(entry) };
    const feeder = all.find((f) => f.nextMatchId === m.id && f.nextSide === s);
    const source = sourceText(s === "A" ? m.seedA : m.seedB, feeder);
    return source ? { source } : null;
  };
  return sidesText(side("A"), side("B"));
}

export const FORMAT_TEXT: Record<GameFormat, string> = {
  KNOCKOUT: "Knockout",
  GROUPS_THEN_KNOCKOUT: "Groups, then knockout",
  ROUND_ROBIN: "Everyone plays everyone",
  ROUND_ROBIN_THEN_FINAL: "Everyone plays everyone, top 2 final",
  GROUPS: "Groups",
};

/** Long name on the set-up card ("Everyone plays everyone, top 2 in a final"), and the phone one. */
export const FORMAT_CARD: Record<GameFormat, { long: string; short: string }> = {
  KNOCKOUT: { long: "Knockout", short: "Knockout" },
  GROUPS_THEN_KNOCKOUT: { long: "Groups, then knockout", short: "Groups, then knockout" },
  ROUND_ROBIN: { long: "Everyone plays everyone", short: "Everyone plays everyone" },
  ROUND_ROBIN_THEN_FINAL: {
    long: "Everyone plays everyone, top 2 in a final",
    short: "Everyone plays everyone + final",
  },
  GROUPS: { long: "Groups", short: "Groups" },
};

const ENTRY_WORD: Record<EntryType, string> = {
  SINGLES: "Singles",
  DOUBLES: "Doubles",
  TEAM: "Team",
};
export function entryTypeWord(t: EntryType): string {
  return ENTRY_WORD[t];
}

/** "13 players", "8 pairs" (the desktop table drops "players" for singles: "13"). */
export function entryCount(n: number, t: EntryType, short = false): string {
  if (t === "DOUBLES") return `${n} ${n === 1 ? "pair" : "pairs"}`;
  if (t === "TEAM") return `${n} ${n === 1 ? "team" : "teams"}`;
  return short ? `${n}` : `${n} ${n === 1 ? "player" : "players"}`;
}

/** Knockout round name from how many matches a full bracket has in it (1, 2, 4, 8…). */
export function roundName(matchesInRound: number): string {
  if (matchesInRound === 1) return "Final";
  if (matchesInRound === 2) return "Semifinals";
  if (matchesInRound === 4) return "Quarterfinals";
  return `Round of ${matchesInRound * 2}`;
}

const FINISHED: ReadonlySet<MatchStatus> = new Set(["DONE", "WALKOVER"]);
export function isFinished(status: MatchStatus): boolean {
  return FINISHED.has(status);
}

export type ProgressMatch = {
  stage: Stage;
  round: number;
  status: MatchStatus;
  /** Added by hand; with counts false it's a friendly, outside any stage (§13). */
  added?: boolean;
  counts?: boolean;
};

/** A friendly added by hand: listed, but part of no stage or table. */
export const isFriendly = (m: { added?: boolean; counts?: boolean }) =>
  !!m.added && m.counts === false;

export interface Progress {
  /** "Quarterfinals", "Groups", "League", "Ended". */
  stage: string;
  /** "Quarterfinals · 2 of 4", "Groups · 5 of 12", "6 of 10 played". */
  text: string;
  /** Finished matches of all matches, 0–100. */
  pct: number;
}

/** Where a running game is: the first knockout round with matches left, or the group stage. */
export function gameProgress(format: GameFormat | null, all: ProgressMatch[]): Progress {
  const matches = all.filter((m) => !isFriendly(m));
  const done = matches.filter((m) => isFinished(m.status)).length;
  const pct = matches.length ? Math.round((done / matches.length) * 100) : 0;
  const group = matches.filter((m) => m.stage === "GROUP");
  const groupLeft = group.some((m) => !isFinished(m.status));
  const knockout = matches.filter((m) => m.stage === "KNOCKOUT");
  if (group.length && (groupLeft || !knockout.length)) {
    const n = group.filter((m) => isFinished(m.status)).length;
    if (format === "ROUND_ROBIN" || format === "ROUND_ROBIN_THEN_FINAL") {
      return { stage: "League", text: `${n} of ${group.length} played`, pct };
    }
    return { stage: "Groups", text: `Groups · ${n} of ${group.length}`, pct };
  }
  if (!knockout.length) return { stage: "Not started", text: "Not started", pct };
  const rounds = [...new Set(knockout.map((m) => m.round))].sort((a, b) => a - b);
  const current =
    rounds.find((r) => knockout.some((m) => m.round === r && !isFinished(m.status))) ??
    rounds.at(-1)!;
  const inRound = knockout.filter((m) => m.round === current);
  // Named by the bracket, not by the matches left after byes (5 matches is still the last 16).
  const name = roundName(2 ** (rounds.at(-1)! - current));
  const n = inRound.filter((m) => isFinished(m.status)).length;
  return { stage: name, text: `${name} · ${n} of ${inRound.length}`, pct };
}

/** "Dec 2026" from "Club Games · Dec 2026", for the back links. */
export function tournamentShort(name: string): string {
  return name.split(" · ").at(-1) ?? name;
}

type Scored = {
  games?: { a: number; b: number }[];
  walkover?: { withdrew: "A" | "B" | "BOTH"; bye?: boolean };
} | null;

/** Games won by each side: "1–0". Cricket: runs and wickets, "54/3 – 32/1". */
export function gamesWon(score: unknown): string {
  if ((score as { cricket?: unknown } | null)?.cricket) return shortLine(score);
  const games = (score as Scored)?.games ?? [];
  const a = games.filter((g) => g.a > g.b).length;
  const b = games.filter((g) => g.b > g.a).length;
  return `${a}–${b}`;
}

/** The side that withdrew in a walkover, if any. */
export function walkoverSide(score: unknown): "A" | "B" | "BOTH" | null {
  return (score as Scored)?.walkover?.withdrew ?? null;
}

/** "Neither turned up", "Bye", or null for an ordinary walkover (§9, 9 Dec). */
export function walkoverNote(score: unknown): string | null {
  const w = (score as Scored)?.walkover;
  if (!w) return null;
  if (w.withdrew === "BOTH") return "Neither turned up";
  return w.bye ? "Bye" : null;
}

/** "Live · 1–0", "Done · 2–1", "Upcoming", "Waiting", "Walkover". */
export function statusLine(status: MatchStatus, score: unknown): string {
  if (status === "LIVE") return `Live · ${gamesWon(score)}`;
  if (status === "DONE") {
    return (score as { retired?: string } | null)?.retired
      ? "Done · couldn't continue"
      : `Done · ${gamesWon(score)}`;
  }
  return { UPCOMING: "Upcoming", WAITING: "Waiting", WALKOVER: "Walkover" }[status];
}

/** The match's name in a table: its label, or its group ("Group A") or "League". */
export function matchLabel(m: {
  label: string | null;
  stage: Stage;
  entryA?: { group: string | null } | null;
}) {
  if (m.label) return m.label;
  if (m.stage === "GROUP") return m.entryA?.group ? `Group ${m.entryA.group}` : "League";
  return "Match";
}

export type ResetSideLike =
  | { kind: "entry"; entryId: string }
  | { kind: "winnerOf"; matchId: string; label: string | null }
  | { kind: "seed"; seed: string }
  | null;

/** One reset match for the sheet: "SF 1" resets to "Rohan vs winner of QF 2". */
export function resetPlayers(
  a: ResetSideLike,
  b: ResetSideLike,
  nameOf: (entryId: string) => string,
): string {
  const side = (s: ResetSideLike) => {
    if (!s) return null;
    if (s.kind === "entry") return { name: nameOf(s.entryId) };
    if (s.kind === "winnerOf") return { source: `winner of ${s.label ?? "the previous match"}` };
    return { source: sourceText(s.seed, undefined) ?? s.seed };
  };
  return sidesText(side(a), side(b));
}

/** "SF 1", "SF 1 and Final", "QF 2, SF 1 and Final". */
export function listLabels(labels: string[]): string {
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

/**
 * Short names for a list: first names, with the surname's initial where two people share a
 * first name ("Isha V.", "Isha R."), so nobody is mistaken for someone else.
 */
export function shortNames(names: string[]): (name: string) => string {
  const count = new Map<string, number>();
  for (const n of new Set(names)) count.set(plainFirst(n), (count.get(plainFirst(n)) ?? 0) + 1);
  return (name) => {
    const f = plainFirst(name);
    if ((count.get(f) ?? 0) < 2) return f;
    const last = name.trim().split(/\s+/).at(-1);
    return last && last !== f ? `${f} ${last[0]}.` : f;
  };
}
