"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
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
