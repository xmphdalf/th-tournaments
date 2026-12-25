import * as carrom from "./carrom";
import * as cricket from "./cricket";
import * as foosball from "./foosball";
import * as pickleball from "./pickleball";
import * as tt from "./table-tennis";
import { matchWinner, other, type GameScore, type Side } from "./types";
import type { MatchRules } from "./rules";

/**
 * Events → Match projection (requirements §8, §9). Pure: no DB, no React.
 *
 * The events are the truth; this rebuilds Match.status / winner / score / startedAt /
 * finishedAt / noShowAt from them. Undo is replayed exactly: the undone event is dropped
 * and the match is rebuilt from the remaining events, so it also works across games.
 *
 * Game end follows the mocks: when a game is won, scoring stops ("Game 2 over") until the
 * scorer taps "Start game N", stored as a GAME_END event. The match-winning game needs no
 * GAME_END: the scorer goes straight to "Finish & publish" (PUBLISH).
 *
 * RESET (admin, append-only) drops the result without deleting history: everything before
 * the latest RESET is ignored, and the match goes back to an unstarted Waiting or Upcoming.
 */

export type Sport = "TABLE_TENNIS" | "PICKLEBALL" | "FOOSBALL" | "CARROM" | "CRICKET";
export type Mode = "SIMPLE" | "DETAILED";
export type MatchStatus = "WAITING" | "UPCOMING" | "LIVE" | "DONE" | "WALKOVER";

/** What the reducer needs to know about the match itself. */
export interface MatchInfo {
  sport: Sport;
  bestOf: number;
  /** What this match plays to (its own copy of the game's rules); sport defaults if absent. */
  rules?: MatchRules;
  /** Both sides are known (entryAId and entryBId set). */
  bothSidesKnown: boolean;
  /** Cricket: each team's squad (person ids), so a ball's batters and bowler can be checked. */
  teams?: cricket.Teams;
}

type Base = { seq: number; at: Date };

/** A stored MatchEvent with its payload, as the reducer reads it. */
export type MatchEvent = Base &
  /** Cricket: `first` bats first; `toss` won the toss (optional). */
  (
    | { type: "START"; mode: Mode; first?: Side; toss?: Side }
    | { type: "MODE_CHANGE"; mode: Mode }
    | { type: "POINT"; side: Side }
    | {
        type: "ROUND";
        winner: Side;
        /** Simple: the round's points, 1–12. */
        points?: number;
        /** Detailed: loser's coins left, queen, fouls. */
        coinsLeft?: number;
        queenCoveredByWinner?: boolean;
        foulsA?: number;
        foulsB?: number;
      }
    /** Cricket: one delivery (./cricket.ts Ball). */
    | ({ type: "BALL" } & cricket.Ball)
    | { type: "GAME_END" }
    | { type: "UNDO"; undoesSeq: number }
    | { type: "RETIRE"; side: Side }
    | { type: "PUBLISH" }
    | { type: "NO_SHOW"; missing: Side[] }
    | { type: "RESCHEDULE" }
    | { type: "REPLACE" }
    /**
     * Decided without play. "BOTH": neither turned up, so both lose (§9, decided 9 Dec).
     * `bye`: the next round of a double walkover, decided before the other side was set.
     */
    | { type: "WALKOVER"; withdrew: Side | "BOTH"; bye?: boolean }
    /** Cricket adds each innings' totals (`innings`); `games` is then [{ a: runs, b: runs }]. */
    | { type: "EDIT"; games: GameScore[]; winner: Side; innings?: cricket.InningsSummary[] }
    | { type: "RESET" }
  );

/** One carrom round, for "R1 Kunal +5" and "Round 4 Vikram +6 · Vikram foul −1". */
export interface CarromRound {
  winner: Side;
  /** Points the winner gained (coins left + queen, or the Simple points). */
  points: number;
  queen: boolean;
  foulsA: number;
  foulsB: number;
}

/** Match.score. */
export interface Score {
  mode: Mode | null;
  /** Finished games, in order. */
  games: GameScore[];
  /** The game in play. Null between games ("Game 2 over") and once the match is decided. */
  current: GameScore | null;
  /**
   * Table tennis: who serves the next point. Pickleball: the serving team.
   * Carrom: who breaks in this game. Null for foosball, between games, or when no first
   * server/breaker was picked at Start.
   */
  serving: Side | null;
  /** Pickleball only: server 1 or 2 (the "4-2-1" call). */
  serverNumber?: 1 | 2;
  /** Carrom only: rounds of the current game (or of the game just finished). */
  rounds?: CarromRound[];
  /** "Can't continue?": the side that couldn't continue. */
  retired?: Side;
  /** Walkover recorded by the admin: no games played. */
  /** `bye`: the other side never came (a double walkover fed this match). */
  walkover?: { withdrew: Side | "BOTH"; bye?: boolean };
  /** Cricket only: innings, cards and who is in (./cricket.ts). `games` stays empty. */
  cricket?: cricket.CricketScore;
}

export interface Projection {
  status: MatchStatus;
  /** Set once the result is published (DONE) or a walkover is recorded. */
  winner: Side | null;
  score: Score | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  noShowAt: Date | null;
}

/** An event that is not allowed in the match's current state. */
export class ScoringError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScoringError";
  }
}

interface State {
  status: MatchStatus;
  mode: Mode | null;
  first: Side | null;
  games: GameScore[];
  current: GameScore | null;
  pb: pickleball.PickleballState | null;
  rounds: CarromRound[];
  cricket: cricket.CricketScore | null;
  retired: Side | null;
  walkover: { withdrew: Side | "BOTH"; bye?: boolean } | null;
  winner: Side | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  noShowAt: Date | null;
}

const UNDOABLE = new Set<MatchEvent["type"]>(["POINT", "ROUND", "BALL", "GAME_END", "RETIRE"]);

function initial(match: MatchInfo): State {
  return {
    status: match.bothSidesKnown ? "UPCOMING" : "WAITING",
    mode: null,
    first: null,
    games: [],
    current: null,
    pb: null,
    rounds: [],
    cricket: null,
    retired: null,
    walkover: null,
    winner: null,
    startedAt: null,
    finishedAt: null,
    noShowAt: null,
  };
}

/** Who serves (pickleball) or breaks (carrom) first in a game: it swaps each game. */
function firstInGame(first: Side, gameIndex: number): Side {
  return gameIndex % 2 === 0 ? first : other(first);
}

function gameWon(match: MatchInfo, s: State, score: GameScore): Side | null {
  switch (match.sport) {
    case "TABLE_TENNIS":
      return tt.isGameWon(score, match.rules?.target);
    case "FOOSBALL":
      return foosball.isGameWon(
        score,
        s.games.length === foosball.deciderIndex(match.bestOf),
        match.rules?.target,
        match.rules?.deciderCap,
      );
    case "PICKLEBALL":
      return s.pb ? pickleball.isGameWon(s.pb, match.rules?.target) : null;
    case "CARROM":
      // Pick the winner (10 Dec): one tap wins the round, recorded 1–0.
      return carrom.isGameWon(score, match.rules?.pickWinner ? 1 : match.rules?.target);
    case "CRICKET":
      return null;
  }
}

/** The winner once the match is decided on the pad (before publishing), else null. */
function decided(match: MatchInfo, s: Pick<State, "games" | "retired" | "cricket">): Side | null {
  if (s.retired) return other(s.retired);
  if (match.sport === "CRICKET") return s.cricket ? cricket.decided(s.cricket) : null;
  return matchWinner(s.games, { bestOf: match.bestOf });
}

const rulesFor = (match: MatchInfo) => cricket.cricketRules(match.rules);

/** Cricket rule errors read like every other scoring error. */
function cricketStep<T>(run: () => T): T {
  try {
    return run();
  } catch (e) {
    if (e instanceof cricket.CricketError) throw new ScoringError(e.message);
    throw e;
  }
}

/** Close the current game if it is won. */
function settle(match: MatchInfo, s: State, score: GameScore): State {
  if (!gameWon(match, s, score)) return { ...s, current: score };
  return { ...s, games: [...s.games, score], current: null };
}

function requireLive(s: State) {
  if (s.status === "DONE" || s.status === "WALKOVER")
    throw new ScoringError("This result is published. Only an admin can change it.");
  if (s.status !== "LIVE") throw new ScoringError("Start the match first.");
}

function requireInPlay(match: MatchInfo, s: State) {
  requireLive(s);
  if (s.retired) throw new ScoringError("A player couldn't continue. Finish & publish the result.");
  if (!s.current) {
    throw new ScoringError(
      decided(match, s)
        ? "The match is over. Finish & publish the result."
        : "This round is over. Start the next round.",
    );
  }
}

function apply(match: MatchInfo, s: State, e: MatchEvent): State {
  switch (e.type) {
    case "START": {
      if (s.status === "WAITING") throw new ScoringError("Both players aren't known yet.");
      if (s.status !== "UPCOMING") throw new ScoringError("This match has already started.");
      if (s.noShowAt) throw new ScoringError("A no-show is waiting for the organiser.");
      if (match.sport === "CRICKET") {
        if (!e.first) throw new ScoringError("Pick who bats first.");
        return {
          ...s,
          status: "LIVE",
          mode: e.mode,
          first: e.first,
          cricket: cricket.start(rulesFor(match), match.teams, e.first, e.toss),
          startedAt: e.at,
        };
      }
      // "Pick who serves or breaks first. Skip this for TT Simple and for foosball."
      const needsFirst =
        match.sport === "PICKLEBALL" ||
        (match.sport === "CARROM" && !match.rules?.pickWinner) ||
        (match.sport === "TABLE_TENNIS" && e.mode === "DETAILED");
      if (needsFirst && !e.first) throw new ScoringError("Pick who starts first.");
      const first = match.sport === "FOOSBALL" ? null : (e.first ?? null);
      return {
        ...s,
        status: "LIVE",
        mode: e.mode,
        first,
        current: { a: 0, b: 0 },
        pb: match.sport === "PICKLEBALL" && first ? pickleball.start(first) : null,
        startedAt: e.at,
      };
    }
    case "MODE_CHANGE":
      requireLive(s);
      return { ...s, mode: e.mode };
    case "BALL": {
      if (match.sport !== "CRICKET") throw new ScoringError("Only cricket is scored by balls.");
      requireLive(s);
      if (s.retired)
        throw new ScoringError("A team couldn't continue. Finish & publish the result.");
      const { seq: _seq, at: _at, type: _type, ...ball } = e;
      void _seq;
      void _at;
      void _type;
      const next = cricketStep(() =>
        cricket.bowl(s.cricket!, ball, rulesFor(match), match.teams, s.mode === "DETAILED"),
      );
      return { ...s, cricket: next };
    }
    case "POINT": {
      if (match.sport === "CRICKET") throw new ScoringError("Cricket is scored ball by ball.");
      if (match.sport === "CARROM" && !match.rules?.pickWinner)
        throw new ScoringError("Carrom is scored by boards.");
      requireInPlay(match, s);
      const cur = s.current as GameScore;
      if (match.sport === "PICKLEBALL" && s.pb) {
        const pb = pickleball.rallyWon(s.pb, e.side);
        return settle(match, { ...s, pb }, { a: pb.a, b: pb.b });
      }
      return settle(match, s, e.side === "A" ? { ...cur, a: cur.a + 1 } : { ...cur, b: cur.b + 1 });
    }
    case "ROUND": {
      if (match.sport !== "CARROM") throw new ScoringError("Only carrom is scored by boards.");
      if (match.rules?.pickWinner)
        throw new ScoringError("This match is scored by picking who won each round.");
      requireInPlay(match, s);
      const cur = s.current as GameScore;
      let delta: GameScore;
      let round: CarromRound;
      if (e.coinsLeft === undefined) {
        // Simple: winner + points. Fouls aren't counted in Simple.
        if (e.points === undefined) throw new ScoringError("Pick the points for the board.");
        delta = carrom.simpleRound(e.winner, e.points);
        round = { winner: e.winner, points: e.points, queen: false, foulsA: 0, foulsB: 0 };
      } else {
        const detailed: carrom.DetailedRound = {
          winner: e.winner,
          coinsLeft: e.coinsLeft,
          queenCoveredByWinner: e.queenCoveredByWinner ?? false,
          foulsA: e.foulsA ?? 0,
          foulsB: e.foulsB ?? 0,
        };
        delta = carrom.roundPoints(detailed, cur, match.rules?.queenLimit);
        const noFouls = carrom.roundPoints(
          { ...detailed, foulsA: 0, foulsB: 0 },
          cur,
          match.rules?.queenLimit,
        );
        const points = e.winner === "A" ? noFouls.a : noFouls.b;
        round = {
          winner: e.winner,
          points,
          queen: points > detailed.coinsLeft,
          foulsA: detailed.foulsA,
          foulsB: detailed.foulsB,
        };
      }
      return settle(match, { ...s, rounds: [...s.rounds, round] }, carrom.applyRound(cur, delta));
    }
    case "GAME_END": {
      // "Start game N" after "Game N-1 over".
      requireLive(s);
      if (match.sport === "CRICKET") {
        if (s.retired) throw new ScoringError("There is no next innings to start.");
        const next = cricketStep(() =>
          cricket.nextInnings(s.cricket!, rulesFor(match), match.teams),
        );
        return { ...s, cricket: next };
      }
      if (s.current || s.retired || decided(match, s))
        throw new ScoringError("There is no next round to start.");
      const gameIndex = s.games.length;
      return {
        ...s,
        current: { a: 0, b: 0 },
        rounds: [],
        pb:
          match.sport === "PICKLEBALL" && s.first
            ? pickleball.start(firstInGame(s.first, gameIndex))
            : null,
      };
    }
    case "RETIRE":
      requireLive(s);
      if (s.retired || decided(match, s)) throw new ScoringError("The match is already over.");
      return { ...s, retired: e.side };
    case "PUBLISH": {
      requireLive(s);
      const winner = decided(match, s);
      if (!winner) throw new ScoringError("The match isn't over yet.");
      return { ...s, status: "DONE", winner, finishedAt: e.at };
    }
    case "NO_SHOW":
      if (s.status !== "UPCOMING") throw new ScoringError("Only a match that hasn't started.");
      if (s.noShowAt) throw new ScoringError("A no-show is already reported.");
      return { ...s, noShowAt: e.at };
    case "RESCHEDULE":
    case "REPLACE":
      // The time, venue or entry is changed on the Match itself; the open report is decided.
      return { ...s, noShowAt: null };
    case "WALKOVER":
      // A bye from a double walkover may land while one side is still empty.
      if (s.status === "WAITING" && !e.bye) {
        throw new ScoringError("Both players aren't known yet.");
      }
      return {
        ...s,
        status: "WALKOVER",
        winner: e.withdrew === "BOTH" ? null : other(e.withdrew),
        games: [],
        current: null,
        pb: null,
        rounds: [],
        cricket: null,
        retired: null,
        walkover: e.bye ? { withdrew: e.withdrew, bye: true } : { withdrew: e.withdrew },
        finishedAt: e.at,
        noShowAt: null,
      };
    case "EDIT":
      if (s.status === "WAITING") throw new ScoringError("Both players aren't known yet.");
      return {
        ...s,
        status: "DONE",
        winner: e.winner,
        games: match.sport === "CRICKET" ? [] : e.games,
        current: null,
        pb: null,
        rounds: [],
        cricket:
          match.sport === "CRICKET"
            ? cricket.fromSummary(
                rulesFor(match),
                match.teams,
                e.innings ?? [
                  { batting: "A", runs: e.games[0]?.a ?? 0, wickets: 0, balls: 0 },
                  { batting: "B", runs: e.games[0]?.b ?? 0, wickets: 0, balls: 0 },
                ],
                s.cricket?.toss,
              )
            : null,
        retired: null,
        walkover: null,
        finishedAt: s.finishedAt ?? e.at,
        noShowAt: null,
      };
    case "RESET":
      throw new ScoringError("Reset is handled by replay.");
    case "UNDO":
      throw new ScoringError("Undo is handled by replay.");
  }
}

function undoTarget(s: State, active: MatchEvent[]): number | null {
  if (s.status !== "LIVE") return null;
  for (let i = active.length - 1; i >= 0; i--) {
    const e = active[i] as MatchEvent;
    if (UNDOABLE.has(e.type)) return e.seq;
  }
  return null;
}

/** Events after the latest RESET, or the full list when there isn't one. */
export function afterReset<T extends { type: string }>(events: T[]): T[] {
  let i = -1;
  for (let n = 0; n < events.length; n++) if (events[n]!.type === "RESET") i = n;
  return i === -1 ? events : events.slice(i + 1);
}

/** Nothing to replay: no events, or only history from before the latest RESET. */
export function isFresh(events: { type: string }[]): boolean {
  return afterReset(events).length === 0;
}

function replay(match: MatchInfo, events: MatchEvent[]): { state: State; active: MatchEvent[] } {
  // Ignore everything before the latest RESET, including the RESET itself.
  let active: MatchEvent[] = [];
  let state = initial(match);
  for (const e of afterReset(events)) {
    if (e.type === "UNDO") {
      const target = undoTarget(state, active);
      if (target === null) throw new ScoringError("There is nothing to undo.");
      if (target !== e.undoesSeq) throw new ScoringError("Undo must take back the last step.");
      active = active.filter((x) => x.seq !== target);
      state = active.reduce((st, x) => apply(match, st, x), initial(match));
    } else {
      state = apply(match, state, e);
      active.push(e);
    }
  }
  return { state, active };
}

function serving(match: MatchInfo, s: State): Side | null {
  if (!s.current || !s.first || s.retired || s.status !== "LIVE") return null;
  const gameIndex = s.games.length;
  switch (match.sport) {
    case "TABLE_TENNIS":
      return tt.server(s.first, gameIndex, s.current, match.rules?.target);
    case "PICKLEBALL":
      return s.pb?.serving ?? null;
    case "CARROM":
      return firstInGame(s.first, gameIndex);
    case "FOOSBALL":
    case "CRICKET":
      return null;
  }
}

/** Rebuild the projection from the ordered events. Throws ScoringError on an invalid event. */
export function reduce(match: MatchInfo, events: MatchEvent[]): Projection {
  const { state: s } = replay(match, events);
  const touched = s.startedAt || s.walkover || s.status === "DONE";
  const score: Score | null = touched
    ? {
        mode: s.mode,
        games: s.games,
        current: s.current,
        serving: serving(match, s),
        ...(match.sport === "PICKLEBALL" && s.pb && s.current
          ? { serverNumber: s.pb.serverNumber }
          : {}),
        ...(match.sport === "CARROM" && s.status === "LIVE" ? { rounds: s.rounds } : {}),
        ...(s.cricket ? { cricket: s.cricket } : {}),
        ...(s.retired ? { retired: s.retired } : {}),
        ...(s.walkover ? { walkover: s.walkover } : {}),
      }
    : null;
  return {
    status: s.status,
    winner: s.winner,
    score,
    startedAt: s.startedAt,
    finishedAt: s.finishedAt,
    noShowAt: s.noShowAt,
  };
}

/** The seq an UNDO appended now would take back, or null when there is nothing to undo. */
export function nextUndo(match: MatchInfo, events: MatchEvent[]): number | null {
  const { state, active } = replay(match, events);
  return undoTarget(state, active);
}

/**
 * For the scorer pad: who has won the match on the pad but not yet published
 * ("Match over · Finish & publish"), from a live score.
 */
export function matchOverWinner(score: Score, bestOf: number): Side | null {
  if (score.retired) return other(score.retired);
  if (score.cricket) return cricket.decided(score.cricket);
  return matchWinner(score.games, { bestOf });
}
