"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { DOUBLES, type EventKey } from "@/lib/import/registrations";
import { currentViewer } from "@/lib/guards";
import { SIGNUP_CODE, SIGNUP_EVENTS } from "@/lib/signup/rules";
import {
  answerRequest,
  cancelRequest,
  ensurePerson,
  saveSignup,
  SignupRefused,
  withdrawSignup,
} from "@/lib/signup/writes";

/**
 * Sign-up link (17 Dec). Every action checks the signed-in account on the server and works on
 * that person only: the page sends no person id.
 */

export type SignupResult = { ok: true } | { ok: false; error: string };

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const partner = z
  .union([
    z.object({ personId: z.string().min(1).max(64) }),
    z.object({ email: z.email().max(200) }),
  ])
  .nullable();

const SignupInput = z.object({
  code: z.string().regex(SIGNUP_CODE),
  name: z.string().trim().min(1, "Write your name.").max(200),
  phone: z.string().trim().max(40).nullable(),
  gender: z.string().trim().max(40).nullable(),
  games: z
    .array(z.object({ event: z.enum(SIGNUP_EVENTS as [EventKey, ...EventKey[]]), partner }))
    .max(SIGNUP_EVENTS.length),
  awayDays: z.array(day).max(62),
  note: z.string().trim().max(1000).nullable(),
});

async function signedIn() {
  const viewer = await currentViewer();
  if (!viewer) throw new SignupRefused("Sign in first.");
  return viewer;
}

async function run(fn: () => Promise<void>): Promise<SignupResult> {
  try {
    await fn();
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    if (error instanceof SignupRefused) return { ok: false, error: error.message };
    if (error instanceof z.ZodError)
      return { ok: false, error: error.issues[0]?.message ?? "Check the form." };
    throw error;
  }
}

/** "Sign up · 4 games": saves the one page. */
export async function submitSignup(input: z.input<typeof SignupInput>): Promise<SignupResult> {
  return run(async () => {
    const v = SignupInput.parse(input);
    const viewer = await signedIn();
    const t = await db.tournament.findUnique({
      where: { signupCode: v.code },
      select: { id: true },
    });
    if (!t) throw new SignupRefused("This sign-up link isn't there any more.");
    // Doubles partners only on doubles games (the page never sends others).
    for (const g of v.games) if (!DOUBLES.includes(g.event)) g.partner = null;
    await db.$transaction(
      async (tx) => {
        // One save at a time per tournament, so two people picking each other can't race.
        await tx.$executeRaw`SELECT 1 FROM "Tournament" WHERE id = ${t.id} FOR UPDATE`;
        const me = await ensurePerson(tx, { email: viewer.email, name: v.name });
        await saveSignup(tx, { tournamentId: t.id, personId: me.id, form: v });
      },
      { timeout: 20_000 },
    );
  });
}

/** The person who asked withdraws their partner request (Mihir, 17 Dec). */
export async function cancelPartnerRequest(requestId: string): Promise<SignupResult> {
  return run(async () => {
    const id = z.string().min(1).max(64).parse(requestId);
    const viewer = await signedIn();
    await db.$transaction(async (tx) => {
      const me = await ensurePerson(tx, { email: viewer.email, name: viewer.name });
      const ask = await tx.partnerRequest.findUnique({
        where: { id },
        select: { tournamentId: true },
      });
      if (ask)
        await tx.$executeRaw`SELECT 1 FROM "Tournament" WHERE id = ${ask.tournamentId} FOR UPDATE`;
      await cancelRequest(tx, { requestId: id, personId: me.id });
    });
  });
}

/** Accept or decline a partner request ("Switch to Kaushik" is an accept while paired). */
export async function answerPartnerRequest(
  requestId: string,
  accept: boolean,
): Promise<SignupResult> {
  return run(async () => {
    const id = z.string().min(1).max(64).parse(requestId);
    const yes = z.boolean().parse(accept);
    const viewer = await signedIn();
    await db.$transaction(
      async (tx) => {
        const ask = await tx.partnerRequest.findUnique({
          where: { id },
          select: { tournamentId: true },
        });
        if (ask)
          await tx.$executeRaw`SELECT 1 FROM "Tournament" WHERE id = ${ask.tournamentId} FOR UPDATE`;
        const me = await ensurePerson(tx, { email: viewer.email, name: viewer.name });
        await answerRequest(tx, { requestId: id, personId: me.id, accept: yes });
      },
      { timeout: 20_000 },
    );
  });
}

/** "Withdraw from everything" while sign-ups are open. */
export async function withdrawFromSignup(code: string): Promise<SignupResult> {
  return run(async () => {
    const c = z.string().regex(SIGNUP_CODE).parse(code);
    const viewer = await signedIn();
    const t = await db.tournament.findUnique({ where: { signupCode: c }, select: { id: true } });
    if (!t) throw new SignupRefused("This sign-up link isn't there any more.");
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM "Tournament" WHERE id = ${t.id} FOR UPDATE`;
      const me = await ensurePerson(tx, { email: viewer.email, name: viewer.name });
      await withdrawSignup(tx, { tournamentId: t.id, personId: me.id });
    });
  });
}
