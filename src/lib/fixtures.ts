/**
 * Fixture generator and reset list for a game. Pure functions: no database, no clock.
 * See docs/requirements.md §6 (set up and fixtures), §9 (replacements) and §10 (editing a match).
 *
 * The generator returns matches keyed by a temporary `key`; the caller inserts them and maps
 * `nextKey` to the real `nextMatchId`.
 */
import type { EntryType, GameFormat, Sport } from "@/generated/prisma/enums";
import { computeStandings, type StandingsEntry, type StandingsMatch } from "@/lib/standings";

type Side = "A" | "B";
type Stage = "GROUP" | "KNOCKOUT";
type MatchStatus = "WAITING" | "UPCOMING" | "LIVE" | "DONE" | "WALKOVER";

// ───────────────────────── Constants ─────────────────────────

/**
 * Matches start back to back, one match length apart, from the game's first-match time (IST,
 * after work by default) until the tournament's daily end time (10 Dec). Without one, a day
 * runs for up to 7 hours and ends by 10:00 pm.
 */
export const DEFAULT_FIRST_MATCH = 18 * 60;
/** The first-match times set-up offers: 7:00 am to 9:30 pm. */
export const FIRST_MATCH_TIMES = Array.from({ length: 30 }, (_, i) => 7 * 60 + i * 30);
/** The tournament's "matches end by" times: 8:00 am to 11:00 pm. */
export const DAY_END_TIMES = Array.from({ length: 31 }, (_, i) => 8 * 60 + i * 30);
export const DEFAULT_DAY_END = 22 * 60;
/** Match lengths set-up offers (10 Dec). Each match gets one slot this long. */
/** Any whole number of minutes in this range (10 Dec: "custom time"). */
export const MATCH_MINUTES_RANGE = [5, 180] as const;
export function isMatchLength(m: number): boolean {
  return Number.isInteger(m) && m >= MATCH_MINUTES_RANGE[0] && m <= MATCH_MINUTES_RANGE[1];
}
export const DEFAULT_MATCH_MINUTES = 30;
/** The tournament's daily window by default: 6:00 pm to 10:00 pm. */
export const DEFAULT_DAY_START = 18 * 60;

/** "4:00 pm" for minutes after midnight. */
export function timeLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** First-match times inside the tournament's window: from its start, early enough for a match. */
export function firstMatchTimes(dayStart: number, dayEnd: number, matchMinutes = 15): number[] {
  return FIRST_MATCH_TIMES.filter((m) => m >= dayStart && m + matchMinutes <= dayEnd);
}
const DAY_LENGTH = 7 * 60;
const IST_OFFSET_MINUTES = 330;

const VENUE_NAME: Record<Sport, string> = {
  TABLE_TENNIS: "Table",
  FOOSBALL: "Table",
  CARROM: "Carrom", // "Carrom 1": "Board" is a part of a carrom round (10 Dec)
  PICKLEBALL: "Court",
  CRICKET: "Ground",
};

const ENTRY_NOUN: Record<EntryType, string> = {
  SINGLES: "player",
  DOUBLES: "pair",
  TEAM: "team",
};

// ───────────────────────── Types ─────────────────────────

export interface FixtureInput {
  sport: Sport;
  entryType: EntryType;
  format: GameFormat;
  /** Entry ids in seed order (best first). Shuffle before calling for a random draw. */
  entryIds: string[];
  /** Groups, then knockout and Groups only. Entries are dealt A, B, C… in seed order. */
  groupCount?: number;
  /** Groups, then knockout: the top N of each group go through. */
  advancePerGroup?: number;
  /** Games per match, from the game's rules. */
  bestOf: { group: number; knockout: number; semi?: number; final: number };
  /** Calendar dates (`Game.startsOn` / `endsOn`, read as UTC y-m-d). Times are IST. */
  startsOn: Date;
  endsOn: Date;
  venueCount: number;
  /**
   * Who is in each entry (person ids), so nobody is booked twice across games. Without it an
   * entry counts as one person, which is enough within one game.
   */
  entryPeople?: Record<string, string[]>;
  /**
   * The tournament's other matches that already have a time: their people can't play then, and
   * their venue (in the same sport, which shares tables, boards or courts) is taken.
   */
  busy?: { at: Date; sport: Sport; venue: string | null; people: string[]; minutes?: number }[];
  /** No match before this moment (now, when generating), so none lands in the past. */
  notBefore?: Date;
  /** First match of the day, in minutes after midnight IST. Default: 6:00 pm, after work. */
  firstMatch?: number;
  /** The tournament's daily end: the last match finishes by this time (minutes, IST). */
  dayEnd?: number;
  /** Days off: no match on these dates (`@db.Date`, the tournament's picked rest days). */
  daysOff?: Date[];
  /** How long one match takes, in minutes: its slot. Default 30. */
  matchMinutes?: number;
  /** Also use Saturdays and Sundays. Off by default: matches go on weekdays only. */
  weekends?: boolean;
  /**
   * How the times use the dates (2 Jan). SPREAD (default): evenly over every day, a few each
   * evening. FILL: every slot up to the day's end time, then the next day.
   */
  scheduleStyle?: "SPREAD" | "FILL";
  /**
   * Keep the final for the last play day (2 Jan). Every other match goes on the days before it,
   * and only spills onto the last day, ahead of the final, when those days are full.
   */
  finalOnLastDay?: boolean;
}

export interface GeneratedMatch {
  /** Temporary id, unique in this result. */
  key: string;
  stage: Stage;
  round: number;
  slot: number;
  label: string | null;
  bestOf: number;
  entryAId: string | null;
  entryBId: string | null;
  /** Where an unknown side comes from: "A1" (1st in Group A) or "2" (2nd in the table). */
  seedA: string | null;
  seedB: string | null;
  /** Key of the match the winner goes to, and on which side. */
  nextKey: string | null;
  nextSide: Side | null;
  /** UPCOMING when both sides are known, otherwise WAITING. */
  status: "WAITING" | "UPCOMING";
  scheduledAt: Date;
  /** "Table 1", "Carrom 2", "Court 1" */
  venue: string;
}

export interface Fixtures {
  /** Group matches first, then knockout, each by round and slot. */
  matches: GeneratedMatch[];
  /** Value for `Entry.group`; empty when the format has no groups. */
  groups: { entryId: string; group: string }[];
}

export interface FixtureSummary {
  leagueMatches: number;
  knockoutMatches: number;
  total: number;
  /** League matches per entry; they differ by one when groups are uneven. */
  perEntry: { min: number; max: number };
  /** Rounded to the nearest half hour. */
  boardHours: number;
  /** "5 pairs · 10 league matches + 1 final · each pair plays 4 · about 4½ hours of board time" */
  text: string;
}

type Unscheduled = Omit<GeneratedMatch, "scheduledAt" | "venue" | "status">;
type Participant = { entryId: string } | { seed: string };

// ───────────────────────── Structure ─────────────────────────

function nextPowerOfTwo(n: number): number {
  let size = 1;
  while (size < n) size *= 2;
  return size;
}

/** Standard seeded bracket positions: size 8 gives 1, 8, 4, 5, 2, 7, 3, 6 (neighbours meet). */
function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const total = order.length * 2 + 1;
    order = order.flatMap((s) => [s, total - s]);
  }
  return order;
}

function bracketLabel(matchesInRound: number, slot: number): string {
  if (matchesInRound === 1) return "Final";
  if (matchesInRound === 2) return `SF ${slot}`;
  if (matchesInRound === 4) return `QF ${slot}`;
  return `R${matchesInRound * 2} ${slot}`;
}

const sides = (a: Participant | null, b: Participant | null) => ({
  entryAId: a && "entryId" in a ? a.entryId : null,
  entryBId: b && "entryId" in b ? b.entryId : null,
  seedA: a && "seed" in a ? a.seed : null,
  seedB: b && "seed" in b ? b.seed : null,
});

/**
 * Knockout bracket for `seeds` (best first). The bracket is padded to a power of 2 and the
 * missing opponents are byes, which go to the top seeds: they skip round 1 and are placed
 * straight into round 2. Round 1 matches are numbered in order without the byes (QF 1, QF 2),
 * so no number seems to be missing.
 */
function buildBracket(seeds: Participant[], bestOf: FixtureInput["bestOf"]): Unscheduled[] {
  const size = nextPowerOfTwo(seeds.length);
  const rounds = Math.log2(size);
  const order = seedOrder(size);
  const key = (round: number, slot: number) => `KNOCKOUT-${round}-${slot}`;

  // Who sits in each match, by "round-slot".
  const sitting = new Map<string, { a: Participant | null; b: Participant | null }>();
  const seat = (round: number, slot: number, side: Side, who: Participant) => {
    const k = key(round, slot);
    const entry = sitting.get(k) ?? { a: null, b: null };
    if (side === "A") entry.a = who;
    else entry.b = who;
    sitting.set(k, entry);
  };

  const matches: Unscheduled[] = [];
  for (let slot = 1; slot <= size / 2; slot++) {
    const a = seeds[(order[(slot - 1) * 2] ?? 0) - 1] ?? null;
    const b = seeds[(order[(slot - 1) * 2 + 1] ?? 0) - 1] ?? null;
    if (a && b) {
      seat(1, slot, "A", a);
      seat(1, slot, "B", b);
    } else {
      const through = a ?? b;
      if (through) seat(2, Math.ceil(slot / 2), slot % 2 === 1 ? "A" : "B", through);
    }
  }

  for (let round = 1; round <= rounds; round++) {
    const inRound = size / 2 ** round;
    let number = 0;
    for (let slot = 1; slot <= inRound; slot++) {
      const who = sitting.get(key(round, slot));
      if (round === 1 && !who) continue; // a bye
      number++;
      const isFinal = round === rounds;
      matches.push({
        key: key(round, slot),
        stage: "KNOCKOUT",
        round,
        slot,
        label: bracketLabel(inRound, number),
        bestOf: isFinal
          ? bestOf.final
          : round === rounds - 1
            ? (bestOf.semi ?? bestOf.knockout)
            : bestOf.knockout,
        ...sides(who?.a ?? null, who?.b ?? null),
        nextKey: isFinal ? null : key(round + 1, Math.ceil(slot / 2)),
        nextSide: isFinal ? null : slot % 2 === 1 ? "A" : "B",
      });
    }
  }
  return matches;
}

/** Everyone plays everyone (circle method). One list of pairs per matchday. */
function roundRobin(ids: string[]): [string, string][][] {
  const list: (string | null)[] = ids.length % 2 === 1 ? [...ids, null] : [...ids];
  const n = list.length;
  const days: [string, string][][] = [];
  for (let day = 0; day < n - 1; day++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a && b) pairs.push([a, b]);
    }
    days.push(pairs);
    list.splice(1, 0, list.pop() ?? null);
  }
  return days;
}

/** Deals entries A, B, C… in seed order, so group sizes differ by at most one. */
function dealGroups(entryIds: string[], groupCount: number): { name: string; ids: string[] }[] {
  const groups = Array.from({ length: groupCount }, (_, i) => ({
    name: String.fromCharCode(65 + i),
    ids: [] as string[],
  }));
  entryIds.forEach((id, i) => groups[i % groupCount]?.ids.push(id));
  return groups;
}

function buildLeague(
  groups: { name: string; ids: string[] }[],
  named: boolean,
  bestOf: number,
): Unscheduled[] {
  const matches: Unscheduled[] = [];
  const slotInRound = new Map<number, number>();
  const days = groups.map((g) => ({ g, days: roundRobin(g.ids) }));
  const matchdays = Math.max(...days.map((d) => d.days.length));
  for (let round = 1; round <= matchdays; round++) {
    for (const { g, days: gd } of days) {
      for (const [a, b] of gd[round - 1] ?? []) {
        const slot = (slotInRound.get(round) ?? 0) + 1;
        slotInRound.set(round, slot);
        matches.push({
          key: `GROUP-${round}-${slot}`,
          stage: "GROUP",
          round,
          slot,
          label: named ? `Group ${g.name}` : null,
          bestOf,
          ...sides({ entryId: a }, { entryId: b }),
          nextKey: null,
          nextSide: null,
        });
      }
    }
  }
  return matches;
}

function validate(input: FixtureInput): { name: string; ids: string[] }[] {
  const { format, entryIds } = input;
  const n = entryIds.length;
  if (new Set(entryIds).size !== n) throw new Error("Entries must be unique.");
  if (n < 2) throw new Error("At least 2 entries are needed to generate fixtures.");
  if (format === "ROUND_ROBIN_THEN_FINAL" && n < 3) {
    throw new Error("A top 2 final needs at least 3 entries.");
  }
  if (format !== "GROUPS_THEN_KNOCKOUT" && format !== "GROUPS") {
    return [{ name: "A", ids: entryIds }];
  }
  const groupCount = input.groupCount ?? 0;
  if (!Number.isInteger(groupCount) || groupCount < 1 || groupCount > 26) {
    throw new Error("Choose a number of groups between 1 and 26.");
  }
  const groups = dealGroups(entryIds, groupCount);
  const smallest = Math.min(...groups.map((g) => g.ids.length));
  if (smallest < 2) throw new Error("Every group needs at least 2 entries.");
  if (format === "GROUPS_THEN_KNOCKOUT") {
    const advance = input.advancePerGroup ?? 0;
    if (!Number.isInteger(advance) || advance < 1 || advance > smallest) {
      throw new Error("Top N per group must be between 1 and the size of the smallest group.");
    }
    if (advance * groupCount < 2) throw new Error("At least 2 entries must go through.");
  }
  return groups;
}

function buildStructure(input: FixtureInput): {
  matches: Unscheduled[];
  groups: { name: string; ids: string[] }[];
} {
  const groups = validate(input);
  const { format, bestOf } = input;
  switch (format) {
    case "KNOCKOUT":
      return {
        matches: buildBracket(
          input.entryIds.map((entryId) => ({ entryId })),
          bestOf,
        ),
        groups: [],
      };
    case "ROUND_ROBIN":
      return { matches: buildLeague(groups, false, bestOf.group), groups: [] };
    case "ROUND_ROBIN_THEN_FINAL":
      return {
        matches: [
          ...buildLeague(groups, false, bestOf.group),
          ...buildBracket([{ seed: "1" }, { seed: "2" }], bestOf),
        ],
        groups: [],
      };
    case "GROUPS":
      return { matches: buildLeague(groups, true, bestOf.group), groups };
    case "GROUPS_THEN_KNOCKOUT": {
      const seeds = crossGroupSeeds(
        groups.map((g) => g.name),
        input.advancePerGroup ?? 0,
      ).map((seed) => ({ seed }));
      return {
        matches: [...buildLeague(groups, true, bestOf.group), ...buildBracket(seeds, bestOf)],
        groups,
      };
    }
  }
}

/**
 * Knockout seeds from the groups: group winners first (A1, B1, C1…), then the 2nd places and so
 * on, so winners get the byes. The lower places are rotated until no first-round match is two
 * players from the same group (3 groups would otherwise give C1 vs C2).
 */
export function crossGroupSeeds(groupNames: string[], advance: number): string[] {
  const size = nextPowerOfTwo(groupNames.length * advance);
  const order = seedOrder(size);
  const groupOf = (seed: string) => seed.replace(/\d+$/, "");
  const firstRoundOk = (seeds: string[]) => {
    for (let slot = 0; slot < size / 2; slot++) {
      const a = seeds[order[slot * 2]! - 1];
      const b = seeds[order[slot * 2 + 1]! - 1];
      if (a && b && groupOf(a) === groupOf(b)) return false;
    }
    return true;
  };
  const rotations = (names: string[]) => {
    const out: string[][] = [];
    for (const list of [names, [...names].reverse()]) {
      for (let r = 0; r < list.length; r++) out.push([...list.slice(r), ...list.slice(0, r)]);
    }
    return out;
  };
  const build = (lower: string[]) => {
    const seeds = groupNames.map((g) => `${g}1`);
    for (let place = 2; place <= advance; place++) seeds.push(...lower.map((g) => `${g}${place}`));
    return seeds;
  };
  for (const lower of rotations(groupNames)) {
    const seeds = build(lower);
    if (firstRoundOk(seeds)) return seeds;
  }
  return build(groupNames);
}

// ───────────────────────── Times and venues ─────────────────────────

function dayNumber(d: Date): number {
  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86_400_000);
}

/** The day numbers matches can go on: every day from start to end, or only Mon–Fri. */
function playDays(input: FixtureInput): number[] {
  const first = dayNumber(input.startsOn);
  const last = dayNumber(input.endsOn);
  if (last < first) throw new Error("The end date can't be before the start date.");
  const off = new Set((input.daysOff ?? []).map(dayNumber));
  const out: number[] = [];
  for (let d = first; d <= last; d++) {
    const weekday = new Date(d * 86_400_000).getUTCDay(); // 0 Sunday … 6 Saturday
    if (off.has(d)) continue;
    if (input.weekends || (weekday !== 0 && weekday !== 6)) out.push(d);
  }
  if (out.length === 0 && off.size > 0) {
    throw new Error("Every day is a day off or a weekend. Change the days off or the dates.");
  }
  if (out.length === 0) {
    throw new Error(
      "These dates are all on a weekend. Tick Include weekends, or change the dates.",
    );
  }
  return out;
}

/** Minutes after midnight IST of each half-hour start in a day. */
function matchLength(input: FixtureInput): number {
  const m = input.matchMinutes ?? DEFAULT_MATCH_MINUTES;
  if (!isMatchLength(m)) throw new Error("Pick a match length.");
  return m;
}

function dayStarts(input: FixtureInput): number[] {
  const first = input.firstMatch ?? DEFAULT_FIRST_MATCH;
  if (!FIRST_MATCH_TIMES.includes(first)) throw new Error("Pick a first-match time.");
  const length = matchLength(input);
  const end = input.dayEnd ?? Math.min(first + DAY_LENGTH, DEFAULT_DAY_END);
  const out: number[] = [];
  for (let t = first; t + length <= end; t += length) out.push(t);
  if (!out.length) {
    throw new Error("The first match starts too late to finish before the day's end time.");
  }
  return out;
}

/**
 * Gives every match a time and venue. First each match gets the earliest half-hour step where a
 * venue is free and none of its entries plays, after the matches that feed it (every knockout
 * match after the league). That tells how many steps a day the dates need, so the steps can be
 * spread evenly over the days from `startsOn` to `endsOn` (or, with FILL, every step of each
 * day is used before the next). Then each match is placed on a real
 * day and time in the same order, now also clear of the tournament's other games (`busy`):
 * no person plays twice at once and no table, board or court holds two matches.
 */
function schedule(input: FixtureInput, matches: Unscheduled[]): GeneratedMatch[] {
  if (!Number.isInteger(input.venueCount) || input.venueCount < 1) {
    throw new Error("There must be at least 1 table, carrom board or court.");
  }
  const days = playDays(input);
  const starts = dayStarts(input);

  // Pass 1: steps only, to size the days.
  const step = new Map<string, number>();
  const used: { count: number; entries: Set<string> }[] = [];
  let leagueEnd = -1;
  for (const m of matches) {
    let from = m.stage === "KNOCKOUT" ? leagueEnd + 1 : 0;
    for (const f of matches) {
      if (f.nextKey === m.key) from = Math.max(from, (step.get(f.key) ?? 0) + 1);
    }
    const entries = [m.entryAId, m.entryBId].filter((e): e is string => e !== null);
    let t = from;
    for (; ; t++) {
      const slot = (used[t] ??= { count: 0, entries: new Set() });
      if (slot.count < input.venueCount && !entries.some((e) => slot.entries.has(e))) break;
    }
    used[t]!.count++;
    entries.forEach((e) => used[t]!.entries.add(e));
    step.set(m.key, t);
    if (m.stage === "GROUP") leagueEnd = Math.max(leagueEnd, t);
  }

  // Pass 2: real times, with the other games in the way. More slots a day if they don't fit.
  // Final on the last day: first keep that day for the final alone, and only if the other
  // matches don't fit on the days before it, let them use the last day ahead of the final.
  const keepLastDay = input.finalOnLastDay === true && days.length > 1 && matches.some(isFinal);
  for (const lastDayForFinal of keepLastDay ? [true, false] : [false]) {
    // Spread: as few slots an evening as the steps need over the days in use. Fill: all of them.
    const spreadOver = lastDayForFinal ? days.length - 1 : days.length;
    const fewest =
      input.scheduleStyle === "FILL"
        ? starts.length
        : Math.min(starts.length, Math.ceil(used.length / spreadOver));
    for (let perDay = fewest; perDay <= starts.length; perDay++) {
      const placed = placeOnCalendar(input, matches, days, starts.slice(0, perDay), {
        finalOnLastDay: input.finalOnLastDay === true && days.length > 1,
        lastDayForFinal,
      });
      if (placed) return placed;
    }
  }
  throw new Error(
    "These matches don't fit in the dates given. Add days, or more tables, carrom boards or courts.",
  );
}

/** The game's final: the knockout match that feeds nothing. League-only formats have none. */
function isFinal(m: Unscheduled): boolean {
  return m.stage === "KNOCKOUT" && m.nextKey === null;
}

function placeOnCalendar(
  input: FixtureInput,
  matches: Unscheduled[],
  days: number[],
  starts: number[],
  last: { finalOnLastDay: boolean; lastDayForFinal: boolean } = {
    finalOnLastDay: false,
    lastDayForFinal: false,
  },
): GeneratedMatch[] | null {
  const noun = VENUE_NAME[input.sport];
  const times: number[] = [];
  const earliest = input.notBefore?.getTime() ?? -Infinity;
  for (const d of days) {
    for (const minutes of starts) {
      const at = d * 86_400_000 + (minutes - IST_OFFSET_MINUTES) * 60_000;
      if (at >= earliest) times.push(at);
    }
  }
  // The first time on the last play day: where the final may start, and, while that day is
  // kept for the final, where every other match must stop.
  const lastDayAt = days[days.length - 1]! * 86_400_000 - IST_OFFSET_MINUTES * 60_000;
  const lastDayIndex = (() => {
    const i = times.findIndex((at) => at >= lastDayAt);
    return i < 0 ? times.length : i;
  })();
  // What's taken, as time ranges: other games' matches can be longer or shorter (10 Dec).
  const length = matchLength(input) * 60_000;
  const taken: { from: number; to: number; who: Set<string>; venue: string | null }[] = [];
  const take = (at: number, ms: number, who: string[], venue: string | null) =>
    taken.push({ from: at, to: at + ms, who: new Set(who), venue });
  const overlapping = (at: number) => taken.filter((t) => t.from < at + length && at < t.to);
  for (const b of input.busy ?? []) {
    take(
      b.at.getTime(),
      (b.minutes ?? DEFAULT_MATCH_MINUTES) * 60_000,
      b.people,
      b.sport === input.sport ? b.venue : null,
    );
  }
  const who = (entry: string | null) =>
    entry === null ? [] : (input.entryPeople?.[entry] ?? [entry]);

  const index = new Map<string, number>();
  const out: GeneratedMatch[] = [];
  let leagueEnd = -1;
  for (const m of matches) {
    let from = m.stage === "KNOCKOUT" ? leagueEnd + 1 : 0;
    for (const f of matches) {
      if (f.nextKey === m.key) from = Math.max(from, (index.get(f.key) ?? 0) + 1);
    }
    const players = [...who(m.entryAId), ...who(m.entryBId)];
    let until = times.length;
    if (last.finalOnLastDay && isFinal(m)) from = Math.max(from, lastDayIndex);
    else if (last.lastDayForFinal) until = lastDayIndex;
    let found = -1;
    let venue = "";
    for (let i = from; i < until && found < 0; i++) {
      const at = times[i]!;
      const near = overlapping(at);
      if (players.some((x) => near.some((t) => t.who.has(x)))) continue;
      for (let n = 1; n <= input.venueCount; n++) {
        if (!near.some((t) => t.venue === `${noun} ${n}`)) {
          found = i;
          venue = `${noun} ${n}`;
          break;
        }
      }
    }
    if (found < 0) return null;
    const at = times[found]!;
    take(at, length, players, venue);
    index.set(m.key, found);
    if (m.stage === "GROUP") leagueEnd = Math.max(leagueEnd, found);
    const both = m.entryAId !== null && m.entryBId !== null;
    out.push({ ...m, status: both ? "UPCOMING" : "WAITING", scheduledAt: new Date(at), venue });
  }
  return out;
}

// ───────────────────────── Public: generate ─────────────────────────

/** Builds every match of a game: pairings, labels, bracket wiring, times and venues. */
export function generateFixtures(input: FixtureInput): Fixtures {
  const { matches, groups } = buildStructure(input);
  return {
    matches: schedule(input, matches),
    groups: groups.flatMap((g) => g.ids.map((entryId) => ({ entryId, group: g.name }))),
  };
}

// ───────────────────────── Public: consequence line ─────────────────────────

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "es"}`;
}

/** The "Format" card line on the set-up screen. Needs no dates or venues. */
export function summarizeFixtures(
  input: Pick<FixtureInput, "sport" | "entryType" | "format" | "entryIds"> &
    Partial<Pick<FixtureInput, "groupCount" | "advancePerGroup" | "matchMinutes">>,
): FixtureSummary {
  const { matches, groups } = buildStructure({
    ...input,
    bestOf: { group: 1, knockout: 1, final: 1 },
    startsOn: new Date(0),
    endsOn: new Date(0),
    venueCount: 1,
  });
  const leagueMatches = matches.filter((m) => m.stage === "GROUP").length;
  const knockoutMatches = matches.length - leagueMatches;
  const sizes = (groups.length > 0 ? groups : [{ ids: input.entryIds }]).map((g) => g.ids.length);
  const hasLeague = leagueMatches > 0;
  const perEntry = hasLeague
    ? { min: Math.min(...sizes) - 1, max: Math.max(...sizes) - 1 }
    : { min: 0, max: 0 };
  const total = matches.length;
  // About a match length each, less a little changeover time.
  const length = input.matchMinutes ?? DEFAULT_MATCH_MINUTES;
  const each = length >= 15 ? length - 5 : length;
  const boardHours = Math.round(((total * each) / 60) * 2) / 2;

  const noun = ENTRY_NOUN[input.entryType];
  const knockoutWord = input.format === "ROUND_ROBIN_THEN_FINAL" ? "final" : "knockout match";
  const parts = [`${input.entryIds.length} ${noun}s`];
  const matchPart = [
    hasLeague ? plural(leagueMatches, "league match") : null,
    knockoutMatches > 0
      ? knockoutWord === "final"
        ? "1 final"
        : plural(knockoutMatches, knockoutWord)
      : null,
  ]
    .filter(Boolean)
    .join(" + ");
  parts.push(matchPart);
  if (hasLeague) {
    const range =
      perEntry.min === perEntry.max ? `${perEntry.max}` : `${perEntry.min}–${perEntry.max}`;
    parts.push(`each ${noun} plays ${range}`);
  }
  const whole = Math.floor(boardHours);
  const amount = boardHours % 1 === 0 ? `${whole}` : `${whole === 0 ? "" : whole}½`;
  const unit = boardHours <= 1 ? "hour" : "hours";
  // "board time" for carrom: its venues are "Carrom 1", but the time is still on a board.
  const timeOn = input.sport === "CARROM" ? "board" : VENUE_NAME[input.sport].toLowerCase();
  parts.push(`about ${amount} ${unit} of ${timeOn} time`);

  return {
    leagueMatches,
    knockoutMatches,
    total,
    perEntry,
    boardHours,
    text: parts.join(" · "),
  };
}

// ───────────────────────── Public: seeds ─────────────────────────

export interface Placings {
  /** Entry ids in finishing order, by group name: { A: ["e1", "e2"], B: [...] } */
  groups: Record<string, string[]>;
  /** Entry ids in finishing order across the whole table (everyone plays everyone). */
  table?: string[];
}

/** Turns a seed ("A1", "2") into an entry id once the placings are known; null until then. */
export function resolveSeed(seed: string, placings: Placings): string | null {
  const grouped = /^([A-Z])(\d+)$/.exec(seed);
  if (grouped) return placings.groups[grouped[1]!]?.[Number(grouped[2]) - 1] ?? null;
  if (/^\d+$/.test(seed)) return placings.table?.[Number(seed) - 1] ?? null;
  return null;
}

// ───────────────────────── Public: reset list ─────────────────────────

/** The parts of a stored match the reset list reads. */
export interface BracketMatch {
  id: string;
  label: string | null;
  stage: Stage;
  status: MatchStatus;
  entryAId: string | null;
  entryBId: string | null;
  seedA: string | null;
  seedB: string | null;
  nextMatchId: string | null;
  nextSide: Side | null;
  winnerEntryId: string | null;
}

/** Who plays on one side after the reset: "Rohan", "Winner of QF 2", or a group seed. */
export type ResetSide =
  | { kind: "entry"; entryId: string }
  | { kind: "winnerOf"; matchId: string; label: string | null }
  | { kind: "seed"; seed: string };

export interface ResetItem {
  matchId: string;
  label: string | null;
  /** Has a result or is being scored: the result will be lost. */
  wasPlayed: boolean;
  a: ResetSide | null;
  b: ResetSide | null;
  /** UPCOMING when both sides are entries, otherwise WAITING. */
  status: "WAITING" | "UPCOMING";
}

/**
 * Matches that reset when an admin edits a knockout result so that a different entry goes
 * through (§10). The next match gets the new winner on the side the old winner held and loses
 * its own result; if that match had a winner, he went on to the match after it, which loses
 * his place and its result in turn, and so on. Nothing else changes. Same winner, or no
 * winner before, resets nothing. Group matches return an empty list; use
 * `resetsForGroupResultEdit` when the result may change who qualifies.
 *
 * `newWinnerEntryId` is the winner of the edited result (a walkover included).
 * Save the ids as `resetMatchIds` in the EDIT event.
 */
export function resetsForResultEdit(
  matches: BracketMatch[],
  matchId: string,
  newWinnerEntryId: string,
): ResetItem[] {
  const byId = new Map(matches.map((m) => [m.id, m]));
  const edited = byId.get(matchId);
  if (!edited || edited.stage !== "KNOCKOUT") return [];
  if (edited.winnerEntryId === null || edited.winnerEntryId === newWinnerEntryId) return [];

  const sideOf = (m: BracketMatch, side: Side): ResetSide | null => {
    const entryId = side === "A" ? m.entryAId : m.entryBId;
    if (entryId) return { kind: "entry", entryId };
    const feeder = matches.find((f) => f.nextMatchId === m.id && f.nextSide === side);
    if (feeder) return { kind: "winnerOf", matchId: feeder.id, label: feeder.label };
    const seed = side === "A" ? m.seedA : m.seedB;
    return seed ? { kind: "seed", seed } : null;
  };

  const items: ResetItem[] = [];
  let from = edited;
  let entering: ResetSide = { kind: "entry", entryId: newWinnerEntryId };
  while (from.nextMatchId && from.nextSide) {
    const next = byId.get(from.nextMatchId);
    if (!next) break;
    const fromSide = from.nextSide;
    const other: Side = fromSide === "A" ? "B" : "A";
    const mine = entering;
    const a = fromSide === "A" ? mine : sideOf(next, other);
    const b = fromSide === "B" ? mine : sideOf(next, other);
    items.push({
      matchId: next.id,
      label: next.label,
      wasPlayed: next.status === "LIVE" || next.status === "DONE" || next.status === "WALKOVER",
      a,
      b,
      status: a?.kind === "entry" && b?.kind === "entry" ? "UPCOMING" : "WAITING",
    });
    if (next.winnerEntryId === null) break;
    entering = { kind: "winnerOf", matchId: next.id, label: next.label };
    from = next;
  }
  return items;
}

/** A stored match the group-stage reset reads: bracket fields plus the score standings needs. */
export interface ResetMatch extends BracketMatch {
  /** False for a friendly added by hand (left out of the standings). */
  counts?: boolean;
  added?: boolean;
  bestOf: number;
  score: unknown;
}

export type { StandingsEntry };

const PLAYED: ReadonlySet<MatchStatus> = new Set(["LIVE", "DONE", "WALKOVER"]);

function wasPlayed(status: MatchStatus): boolean {
  return PLAYED.has(status);
}

function itemStatus(a: ResetSide | null, b: ResetSide | null): "WAITING" | "UPCOMING" {
  return a?.kind === "entry" && b?.kind === "entry" ? "UPCOMING" : "WAITING";
}

/** Finishing order per group ("A1") and across a single table ("2"), from computed standings. */
export function placingsFromStandings(rows: ReturnType<typeof computeStandings>): Placings {
  const groups: Record<string, string[]> = {};
  const table: string[] = [];
  for (const row of rows) {
    if (row.group) (groups[row.group] ??= []).push(row.entryId);
    else table.push(row.entryId);
  }
  return { groups, table: table.length ? table : undefined };
}

function asStandingsMatch(m: ResetMatch): StandingsMatch {
  return {
    stage: m.stage,
    status: m.status,
    bestOf: m.bestOf,
    entryAId: m.entryAId,
    entryBId: m.entryBId,
    winnerEntryId: m.winnerEntryId,
    score: m.score,
    counts: m.counts,
    added: m.added,
  };
}

function sideAfter(
  m: ResetMatch,
  side: Side,
  after: Placings,
  resetIds: Set<string>,
  matches: ResetMatch[],
): ResetSide | null {
  const seed = side === "A" ? m.seedA : m.seedB;
  if (seed) {
    const entryId = resolveSeed(seed, after);
    return entryId ? { kind: "entry", entryId } : { kind: "seed", seed };
  }
  const feeder = matches.find((f) => f.nextMatchId === m.id && f.nextSide === side);
  if (feeder) {
    if (resetIds.has(feeder.id) || !feeder.winnerEntryId) {
      return { kind: "winnerOf", matchId: feeder.id, label: feeder.label };
    }
    return { kind: "entry", entryId: feeder.winnerEntryId };
  }
  const entryId = side === "A" ? m.entryAId : m.entryBId;
  return entryId ? { kind: "entry", entryId } : null;
}

/**
 * Knockout matches that reset when an admin edits a group (or everyone-plays-everyone)
 * result and the placings used for seeds like "A1" or "2" change. Standings are computed
 * before and after the edit; each knockout match whose seed now resolves to a different
 * entry is reset, and if that match had a winner the walk continues through the matches
 * he went on to, the same way `resetsForResultEdit` does. Same qualifiers resets nothing.
 * A seed that was empty and now has a name is included so the slot can be filled.
 *
 * Leave whole-event withdrawal (§9.4) to a later decision; this only covers a result edit.
 */
export function resetsForGroupResultEdit(
  entries: StandingsEntry[],
  matches: ResetMatch[],
  editedMatchId: string,
  edit: { winnerEntryId: string; score?: unknown; status?: "DONE" | "WALKOVER" },
): ResetItem[] {
  const edited = matches.find((m) => m.id === editedMatchId);
  if (!edited || edited.stage !== "GROUP") return [];

  const afterMatch: ResetMatch = {
    ...edited,
    status: edit.status ?? "DONE",
    winnerEntryId: edit.winnerEntryId,
    score: edit.score !== undefined ? edit.score : edited.score,
  };
  const beforePlacings = placingsFromStandings(
    computeStandings(entries, matches.map(asStandingsMatch)),
  );
  const afterPlacings = placingsFromStandings(
    computeStandings(
      entries,
      matches.map((m) => asStandingsMatch(m.id === editedMatchId ? afterMatch : m)),
    ),
  );

  const resetIds = new Set<string>();
  for (const m of matches) {
    if (m.stage !== "KNOCKOUT") continue;
    for (const seed of [m.seedA, m.seedB]) {
      if (!seed) continue;
      if (resolveSeed(seed, beforePlacings) !== resolveSeed(seed, afterPlacings)) {
        resetIds.add(m.id);
      }
    }
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of resetIds) {
      const m = matches.find((x) => x.id === id);
      if (m?.winnerEntryId && m.nextMatchId && !resetIds.has(m.nextMatchId)) {
        resetIds.add(m.nextMatchId);
        grew = true;
      }
    }
  }

  return matches
    .filter((m) => resetIds.has(m.id))
    .map((m) => {
      const a = sideAfter(m, "A", afterPlacings, resetIds, matches);
      const b = sideAfter(m, "B", afterPlacings, resetIds, matches);
      return {
        matchId: m.id,
        label: m.label,
        wasPlayed: wasPlayed(m.status),
        a,
        b,
        status: itemStatus(a, b),
      };
    });
}

/**
 * The reset list for an edited result, in either stage. Group matches use standings
 * (before vs after) to see whether who qualifies changed; knockout matches follow
 * the winner through the bracket. Save the ids as `resetMatchIds` in the EDIT event.
 */
export function resetsForEdit(
  entries: StandingsEntry[],
  matches: ResetMatch[],
  matchId: string,
  newWinnerEntryId: string,
  newScore?: unknown,
): ResetItem[] {
  const edited = matches.find((m) => m.id === matchId);
  if (!edited) return [];
  if (edited.stage === "GROUP") {
    return resetsForGroupResultEdit(entries, matches, matchId, {
      winnerEntryId: newWinnerEntryId,
      score: newScore,
    });
  }
  return resetsForResultEdit(matches, matchId, newWinnerEntryId);
}

// ───────────────────────── Default scorers (10 Dec) ─────────────────────────

/**
 * Share a game's matches out between its default scorers. In time order, each match goes to
 * the scorer with the fewest matches in this game (then the fewest in the tournament), skipping
 * anyone who plays in it, or plays or scores in a match whose slot overlaps it.
 * A match nobody can take is left without a scorer (the admin page flags it).
 */
export function shareScorers(
  matches: { key: string; at: Date | null; people: string[] }[],
  scorerIds: string[],
  matchMinutes: number,
  busy: { at: Date; minutes?: number; people: string[]; scorerId?: string | null }[],
): Map<string, string> {
  const out = new Map<string, string>();
  if (!scorerIds.length) return out;
  const taken = new Map<string, [number, number][]>();
  const hold = (p: string, start: number, end: number) => {
    const list = taken.get(p) ?? [];
    list.push([start, end]);
    taken.set(p, list);
  };
  const load = new Map(scorerIds.map((s) => [s, 0]));
  const elsewhere = new Map(scorerIds.map((s) => [s, 0]));
  for (const b of busy) {
    const start = b.at.getTime();
    const end = start + (b.minutes ?? DEFAULT_MATCH_MINUTES) * 60_000;
    for (const p of b.people) hold(p, start, end);
    if (b.scorerId) {
      hold(b.scorerId, start, end);
      if (elsewhere.has(b.scorerId)) elsewhere.set(b.scorerId, elsewhere.get(b.scorerId)! + 1);
    }
  }
  const length = matchMinutes * 60_000;
  for (const m of matches) {
    if (!m.at) continue;
    for (const p of m.people) hold(p, m.at.getTime(), m.at.getTime() + length);
  }
  const ordered = [...matches].sort(
    (x, y) => (x.at?.getTime() ?? Infinity) - (y.at?.getTime() ?? Infinity),
  );
  for (const m of ordered) {
    const start = m.at?.getTime();
    const end = start === undefined ? undefined : start + length;
    const free = scorerIds.filter(
      (s) =>
        !m.people.includes(s) &&
        (start === undefined || !(taken.get(s) ?? []).some(([a, b]) => a < end! && start < b)),
    );
    if (!free.length) continue;
    const fewer = (s: string, best: string) =>
      load.get(s)! < load.get(best)! ||
      (load.get(s) === load.get(best) && elsewhere.get(s)! < elsewhere.get(best)!);
    const pick = free.reduce((best, s) => (fewer(s, best) ? s : best));
    out.set(m.key, pick);
    load.set(pick, load.get(pick)! + 1);
    if (start !== undefined) hold(pick, start, end!);
  }
  return out;
}
