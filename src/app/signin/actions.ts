"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { safeNext } from "@/lib/signup/rules";

/**
 * Starts Google sign-in (work accounts only, checked in src/lib/auth.ts) and comes back home,
 * or to the sign-up page it started from (`next`, only /join/… pages).
 */
export async function signIn(formData?: FormData) {
  const next = safeNext(formData?.get("next"));
  const res = await auth.api.signInSocial({
    body: { provider: "google", callbackURL: next },
    headers: await headers(),
  });
  if (res.url) redirect(res.url);
  redirect(next);
}

export type PasswordState = { error: string } | undefined;

const PasswordInput = z.object({
  email: z.email().transform((e) => e.trim().toLowerCase()),
  password: z.string().min(1).max(128),
});

/** Email and password (made at /signup, or by the operator for admins). */
export async function signInWithPassword(
  _prev: PasswordState,
  formData: FormData,
): Promise<PasswordState> {
  const input = PasswordInput.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!input.success) return { error: "Enter your email and password." };
  try {
    await auth.api.signInEmail({ body: input.data, headers: await headers() });
  } catch (error) {
    if (error instanceof APIError) return { error: "That email and password don't match." };
    throw error;
  }
  redirect(safeNext(formData.get("next")));
}

const SignUpInput = z
  .object({
    name: z.string().trim().min(1, "Write your name.").max(200),
    email: z.email("Write your work email.").transform((e) => e.trim().toLowerCase()),
    password: z.string().min(8, "Use at least 8 characters.").max(128),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "The passwords don't match." });

export type SignUpState = { error: string; values: { name: string; email: string } } | undefined;

/** Create an account: anyone with an allowed email. Signs them in and goes home. */
export async function signUp(_prev: SignUpState, formData: FormData): Promise<SignUpState> {
  const values = {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
  };
  const input = SignUpInput.safeParse({
    ...values,
    password: formData.get("password") ?? "",
    confirm: formData.get("confirm") ?? "",
  });
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Check the form.", values };
  try {
    await auth.api.signUpEmail({
      body: { name: input.data.name, email: input.data.email, password: input.data.password },
      headers: await headers(),
    });
  } catch (error) {
    if (error instanceof APIError) {
      const exists = /exist/i.test(error.message);
      return {
        error: exists
          ? "There's already an account with this email. Sign in instead."
          : error.message,
        values,
      };
    }
    throw error;
  }
  redirect(safeNext(formData.get("next")));
}

/** Sign out and go to the sign-in page. */
export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/signin");
}
