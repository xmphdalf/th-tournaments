"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { buttonClass } from "@/components/ui/button";
import { resetLoginAction } from "@/lib/people-actions";

// People › Edit › Reset login (17 Dec, requirements §13). No mock: the same "What changes"
// sheet as Withdraw (src/components/people/withdraw.tsx).

export function ResetLoginConfirm({
  personId,
  backHref,
  closeHref,
  changes,
  blocked,
}: {
  personId: string;
  backHref: string;
  closeHref: string;
  changes: string;
  blocked: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-1 flex-col gap-[18px]">
      <p role="status" className="m-0 rounded-xl bg-surface px-4 py-3 text-sm text-ink-2">
        <b className="text-ink">{blocked ? "Can't do this:" : "What changes:"}</b> {changes}
      </p>
      {error && (
        <p role="alert" className="m-0 text-sm font-semibold text-live-dark">
          {error}
        </p>
      )}
      <div className="mt-auto flex gap-3 pt-2">
        <Link
          href={closeHref}
          className="hidden h-[52px] flex-1 items-center justify-center rounded-xl border border-border-strong text-[15px] font-semibold text-ink no-underline hover:text-ink md:flex"
        >
          Cancel
        </Link>
        <button
          type="button"
          disabled={pending || blocked}
          onClick={() => {
            setError(null);
            start(async () => {
              const res = await resetLoginAction(personId, backHref);
              if (res?.error) setError(res.error);
            });
          }}
          className={buttonClass("primary", "xl", "flex-1 px-3 md:h-[52px] md:flex-[2]")}
        >
          Reset login
        </button>
      </div>
    </div>
  );
}
