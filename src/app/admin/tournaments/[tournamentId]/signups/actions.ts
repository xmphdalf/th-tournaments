"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import type { EventKey } from "@/lib/import/registrations";
import { Forbidden, getViewer, requireAdmin } from "@/lib/permissions";
import { localInstant, SIGNUP_EVENTS } from "@/lib/signup/rules";
import { addByOrganiser, pairByOrganiser, setSignupLink, SignupRefused } from "@/lib/signup/writes";

/** Sign-ups page actions (Signup-Admin-List mock). Admins only, checked here. */

export type AdminSignupState = { error: string } | undefined;

const id = z.string().min(1).max(64);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");
const minutes = z.coerce
  .number()
  .int()
  .min(0)
  .max(24 * 60 - 1);
const event = z.enum(SIGNUP_EVENTS as [EventKey, ...EventKey[]]);

async function admin() {
  const viewer = await getViewer();
  requireAdmin(viewer);
}

async function act(
  tournamentId: string,
  fn: () => Promise<void>,
  back = "",
): Promise<AdminSignupState> {
  try {
    await admin();
    await fn();
  } catch (error) {
    if (error instanceof SignupRefused || error instanceof Forbidden)
      return { error: error.message };
    if (error instanceof z.ZodError)
      return { error: error.issues[0]?.message ?? "That didn't work." };
    throw error;
  }
  revalidatePath("/", "layout");
  redirect(`/admin/tournaments/${tournamentId}/signups${back}`);
}

/**
 * Open the link (Edit tournament of a CSV tournament: late sign-ups), change its closing time,
 * or reopen it. The closing time must be ahead, and before the tournament ends.
 */
export async function saveSignupLink(
  _prev: AdminSignupState,
  formData: FormData,
): Promise<AdminSignupState> {
  const tournamentId = String(formData.get("tournamentId") ?? "");
  return act(tournamentId, async () => {
    const v = z
      .object({
        tournamentId: id,
        closesOn: day,
        closesAt: minutes,
        askPhone: z.enum(["on"]).optional(),
        askGender: z.enum(["on"]).optional(),
        asks: z.enum(["1"]).optional(),
      })
      .parse({
        tournamentId,
        closesOn: formData.get("closesOn"),
        closesAt: formData.get("closesAt"),
        askPhone: formData.get("askPhone") ?? undefined,
        askGender: formData.get("askGender") ?? undefined,
        asks: formData.get("asks") ?? undefined,
      });
    const closes = localInstant(v.closesOn, v.closesAt);
    if (closes <= new Date()) throw new SignupRefused("Pick a closing time that's still ahead.");
    const t = await db.tournament.findUnique({
      where: { id: v.tournamentId },
      select: { endsOn: true, endedAt: true },
    });
    if (!t) throw new SignupRefused("This tournament isn't there any more.");
    if (t.endedAt) throw new SignupRefused("This tournament has ended.");
    if (closes >= localInstant(t.endsOn.toISOString().slice(0, 10), 24 * 60))
      throw new SignupRefused("Close sign-ups before the tournament ends.");
    await db.$transaction((tx) =>
      setSignupLink(tx, {
        tournamentId: v.tournamentId,
        closesAt: closes,
        // Only the open form shows the asks; changing the time keeps them as they are.
        ...(v.asks ? { askPhone: !!v.askPhone, askGender: !!v.askGender } : {}),
      }),
    );
  });
}

/** "Close sign-ups now": the link says closed from now on. Reopen sets a new time. */
export async function closeSignupsNow(
  _prev: AdminSignupState,
  formData: FormData,
): Promise<AdminSignupState> {
  const tournamentId = String(formData.get("tournamentId") ?? "");
  return act(tournamentId, async () => {
    id.parse(tournamentId);
    const done = await db.tournament.updateMany({
      where: { id: tournamentId, signupCode: { not: null } },
      data: { signupClosesAt: new Date() },
    });
    if (!done.count) throw new SignupRefused("This tournament has no sign-up link.");
  });
}

/** "Pick partner": pairs two people waiting in the same doubles game. */
export async function pickPartner(
  _prev: AdminSignupState,
  formData: FormData,
): Promise<AdminSignupState> {
  const tournamentId = String(formData.get("tournamentId") ?? "");
  return act(tournamentId, async () => {
    const v = z
      .object({ tournamentId: id, event, a: id, b: id })
      .parse(Object.fromEntries(formData));
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM "Tournament" WHERE id = ${v.tournamentId} FOR UPDATE`;
      await pairByOrganiser(tx, v);
    });
  });
}

/** "Add someone": an organiser signs a person up. */
export async function addSomeone(
  _prev: AdminSignupState,
  formData: FormData,
): Promise<AdminSignupState> {
  const tournamentId = String(formData.get("tournamentId") ?? "");
  return act(tournamentId, async () => {
    const v = z
      .object({
        tournamentId: id,
        personId: z.string().min(1, "Pick a person.").max(64),
        events: z.array(event),
      })
      .parse({
        tournamentId,
        personId: formData.get("personId") ?? "",
        events: formData.getAll("events"),
      });
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM "Tournament" WHERE id = ${v.tournamentId} FOR UPDATE`;
      await addByOrganiser(tx, v);
    });
  });
}
