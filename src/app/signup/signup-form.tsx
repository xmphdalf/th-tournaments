"use client";

import { useActionState } from "react";
import { signUp } from "../signin/actions";
import { useBrand } from "@/components/brand";

const INPUT =
  "h-12 rounded-xl border border-border-strong bg-white px-3.5 text-[16px] font-normal text-ink";
const LABEL = "flex flex-col gap-1.5 text-[14px] font-semibold text-ink";

/** Create an account with a work email and a password (12+ characters). */
export function SignUpForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(signUp, undefined);
  const { domain } = useBrand();
  return (
    <form action={action} className="flex w-full flex-col gap-3 text-left">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <label className={LABEL}>
        Full name
        <input
          name="name"
          required
          autoComplete="name"
          defaultValue={state?.values.name}
          className={INPUT}
        />
      </label>
      <label className={LABEL}>
        Work email
        <input
          name="email"
          type="email"
          required
          autoComplete="username"
          placeholder={`name@${domain || "example.com"}`}
          defaultValue={state?.values.email}
          className={INPUT}
        />
      </label>
      <label className={LABEL}>
        Password
        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className={INPUT}
        />
        <span className="text-[12.5px] font-normal text-muted">At least 8 characters</span>
      </label>
      <label className={LABEL}>
        Password again
        <input
          name="confirm"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className={INPUT}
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
        {pending ? "Creating your account…" : "Create account"}
      </button>
    </form>
  );
}
