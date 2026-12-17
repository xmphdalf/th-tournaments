"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { answerPartnerRequest } from "../../actions";

/** Accept / Decline, or Keep playing with Dev / Switch to Kaushik (Signup-Partner mock). */
export function RequestAnswer({
  requestId,
  code,
  taken,
  from,
  foot,
}: {
  requestId: string;
  code: string | null;
  taken: string | null;
  from: string;
  foot: string;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const answer = (accept: boolean) =>
    start(async () => {
      const res = await answerPartnerRequest(requestId, accept);
      if (!res.ok) setError(res.error);
      else router.push(accept && code ? `/join/${code}/done` : "/");
    });
  const main = taken ? `Keep playing with ${taken}` : "Accept";
  const second = taken ? `Switch to ${from}` : "Decline";
  return (
    <div className="flex flex-col gap-2.5 md:flex-row-reverse md:flex-wrap md:items-center md:justify-start">
      {error && (
        <p role="alert" className="m-0 w-full text-[14px] text-live-dark">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => answer(!taken)}
        className="flex h-14 items-center justify-center rounded-[14px] bg-brand px-6 text-[16px] font-bold text-white hover:bg-brand-dark disabled:opacity-50 md:h-[52px] md:rounded-xl md:text-[15px]"
      >
        {main}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => answer(!!taken)}
        className="flex h-[52px] items-center justify-center rounded-[14px] border border-border-strong bg-white px-6 text-[15px] font-semibold text-ink disabled:opacity-50 md:rounded-xl"
      >
        {second}
      </button>
      <p className="mt-1 mb-0 text-center text-[12.5px] text-muted md:w-full md:text-left md:text-[13px]">
        {foot}
      </p>
    </div>
  );
}
