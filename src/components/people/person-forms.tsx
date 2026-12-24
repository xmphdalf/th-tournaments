"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useBrand } from "@/components/brand";
import { Field, TextInput } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { addScorerAction, updatePersonAction, type PeopleFormState } from "@/lib/people-actions";

const PRIMARY =
  "flex h-14 flex-1 items-center justify-center rounded-[14px] bg-brand text-base font-bold text-white disabled:opacity-50 md:h-[52px] md:rounded-xl md:text-[15px]";
const SECONDARY =
  "hidden h-[52px] flex-1 items-center justify-center rounded-xl border border-border-strong text-[15px] font-semibold text-ink no-underline hover:text-ink md:flex";

function FormError({ state }: { state: PeopleFormState }) {
  return state?.error ? (
    <p role="alert" className="m-0 text-sm font-semibold text-live-dark">
      {state.error}
    </p>
  ) : null;
}

/** People › Add a scorer: name and email. An existing person with that email becomes a scorer. */
export function AddScorerForm({ q, closeHref }: { q: string; closeHref: string }) {
  const [state, action, pending] = useActionState(addScorerAction, undefined);
  return (
    <form action={action} className="flex flex-1 flex-col gap-[18px]">
      <input type="hidden" name="q" value={q} />
      <Field label="Name">
        <TextInput name="name" required defaultValue={state?.values.name} autoComplete="off" />
      </Field>
      <Field label="Email">
        <TextInput
          name="email"
          type="email"
          required
          defaultValue={state?.values.email}
          autoComplete="off"
        />
      </Field>
      <p className="m-0 text-sm text-muted">
        They&apos;ll see &quot;Score matches&quot; and the matches you assign them. Someone already
        on the list just becomes a scorer too.
      </p>
      <FormError state={state} />
      <div className="mt-auto flex gap-3 pt-2">
        <Link href={closeHref} className={SECONDARY}>
          Cancel
        </Link>
        <button type="submit" disabled={pending} className={PRIMARY}>
          Add a scorer
        </button>
      </div>
    </form>
  );
}

/** People › Edit: name, email, phone, and whether they're a scorer and an admin. */
export function EditPersonForm({
  q,
  closeHref,
  person,
  adminLock,
  canSignIn,
  games,
  login,
}: {
  q: string;
  closeHref: string;
  person: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    isScorer: boolean;
    isAdmin: boolean;
  };
  /** Why the Admin tick can't change: it's you, or they have no account yet. */
  adminLock?: "self" | "no-account" | null;
  canSignIn: boolean;
  /** The games they play in (§9.4: withdraw from one game). */
  games?: { key: string; name: string; note: string; href: string | null }[];
  /** Their login addresses (theirs and any +tag copy), and where Reset login opens. */
  login?: { emails: string[]; resetHref: string | null };
}) {
  const { domain } = useBrand();
  const [state, action, pending] = useActionState(updatePersonAction, undefined);
  return (
    <form action={action} className="flex flex-1 flex-col gap-[18px]">
      <input type="hidden" name="q" value={q} />
      <input type="hidden" name="id" value={person.id} />
      <Field label="Name">
        <TextInput
          name="name"
          required
          defaultValue={state?.values.name ?? person.name}
          autoComplete="off"
        />
      </Field>
      <Field label="Email">
        <TextInput
          name="email"
          type="email"
          required
          defaultValue={state?.values.email ?? person.email}
          autoComplete="off"
        />
      </Field>
      {!canSignIn && (
        <p className="-mt-2 mb-0 text-sm text-warn">
          {person.email} isn&apos;t on {domain}, so they can&apos;t sign in.
        </p>
      )}
      <Field label="Phone">
        <TextInput
          name="phone"
          type="tel"
          defaultValue={state?.values.phone ?? person.phone ?? ""}
          autoComplete="off"
          className="tabular-nums"
        />
      </Field>
      <label className="flex min-h-11 items-center gap-3 text-[15px] font-semibold">
        <input
          type="checkbox"
          name="scorer"
          defaultChecked={state ? state.values.scorer === "on" : person.isScorer}
          className="size-5 accent-brand"
        />
        Scorer
        <span className="text-sm font-normal text-muted">· can be assigned matches to score</span>
      </label>
      <div className="-mt-2 flex flex-col">
        <input type="hidden" name="adminShown" value="1" />
        {/* A disabled box isn't sent, so a locked "on" is sent here instead. */}
        {adminLock && person.isAdmin && <input type="hidden" name="admin" value="on" />}
        <label
          className={cn(
            "flex min-h-11 items-center gap-3 text-[15px] font-semibold",
            adminLock && "text-muted",
          )}
        >
          <input
            type="checkbox"
            name="admin"
            disabled={!!adminLock}
            aria-describedby={adminLock ? "admin-lock" : undefined}
            defaultChecked={state && !adminLock ? state.values.admin === "on" : person.isAdmin}
            className="size-5 accent-brand"
          />
          Admin
          <span className="text-sm font-normal text-muted">
            · can manage tournaments, people and results
          </span>
        </label>
        {adminLock && (
          <p id="admin-lock" className="m-0 pl-8 text-[13px] text-muted">
            {adminLock === "self"
              ? "You can't remove your own admin access. Ask another admin."
              : "They need to sign in once before they can be an admin."}
          </p>
        )}
      </div>
      {login && (
        <div className="flex min-h-12 items-center gap-3 border-t border-divider pt-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold">Login</span>
            {login.emails.length ? (
              login.emails.map((e) => (
                <span key={e} className="block text-[13px] break-all text-muted">
                  {e}
                </span>
              ))
            ) : (
              <span className="block text-[13px] text-muted">No login yet</span>
            )}
          </span>
          {login.resetHref && (
            <Link
              href={login.resetHref}
              aria-label={`Reset login for ${person.name}`}
              className="inline-flex h-11 flex-none items-center text-sm font-semibold no-underline"
            >
              Reset login
            </Link>
          )}
        </div>
      )}
      {games && games.length > 0 && (
        <div className="flex flex-col">
          <span id="playing-in" className="mb-1 text-[13px] font-semibold">
            Playing in
          </span>
          <ul aria-labelledby="playing-in" className="m-0 flex list-none flex-col p-0">
            {games.map((g) => (
              <li
                key={g.key}
                className="flex min-h-12 items-center gap-3 border-t border-divider first:border-t-0"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{g.name}</span>
                  <span className="block text-[13px] text-muted">{g.note}</span>
                </span>
                {g.href && (
                  <Link
                    href={g.href}
                    aria-label={`Withdraw from ${g.name}`}
                    className="inline-flex h-11 flex-none items-center text-sm font-semibold no-underline"
                  >
                    Withdraw
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <FormError state={state} />
      <div className="mt-auto flex gap-3 pt-2">
        <Link href={closeHref} className={SECONDARY}>
          Cancel
        </Link>
        <button type="submit" disabled={pending} className={PRIMARY}>
          Save
        </button>
      </div>
    </form>
  );
}
