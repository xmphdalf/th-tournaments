"use server";
/**
 * Server actions for the admin screens (stream C). Each one checks the admin again here:
 * the /admin layout guard doesn't cover a direct POST to an action.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AdminError, writeFixtures } from "@/components/admin/writes";
import { parseDay } from "@/components/admin/when";
import { db } from "@/lib/db";
import { Forbidden, getViewer, requireAdmin } from "@/lib/permissions";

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
    if (error instanceof AdminError || error instanceof Forbidden) return { error: error.message };
    if (error instanceof Error && error.name === "ScoringError") return { error: error.message };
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
