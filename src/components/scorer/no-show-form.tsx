"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { NAME_FIT } from "@/components/ui/fit";
import type { Side } from "@/lib/scoring/types";

/** Scorer-NoShow: who isn't here, then report it to the admin. */
export function NoShowForm({
  matchId,
  nameA,
  nameB,
  note,
  tooEarly = false,
}: {
  matchId: string;
  nameA: string;
  nameB: string;
  note: React.ReactNode;
  /** Before start + 10 minutes the report can't be sent yet (#27). */
  tooEarly?: boolean;
}) {
  const router = useRouter();
  const [missing, setMissing] = useState<Side[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (s: Side) =>
    setMissing((m) => (m.includes(s) ? m.filter((x) => x !== s) : [...m, s].sort()));

  async function report() {
    if (busy || missing.length === 0) return;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/matches/${matchId}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "NO_SHOW", missing }),
    }).catch(() => null);
    if (res?.ok) {
      router.push("/scorer");
      router.refresh();
      return;
    }
    const body = (await res?.json().catch(() => null)) as { error?: string } | null;
    setError(body?.error ?? "Couldn't send the report. Check the connection and try again.");
    setBusy(false);
  }

  return (
    <>
      <section aria-labelledby="who" className="flex flex-col gap-2.5">
        <h2 id="who" className="m-0 text-[16px] font-bold">
          Who isn&apos;t here?
        </h2>
        <div className="-mt-1 text-[13px] text-muted">Pick one or both.</div>
        <div role="group" aria-labelledby="who" className="grid grid-cols-2 gap-2">
          {(["A", "B"] as const).map((s) => {
            const on = missing.includes(s);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(s)}
                className={cn(
                  "h-14 touch-manipulation rounded-[14px] text-[16px] text-ink",
                  NAME_FIT,
                  on
                    ? "border-2 border-brand bg-select-bg font-bold"
                    : "border border-border-strong bg-white font-semibold",
                )}
              >
                {s === "A" ? nameA : nameB}
              </button>
            );
          })}
        </div>
      </section>
      {note}
      <span className="flex-1" />
      {error && (
        <p role="alert" className="m-0 text-[14px] font-semibold text-warn">
          {error}
        </p>
      )}
      <div className="flex flex-col">
        <button
          type="button"
          onClick={report}
          disabled={busy || tooEarly || missing.length === 0}
          className="h-14 touch-manipulation rounded-[14px] bg-brand text-[16px] font-bold text-white disabled:opacity-50"
        >
          Report to admin
        </button>
        <Link
          href={`/scorer/matches/${matchId}`}
          className="mt-[22px] flex h-12 items-center justify-center text-[15px] font-semibold text-muted-2"
        >
          They&apos;re here, start the match
        </Link>
      </div>
    </>
  );
}
