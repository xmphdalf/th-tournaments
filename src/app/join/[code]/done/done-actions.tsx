"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelPartnerRequest, withdrawFromSignup } from "../../actions";

/** The person who asked withdraws their request (Mihir, 17 Dec). */
export function CancelAsk({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          start(async () => {
            const res = await cancelPartnerRequest(requestId);
            if (res.ok) router.refresh();
            else setError(res.error);
          })
        }
        className="-ml-2 h-11 px-2 text-[13px] font-semibold whitespace-nowrap text-muted underline disabled:opacity-50"
      >
        {busy ? "Cancelling…" : "Cancel request"}
      </button>
      {error && (
        <span role="alert" className="text-[12px] text-live-dark">
          {error}
        </span>
      )}
    </>
  );
}

/** "Withdraw from everything", asked once more before it goes. */
export function Withdraw({ code, games }: { code: string; games: number }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!asking)
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="h-11 text-[14px] font-semibold text-muted underline"
      >
        Withdraw from everything
      </button>
    );
  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] border border-border p-4">
      <p className="m-0 text-[14px] leading-normal text-ink">
        Withdraw from all {games} {games === 1 ? "game" : "games"}? Your partners go back to looking
        for a partner. You can sign up again while sign-ups are open.
      </p>
      {error && (
        <p role="alert" className="m-0 text-[14px] text-live-dark">
          {error}
        </p>
      )}
      <div className="flex gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            start(async () => {
              const res = await withdrawFromSignup(code);
              if (res.ok) router.push("/");
              else setError(res.error);
            })
          }
          className="h-11 flex-1 rounded-[10px] bg-live-dark px-4 text-[14px] font-bold text-white disabled:opacity-50"
        >
          {busy ? "Withdrawing…" : "Withdraw"}
        </button>
        <button
          type="button"
          onClick={() => setAsking(false)}
          className="h-11 flex-1 rounded-[10px] border border-border-strong bg-white px-4 text-[14px] font-semibold text-ink"
        >
          Keep my sign-up
        </button>
      </div>
    </div>
  );
}
