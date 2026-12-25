"use server";
/**
 * Server actions for the admin screens (stream C). Each one checks the admin again here:
 * the /admin layout guard doesn't cover a direct POST to an action.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { entryName, firstName, resetPlayers } from "@/components/admin/names";
import { parseDay, parseWhen } from "@/components/admin/when";
import { FIRST_MATCH_TIMES, isMatchLength } from "@/lib/fixtures";
import { gameName } from "@/lib/games";
import {
  AdminError,
  computeResets,
  writeFixtures,
  writeMatchEdit,
  writeNoShowDecision,
} from "@/components/admin/writes";
import {
  planSwapFor,
  writeAddMatch,
  writeDeleteMatch,
  writeRedo,
  writeSwap,
  writeWithdraw,
} from "@/components/admin/draw-writes";
import { db } from "@/lib/db";
import {
  writeAuctionStep,
  writeDeleteAuction,
  writeStartAuction,
} from "@/components/admin/auction-writes";
import { Forbidden, getViewer, requireAdmin } from "@/lib/permissions";
import { ScoringError } from "@/lib/scoring/reduce";
import { rulesSchema } from "@/lib/scoring/rules";

export type ActionResult = { error: string } | undefined;

async function admin() {
  const viewer = await getViewer();
  requireAdmin(viewer);
  return viewer;
}

/** Turns the expected errors into a message for the form; anything else is a real failure. */
async function attempt(run: () => Promise<void>): Promise<ActionResult> {
  try {
    await run();
  } catch (error) {
    if (
      error instanceof AdminError ||
      error instanceof Forbidden ||
      error instanceof ScoringError
    ) {
      return { error: error.message };
    }
    throw error;
  }
}

const GenerateBody = z.object({
  gameId: z.string().min(1),
  format: z.enum([
    "KNOCKOUT",
    "GROUPS_THEN_KNOCKOUT",
    "ROUND_ROBIN",
    "ROUND_ROBIN_THEN_FINAL",
    "GROUPS",
  ]),
  groupCount: z.number().int().min(1).max(26).optional(),
  advancePerGroup: z.number().int().min(1).optional(),
  // Players, pairs, or a cricket team's squad.
  entries: z.array(z.array(z.string().min(1)).min(1).max(40)).max(64),
  names: z.array(z.string().max(60)).max(64).optional(),
  starts: z.string(),
  ends: z.string(),
  venueCount: z.number().int().min(1).max(20),
  firstMatch: z
    .number()
    .int()
    .refine((m) => FIRST_MATCH_TIMES.includes(m), "Pick a first-match time."),
  matchMinutes: z.number().int().refine(isMatchLength, "Match length is 5 to 180 minutes."),
  scorerIds: z.array(z.string().min(1)).max(50),
  weekends: z.boolean(),
  mode: z.enum(["SIMPLE", "DETAILED"]),
});

/** Admin-NewGame: "Generate N fixtures". */
export async function generateGameFixtures(
  body: z.input<typeof GenerateBody>,
): Promise<ActionResult> {
  const result = await attempt(async () => {
    await admin();
    const input = GenerateBody.parse(body);
    const startsOn = parseDay(input.starts);
    const endsOn = parseDay(input.ends);
    if (!startsOn) throw new AdminError("Pick a start date.");
    if (!endsOn) throw new AdminError("Pick an end date.");
    await db.$transaction((tx) =>
      writeFixtures(tx, {
        gameId: input.gameId,
        format: input.format,
        groupCount: input.groupCount,
        advancePerGroup: input.advancePerGroup,
        entries: input.entries,
        names: input.names,
        startsOn,
        endsOn,
        venueCount: input.venueCount,
        firstMatch: input.firstMatch,
        matchMinutes: input.matchMinutes,
        scorerIds: input.scorerIds,
        weekends: input.weekends,
        mode: input.mode,
      }),
    );
  });
  if (result) return result;
  revalidatePath("/admin");
  redirect(`/admin/games/${body.gameId}`);
}

// ───────────────────────── Edit match (Admin-EditMatch) ─────────────────────────

const Games = z.array(z.object({ a: z.number().int().min(0), b: z.number().int().min(0) })).max(9);

/** Cricket's result in Edit match: each innings' totals, in batting order (super overs after). */
const Innings = z
  .array(
    z.object({
      batting: z.enum(["A", "B"]),
      runs: z.number().int().min(0).max(999),
      wickets: z.number().int().min(0).max(15),
      balls: z.number().int().min(0).max(600),
    }),
  )
  .max(12);

export type EditPreview = {
  /** Cricket: why these totals don't give a result yet ("The scores are level…"). */
  problem: string | null;
  /** The new winner's name, when the games decide the match. */
  winner: string | null;
  /** True when the games give a different winner than the saved result. */
  changesWinner: boolean;
  resets: { label: string; players: string; wasPlayed: boolean }[];
};

/** What the sheet shows before saving: the same reset list the server uses on save. */
export async function previewMatchEdit(
  matchId: string,
  games: unknown,
  innings?: unknown,
): Promise<EditPreview> {
  await admin();
  const parsed = Games.parse(games);
  const r = await computeResets(db, matchId, parsed, Innings.nullish().parse(innings));
  const winner = r.side === "A" ? r.match.entryA : r.side === "B" ? r.match.entryB : null;
  return {
    problem: r.problem ?? null,
    winner: winner ? entryName(winner) : null,
    changesWinner: !!r.winnerId && r.winnerId !== r.match.winnerEntryId,
    resets: r.items.map((i) => ({
      label: i.label ?? "A later match",
      players: resetPlayers(i.a, i.b, (id) => r.names?.get(id) ?? ""),
      wasPlayed: i.wasPlayed,
    })),
  };
}

/**
 * Edit match: what else is at the new time, so the sheet can warn before saving (#34): the same
 * table, board or court in this sport, or a player who is in another match then.
 */
export async function checkClash(
  matchId: string,
  when: string,
  venue: string,
): Promise<string | null> {
  await admin();
  const at = parseWhen(z.string().max(80).parse(when));
  if (!at) return null;
  const members = {
    select: {
      id: true,
      name: true,
      members: { select: { personId: true, person: { select: { name: true } } } },
    },
  } as const;
  const match = await db.match.findUnique({
    where: { id: z.string().min(1).parse(matchId) },
    select: {
      game: { select: { sport: true, tournamentId: true, matchMinutes: true } },
      entryA: members,
      entryB: members,
    },
  });
  if (!match) return null;
  // Matches overlap when their slots do: each game has its own match length (10 Dec).
  const mine = match.game.matchMinutes * 60_000;
  const longest = 60 * 60_000;
  const candidates = await db.match.findMany({
    where: {
      id: { not: matchId },
      scheduledAt: { gt: new Date(at.getTime() - longest), lt: new Date(at.getTime() + mine) },
      status: { notIn: ["DONE", "WALKOVER"] },
      game: { tournamentId: match.game.tournamentId },
    },
    select: {
      label: true,
      venue: true,
      scheduledAt: true,
      game: { select: { sport: true, entryType: true, matchMinutes: true } },
      entryA: members,
      entryB: members,
    },
  });
  const others = candidates.filter(
    (o) => o.scheduledAt!.getTime() + o.game.matchMinutes * 60_000 > at.getTime(),
  );
  const players = new Map(
    [...(match.entryA?.members ?? []), ...(match.entryB?.members ?? [])].map((m) => [
      m.personId,
      m.person.name,
    ]),
  );
  const notes: string[] = [];
  for (const o of others) {
    const what = `${entryName(o.entryA)} vs ${entryName(o.entryB)} (${gameName(o.game.sport, o.game.entryType)}${o.label ? ` ${o.label}` : ""})`;
    if (o.game.sport === match.game.sport && o.venue === venue)
      notes.push(`${venue} is taken then by ${what}.`);
    const both = [...(o.entryA?.members ?? []), ...(o.entryB?.members ?? [])]
      .filter((m) => players.has(m.personId))
      .map((m) => firstName(m.person.name));
    if (both.length)
      notes.push(`${both.join(" and ")} ${both.length === 1 ? "plays" : "play"} then in ${what}.`);
  }
  return notes.length ? notes.join(" ") : null;
}

const EditBody = z.object({
  matchId: z.string().min(1),
  when: z.string(),
  venue: z.string(),
  scorerId: z.string(),
  /** Null when the result wasn't touched. */
  games: Games.nullable(),
  innings: Innings.nullish(),
  withdrew: z.enum(["A", "B"]).nullable(),
});

/** Admin-EditMatch: save the time, venue, scorer, and a new result or a walkover. */
export async function saveMatchEdit(body: z.input<typeof EditBody>): Promise<ActionResult> {
  let gameId = "";
  const result = await attempt(async () => {
    const viewer = await admin();
    if (!viewer.personId)
      throw new Forbidden("Sign in with an account that is on the people list.");
    const byId = viewer.personId;
    const input = EditBody.parse(body);
    gameId = await db.$transaction((tx) => writeMatchEdit(tx, byId, input));
  });
  if (result) return result;
  revalidatePath("/admin", "layout");
  redirect(`/admin/games/${gameId}`);
}

// ───────────────────────── No-show (Admin-NoShow) ─────────────────────────

const NoShowBody = z.discriminatedUnion("choice", [
  z.object({
    matchId: z.string().min(1),
    choice: z.literal("RESCHEDULE"),
    when: z.string(),
    venue: z.string(),
  }),
  z.object({ matchId: z.string().min(1), choice: z.literal("WALKOVER") }),
  z.object({ matchId: z.string().min(1), choice: z.literal("BOTH_OUT") }),
  z.object({
    matchId: z.string().min(1),
    choice: z.literal("REPLACE"),
    inEntryId: z.string().min(1).optional(),
    inPersonId: z.string().min(1).optional(),
    outPersonId: z.string().min(1).optional(),
  }),
]);

/** Admin-NoShow: record the decision on an open no-show report. */
export async function decideNoShow(body: z.input<typeof NoShowBody>): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await admin();
    if (!viewer.personId)
      throw new Forbidden("Sign in with an account that is on the people list.");
    const byId = viewer.personId;
    const input = NoShowBody.parse(body);
    await db.$transaction((tx) => writeNoShowDecision(tx, byId, input));
  });
  if (result) return result;
  revalidatePath("/admin", "layout");
  redirect("/admin");
}

// ───────────────────────── Rules (requirements §7, decided 8 Dec) ─────────────────────────

/** Matches that take new rules: not started yet (live and done ones keep theirs). */
const NOT_STARTED = ["UPCOMING", "WAITING"] as const;

/**
 * Saves a game's rules. Matches not started take them (their own copy and their best-of);
 * live and finished matches keep the rules they were played under, so no score changes.
 */
export async function saveGameRules(gameId: string, body: unknown): Promise<ActionResult> {
  const result = await attempt(async () => {
    await admin();
    const game = await db.game.findUnique({
      where: { id: gameId },
      select: { id: true, sport: true, rules: true },
    });
    if (!game) throw new AdminError("This game doesn't exist.");
    const parsed = rulesSchema(game.sport).safeParse(body);
    if (!parsed.success) {
      throw new AdminError(parsed.error.issues[0]?.message ?? "Those rules don't add up.");
    }
    const rules = parsed.data;
    const { bestOf, ...perMatch } = rules;
    await db.$transaction(async (tx) => {
      // Keep anything else stored with the rules (the API keeps slot length here).
      const kept =
        game.rules && typeof game.rules === "object" && !Array.isArray(game.rules)
          ? (game.rules as Record<string, unknown>)
          : {};
      const { groupBestOf: _g, knockoutBestOf: _k, finalBestOf: _f, ...other } = kept;
      void _g;
      void _k;
      void _f;
      await tx.game.update({ where: { id: game.id }, data: { rules: { ...other, ...rules } } });
      const open = await tx.match.findMany({
        where: { gameId: game.id, status: { in: [...NOT_STARTED] } },
        select: {
          id: true,
          stage: true,
          nextMatchId: true,
          nextMatch: { select: { nextMatchId: true } },
        },
      });
      for (const m of open) {
        const n =
          m.stage === "GROUP"
            ? bestOf.group
            : m.nextMatchId === null
              ? bestOf.final
              : m.nextMatch?.nextMatchId === null
                ? bestOf.semi
                : bestOf.knockout;
        // Checked again under the row lock: a match that started meanwhile keeps its rules.
        await tx.match.updateMany({
          where: { id: m.id, status: { in: [...NOT_STARTED] } },
          data: { bestOf: n, rules: perMatch },
        });
      }
    });
  });
  if (result) return result;
  revalidatePath(`/admin/games/${gameId}`);
  revalidatePath(`/games/${gameId}`);
}

// ───────────────────────── Hand edits to the draw (requirements §13, 8 Dec) ─────────────────────────

const Side = z.enum(["A", "B"]);
const Id = z.string().min(1).max(100);

export type SwapPreview =
  | { error: string }
  | {
      lines: { label: string; before: string; after: string; note?: string }[];
      x: string;
      y: string;
    };

/** "What changes" for a swap, without saving. */
export async function previewSwap(
  matchId: string,
  side: string,
  otherId: string,
): Promise<SwapPreview> {
  await admin();
  try {
    return await db.$transaction(async (tx) => {
      const p = await planSwapFor(
        tx,
        Id.parse(matchId),
        Side.parse(side),
        Id.parse(otherId),
        false,
      );
      return { lines: p.lines, x: entryName(p.x), y: entryName(p.y) };
    });
  } catch (error) {
    if (error instanceof AdminError) return { error: error.message };
    throw error;
  }
}

/** Swap two players or pairs in the draw; every match of theirs not started changes. */
export async function saveSwap(
  matchId: string,
  side: string,
  otherId: string,
): Promise<ActionResult> {
  let gameId = "";
  const result = await attempt(async () => {
    await admin();
    await db.$transaction(async (tx) => {
      const m = await tx.match.findUnique({
        where: { id: Id.parse(matchId) },
        select: { gameId: true },
      });
      gameId = m?.gameId ?? "";
      await writeSwap(tx, Id.parse(matchId), Side.parse(side), Id.parse(otherId));
    });
  });
  if (result) return result;
  revalidatePath("/admin", "layout");
  revalidatePath(`/games/${gameId}`);
  redirect(`/admin/games/${gameId}`);
}

const AddBody = z.object({
  gameId: Id,
  entryAId: Id,
  entryBId: Id,
  counts: z.boolean(),
  when: z.string().max(80),
  venue: z.string().max(60),
  scorerId: z.string().max(100),
});

/** Add a match by hand: a play-off that counts, or a friendly that doesn't. */
export async function addGameMatch(body: z.input<typeof AddBody>): Promise<ActionResult> {
  const result = await attempt(async () => {
    await admin();
    const input = AddBody.parse(body);
    const at = input.when ? parseWhen(input.when) : null;
    if (input.when && !at) throw new AdminError("Pick a day and time.");
    await db.$transaction((tx) =>
      writeAddMatch(tx, {
        gameId: input.gameId,
        entryAId: input.entryAId,
        entryBId: input.entryBId,
        counts: input.counts,
        at,
        venue: input.venue || null,
        scorerId: input.scorerId || null,
      }),
    );
  });
  if (result) return result;
  revalidatePath("/admin", "layout");
  revalidatePath(`/games/${body.gameId}`);
  redirect(`/admin/games/${body.gameId}`);
}

/** Delete a match that hasn't started and isn't part of a bracket. */
export async function deleteGameMatch(matchId: string): Promise<ActionResult> {
  let gameId = "";
  const result = await attempt(async () => {
    await admin();
    gameId = await db.$transaction((tx) => writeDeleteMatch(tx, Id.parse(matchId)));
  });
  if (result) return result;
  revalidatePath("/admin", "layout");
  revalidatePath(`/games/${gameId}`);
  redirect(`/admin/games/${gameId}`);
}

/** Redo the draw while nothing has been played: back to set-up. */
export async function redoGameDraw(gameId: string): Promise<ActionResult> {
  const result = await attempt(async () => {
    await admin();
    await db.$transaction((tx) => writeRedo(tx, Id.parse(gameId)), { timeout: 30_000 });
  });
  if (result) return result;
  revalidatePath("/admin", "layout");
  revalidatePath(`/games/${gameId}`);
  redirect(`/admin/games/${gameId}/setup`);
}

/** People › Withdraw: take an entry out of its game (§9.4). */
export async function withdrawEntry(entryId: string, backHref: string): Promise<ActionResult> {
  let gameId = "";
  const result = await attempt(async () => {
    const viewer = await admin();
    if (!viewer.personId)
      throw new Forbidden("Sign in with an account that is on the people list.");
    const byId = viewer.personId;
    gameId = await db.$transaction((tx) => writeWithdraw(tx, Id.parse(entryId), byId), {
      timeout: 30_000,
    });
  });
  if (result) return result;
  revalidatePath("/admin", "layout");
  revalidatePath(`/games/${gameId}`);
  redirect(backHref.startsWith("/admin/people") ? backHref : "/admin/people");
}

// ───────────────────────── Cricket auction (25 Dec) ─────────────────────────

const AuctionSettingsBody = z.object({
  mode: z.enum(["HOST", "CAPTAINS"]).optional(),
  openSeconds: z.number().int().optional(),
  bidSeconds: z.number().int().optional(),
  budget: z.number().int(),
  basePrice: z.number().int(),
  squad: z.number().int(),
});

const StartAuctionBody = z.object({
  gameId: z.string().min(1),
  settings: AuctionSettingsBody,
  teams: z
    .array(z.object({ name: z.string().max(60), captain: z.string().max(64) }))
    .min(1)
    .max(16),
});

const AuctionStepBody = z.object({
  gameId: z.string().min(1),
  version: z.number().int().min(0),
  action: z.discriminatedUnion("type", [
    z.object({ type: z.literal("CALL"), id: z.string().min(1).max(64) }),
    z.object({ type: z.literal("BID"), team: z.number().int().min(0).max(15) }),
    z.object({ type: z.literal("UNDO_BID") }),
    z.object({ type: z.literal("SELL") }),
    z.object({ type: z.literal("PASS") }),
    z.object({ type: z.literal("BRING_BACK") }),
    z.object({ type: z.literal("FINISH") }),
    z.object({ type: z.literal("REOPEN") }),
    z.object({ type: z.literal("PAUSE") }),
    z.object({ type: z.literal("RESUME") }),
  ]),
});

function auctionPaths(gameId: string) {
  revalidatePath(`/admin/games/${gameId}/auction`);
  revalidatePath(`/admin/games/${gameId}/setup`);
  revalidatePath(`/games/${gameId}/auction`);
}

/** Admin-Auction: start the auction with its teams, captains and purse. */
export async function startCricketAuction(
  body: z.input<typeof StartAuctionBody>,
): Promise<ActionResult> {
  const input = StartAuctionBody.parse(body);
  const result = await attempt(async () => {
    await admin();
    await db.$transaction((tx) => writeStartAuction(tx, input));
  });
  if (result) return result;
  auctionPaths(input.gameId);
}

/** One step on the auction board: call up, bid, sell, pass, bring back, finish. */
export async function cricketAuctionStep(
  body: z.input<typeof AuctionStepBody>,
): Promise<ActionResult> {
  const input = AuctionStepBody.parse(body);
  const result = await attempt(async () => {
    await admin();
    const r = await db.$transaction((tx) => writeAuctionStep(tx, input));
    if (r.refused) throw new AdminError(r.refused);
  });
  auctionPaths(input.gameId);
  return result;
}

/** Start over: the auction goes, the sign-ups and the game stay. */
export async function deleteCricketAuction(gameId: string): Promise<ActionResult> {
  const id = z.string().min(1).parse(gameId);
  const result = await attempt(async () => {
    await admin();
    await db.$transaction((tx) => writeDeleteAuction(tx, id));
  });
  if (result) return result;
  auctionPaths(id);
}
