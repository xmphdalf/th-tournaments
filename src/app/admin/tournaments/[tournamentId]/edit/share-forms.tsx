"use client";

import { useActionState } from "react";
import { cn } from "@/lib/cn";
import { shareLinkAction, type ShareState } from "../../actions";

/** Turn on, New link or Turn off for the view-only link (21 Dec). One small form per button. */
export function ShareButton({
  tournamentId,
  change,
  label,
  outline = false,
}: {
  tournamentId: string;
  change: "on" | "new" | "off";
  label: string;
  outline?: boolean;
}) {
  const [state, action, pending] = useActionState<ShareState, FormData>(shareLinkAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-1.5">
      <input type="hidden" name="tournamentId" value={tournamentId} />
      <input type="hidden" name="change" value={change} />
      <button
        type="submit"
        disabled={pending}
        className={cn(
          "inline-flex h-11 items-center text-[14px] font-semibold disabled:opacity-50",
          outline
            ? "h-12 flex-none justify-center rounded-[10px] border border-border-strong bg-white px-4 text-ink md:h-11"
            : "px-3 text-brand",
        )}
      >
        {label}
      </button>
      {state?.error && (
        <p role="alert" className="m-0 text-sm font-semibold text-live-dark">
          {state.error}
        </p>
      )}
    </form>
  );
}
