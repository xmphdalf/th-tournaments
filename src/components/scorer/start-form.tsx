"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { NAME_FIT } from "@/components/ui/fit";
import type { Mode, Sport } from "@/lib/scoring/reduce";
import type { Side } from "@/lib/scoring/types";

const MODES: Record<Exclude<Sport, "FOOSBALL">, Record<Mode, string>> = {
  CARROM: {
    SIMPLE: "Who won the board and the points. No fouls.",
    DETAILED: "Coins left, queen and fouls counted for you",
  },
  TABLE_TENNIS: {
    SIMPLE: "Tap the side that won the point. No serve tracking.",
    DETAILED: "Serve ring, deuce hint, first-server choice",
  },
  PICKLEBALL: {
    SIMPLE: "Tap the side that won the rally. Side-outs and the server are handled silently.",
    DETAILED: "Score call (4-2-1), server 1/2 shown",
  },
  CRICKET: {
    SIMPLE: "Runs, extras and wickets. The quickest to tap.",
    DETAILED: "Who bats and bowls too, for the scorecards and player stats",
  },
};

/** Start match (Scorer-Start, W-Scorer-Start): who starts, Simple or Detailed, then go live. */
export function StartForm({
  matchId,
  sport,
  defaultMode,
  nameA,
  nameB,
  bestOf = 3,
  pickWinner = false,
}: {
  matchId: string;
  sport: Sport;
  defaultMode: Mode;
  nameA: string;
  nameB: string;
  /** One-game matches don't say that the first server swaps each game (#25). */
  bestOf?: number;
  /** Carrom scored by picking each round's winner (10 Dec): nothing to choose before Start. */
  pickWinner?: boolean;
}) {
  const router = useRouter();
  const [first, setFirst] = useState<Side>("A");
  // Cricket: who won the toss, and who bats first.
  const cricket = sport === "CRICKET";
  const [toss, setToss] = useState<Side>("A");
  const fixedMode = sport === "FOOSBALL" || pickWinner;
  const [mode, setMode] = useState<Mode>(fixedMode ? "SIMPLE" : defaultMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const askFirst =
    cricket ||
    (sport === "CARROM" && !pickWinner) ||
    sport === "PICKLEBALL" ||
    (sport === "TABLE_TENNIS" && mode === "DETAILED");

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/matches/${matchId}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: "START",
        mode,
        ...(askFirst ? { first } : {}),
        ...(cricket ? { toss } : {}),
      }),
    }).catch(() => null);
    if (!res?.ok) {
      const body = (await res?.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Couldn't start the match. Check the connection and try again.");
      setBusy(false);
    }
    // Started (or someone else started it): the page shows the pad.
    router.refresh();
  }

  const radio = (on: boolean) =>
    on ? "border-2 border-brand bg-select-bg" : "border border-border-strong bg-white";

  const pickTwo = (
    id: string,
    title: string,
    value: Side,
    set: (s: Side) => void,
    labels: (s: Side) => string = (s) => (s === "A" ? nameA : nameB),
  ) => (
    <section aria-labelledby={id} className="flex flex-col gap-2.5 md:gap-3">
      <h2 id={id} className="m-0 text-[16px] font-bold md:text-[18px]">
        {title}
      </h2>
      <div role="radiogroup" aria-labelledby={id} className="grid grid-cols-2 gap-2 md:gap-2.5">
        {(["A", "B"] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={value === s}
            onClick={() => set(s)}
            className={cn(
              "h-14 touch-manipulation rounded-[14px] text-[16px] text-ink md:h-[60px] md:text-[17px]",
              NAME_FIT,
              radio(value === s),
              value === s ? "font-bold" : "font-semibold",
            )}
          >
            {labels(s)}
          </button>
        ))}
      </div>
    </section>
  );

  return (
    <>
      {cricket && pickTwo("toss", "Who won the toss?", toss, setToss)}
      {cricket && pickTwo("bat", "Who bats first?", first, setFirst)}
      {askFirst && !cricket && (
        <section aria-labelledby="first" className="flex flex-col gap-2.5 md:gap-3">
          <h2 id="first" className="m-0 text-[16px] font-bold md:text-[18px]">
            {sport === "CARROM" ? "Who breaks first?" : "Who serves first?"}
          </h2>
          <div
            role="radiogroup"
            aria-labelledby="first"
            className="grid grid-cols-2 gap-2 md:gap-2.5"
          >
            {(["A", "B"] as const).map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={first === s}
                onClick={() => setFirst(s)}
                className={cn(
                  "h-14 touch-manipulation rounded-[14px] text-[16px] text-ink md:h-[60px] md:text-[17px]",
                  NAME_FIT,
                  radio(first === s),
                  first === s ? "font-bold" : "font-semibold",
                )}
              >
                {s === "A" ? nameA : nameB}
              </button>
            ))}
          </div>
          {bestOf > 1 && (
            <p className="m-0 text-[13px] text-muted md:text-[14px]">
              Swaps automatically each round.
            </p>
          )}
        </section>
      )}
      {pickWinner && (
        <p className="m-0 text-[14px] text-muted md:text-[15px]">
          After each round, tap who won it.
        </p>
      )}
      {sport !== "FOOSBALL" && !pickWinner && (
        <section aria-labelledby="mode" className="flex flex-col gap-2.5">
          <h2 id="mode" className="m-0 text-[16px] font-bold md:text-[18px]">
            How do you want to score?
          </h2>
          <div
            role="radiogroup"
            aria-labelledby="mode"
            className="flex flex-col gap-2 md:grid md:grid-cols-2 md:gap-2.5"
          >
            {(["SIMPLE", "DETAILED"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  "touch-manipulation rounded-[14px] px-4 py-3.5 text-left text-ink",
                  radio(mode === m),
                )}
              >
                <b className="block text-[15px]">{m === "SIMPLE" ? "Simple" : "Detailed"}</b>
                <span className="mt-0.5 block text-[13px] text-muted">{MODES[sport][m]}</span>
              </button>
            ))}
          </div>
          <p className="m-0 text-[13px] text-muted">You can switch any time during the match.</p>
        </section>
      )}
      <span className="flex-1 md:hidden" />
      {error && (
        <p role="alert" className="m-0 text-[14px] font-semibold text-warn">
          {error}
        </p>
      )}
      <div className="flex flex-col md:flex-row md:flex-wrap md:items-center md:gap-3 md:pt-2">
        <button
          type="button"
          onClick={start}
          disabled={busy}
          className="h-14 touch-manipulation rounded-[14px] bg-brand text-[16px] font-bold text-white disabled:opacity-60 md:px-7"
        >
          Start match · goes live for everyone
        </button>
        <Link
          href={`/scorer/matches/${matchId}/no-show`}
          className="flex h-12 items-center justify-center mt-5 text-[14px] font-semibold text-muted-2 md:mt-0 md:px-2"
        >
          {cricket ? "A team didn't turn up" : "A player didn't turn up"}
        </Link>
      </div>
    </>
  );
}
