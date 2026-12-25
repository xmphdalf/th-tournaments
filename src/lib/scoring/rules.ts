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
import { CRICKET_BOWLER_OVERS, CRICKET_OVERS, CRICKET_PLAYERS } from "./cricket";

export type RuleSport = "TABLE_TENNIS" | "PICKLEBALL" | "FOOSBALL" | "CARROM" | "CRICKET";

/** Best of per stage. `semi`: the round before the final (decided 10 Dec). */
export type BestOf = { group: number; knockout: number; semi: number; final: number };
export type Stage = keyof BestOf;

/** The best-of rows a format plays. */
export const STAGES: Record<
  "KNOCKOUT" | "GROUPS_THEN_KNOCKOUT" | "ROUND_ROBIN" | "ROUND_ROBIN_THEN_FINAL" | "GROUPS",
  Stage[]
> = {
  KNOCKOUT: ["knockout", "semi", "final"],
  GROUPS_THEN_KNOCKOUT: ["group", "knockout", "semi", "final"],
  ROUND_ROBIN: ["group"],
  ROUND_ROBIN_THEN_FINAL: ["group", "final"],
  GROUPS: ["group"],
};

export type GameRules = {
  /** Points (goals for foosball) to win a game. Cricket: overs per innings. */
  target: number;
  bestOf: BestOf;
  /** Foosball: the deciding game is won by 2, but this many goals wins outright. */
  deciderCap?: number;
  /** Carrom: the queen scores only while the round winner is below this. */
  queenLimit?: number;
  /**
   * Carrom (10 Dec): the scorer only picks who won each round. No boards, points, queen or
   * fouls are counted; a round is recorded as 1–0.
   */
  pickWinner?: boolean;
  /** Cricket: players per side who bat (the squad can be bigger). */
  players?: number;
  /** Cricket: most overs one bowler may bowl in an innings; 0 is no limit. */
  bowlerOvers?: number;
  /** Cricket: the last batter bats on alone once everyone else is out. */
  lastBatter?: boolean;
};

/** What one match plays to: the game's rules without the best-of table. */
export type MatchRules = Omit<GameRules, "bestOf">;

export function defaultRules(sport: RuleSport): GameRules {
  switch (sport) {
    case "TABLE_TENNIS":
      return { target: TT_TARGET, bestOf: { group: 1, knockout: 3, semi: 3, final: 5 } };
    case "PICKLEBALL":
      return { target: PB_TARGET, bestOf: { group: 3, knockout: 3, semi: 3, final: 3 } };
    case "FOOSBALL":
      return {
        target: FOOSBALL_TARGET,
        bestOf: { group: 3, knockout: 3, semi: 3, final: 3 },
        deciderCap: FOOSBALL_DECIDER_CAP,
      };
    case "CARROM":
      return {
        target: CARROM_TARGET,
        bestOf: { group: 3, knockout: 3, semi: 3, final: 3 },
        queenLimit: QUEEN_LIMIT,
        pickWinner: false,
      };
    case "CRICKET":
      // A cricket match is one match: two innings, and a super over if it's level.
      return {
        target: CRICKET_OVERS,
        bestOf: { group: 1, knockout: 1, semi: 1, final: 1 },
        players: CRICKET_PLAYERS,
        bowlerOvers: CRICKET_BOWLER_OVERS,
        lastBatter: false,
      };
  }
}

/**
 * The rules a game starts set-up with when it has never been set up (10 Dec). Carrom: the
 * scorer picks each round's winner; knockout matches are 1 round, semi-finals and final best
 * of 3. A game set up before keeps `defaultRules` even with nothing stored.
 */
export function newGameRules(sport: RuleSport): GameRules {
  if (sport !== "CARROM") return defaultRules(sport);
  return {
    ...defaultRules(sport),
    bestOf: { group: 3, knockout: 1, semi: 3, final: 3 },
    pickWinner: true,
  };
}

/** A game's rules for set-up: the new-game defaults until it has been set up or saved. */
export function setupRulesOf(
  sport: RuleSport,
  game: { rules: unknown; startsOn: Date | null },
): GameRules {
  return game.rules == null && !game.startsOn ? newGameRules(sport) : rulesOf(sport, game.rules);
}

/** The range each number may take, for the editor's steppers and the server's check. */
export const LIMITS = {
  target: {
    TABLE_TENNIS: [5, 21],
    PICKLEBALL: [5, 21],
    FOOSBALL: [3, 10],
    CARROM: [11, 29],
    CRICKET: [1, 50],
  },
  bestOf: [1, 7],
  /** Cricket: players per side, and overs a bowler may bowl (0 = no limit). */
  players: [2, 15],
  bowlerOvers: [0, 25],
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
      bestOf: z.object({ group: odd, knockout: odd, semi: odd.optional(), final: odd }),
      deciderCap: z.number().int().optional(),
      queenLimit: z.number().int().optional(),
      pickWinner: z.boolean().optional(),
      players: z.number().int().min(LIMITS.players[0]).max(LIMITS.players[1]).optional(),
      bowlerOvers: z
        .number()
        .int()
        .min(LIMITS.bowlerOvers[0])
        .max(LIMITS.bowlerOvers[1])
        .optional(),
      lastBatter: z.boolean().optional(),
    })
    .transform((r): GameRules => {
      const out: GameRules = {
        target: r.target,
        bestOf: { ...r.bestOf, semi: r.bestOf.semi ?? r.bestOf.knockout },
      };
      if (sport === "CRICKET") {
        // One match each time: the best-of rows don't apply.
        out.bestOf = { group: 1, knockout: 1, semi: 1, final: 1 };
        out.players = r.players ?? CRICKET_PLAYERS;
        out.bowlerOvers = r.bowlerOvers ?? CRICKET_BOWLER_OVERS;
        out.lastBatter = r.lastBatter ?? false;
      }
      if (sport === "FOOSBALL") out.deciderCap = r.deciderCap ?? r.target + 3;
      if (sport === "CARROM") {
        out.queenLimit = r.queenLimit ?? r.target - 3;
        out.pickWinner = r.pickWinner ?? false;
      }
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
 * Nothing stored, or unreadable: the sport's points rules (never pick-the-winner, so a match
 * scored by boards always replays). Stored rules without `pickWinner` keep points scoring.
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
      // Rules stored before semis had their own row played them like the knockout.
      semi: nested.semi ?? nested.knockout ?? num(s.knockoutBestOf) ?? base.bestOf.semi,
      final: nested.final ?? num(s.finalBestOf) ?? base.bestOf.final,
    },
    pickWinner: s.pickWinner === true,
    // With a stored target but no linked limit, the schema derives one from that target.
    deciderCap: num(s.deciderCap) ?? (target === undefined ? base.deciderCap : undefined),
    queenLimit: num(s.queenLimit) ?? (target === undefined ? base.queenLimit : undefined),
    players: num(s.players),
    bowlerOvers: num(s.bowlerOvers),
    lastBatter: s.lastBatter === true,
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
  CRICKET: "Overs",
};

function bestOfText(b: BestOf, short: boolean, groups = true): string {
  const one = (n: number) => (n === 1 ? "1 round" : `best of ${n}`);
  if (b.group === b.knockout && b.knockout === b.semi && b.semi === b.final) return one(b.group);
  // Knockout rows, folding equal neighbours: "1 round, semis and final best of 3".
  const ko =
    b.knockout === b.semi && b.semi === b.final
      ? one(b.knockout)
      : b.semi === b.final
        ? `${one(b.knockout)}, semis and final ${one(b.final)}`
        : b.knockout === b.semi
          ? short && b.knockout > 1 && b.final > 1
            ? `best of ${b.knockout}, final ${b.final}`
            : `${one(b.knockout)}, final ${one(b.final)}`
          : `${one(b.knockout)}, semis ${one(b.semi)}, final ${one(b.final)}`;
  if (short || !groups) return ko;
  if (b.group === b.knockout) return ko;
  return `groups ${one(b.group)}, knockout ${ko}`;
}

/** The "Rules & scoring" line, desktop and phone: "Rounds to 11 · win by 2 · …". */
export function rulesText(
  sport: RuleSport,
  r: GameRules,
  /** The game's format, when known: a knockout-only game doesn't mention groups. */
  format?: keyof typeof STAGES | null,
): { long: string; short: string } {
  const groups = !format || STAGES[format].includes("group");
  const to = `${WORD[sport]} to ${r.target}`;
  const toShort = `To ${r.target}`;
  switch (sport) {
    case "TABLE_TENNIS":
      return {
        long: `${to} · win by 2 · ${bestOfText(r.bestOf, false, groups)}`,
        short: `${toShort} · win by 2 · ${bestOfText(r.bestOf, true)}`,
      };
    case "PICKLEBALL":
      return {
        long: `${to} · win by 2 · ${bestOfText(r.bestOf, false, groups)} · side-out scoring`,
        short: `${toShort} · win by 2 · ${bestOfText(r.bestOf, true)}`,
      };
    case "FOOSBALL":
      return {
        long: `${to} · ${bestOfText(r.bestOf, false, groups)} · decider won by 2, up to ${r.deciderCap}`,
        short: `${toShort} · ${bestOfText(r.bestOf, true)} · decider max ${r.deciderCap}`,
      };
    case "CARROM":
      if (r.pickWinner)
        return {
          long: `Pick the winner · ${bestOfText(r.bestOf, false, groups)}`,
          short: `Pick the winner · ${bestOfText(r.bestOf, true)}`,
        };
      return {
        long: `${to} · ${bestOfText(r.bestOf, false, groups)} · a foul costs 1 point${
          r.queenLimit !== QUEEN_LIMIT || r.target !== CARROM_TARGET
            ? ` · queen counts below ${r.queenLimit}`
            : ""
        }`,
        short: `${toShort} · ${bestOfText(r.bestOf, true)} · foul −1`,
      };
    case "CRICKET":
      return { long: cricketLine(r, true), short: cricketLine(r, false) };
  }
}

/** "10 overs a side · 8 players · 2 overs a bowler · last batter bats alone · super over if tied". */
export function cricketLine(r: GameRules | MatchRules, long: boolean): string {
  const overs = `${r.target} ${r.target === 1 ? "over" : "overs"} a side`;
  const players = `${r.players ?? CRICKET_PLAYERS} players`;
  if (!long) return `${overs} · ${players}`;
  const limit = r.bowlerOvers ?? CRICKET_BOWLER_OVERS;
  return [
    overs,
    players,
    limit > 0 ? `${limit} ${limit === 1 ? "over" : "overs"} a bowler` : null,
    r.lastBatter ? "last batter bats alone" : null,
    "super over if tied",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * How long matches are, for the view-only link's game line (23 Dec): "best of 3 rounds, final best
 * of 5", "pick the winner · 1 round, semis and final best of 3", "best of 3, decider to 8".
 */
export function playLine(
  sport: RuleSport,
  r: GameRules,
  format?: keyof typeof STAGES | null,
): string {
  const stages = format ? STAGES[format] : STAGES.GROUPS_THEN_KNOCKOUT;
  const { group, final } = r.bestOf;
  const one = (n: number) => (n === 1 ? "1 round" : `best of ${n}`);
  // Only the stages the format has: a league has no knockout, and no "groups" to name.
  const best = stages.includes("knockout")
    ? bestOfText(r.bestOf, false, stages.includes("group"))
    : stages.includes("final") && final !== group
      ? `${one(group)}, final ${one(final)}`
      : one(group);
  if (sport === "FOOSBALL")
    return /best of/.test(best) ? `${best}, decider to ${r.deciderCap}` : best;
  if (sport === "CARROM") return r.pickWinner ? `pick the winner · ${best}` : best;
  if (sport === "CRICKET") return cricketLine(r, false);
  return best.replace(/^(best of \d+)/, "$1 rounds");
}

/** Pick-the-winner rounds are recorded 1–0 (10 Dec): every round must be exactly that. */
export function pickRoundsOk(games: { a: number; b: number }[]): boolean {
  return games.every((g) => (g.a === 1 && g.b === 0) || (g.a === 0 && g.b === 1));
}
