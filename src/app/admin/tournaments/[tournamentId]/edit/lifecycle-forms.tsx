"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { TextInput } from "@/components/ui/field";
import {
  confirmsDelete,
  confirmsReset,
  deletePhrase,
  resetPhrase,
} from "@/lib/tournament-lifecycle-words";
import {
  deleteTournamentAction,
  endTournamentAction,
  reopenTournamentAction,
  resetTournamentAction,
  type LifecycleState,
} from "../../actions";

// Brand blue like the app's other confirms: the words and the typed phrase carry the warning.
const PRIMARY =
  "flex min-h-14 flex-1 items-center justify-center rounded-[14px] bg-brand px-4 py-2 text-center text-base font-bold text-white disabled:opacity-50 md:min-h-[52px] md:flex-[2] md:rounded-xl md:text-[15px]";
const SECONDARY =
  "hidden h-[52px] flex-1 items-center justify-center rounded-xl border border-border-strong text-[15px] font-semibold text-ink no-underline hover:text-ink md:flex";

function FormError({ state }: { state: LifecycleState }) {
  return state?.error ? (
    <p role="alert" className="m-0 text-sm font-semibold text-live-dark">
      {state.error}
    </p>
  ) : null;
}

/** End tournament: the confirm sheet's form. */
export function EndForm({ id, name, closeHref }: { id: string; name: string; closeHref: string }) {
  const [state, action, pending] = useActionState(endTournamentAction, undefined);
  return (
    <form action={action} className="flex flex-1 flex-col gap-[18px]">
      <input type="hidden" name="tournamentId" value={id} />
      <FormError state={state} />
      <div className="mt-auto flex gap-3 pt-2">
        <Link href={closeHref} className={SECONDARY}>
          Cancel
        </Link>
        <button type="submit" disabled={pending} className={PRIMARY}>
          End {name}
        </button>
      </div>
    </form>
  );
}

/** Reopen: one button, no confirm (it only undoes End). */
export function ReopenForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(reopenTournamentAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="tournamentId" value={id} />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-12 items-center justify-center rounded-[10px] border border-border-strong px-4 text-[14px] font-semibold text-ink disabled:opacity-50 md:h-11"
      >
        Reopen tournament
      </button>
      <FormError state={state} />
    </form>
  );
}

/** Delete: the admin types "delete <name>" (shown here) before the button works. */
export function DeleteForm(props: { id: string; name: string; closeHref: string }) {
  return (
    <TypedConfirmForm
      {...props}
      action={deleteTournamentAction}
      phrase={deletePhrase(props.name)}
      confirms={(typed) => confirmsDelete(typed, props.name)}
      label="Delete for good"
    />
  );
}

/** Reset (17 Dec): the admin types "reset <name>" before the button works. */
export function ResetForm(props: { id: string; name: string; closeHref: string }) {
  return (
    <TypedConfirmForm
      {...props}
      action={resetTournamentAction}
      phrase={resetPhrase(props.name)}
      confirms={(typed) => confirmsReset(typed, props.name)}
      label="Reset tournament"
    />
  );
}

function TypedConfirmForm({
  id,
  closeHref,
  action: serverAction,
  phrase,
  confirms,
  label,
}: {
  id: string;
  name: string;
  closeHref: string;
  action: (prev: LifecycleState, formData: FormData) => Promise<LifecycleState>;
  phrase: string;
  confirms: (typed: string) => boolean;
  label: string;
}) {
  const [state, action, pending] = useActionState(serverAction, undefined);
  const [typed, setTyped] = useState(state?.typed ?? "");
  const ok = confirms(typed);
  return (
    <form action={action} className="flex flex-1 flex-col gap-[18px]">
      <input type="hidden" name="tournamentId" value={id} />
      <label className="flex flex-col gap-2 text-[15px] font-semibold">
        <span>
          To confirm, type{" "}
          <b className="rounded-md bg-surface px-1.5 py-0.5 font-semibold text-ink select-all">
            {phrase}
          </b>
        </span>
        <TextInput
          name="confirm"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-describedby="confirm-hint"
          className="font-normal"
        />
      </label>
      <span id="confirm-hint" className="-mt-3 text-[13px] text-muted">
        Capitals and the &quot;·&quot; don&apos;t matter.
      </span>
      <FormError state={state} />
      <div className="mt-auto flex gap-3 pt-2">
        <Link href={closeHref} className={SECONDARY}>
          Cancel
        </Link>
        <button type="submit" disabled={pending || !ok} className={PRIMARY}>
          {label}
        </button>
      </div>
    </form>
  );
}
