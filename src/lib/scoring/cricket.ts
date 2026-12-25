/**
 * Cricket, ball by ball (box cricket defaults). Pure: no DB, no React.
 *
 * The whole cricket score is one JSON value (`CricketScore`), rebuilt from the match's events by
 * the one event reducer (./reduce.ts): it is what Match.score.cricket holds, what the scorer pad
 * shows and what the site's scorecards read. Every rule lives here.
 *
 * - A match is two innings. The side batting second chases a target (first innings + 1).
 * - An innings ends by itself when its overs are bowled, its batters are all out or the target is
 *   reached. The scorer then starts the next innings (GAME_END), as other sports start a round.
 * - A tie goes to a super over: one over a side, two wickets; the side that batted second bats
 *   first. A tied super over is played again, so every match ends with a winner (standings and
 *   brackets need one).
 * - Wide and no-ball: 1 run each and the ball is bowled again. Byes and leg byes go to the team,
 *   not the batter or the bowler.
 * - Simple mode records the team's runs, extras and wickets only. Detailed adds who bats and who
 *   bowls (each ball names them), so it also builds the batting and bowling cards. Both store the
 *   same team score for the same balls (requirements §8).
 */
import { other, type Side } from "./types";

export type Extra = "WD" | "NB" | "B" | "LB";

/** How a batter was out. OUT: a wicket recorded in Simple, where how isn't asked. */
export type WicketKind = "BOWLED" | "CAUGHT" | "LBW" | "RUN_OUT" | "STUMPED" | "HIT_WICKET" | "OUT";

export const WICKET_KINDS: WicketKind[] = [
  "BOWLED",
  "CAUGHT",
  "LBW",
  "RUN_OUT",
  "STUMPED",
  "HIT_WICKET",
];

/** "Caught", "Run out": the scorer's words for each. */
export const WICKET_NAME: Record<WicketKind, string> = {
  BOWLED: "Bowled",
  CAUGHT: "Caught",
  LBW: "LBW",
  RUN_OUT: "Run out",
  STUMPED: "Stumped",
  HIT_WICKET: "Hit wicket",
  OUT: "Out",
};

/** The bowler gets the wicket for these (not for a run out). */
const BOWLER_WICKET = new Set<WicketKind>(["BOWLED", "CAUGHT", "LBW", "STUMPED", "HIT_WICKET"]);

/** What can end a batter's innings on a wide, a no-ball or a bye (Laws of Cricket). */
const OUT_ON: Record<Extra, WicketKind[]> = {
  WD: ["STUMPED", "RUN_OUT", "HIT_WICKET", "OUT"],
  NB: ["RUN_OUT", "OUT"],
  B: ["RUN_OUT", "OUT"],
  LB: ["RUN_OUT", "OUT"],
};

/** One delivery, as the BALL event stores it. Player ids only in Detailed. */
export interface Ball {
  /** Runs off the bat, credited to the batter: 0 to 7 (overthrows can make 5 or 7). */
  runs: number;
  extra?: Extra;
  /**
   * Byes or leg byes run (B, LB: 1 to 7); runs taken on a wide or a no-ball besides its own
   * penalty run (WD, NB: 0 to 7). Never set without an extra.
   */
  extraRuns?: number;
  wicket?: {
    kind: WicketKind;
    /** Run out only: who was out. Anything else is the striker. */
    out?: "STRIKER" | "NON_STRIKER";
    /** Who caught it, ran them out or stumped them (Detailed, optional). */
    fielder?: string;
  };
  striker?: string;
  /** Left out only when the last batter bats alone. */
  nonStriker?: string;
  bowler?: string;
}

/** A match's cricket rules. Box cricket defaults; the admin sets them per game. */
export interface CricketRules {
  /** Overs per innings. */
  overs: number;
  /** Players per side who bat (the squad can be bigger). */
  players: number;
  /** Most overs one bowler may bowl in an innings. 0: no limit. */
  bowlerOvers: number;
  /** The last batter bats on alone once everyone else is out. */
  lastBatter: boolean;
}

export const CRICKET_OVERS = 10;
export const CRICKET_PLAYERS = 8;
export const CRICKET_BOWLER_OVERS = 2;
export const BALLS_PER_OVER = 6;
/** Penalty run for a wide or a no-ball. */
export const PENALTY = 1;
export const SUPER_OVER_WICKETS = 2;

export const CRICKET_DEFAULTS: CricketRules = {
  overs: CRICKET_OVERS,
  players: CRICKET_PLAYERS,
  bowlerOvers: CRICKET_BOWLER_OVERS,
  lastBatter: false,
};

export interface BatterLine {
  id: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  /** Null while not out (still in, or retired before the end). */
  out: { kind: WicketKind; bowler?: string; fielder?: string } | null;
}

export interface BowlerLine {
  id: string;
  /** Legal balls bowled. */
  balls: number;
  /** Runs charged to the bowler: off the bat, wides and no-balls (not byes or leg byes). */
  runs: number;
  wickets: number;
  maidens: number;
  wides: number;
  noBalls: number;
}

export interface Innings {
  batting: Side;
  runs: number;
  wickets: number;
  /** Legal balls bowled. */
  balls: number;
  extras: { wd: number; nb: number; b: number; lb: number };
  /** Legal balls the innings may last. */
  maxBalls: number;
  /** Wickets that end the innings. */
  allOut: number;
  /** Runs needed to win, when chasing. */
  target: number | null;
  superOver: boolean;
  closed: boolean;
  /** Batting card, in order of coming in (Detailed balls only). */
  batters: BatterLine[];
  bowlers: BowlerLine[];
  /** Fall of wickets: score and legal balls when each wicket fell. */
  fow: { wicket: number; runs: number; balls: number; batter?: string }[];
  /** Ball labels, one list per over: ["1", "4", "wd", "W", "0", "2", "6"]. */
  overs: string[][];
  /**
   * Who is in for the next ball (Detailed): the pad shows them and asks for whoever is missing
   * (after a wicket, a new bowler each over, or after Simple balls, where nobody is tracked).
   */
  crease: {
    striker: string | null;
    nonStriker: string | null;
    bowler: string | null;
    /** Bowled the last full over: can't bowl the next one. */
    lastBowler: string | null;
  };
  /** Runs charged in the over so far, and its bowler ("" if it changed or wasn't tracked): maidens. */
  overRuns: number;
  overBowler: string;
}

export interface CricketScore {
  innings: Innings[];
  /** Who won the toss, when the scorer said. The side batting first is innings[0].batting. */
  toss?: Side;
}

/** Each side's squad (person ids), when known: who may bat, bowl and field. */
export type Teams = { A: string[]; B: string[] };

/** A cricket rule was broken by an event. Mapped to ScoringError by the reducer. */
export class CricketError extends Error {}

const sizeOf = (teams: Teams | undefined, side: Side) => (teams ? teams[side].length : 0);

/** How many bat: the players per side, or the whole squad when it's smaller. */
export function battersFor(rules: CricketRules, teams: Teams | undefined, side: Side): number {
  const squad = sizeOf(teams, side);
  return squad > 0 ? Math.max(1, Math.min(rules.players, squad)) : rules.players;
}

function allOutFor(
  rules: CricketRules,
  teams: Teams | undefined,
  side: Side,
  superOver: boolean,
): number {
  const n = battersFor(rules, teams, side);
  if (superOver) return Math.max(1, Math.min(SUPER_OVER_WICKETS, n - 1));
  return rules.lastBatter ? n : Math.max(1, n - 1);
}

function newInnings(
  rules: CricketRules,
  teams: Teams | undefined,
  batting: Side,
  superOver: boolean,
  target: number | null,
): Innings {
  return {
    batting,
    runs: 0,
    wickets: 0,
    balls: 0,
    extras: { wd: 0, nb: 0, b: 0, lb: 0 },
    maxBalls: (superOver ? 1 : rules.overs) * BALLS_PER_OVER,
    allOut: allOutFor(rules, teams, batting, superOver),
    target,
    superOver,
    closed: false,
    batters: [],
    bowlers: [],
    fow: [],
    overs: [],
    crease: { striker: null, nonStriker: null, bowler: null, lastBowler: null },
    overRuns: 0,
    overBowler: "",
  };
}

export function start(
  rules: CricketRules,
  teams: Teams | undefined,
  battingFirst: Side,
  toss?: Side,
): CricketScore {
  return {
    innings: [newInnings(rules, teams, battingFirst, false, null)],
    ...(toss ? { toss } : {}),
  };
}

export const current = (s: CricketScore): Innings | null => {
  const last = s.innings.at(-1);
  return last && !last.closed ? last : null;
};

/**
 * The winner once the result is settled on the pad: the last pair of innings is complete and
 * not level (a level pair needs a super over). Null otherwise.
 */
export function decided(s: CricketScore): Side | null {
  const n = s.innings.length;
  if (n < 2 || n % 2 === 1) return null;
  const x = s.innings[n - 2]!;
  const y = s.innings[n - 1]!;
  if (!x.closed || !y.closed || x.runs === y.runs) return null;
  return x.runs > y.runs ? x.batting : y.batting;
}

/** Both innings (or the last super over) are done and level: a super over comes next. */
export function tied(s: CricketScore): boolean {
  const n = s.innings.length;
  if (n < 2 || n % 2 === 1) return false;
  const x = s.innings[n - 2]!;
  const y = s.innings[n - 1]!;
  return x.closed && y.closed && x.runs === y.runs;
}

/** "Start innings 2" / "Start the super over": what the next innings is, or null if none. */
export function nextInningsKind(s: CricketScore): "second" | "super" | "super-second" | null {
  const last = s.innings.at(-1);
  if (!last || !last.closed || decided(s)) return null;
  const n = s.innings.length;
  if (n === 1) return "second";
  if (n % 2 === 1) return "super-second";
  return tied(s) ? "super" : null;
}

/** Start the next innings after "Innings 1 over" (or a tie). Throws CricketError when none. */
export function nextInnings(
  s: CricketScore,
  rules: CricketRules,
  teams: Teams | undefined,
): CricketScore {
  const kind = nextInningsKind(s);
  const last = s.innings.at(-1);
  if (!kind || !last) throw new CricketError("There is no next innings to start.");
  let next: Innings;
  if (kind === "super") {
    // The side that batted second bats first in the super over (and again in each one after).
    next = newInnings(rules, teams, last.batting, true, null);
  } else {
    next = newInnings(rules, teams, other(last.batting), last.superOver, last.runs + 1);
  }
  return { ...s, innings: [...s.innings, next] };
}

/** The ball on its own makes sense: runs in range, extras and wickets that can go together. */
function check(ball: Ball) {
  const int = (n: unknown, lo: number, hi: number) =>
    typeof n === "number" && Number.isInteger(n) && n >= lo && n <= hi;
  if (!int(ball.runs, 0, 7)) throw new CricketError("Runs off the bat are 0 to 7.");
  const extraRuns = ball.extraRuns ?? 0;
  if (!int(extraRuns, 0, 7)) throw new CricketError("Extra runs are 0 to 7.");
  if (!ball.extra && extraRuns) throw new CricketError("Extra runs need an extra.");
  if ((ball.extra === "B" || ball.extra === "LB") && (ball.runs > 0 || extraRuns < 1))
    throw new CricketError("Byes and leg byes are runs not off the bat: 1 to 7.");
  if (ball.extra === "WD" && ball.runs > 0)
    throw new CricketError("A wide can't have runs off the bat.");
  const w = ball.wicket;
  if (w) {
    if (ball.extra && !OUT_ON[ball.extra].includes(w.kind)) {
      throw new CricketError(
        ball.extra === "NB"
          ? "On a no-ball a batter can only be run out."
          : ball.extra === "WD"
            ? "On a wide a batter can only be stumped, run out or out hit wicket."
            : "On a bye or leg bye a batter can only be run out.",
      );
    }
    if (w.out === "NON_STRIKER" && w.kind !== "RUN_OUT" && w.kind !== "OUT")
      throw new CricketError("Only a run out can dismiss the non-striker.");
  }
}

/** The label a ball gets in the over: "4", "wd", "nb+4", "2lb", "W", "1 RO". */
export function ballLabel(ball: Ball): string {
  const n = ball.extraRuns ?? 0;
  const parts: string[] = [];
  if (ball.extra === "WD") parts.push(n ? `wd+${n}` : "wd");
  else if (ball.extra === "NB") parts.push(ball.runs + n ? `nb+${ball.runs + n}` : "nb");
  else if (ball.extra === "B") parts.push(`${n}b`);
  else if (ball.extra === "LB") parts.push(`${n}lb`);
  else if (ball.runs > 0 || !ball.wicket) parts.push(String(ball.runs));
  if (ball.wicket) parts.push(ball.wicket.kind === "RUN_OUT" ? "RO" : "W");
  return parts.join(" ");
}

const legal = (ball: Ball) => ball.extra !== "WD" && ball.extra !== "NB";

/** Overs bowled from completed legal balls: 32 balls → "5.2". */
export function oversText(balls: number): string {
  const full = Math.floor(balls / BALLS_PER_OVER);
  const rest = balls % BALLS_PER_OVER;
  return rest ? `${full}.${rest}` : String(full);
}

/** Overs a bowler has bowled in full. */
const fullOvers = (b: BowlerLine | undefined) => Math.floor((b?.balls ?? 0) / BALLS_PER_OVER);

function updateLine<T extends { id: string }>(
  list: T[],
  id: string,
  make: () => T,
  f: (x: T) => T,
) {
  const i = list.findIndex((x) => x.id === id);
  if (i === -1) return [...list, f(make())];
  return list.map((x, j) => (j === i ? f(x) : x));
}

const newBatter = (id: string): BatterLine => ({
  id,
  runs: 0,
  balls: 0,
  fours: 0,
  sixes: 0,
  out: null,
});
const newBowler = (id: string): BowlerLine => ({
  id,
  balls: 0,
  runs: 0,
  wickets: 0,
  maidens: 0,
  wides: 0,
  noBalls: 0,
});

/** Who may bowl the next over: not last over's bowler, and under the limit when others are. */
export function canBowl(
  inn: Innings,
  rules: CricketRules,
  bowling: string[],
  id: string,
): { ok: true } | { ok: false; why: string } {
  if (inn.crease.bowler === id) return { ok: true };
  if (inn.crease.lastBowler === id && bowling.length > 1)
    return { ok: false, why: "bowled the last over" };
  if (rules.bowlerOvers > 0 && !inn.superOver) {
    const done = fullOvers(inn.bowlers.find((b) => b.id === id));
    if (done >= rules.bowlerOvers) {
      // Only when someone else may still bowl: a small squad never gets stuck.
      const others = bowling.filter(
        (p) =>
          p !== id &&
          p !== inn.crease.lastBowler &&
          fullOvers(inn.bowlers.find((b) => b.id === p)) < rules.bowlerOvers,
      );
      if (others.length > 0)
        return {
          ok: false,
          why: `has bowled ${rules.bowlerOvers} ${rules.bowlerOvers === 1 ? "over" : "overs"}`,
        };
    }
  }
  return { ok: true };
}

/** Ids already out in this innings. */
const outIds = (inn: Innings) => new Set(inn.batters.filter((b) => b.out).map((b) => b.id));

/** The last batter bats alone: no non-striker. */
export function batsAlone(inn: Innings, rules: CricketRules, teams: Teams | undefined): boolean {
  if (inn.superOver) return false;
  return rules.lastBatter && inn.wickets === battersFor(rules, teams, inn.batting) - 1;
}

function checkPlayers(
  inn: Innings,
  ball: Ball,
  rules: CricketRules,
  teams: Teams | undefined,
  detailed: boolean,
) {
  const any = ball.striker || ball.nonStriker || ball.bowler || ball.wicket?.fielder;
  if (!any && !detailed) return;
  const alone = batsAlone(inn, rules, teams);
  if (!ball.striker) throw new CricketError("Pick who is on strike.");
  if (!ball.nonStriker && !alone) throw new CricketError("Pick the batter at the other end.");
  if (!ball.bowler) throw new CricketError("Pick who is bowling.");
  if (ball.nonStriker && ball.nonStriker === ball.striker)
    throw new CricketError("Pick two different batters.");
  const out = outIds(inn);
  if (out.has(ball.striker) || (ball.nonStriker && out.has(ball.nonStriker)))
    throw new CricketError("That batter is already out.");
  if (teams) {
    const bat = teams[inn.batting];
    const bowl = teams[other(inn.batting)];
    if (
      bat.length &&
      (!bat.includes(ball.striker) || (ball.nonStriker && !bat.includes(ball.nonStriker)))
    )
      throw new CricketError("Batters come from the batting side.");
    if (bowl.length && !bowl.includes(ball.bowler))
      throw new CricketError("The bowler comes from the fielding side.");
    if (bowl.length && ball.wicket?.fielder && !bowl.includes(ball.wicket.fielder))
      throw new CricketError("The fielder comes from the fielding side.");
    // A new batter can come in only while fewer than the players per side have batted.
    const batted = new Set(inn.batters.map((b) => b.id));
    const fresh = [ball.striker, ball.nonStriker].filter((p): p is string => !!p && !batted.has(p));
    if (batted.size + fresh.length > battersFor(rules, teams, inn.batting))
      throw new CricketError(`Only ${rules.players} players a side bat.`);
    if (bowl.length) {
      const can = canBowl(inn, rules, bowl, ball.bowler);
      if (!can.ok) throw new CricketError(`That bowler ${can.why}.`);
    }
  } else if (inn.crease.lastBowler === ball.bowler && inn.crease.bowler !== ball.bowler) {
    throw new CricketError("That bowler bowled the last over.");
  }
}

/** Apply one ball to the innings in play. Throws CricketError when it isn't allowed. */
export function bowl(
  s: CricketScore,
  ball: Ball,
  rules: CricketRules,
  teams: Teams | undefined,
  detailed: boolean,
): CricketScore {
  const inn = current(s);
  if (!inn) {
    throw new CricketError(
      decided(s)
        ? "The match is over. Finish & publish the result."
        : "This innings is over. Start the next innings.",
    );
  }
  check(ball);
  checkPlayers(inn, ball, rules, teams, detailed);

  const extraRuns = ball.extraRuns ?? 0;
  const penalty = ball.extra === "WD" || ball.extra === "NB" ? PENALTY : 0;
  const teamRuns = ball.runs + extraRuns + penalty;
  const isLegal = legal(ball);
  const charged =
    ball.runs +
    (ball.extra === "WD" ? penalty + extraRuns : 0) +
    (ball.extra === "NB" ? penalty : 0);

  const extras = { ...inn.extras };
  if (ball.extra === "WD") extras.wd += penalty + extraRuns;
  if (ball.extra === "NB") {
    extras.nb += penalty;
    extras.b += extraRuns; // byes off a no-ball
  }
  if (ball.extra === "B") extras.b += extraRuns;
  if (ball.extra === "LB") extras.lb += extraRuns;

  let batters = inn.batters;
  let bowlers = inn.bowlers;
  const tracked = !!ball.striker && !!ball.bowler;
  if (tracked) {
    for (const id of [ball.striker!, ball.nonStriker].filter((p): p is string => !!p))
      if (!batters.some((b) => b.id === id)) batters = [...batters, newBatter(id)];
    batters = updateLine(
      batters,
      ball.striker!,
      () => newBatter(ball.striker!),
      (b) => ({
        ...b,
        runs: b.runs + ball.runs,
        balls: b.balls + (ball.extra === "WD" ? 0 : 1),
        fours: b.fours + (ball.runs === 4 ? 1 : 0),
        sixes: b.sixes + (ball.runs === 6 ? 1 : 0),
      }),
    );
    bowlers = updateLine(
      bowlers,
      ball.bowler!,
      () => newBowler(ball.bowler!),
      (b) => ({
        ...b,
        balls: b.balls + (isLegal ? 1 : 0),
        runs: b.runs + charged,
        wides: b.wides + (ball.extra === "WD" ? 1 : 0),
        noBalls: b.noBalls + (ball.extra === "NB" ? 1 : 0),
      }),
    );
  }

  // The over's tally, for maidens: a new over starts once the last one has six legal balls.
  const lastOver = inn.overs.at(-1);
  const newOver = !lastOver || legalCount(lastOver) >= BALLS_PER_OVER;
  const overRuns = (newOver ? 0 : inn.overRuns) + charged;
  const overBowler = tracked && (newOver || inn.overBowler === ball.bowler) ? ball.bowler! : "";
  const overs = newOver
    ? [...inn.overs, [ballLabel(ball)]]
    : [...inn.overs.slice(0, -1), [...lastOver!, ballLabel(ball)]];
  const balls = inn.balls + (isLegal ? 1 : 0);
  let wickets = inn.wickets;
  let fow = inn.fow;

  // Who is where after the ball: runs run swap the ends.
  let striker = ball.striker ?? null;
  let nonStriker = ball.nonStriker ?? null;
  const run =
    ball.extra === "B" || ball.extra === "LB" || ball.extra === "WD" || ball.extra === "NB"
      ? ball.runs + extraRuns
      : ball.runs;
  if (run % 2 === 1) [striker, nonStriker] = [nonStriker, striker];

  if (ball.wicket) {
    wickets++;
    const outId =
      ball.wicket.out === "NON_STRIKER" ? (ball.nonStriker ?? null) : (ball.striker ?? null);
    if (outId) {
      batters = updateLine(
        batters,
        outId,
        () => newBatter(outId),
        (b) => ({
          ...b,
          out: {
            kind: ball.wicket!.kind,
            ...(BOWLER_WICKET.has(ball.wicket!.kind) && ball.bowler ? { bowler: ball.bowler } : {}),
            ...(ball.wicket!.fielder ? { fielder: ball.wicket!.fielder } : {}),
          },
        }),
      );
      if (striker === outId) striker = null;
      if (nonStriker === outId) nonStriker = null;
    }
    if (tracked && BOWLER_WICKET.has(ball.wicket.kind)) {
      bowlers = updateLine(
        bowlers,
        ball.bowler!,
        () => newBowler(ball.bowler!),
        (b) => ({
          ...b,
          wickets: b.wickets + 1,
        }),
      );
    }
    fow = [
      ...fow,
      { wicket: wickets, runs: inn.runs + teamRuns, balls, ...(outId ? { batter: outId } : {}) },
    ];
  }

  const runs = inn.runs + teamRuns;
  const overDone = isLegal && balls % BALLS_PER_OVER === 0;
  let bowler: string | null = tracked ? ball.bowler! : null;
  let lastBowler = inn.crease.lastBowler;
  if (overDone) {
    if (tracked && overRuns === 0 && overBowler === ball.bowler) {
      bowlers = updateLine(
        bowlers,
        ball.bowler!,
        () => newBowler(ball.bowler!),
        (b) => ({
          ...b,
          maidens: b.maidens + 1,
        }),
      );
    }
    [striker, nonStriker] = [nonStriker, striker];
    lastBowler = bowler;
    bowler = null;
  }
  if (!tracked) {
    // Simple: nobody is tracked, so the pad asks who's in if the scorer switches to Detailed.
    striker = null;
    nonStriker = null;
    bowler = null;
    if (overDone) lastBowler = null;
  }

  const closed =
    wickets >= inn.allOut || balls >= inn.maxBalls || (inn.target !== null && runs >= inn.target);

  const next: Innings = {
    ...inn,
    runs,
    wickets,
    balls,
    extras,
    batters,
    bowlers,
    fow,
    overs,
    closed,
    crease: { striker, nonStriker, bowler, lastBowler },
    overRuns,
    overBowler,
  };
  return { ...s, innings: [...s.innings.slice(0, -1), next] };
}

/** Legal balls in an over's labels (wides and no-balls are bowled again). */
export function legalCount(over: string[]): number {
  return over.filter((l) => !/^(wd|nb)/.test(l)).length;
}

/** Runs a ball label adds to the team: "4" 4, "wd" 1, "wd+2" 3, "nb+4" 5, "2lb" 2, "W" 0. */
export function labelRuns(label: string): number {
  const m = /^(wd|nb)(?:\+(\d+))?/.exec(label);
  if (m) return PENALTY + Number(m[2] ?? 0);
  const n = /^(\d+)/.exec(label);
  return n ? Number(n[1]) : 0;
}

/** The innings as an admin's edit records it: the totals, without the cards. */
export type InningsSummary = { batting: Side; runs: number; wickets: number; balls: number };

/** An admin's result edit (Edit match): innings totals only. */
export function fromSummary(
  rules: CricketRules,
  teams: Teams | undefined,
  summary: InningsSummary[],
  toss?: Side,
): CricketScore {
  return {
    innings: summary.map((x, i) => {
      const superOver = i >= 2;
      const base = newInnings(
        rules,
        teams,
        x.batting,
        superOver,
        i % 2 === 1 ? summary[i - 1]!.runs + 1 : null,
      );
      return {
        ...base,
        runs: x.runs,
        wickets: x.wickets,
        balls: x.balls,
        closed: true,
        overs: [],
      };
    }),
    ...(toss ? { toss } : {}),
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * What's wrong with an admin's innings totals (Edit match), or null when they give a result:
 * overs and wickets within the rules, overs for any runs, and a winner
 * (a tie needs its super over).
 */
export function summaryProblem(
  rules: CricketRules,
  teams: Teams | undefined,
  summary: InningsSummary[],
): string | null {
  if (summary.length < 2) return "Enter both innings.";
  const s = fromSummary(rules, teams, summary);
  for (const [i, inn] of s.innings.entries()) {
    const name = inn.superOver ? "the super over" : `innings ${i + 1}`;
    if (inn.balls > inn.maxBalls)
      return `That's more than ${plural(inn.maxBalls / BALLS_PER_OVER, "over")} in ${name}.`;
    if (inn.wickets > inn.allOut) return `Only ${inn.allOut} wickets can fall in ${name}.`;
    if (inn.balls === 0 && inn.runs > 0) return `Enter the overs for ${name}.`;
  }
  if (!decided(s)) {
    return tied(s) ? "The scores are level. Enter the super over." : "Enter both innings.";
  }
  return null;
}

/** The side that won on these innings totals, or null. */
export function summaryWinner(
  rules: CricketRules,
  teams: Teams | undefined,
  summary: InningsSummary[],
): Side | null {
  return summaryProblem(rules, teams, summary) ? null : decided(fromSummary(rules, teams, summary));
}

/** The two main innings, by side (super overs left out), for result lines and run rates. */
export function mainInnings(s: CricketScore): Partial<Record<Side, Innings>> {
  const out: Partial<Record<Side, Innings>> = {};
  for (const inn of s.innings.slice(0, 2)) out[inn.batting] = inn;
  return out;
}

/**
 * How the match was won, without names: "by 12 runs", "by 3 wickets (8 balls left)", "super
 * over". Wickets left are the wickets that would have ended the chase, less those that fell.
 * Null while it isn't decided.
 */
export function margin(
  s: CricketScore,
): { kind: "runs" | "wickets" | "super"; n: number; winner: Side; balls?: number } | null {
  const winner = decided(s);
  if (!winner) return null;
  if (s.innings.length > 2) return { kind: "super", n: 0, winner };
  const [first, second] = s.innings as [Innings, Innings];
  if (first.batting === winner) return { kind: "runs", n: first.runs - second.runs, winner };
  return {
    kind: "wickets",
    n: Math.max(0, second.allOut - second.wickets),
    winner,
    balls: second.maxBalls - second.balls,
  };
}

/** Runs per over, to two places: 34 off 32 balls → "6.38". */
export function runRate(runs: number, balls: number): string {
  if (balls === 0) return "0.00";
  return ((runs / balls) * BALLS_PER_OVER).toFixed(2);
}

/**
 * Net run rate inputs for one finished match (standings): each side's runs and the overs they
 * count for. A side bowled out counts its full overs, as cricket does. Super overs don't count.
 */
export function nrrParts(
  s: CricketScore,
): Partial<Record<Side, { runs: number; balls: number }>> | null {
  const [first, second] = s.innings;
  if (!first?.closed || !second?.closed) return null;
  const counted = (inn: Innings) => ({
    runs: inn.runs,
    balls: inn.wickets >= inn.allOut && inn.allOut > 0 ? inn.maxBalls : inn.balls,
  });
  return { [first.batting]: counted(first), [second.batting]: counted(second) };
}

/** The pad and the site read old JSON too: fill anything missing. */
export function cricketOf(raw: unknown): CricketScore | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Partial<CricketScore>;
  if (!Array.isArray(s.innings)) return null;
  return s as CricketScore;
}

/** A match's stored rules (./rules.ts MatchRules: `target` is the overs) as cricket reads them. */
export function cricketRules(r?: {
  target?: number;
  players?: number;
  bowlerOvers?: number;
  lastBatter?: boolean;
}): CricketRules {
  return {
    overs: r?.target ?? CRICKET_OVERS,
    players: r?.players ?? CRICKET_PLAYERS,
    bowlerOvers: r?.bowlerOvers ?? CRICKET_BOWLER_OVERS,
    lastBatter: r?.lastBatter ?? false,
  };
}
