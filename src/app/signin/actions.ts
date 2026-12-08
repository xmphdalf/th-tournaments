"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { z } from "zod";
import { auth } from "@/lib/auth";

/** Starts Google sign-in (work accounts only, checked in src/lib/auth.ts) and comes back home. */
export async function signIn() {
  const res = await auth.api.signInSocial({
    body: { provider: "google", callbackURL: "/" },
    headers: await headers(),
  });
  if (res.url) redirect(res.url);
  redirect("/");
}

export type PasswordState = { error: string } | undefined;

const PasswordInput = z.object({
  email: z.email().transform((e) => e.trim().toLowerCase()),
  password: z.string().min(1).max(128),
});

/** Pilot accounts: email and password made by the operator (docs/backend-api.md). */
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
  redirect("/");
}
