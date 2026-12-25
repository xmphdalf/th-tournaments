/**
 * Database writes behind the admin server actions (src/lib/admin-actions.ts), each inside the
 * caller's transaction. The actions check the admin first; these check the data.
 */
import { teamsProblem } from "@/lib/cricket/teams";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { ScoringMode } from "@/generated/prisma/enums";
import { entryName } from "./names";
import { formatWhen } from "@/lib/format";
import {
  firstMatchTimes,
  generateFixtures,
  resetsForEdit,
  shareScorers,
  timeLabel,
} from "@/lib/fixtures";
import { appendMatchEvent, matchInfoOf } from "@/lib/match-events";
import * as cricket from "@/lib/scoring/cricket";
import { parseWhen } from "./when";
import { registrationsFor } from "./data";
import { matchRulesOf, pickRoundsOk, setupRulesOf } from "@/lib/scoring/rules";
import type { FormatChoice } from "./setup-rules";

export class AdminError extends Error {}

export type GenerateInput = FormatChoice & {
  gameId: string;
  /** Person ids per entry, in seed order: [id] for singles, [id, id] for doubles, a squad for a team. */
  entries: string[][];
  /** Cricket: each team's name, in the order of `entries`. */
  names?: string[];
  startsOn: Date;
  endsOn: Date;
  venueCount: number;
  /** First match of the day, minutes after midnight in the app time zone. */
  firstMatch: number;
  /** One match's slot in minutes (5 to 180). */
  matchMinutes: number;
  /** Default scorers (10 Dec): the matches are shared out between them. */
  scorerIds: string[];
  /** Generated times may use Saturdays and Sundays. */
  weekends: boolean;
  mode: ScoringMode;
};

/** "Generate N fixtures": entries from the checked pairs, then every match, then Running. */
export async function writeFixtures(tx: Prisma.TransactionClient, input: GenerateInput) {
  const game = await tx.game.findUnique({
    where: { id: input.gameId },
    select: {
      id: true,
      sport: true,
      entryType: true,
      status: true,
      tournamentId: true,
      rules: true,
      startsOn: true,
      tournament: { select: { dayStart: true, dayEnd: true, daysOff: true } },
      _count: { select: { matches: true, entries: true } },
    },
  });
  if (!game) throw new AdminError("This game doesn't exist.");
  // Every game plays inside the tournament's hours (10 Dec); a game can start later.
  const hours = game.tournament;
  if (
    !firstMatchTimes(hours.dayStart, hours.dayEnd, input.matchMinutes).includes(input.firstMatch)
  ) {
    throw new AdminError(
      `The first match has to fit inside the tournament's hours, ${timeLabel(hours.dayStart)} to ${timeLabel(hours.dayEnd)}.`,
    );
  }
  if (game.status !== "NOT_SET_UP" || game._count.matches > 0 || game._count.entries > 0) {
    throw new AdminError("This game is already set up.");
  }
  // The game's rules (set in set-up, or the sport defaults); each match keeps its own copy.
  const rules = setupRulesOf(game.sport, game);
  const { bestOf: _bestOf, ...perMatch } = rules;
  void _bestOf;
  const teams = game.entryType === "TEAM";
  const size = game.entryType === "DOUBLES" ? 2 : 1;
  const regs = await registrationsFor(game.id);
  const registered = new Set(regs.map((r) => r.personId));
  const seen = new Set<string>();
  if (teams) {
    // Cricket (25 Dec): named teams of two or more, nobody in two (src/lib/cricket/teams.ts).
    const names = input.names ?? [];
    if (names.length !== input.entries.length) throw new AdminError("Give every team a name.");
    const problem = teamsProblem(input.entries.map((members, i) => ({ name: names[i]!, members })));
    if (problem) throw new AdminError(problem);
  }
  for (const e of input.entries) {
    if (!teams && e.length !== size) throw new AdminError("Every pair needs two players.");
    for (const p of e) {
      if (!registered.has(p)) throw new AdminError("Only people who signed up can play.");
      if (seen.has(p))
        throw new AdminError(teams ? "Someone is in two teams." : "Someone is in two pairs.");
      seen.add(p);
    }
  }

  const prefix = game.id.replace(/^g-/, "");
  const entryIds = input.entries.map(() => `e-${prefix}-${randomUUID().slice(0, 8)}`);
  // The tournament's other games: nobody plays twice at once, no table is used twice.
  const members = { select: { name: true, members: { select: { personId: true } } } } as const;
  const others = await tx.match.findMany({
    where: {
      game: { tournamentId: game.tournamentId },
      gameId: { not: game.id },
      scheduledAt: { not: null },
      status: { notIn: ["DONE", "WALKOVER"] },
    },
    select: {
      scheduledAt: true,
      venue: true,
      scorerId: true,
      game: { select: { sport: true, matchMinutes: true } },
      entryA: members,
      entryB: members,
    },
  });
  const busy = others.map((m) => ({
    at: m.scheduledAt!,
    sport: m.game.sport,
    venue: m.venue,
    minutes: m.game.matchMinutes,
    scorerId: m.scorerId,
    people: [...(m.entryA?.members ?? []), ...(m.entryB?.members ?? [])].map((x) => x.personId),
  }));
  // Default scorers must be scorers (People › Add a scorer).
  const scorerIds = [...new Set(input.scorerIds)];
  if (scorerIds.length) {
    const ok = await tx.person.count({ where: { id: { in: scorerIds }, isScorer: true } });
    if (ok !== scorerIds.length) throw new AdminError("Pick scorers from the list.");
  }
  const entryPeople = Object.fromEntries(entryIds.map((id, i) => [id, input.entries[i]!]));
  let fixtures;
  try {
    fixtures = generateFixtures({
      entryPeople,
      busy,
      notBefore: new Date(),
      sport: game.sport,
      entryType: game.entryType,
      format: input.format,
      entryIds,
      groupCount: input.groupCount,
      advancePerGroup: input.advancePerGroup,
      bestOf: rules.bestOf,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      venueCount: input.venueCount,
      firstMatch: input.firstMatch,
      dayEnd: hours.dayEnd,
      daysOff: hours.daysOff,
      matchMinutes: input.matchMinutes,
      weekends: input.weekends,
    });
  } catch (error) {
    throw new AdminError(error instanceof Error ? error.message : "These fixtures can't be made.");
  }
  const scorerFor = shareScorers(
    fixtures.matches.map((m) => ({
      key: m.key,
      at: m.scheduledAt,
      people: [
        ...(m.entryAId ? entryPeople[m.entryAId]! : []),
        ...(m.entryBId ? entryPeople[m.entryBId]! : []),
      ],
    })),
    scorerIds,
    input.matchMinutes,
    busy,
  );
  const group = new Map(fixtures.groups.map((g) => [g.entryId, g.group]));
  for (const [i, id] of entryIds.entries()) {
    await tx.entry.create({
      data: {
        id,
        gameId: game.id,
        group: group.get(id) ?? null,
        name: teams ? input.names![i]!.trim() : null,
        members: { create: input.entries[i]!.map((personId) => ({ personId })) },
      },
    });
  }
  const matchId = new Map(
    fixtures.matches.map((m) => [m.key, `m-${prefix}-${randomUUID().slice(0, 8)}`]),
  );
  await tx.match.createMany({
    data: fixtures.matches.map((m) => ({
      id: matchId.get(m.key)!,
      gameId: game.id,
      stage: m.stage,
      round: m.round,
      slot: m.slot,
      label: m.label,
      bestOf: m.bestOf,
      rules: perMatch,
      entryAId: m.entryAId,
      entryBId: m.entryBId,
      seedA: m.seedA,
      seedB: m.seedB,
      nextSide: m.nextSide,
      status: m.status,
      scheduledAt: m.scheduledAt,
      venue: m.venue,
      scorerId: scorerFor.get(m.key) ?? null,
    })),
  });
  for (const m of fixtures.matches) {
    if (!m.nextKey) continue;
    await tx.match.update({
      where: { id: matchId.get(m.key)! },
      data: { nextMatchId: matchId.get(m.nextKey)! },
    });
  }
  await tx.game.update({
    where: { id: game.id },
    data: {
      status: "RUNNING",
      format: input.format,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      venueCount: input.venueCount,
      firstMatch: input.firstMatch,
      matchMinutes: input.matchMinutes,
      scorerIds,
      weekends: input.weekends,
      defaultScoringMode: input.mode,
    },
  });
  return { matches: fixtures.matches.length };
}

// ───────────────────────── Edit match ─────────────────────────

/** Everything resetsForEdit reads, loaded the same way applyEditResets does on save. */
export async function loadForReset(tx: Prisma.TransactionClient, gameId: string) {
  const [matches, entries] = await Promise.all([
    tx.match.findMany({
      where: { gameId },
      select: {
        id: true,
        label: true,
        stage: true,
        status: true,
        bestOf: true,
        entryAId: true,
        entryBId: true,
        seedA: true,
        seedB: true,
        nextMatchId: true,
        nextSide: true,
        winnerEntryId: true,
        score: true,
        counts: true,
        added: true,
      },
    }),
    tx.entry.findMany({
      where: { gameId },
      select: {
        id: true,
        group: true,
        withdrawnAt: true,
        replacesId: true,
        name: true,
        members: { select: { person: { select: { name: true } } } },
      },
    }),
  ]);
  return { matches, entries };
}

/** The side with more than half the games, or null. */
export function winnerOf(games: { a: number; b: number }[], bestOf: number): "A" | "B" | null {
  const need = Math.floor(bestOf / 2) + 1;
  const a = games.filter((g) => g.a > g.b).length;
  const b = games.filter((g) => g.b > g.a).length;
  if (a >= need && a > b) return "A";
  if (b >= need && b > a) return "B";
  return null;
}

export async function computeResets(
  tx: Prisma.TransactionClient,
  matchId: string,
  games: { a: number; b: number }[],
  /** Cricket: each innings' totals, in batting order. The winner comes from these. */
  innings?: cricket.InningsSummary[] | null,
) {
  const entry = {
    select: {
      id: true,
      name: true,
      members: { select: { personId: true, person: { select: { name: true } } } },
    },
  } as const;
  const match = await tx.match.findUnique({
    where: { id: matchId },
    select: {
      gameId: true,
      bestOf: true,
      rules: true,
      entryAId: true,
      entryBId: true,
      winnerEntryId: true,
      game: { select: { sport: true } },
      entryA: entry,
      entryB: entry,
    },
  });
  if (!match) throw new AdminError("This match doesn't exist.");
  let side: "A" | "B" | null;
  let score: unknown = { games };
  let problem: string | null = null;
  if (match.game.sport === "CRICKET") {
    const rules = cricket.cricketRules(matchRulesOf("CRICKET", match.rules));
    const teams = matchInfoOf(match).teams;
    const list = innings ?? [];
    problem = cricket.summaryProblem(rules, teams, list);
    side = problem ? null : cricket.summaryWinner(rules, teams, list);
    score = { games: [], cricket: cricket.fromSummary(rules, teams, list) };
  } else {
    side = winnerOf(games, match.bestOf);
  }
  const winnerId = side === "A" ? match.entryAId : side === "B" ? match.entryBId : null;
  if (!side || !winnerId) return { match, side, winnerId, items: [], problem };
  const { matches, entries } = await loadForReset(tx, match.gameId);
  const items = resetsForEdit(entries, matches, matchId, winnerId, score);
  const names = new Map(
    entries.map((e) => [e.id, entryName({ id: e.id, name: e.name, members: e.members })]),
  );
  return { match, side, winnerId, items, names, problem };
}

export type MatchEditInput = {
  matchId: string;
  when: string;
  venue: string;
  scorerId: string;
  games: { a: number; b: number }[] | null;
  /** Cricket's result: each innings' totals, in batting order. */
  innings?: cricket.InningsSummary[] | null;
  withdrew: "A" | "B" | null;
};

/** Admin-EditMatch save: time/venue (RESCHEDULE), scorer, then EDIT or WALKOVER. Returns the game id. */
export async function writeMatchEdit(
  tx: Prisma.TransactionClient,
  byId: string,
  input: MatchEditInput,
): Promise<string> {
  const match = await tx.match.findUnique({
    where: { id: input.matchId },
    select: {
      id: true,
      gameId: true,
      status: true,
      scheduledAt: true,
      venue: true,
      scorerId: true,
      bestOf: true,
      score: true,
      rules: true,
      game: { select: { sport: true } },
      entryA: { select: { name: true, members: { select: { personId: true } } } },
      entryB: { select: { name: true, members: { select: { personId: true } } } },
    },
  });
  if (!match) throw new AdminError("This match doesn't exist.");
  // Both out, or a bye that came of it: decided without anyone to play, so it stays (§9, 9 Dec).
  const w = (match.score as { walkover?: { withdrew?: string; bye?: boolean } } | null)?.walkover;
  if ((input.games || input.withdrew) && (w?.withdrew === "BOTH" || w?.bye)) {
    throw new AdminError(
      w.bye
        ? "This was a bye, so its result can't change."
        : "Both were out of this match, so its result can't change.",
    );
  }

  // Time and venue: the columns, plus a RESCHEDULE event for the history.
  const whenText = input.when.trim();
  // Same instant, however it's written ("Today, 11:30 am" or a re-picked "Tue 8 Dec, 11:30 am").
  const sameWhen = match.scheduledAt
    ? whenText === formatWhen(match.scheduledAt) ||
      parseWhen(whenText)?.getTime() === match.scheduledAt.getTime()
    : whenText === "";
  const scheduledAt = sameWhen ? match.scheduledAt : parseWhen(whenText);
  if (!sameWhen && !scheduledAt) {
    throw new AdminError("Pick a day and time.");
  }
  const venue = input.venue || match.venue;
  if (scheduledAt && (!sameWhen || venue !== match.venue)) {
    await tx.match.update({ where: { id: match.id }, data: { scheduledAt, venue } });
    await appendMatchEvent(tx, match.id, byId, {
      type: "RESCHEDULE",
      scheduledAt: scheduledAt.toISOString(),
      ...(venue ? { venue } : {}),
    });
  } else if (venue !== match.venue) {
    await tx.match.update({ where: { id: match.id }, data: { venue } });
  }

  // Scorer: from the scorer pool, never someone playing in the match.
  const scorerId = input.scorerId || null;
  if (scorerId !== match.scorerId) {
    if (scorerId) {
      const players = [...(match.entryA?.members ?? []), ...(match.entryB?.members ?? [])];
      if (players.some((p) => p.personId === scorerId)) {
        throw new AdminError("Players in a match can't be picked as its scorer.");
      }
      const scorer = await tx.person.findUnique({
        where: { id: scorerId },
        select: { isScorer: true, isAdmin: true },
      });
      if (!scorer || !(scorer.isScorer || scorer.isAdmin))
        throw new AdminError("Pick someone from the scorers.");
    }
    await tx.match.update({ where: { id: match.id }, data: { scorerId } });
  }

  if (input.withdrew) {
    if (match.status === "DONE") {
      throw new AdminError(
        match.game.sport === "CRICKET"
          ? "This match has a result. Change the score instead."
          : "This match has a result. Change the rounds instead.",
      );
    }
    await appendMatchEvent(tx, match.id, byId, { type: "WALKOVER", withdrew: input.withdrew });
  } else if (match.game.sport === "CRICKET" && input.innings) {
    const r = await computeResets(tx, match.id, [], input.innings);
    if (!r.side) throw new AdminError(r.problem ?? "Enter totals that give the match a winner.");
    const runs = (side: "A" | "B") =>
      input.innings!.slice(0, 2).find((i) => i.batting === side)?.runs ?? 0;
    await appendMatchEvent(tx, match.id, byId, {
      type: "EDIT",
      games: [{ a: runs("A"), b: runs("B") }],
      innings: input.innings,
      winner: r.side,
      resetMatchIds: r.items.map((i) => i.matchId),
    });
  } else if (input.games) {
    if (match.game.sport === "CRICKET")
      throw new AdminError("Enter each innings' runs, wickets and overs.");
    const games = input.games;
    if (
      match.game.sport === "CARROM" &&
      matchRulesOf("CARROM", match.rules).pickWinner &&
      !pickRoundsOk(games)
    ) {
      throw new AdminError("The scorer picks each round's winner here, so each round is 1–0.");
    }
    const r = await computeResets(tx, match.id, games);
    if (!r.side) throw new AdminError("Enter rounds that give the match a winner.");
    await appendMatchEvent(tx, match.id, byId, {
      type: "EDIT",
      games,
      winner: r.side,
      resetMatchIds: r.items.map((i) => i.matchId),
    });
  }
  return match.gameId;
}

// ───────────────────────── No-show decision ─────────────────────────

export type NoShowInput =
  | { matchId: string; choice: "RESCHEDULE"; when: string; venue: string }
  | { matchId: string; choice: "WALKOVER" }
  /** Neither turned up: both lose; a knockout's next match gets a bye (§9, decided 9 Dec). */
  | { matchId: string; choice: "BOTH_OUT" }
  | {
      matchId: string;
      choice: "REPLACE";
      inEntryId?: string;
      inPersonId?: string;
      /** Doubles: the partner who isn't here. The other partner stays and the pair keeps its slot. */
      outPersonId?: string;
    };

/** The sides reported missing in the open no-show report. */
export async function missingSides(
  tx: Prisma.TransactionClient,
  matchId: string,
): Promise<("A" | "B")[]> {
  const report = await tx.matchEvent.findFirst({
    where: { matchId, type: "NO_SHOW" },
    orderBy: { seq: "desc" },
    select: { payload: true },
  });
  const missing = (report?.payload as { missing?: ("A" | "B")[] } | null)?.missing ?? [];
  return missing.filter((s) => s === "A" || s === "B");
}

/** The lucky loser: who the no-show beat in the match that sent them here (knockout only). */
export async function luckyLoser(
  tx: Prisma.TransactionClient,
  match: { id: string; entryAId: string | null; entryBId: string | null },
  side: "A" | "B",
) {
  const outId = side === "A" ? match.entryAId : match.entryBId;
  if (!outId) return null;
  const feeder = await tx.match.findFirst({
    where: { nextMatchId: match.id, nextSide: side, winnerEntryId: outId, status: "DONE" },
    select: { label: true, entryAId: true, entryBId: true },
  });
  const loserId = feeder ? (feeder.entryAId === outId ? feeder.entryBId : feeder.entryAId) : null;
  if (!feeder || !loserId) return null;
  const loser = await tx.entry.findUnique({
    where: { id: loserId },
    select: {
      id: true,
      withdrawnAt: true,
      name: true,
      members: { select: { person: { select: { name: true } } } },
    },
  });
  if (!loser || loser.withdrawnAt) return null;
  return { entryId: loser.id, name: entryName(loser), feederLabel: feeder.label };
}

/** Admin-NoShow: Reschedule, Walkover to the player who came, or Replace the no-show. */
export async function writeNoShowDecision(
  tx: Prisma.TransactionClient,
  byId: string,
  input: NoShowInput,
): Promise<void> {
  const match = await tx.match.findUnique({
    where: { id: input.matchId },
    select: {
      id: true,
      gameId: true,
      stage: true,
      status: true,
      noShowAt: true,
      venue: true,
      scorerId: true,
      entryAId: true,
      entryBId: true,
      nextMatchId: true,
      game: { select: { entryType: true } },
    },
  });
  if (!match) throw new AdminError("This match doesn't exist.");
  if (!match.noShowAt) throw new AdminError("This no-show has already been decided.");
  const missing = await missingSides(tx, match.id);

  if (input.choice === "RESCHEDULE") {
    const scheduledAt = parseWhen(input.when);
    if (!scheduledAt) {
      throw new AdminError("Pick a day and time.");
    }
    const venue = input.venue || match.venue;
    await tx.match.update({ where: { id: match.id }, data: { scheduledAt, venue } });
    await appendMatchEvent(tx, match.id, byId, {
      type: "RESCHEDULE",
      scheduledAt: scheduledAt.toISOString(),
      ...(venue ? { venue } : {}),
    });
    return;
  }

  if (input.choice === "BOTH_OUT") {
    if (missing.length !== 2) throw new AdminError("Only one side is missing.");
    if (match.stage === "KNOCKOUT" && (await emptiesFinal(tx, match.id))) {
      throw new AdminError("The final needs a winner. Pick a new time.");
    }
    await appendMatchEvent(tx, match.id, byId, { type: "WALKOVER", withdrew: "BOTH" });
    return;
  }

  if (missing.length !== 1) throw new AdminError("Both players are missing. Pick a new time.");
  const side = missing[0]!;
  const outEntryId = side === "A" ? match.entryAId : match.entryBId;
  if (!outEntryId) throw new AdminError("This match is missing a player.");

  if (input.choice === "WALKOVER") {
    await appendMatchEvent(tx, match.id, byId, { type: "WALKOVER", withdrew: side });
    return;
  }

  // Replace: the lucky loser's entry, or a new entry for someone not in this game yet.
  let inEntryId: string;
  if (input.inEntryId) {
    const suggested = await luckyLoser(tx, match, side);
    if (!suggested || suggested.entryId !== input.inEntryId) {
      throw new AdminError("Pick the suggested player or someone not in this game.");
    }
    inEntryId = suggested.entryId;
  } else if (input.inPersonId) {
    const doubles = match.game.entryType === "DOUBLES";
    if (match.game.entryType !== "SINGLES" && !doubles) {
      throw new AdminError("Pick the suggested replacement.");
    }
    if (input.inPersonId === match.scorerId) {
      throw new AdminError("The match's scorer can't play in it.");
    }
    const already = await tx.entryMember.findFirst({
      where: { personId: input.inPersonId, entry: { gameId: match.gameId } },
    });
    if (already) throw new AdminError("Pick someone who isn't in this game yet.");
    const out = await tx.entry.findUniqueOrThrow({
      where: { id: outEntryId },
      select: {
        group: true,
        replacedBy: { select: { id: true } },
        name: true,
        members: { select: { personId: true } },
      },
    });
    if (out.replacedBy) throw new AdminError("This player has already been replaced.");
    // Doubles: "replace just the missing partner. The pair keeps its slot." (req §9)
    let members = [input.inPersonId];
    if (doubles) {
      if (!input.outPersonId || !out.members.some((m) => m.personId === input.outPersonId)) {
        throw new AdminError("Pick which partner isn't here.");
      }
      members = [
        ...out.members.map((m) => m.personId).filter((id) => id !== input.outPersonId),
        input.inPersonId,
      ];
    }
    inEntryId = `e-${match.gameId.replace(/^g-/, "")}-${randomUUID().slice(0, 8)}`;
    await tx.entry.create({
      data: {
        id: inEntryId,
        gameId: match.gameId,
        group: out.group,
        replacesId: outEntryId,
        members: { create: members.map((personId) => ({ personId })) },
      },
    });
  } else {
    throw new AdminError("Pick who plays instead.");
  }

  await tx.match.update({
    where: { id: match.id },
    data: side === "A" ? { entryAId: inEntryId } : { entryBId: inEntryId },
  });
  if (match.stage === "GROUP") {
    // Results already played stay; the replacement plays the remaining matches (§9).
    const open = {
      gameId: match.gameId,
      stage: "GROUP" as const,
      status: { in: ["UPCOMING" as const, "WAITING" as const] },
    };
    await tx.match.updateMany({
      where: { ...open, entryAId: outEntryId },
      data: { entryAId: inEntryId },
    });
    await tx.match.updateMany({
      where: { ...open, entryBId: outEntryId },
      data: { entryBId: inEntryId },
    });
  } else {
    // Out of this event only.
    await tx.entry.update({ where: { id: outEntryId }, data: { withdrawnAt: new Date() } });
  }
  await appendMatchEvent(tx, match.id, byId, { type: "REPLACE", side, outEntryId, inEntryId });
}

/**
 * Would Both out here leave the final with nobody? It does when the empty side carries up the
 * bracket (each next match's other side is already a double walkover) and reaches the final.
 */
async function emptiesFinal(tx: Prisma.TransactionClient, matchId: string): Promise<boolean> {
  let id: string | null = matchId;
  for (let hops = 0; id && hops < 12; hops++) {
    const m: { nextMatchId: string | null; nextSide: "A" | "B" | null } | null =
      await tx.match.findUnique({ where: { id }, select: { nextMatchId: true, nextSide: true } });
    if (!m) return false;
    if (!m.nextMatchId) return true; // this one is the final
    const other = await tx.match.findFirst({
      where: { nextMatchId: m.nextMatchId, nextSide: m.nextSide === "A" ? "B" : "A" },
      select: { status: true, winnerEntryId: true },
    });
    const otherEmpty = other?.status === "WALKOVER" && !other.winnerEntryId;
    if (!otherEmpty) return false;
    id = m.nextMatchId;
  }
  return false;
}
