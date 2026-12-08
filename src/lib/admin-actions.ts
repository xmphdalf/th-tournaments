"use server";
/**
 * Server actions for the admin screens (stream C). Each one checks the admin again here:
 * the /admin layout guard doesn't cover a direct POST to an action.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { entryName, resetPlayers } from "@/components/admin/names";
import { parseDay } from "@/components/admin/when";
import {
  AdminError,
  computeResets,
  writeFixtures,
  writeMatchEdit,
  writeNoShowDecision,
} from "@/components/admin/writes";
import { db } from "@/lib/db";
import { Forbidden, getViewer, requireAdmin } from "@/lib/permissions";
import { ScoringError } from "@/lib/scoring/reduce";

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
  entries: z.array(z.array(z.string().min(1)).min(1).max(2)),
  starts: z.string(),
  ends: z.string(),
  venueCount: z.number().int().min(1).max(20),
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
    if (!startsOn) throw new AdminError('Write the start date like "Mon 7 Dec".');
    if (!endsOn) throw new AdminError('Write the end date like "Fri 11 Dec".');
    await db.$transaction((tx) =>
      writeFixtures(tx, {
        gameId: input.gameId,
        format: input.format,
        groupCount: input.groupCount,
        advancePerGroup: input.advancePerGroup,
        entries: input.entries,
        startsOn,
        endsOn,
        venueCount: input.venueCount,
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

export type EditPreview = {
  /** The new winner's name, when the games decide the match. */
  winner: string | null;
  /** True when the games give a different winner than the saved result. */
  changesWinner: boolean;
  resets: { label: string; players: string; wasPlayed: boolean }[];
};

/** What the sheet shows before saving: the same reset list the server uses on save. */
export async function previewMatchEdit(matchId: string, games: unknown): Promise<EditPreview> {
  await admin();
  const parsed = Games.parse(games);
  const r = await computeResets(db, matchId, parsed);
  const winner = r.side === "A" ? r.match.entryA : r.side === "B" ? r.match.entryB : null;
  return {
    winner: winner ? entryName(winner) : null,
    changesWinner: !!r.winnerId && r.winnerId !== r.match.winnerEntryId,
    resets: r.items.map((i) => ({
      label: i.label ?? "A later match",
      players: resetPlayers(i.a, i.b, (id) => r.names?.get(id) ?? ""),
      wasPlayed: i.wasPlayed,
    })),
  };
}

const EditBody = z.object({
  matchId: z.string().min(1),
  when: z.string(),
  venue: z.string(),
  scorerId: z.string(),
  /** Null when the result wasn't touched. */
  games: Games.nullable(),
  withdrew: z.enum(["A", "B"]).nullable(),
});

/** Admin-EditMatch: save the time, venue, scorer, and a new result or a walkover. */
export async function saveMatchEdit(body: z.input<typeof EditBody>): Promise<ActionResult> {
  let gameId = "";
  const result = await attempt(async () => {
    const viewer = await admin();
    if (!viewer.personId)
      throw new Forbidden("Sign in with a work account that is on the people list.");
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
      throw new Forbidden("Sign in with a work account that is on the people list.");
    const byId = viewer.personId;
    const input = NoShowBody.parse(body);
    await db.$transaction((tx) => writeNoShowDecision(tx, byId, input));
  });
  if (result) return result;
  revalidatePath("/admin", "layout");
  redirect("/admin");
}
