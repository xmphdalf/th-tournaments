"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, TextInput } from "@/components/ui/field";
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

/** People › Add a scorer: name and work email. An existing person with that email becomes a scorer. */
export function AddScorerForm({ q, closeHref }: { q: string; closeHref: string }) {
  const [state, action, pending] = useActionState(addScorerAction, undefined);
  return (
    <form action={action} className="flex flex-1 flex-col gap-[18px]">
      <input type="hidden" name="q" value={q} />
      <Field label="Name">
        <TextInput name="name" required defaultValue={state?.values.name} autoComplete="off" />
      </Field>
      <Field label="Work email">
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

/** People › Edit: name, work email, phone, and whether they're a scorer. */
export function EditPersonForm({
  q,
  closeHref,
  person,
  workEmail,
}: {
  q: string;
  closeHref: string;
  person: { id: string; name: string; email: string; phone: string | null; isScorer: boolean };
  workEmail: boolean;
}) {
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
      <Field label="Work email">
        <TextInput
          name="email"
          type="email"
          required
          defaultValue={state?.values.email ?? person.email}
          autoComplete="off"
        />
      </Field>
      {!workEmail && (
        <p className="-mt-2 mb-0 text-sm text-warn">
          {person.email} isn&apos;t a work email, so they can&apos;t sign in.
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
