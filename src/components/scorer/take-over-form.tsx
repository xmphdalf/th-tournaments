"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * Take over a live match from its scorer (21 Dec). Not in the mocks: the ask was that any
 * scorer can pick up any match, so the button sits where the Start screen's button does.
 */
export function TakeOverForm({ matchId, scorer }: { matchId: string; scorer: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function takeOver() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/matches/${matchId}/take-over`, { method: "POST" }).catch(
      () => null,
    );
    if (!res?.ok) {
      const body = (await res?.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Couldn't take over. Check the connection and try again.");
      setBusy(false);
    }
    // Taken over (or the match moved on): the page shows the pad or the latest state.
    router.refresh();
  }

  return (
    <>
      <p className="m-0 rounded-[14px] bg-surface px-4 py-3.5 text-[14px] leading-[1.55] text-ink-2 md:text-[15px]">
        Take over if {scorer} can&apos;t carry on. The score so far stays, and {scorer}&apos;s phone
        stops saving points as soon as you do.
      </p>
      <span className="flex-1 md:hidden" />
      {error && (
        <p role="alert" className="m-0 text-[14px] font-semibold text-warn">
          {error}
        </p>
      )}
      <div className="flex flex-col md:flex-row md:pt-2">
        <button
          type="button"
          onClick={takeOver}
          disabled={busy}
          className="h-14 touch-manipulation rounded-[14px] bg-brand text-[16px] font-bold text-white disabled:opacity-60 md:px-7"
        >
          Take over scoring
        </button>
      </div>
    </>
  );
}
