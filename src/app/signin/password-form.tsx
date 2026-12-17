"use client";

import { useActionState } from "react";
import { signInWithPassword } from "./actions";

/** Email and password for pilot accounts. Shown when Google sign-in isn't set up. */
export function PasswordForm({ className = "", next }: { className?: string; next?: string }) {
  const [state, action, pending] = useActionState(signInWithPassword, undefined);
  return (
    <form action={action} className={"flex w-full flex-col gap-3 text-left " + className}>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-ink">
        Work email
        <input
          name="email"
          type="email"
          required
          autoComplete="username"
          className="h-12 rounded-xl border border-border-strong bg-white px-3.5 text-[16px] font-normal"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-ink">
        Password
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="h-12 rounded-xl border border-border-strong bg-white px-3.5 text-[16px] font-normal"
        />
      </label>
      {state?.error ? (
        <p role="alert" className="m-0 text-[14px] text-live-dark">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="mt-1 flex h-14 w-full items-center justify-center rounded-[14px] bg-brand text-[16px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60 md:h-[52px] md:rounded-xl md:text-[15px]"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
