/**
 * A game's rules (requirements §7: "the defaults are below; admins can edit them per event").
 * Pure. The game keeps its rules; each match keeps a copy from when it was made or last
 * changed before it started, so a rule edit never changes a match that has begun (§13).
 */
import { z } from "zod";
import { CARROM_TARGET, QUEEN_LIMIT } from "./carrom";
import { FOOSBALL_DECIDER_CAP, FOOSBALL_TARGET } from "./foosball";
import { PB_TARGET } from "./pickleball";
import { TT_TARGET } from "./table-tennis";

export type RuleSport = "TABLE_TENNIS" | "PICKLEBALL" | "FOOSBALL" | "CARROM";

export type BestOf = { group: number; knockout: number; final: number };
export type Stage = keyof BestOf;

/** The best-of rows a format plays. */
export const STAGES: Record<
  "KNOCKOUT" | "GROUPS_THEN_KNOCKOUT" | "ROUND_ROBIN" | "ROUND_ROBIN_THEN_FINAL" | "GROUPS",
  Stage[]
> = {
  KNOCKOUT: ["knockout", "final"],
  GROUPS_THEN_KNOCKOUT: ["group", "knockout", "final"],
  ROUND_ROBIN: ["group"],
  ROUND_ROBIN_THEN_FINAL: ["group", "final"],
  GROUPS: ["group"],
};

export type GameRules = {
  /** Points (goals for foosball) to win a game. */
  target: number;
  bestOf: BestOf;
  /** Foosball: the deciding game is won by 2, but this many goals wins outright. */
  deciderCap?: number;
  /** Carrom: the queen scores only while the round winner is below this. */
  queenLimit?: number;
};

/** What one match plays to: the game's rules without the best-of table. */
export type MatchRules = Omit<GameRules, "bestOf">;

export function defaultRules(sport: RuleSport): GameRules {
  switch (sport) {
    case "TABLE_TENNIS":
      return { target: TT_TARGET, bestOf: { group: 1, knockout: 3, final: 5 } };
    case "PICKLEBALL":
      return { target: PB_TARGET, bestOf: { group: 3, knockout: 3, final: 3 } };
    case "FOOSBALL":
      return {
        target: FOOSBALL_TARGET,
        bestOf: { group: 3, knockout: 3, final: 3 },
        deciderCap: FOOSBALL_DECIDER_CAP,
      };
    case "CARROM":
      return {
        target: CARROM_TARGET,
        bestOf: { group: 3, knockout: 3, final: 3 },
        queenLimit: QUEEN_LIMIT,
      };
  }
}

/** The range each number may take, for the editor's steppers and the server's check. */
export const LIMITS = {
  target: {
    TABLE_TENNIS: [5, 21],
    PICKLEBALL: [5, 21],
    FOOSBALL: [3, 10],
    CARROM: [11, 29],
  },
  bestOf: [1, 7],
} as const;

const odd = z
  .number()
  .int()
  .min(LIMITS.bestOf[0])
  .max(LIMITS.bestOf[1])
  .refine((n) => n % 2 === 1, "Best of must be an odd number.");

/** The server's check of an admin's rules. Every rule is required, and must hang together. */
export function rulesSchema(sport: RuleSport) {
  const [lo, hi] = LIMITS.target[sport];
  return z
    .object({
      target: z.number().int().min(lo).max(hi),
      bestOf: z.object({ group: odd, knockout: odd, final: odd }),
      deciderCap: z.number().int().optional(),
      queenLimit: z.number().int().optional(),
    })
    .transform((r): GameRules => {
      const out: GameRules = { target: r.target, bestOf: r.bestOf };
      if (sport === "FOOSBALL") out.deciderCap = r.deciderCap ?? r.target + 3;
      if (sport === "CARROM") out.queenLimit = r.queenLimit ?? r.target - 3;
      return out;
    })
    .refine(
      (r) =>
        r.deciderCap === undefined || (r.deciderCap > r.target && r.deciderCap <= r.target + 10),
      { message: "The decider cap must be above the goals per round.", path: ["deciderCap"] },
    )
    .refine((r) => r.queenLimit === undefined || (r.queenLimit >= 1 && r.queenLimit <= r.target), {
      message: "The queen limit can't be above the points per round.",
      path: ["queenLimit"],
    });
}

/**
 * A game's or match's stored rules, read tolerantly: anything missing or out of range falls
 * back to the sport default, so older rows (and rows with other keys) still read.
 */
export function rulesOf(sport: RuleSport, stored: unknown): GameRules {
  const base = defaultRules(sport);
  if (!stored || typeof stored !== "object") return base;
  const s = stored as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" ? v : undefined);
  const nested = s.bestOf && typeof s.bestOf === "object" ? (s.bestOf as Partial<BestOf>) : {};
  const target = num(s.target);
  const merged = {
    target: target ?? base.target,
    bestOf: {
      // The API's fixtures path stores these as groupBestOf / knockoutBestOf / finalBestOf.
      group: nested.group ?? num(s.groupBestOf) ?? base.bestOf.group,
      knockout: nested.knockout ?? num(s.knockoutBestOf) ?? base.bestOf.knockout,
      final: nested.final ?? num(s.finalBestOf) ?? base.bestOf.final,
    },
    // With a stored target but no linked limit, the schema derives one from that target.
    deciderCap: num(s.deciderCap) ?? (target === undefined ? base.deciderCap : undefined),
    queenLimit: num(s.queenLimit) ?? (target === undefined ? base.queenLimit : undefined),
  };
  const parsed = rulesSchema(sport).safeParse(merged);
  return parsed.success ? parsed.data : base;
}

/** The rules one match is played under, from its stored copy. */
export function matchRulesOf(sport: RuleSport, stored: unknown): MatchRules {
  const { bestOf, ...rest } = rulesOf(sport, stored);
  void bestOf;
  return rest;
}

const WORD: Record<RuleSport, string> = {
  TABLE_TENNIS: "Rounds",
  PICKLEBALL: "Rounds",
  FOOSBALL: "Rounds",
  CARROM: "Rounds",
};

function bestOfText(b: BestOf, short: boolean): string {
  if (b.group === b.knockout && b.knockout === b.final) return `best of ${b.group}`;
  if (short) {
    return b.knockout === b.final
      ? `best of ${b.knockout}`
      : `best of ${b.knockout}, final ${b.final}`;
  }
  const one = (n: number) => (n === 1 ? "1 round" : `best of ${n}`);
  if (b.knockout === b.final) return `groups ${one(b.group)}, knockout ${one(b.knockout)}`;
  if (b.group === b.knockout) return `${one(b.knockout)}, final ${one(b.final)}`;
  return `groups ${one(b.group)}, knockout ${one(b.knockout)}, final ${one(b.final)}`;
}

/** The "Rules & scoring" line, desktop and phone: "Rounds to 11 · win by 2 · …". */
export function rulesText(sport: RuleSport, r: GameRules): { long: string; short: string } {
  const to = `${WORD[sport]} to ${r.target}`;
  const toShort = `To ${r.target}`;
  switch (sport) {
    case "TABLE_TENNIS":
      return {
        long: `${to} · win by 2 · ${bestOfText(r.bestOf, false)}`,
        short: `${toShort} · win by 2 · ${bestOfText(r.bestOf, true)}`,
      };
    case "PICKLEBALL":
      return {
        long: `${to} · win by 2 · ${bestOfText(r.bestOf, false)} · side-out scoring`,
        short: `${toShort} · win by 2 · ${bestOfText(r.bestOf, true)}`,
      };
    case "FOOSBALL":
      return {
        long: `${to} · ${bestOfText(r.bestOf, false)} · decider won by 2, up to ${r.deciderCap}`,
        short: `${toShort} · ${bestOfText(r.bestOf, true)} · decider max ${r.deciderCap}`,
      };
    case "CARROM":
      return {
        long: `${to} · ${bestOfText(r.bestOf, false)} · a foul costs 1 point${
          r.queenLimit !== QUEEN_LIMIT || r.target !== CARROM_TARGET
            ? ` · queen counts below ${r.queenLimit}`
            : ""
        }`,
        short: `${toShort} · ${bestOfText(r.bestOf, true)} · foul −1`,
      };
  }
}
