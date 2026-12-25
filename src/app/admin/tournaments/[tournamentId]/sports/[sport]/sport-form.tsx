"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cn } from "@/lib/cn";
import { addSportGames } from "../../../actions";

export type Kind = {
  kind: "SINGLES" | "DOUBLES" | "TEAM";
  label: string;
  meta: string;
  /** Already a game in this tournament. */
  added: boolean;
  signedUp: number;
};

export function SportForm({
  tournamentId,
  sport,
  options,
  picked: initial,
}: {
  tournamentId: string;
  sport: string;
  options: Kind[];
  picked: Kind["kind"][];
}) {
  const router = useRouter();
  const [picked, setPicked] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const both = picked.length > 1;
  const adding = options.some((o) => o.added);
  const button = !picked.length
    ? "Continue"
    : both
      ? "Set up both"
      : `${adding ? "Add" : "Set up"} ${picked[0] === "SINGLES" ? "singles" : "doubles"}`;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!picked.length) {
      setError("Pick singles, doubles or both.");
      return;
    }
    setError(null);
    const fd = new FormData(e.currentTarget);
    start(async () => {
      const res = await addSportGames(fd);
      if (res.ok) router.push(`/admin/games/${res.gameId}/setup`);
      else setError(res.error);
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-[30px] md:gap-10">
      <input type="hidden" name="tournamentId" value={tournamentId} />
      <input type="hidden" name="sport" value={sport} />
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0 md:gap-3">
        <legend className="mb-3 p-0 text-[16px] font-bold md:mb-3.5 md:text-[18px]">
          Which games?
        </legend>
        {options.map((o) => {
          const on = o.added || picked.includes(o.kind);
          return (
            <label
              key={o.kind}
              className={cn(
                "flex min-h-[60px] items-center gap-3 rounded-xl border px-3.5 py-2.5 md:min-h-[64px] md:px-4",
                o.added
                  ? "border-border bg-surface text-muted"
                  : on
                    ? "border-select-border bg-select-bg text-ink"
                    : "border-border text-ink",
              )}
            >
              <input
                type="checkbox"
                name={o.added ? undefined : "entryTypes"}
                value={o.kind}
                checked={on}
                disabled={o.added}
                onChange={() =>
                  setPicked((p) =>
                    p.includes(o.kind) ? p.filter((x) => x !== o.kind) : [...p, o.kind],
                  )
                }
                className="size-5 flex-none accent-brand"
              />
              <span className="flex-1">
                <span className="block text-[15px] font-semibold">{o.label}</span>
                <span className="mt-0.5 block text-[13px] text-muted md:text-[13.5px]">
                  {o.added ? "Already added" : o.meta}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>

      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:border-t md:border-border md:pt-5">
        <span
          aria-live="polite"
          className={cn("flex-1 text-[14px]", error ? "text-live-dark" : "text-muted")}
        >
          {error ??
            (both ? "You set up singles first, then doubles from the tournament page." : "")}
        </span>
        <Link
          href="/admin"
          className="hidden h-[52px] items-center rounded-xl border border-border-strong px-5 text-[15px] font-semibold text-ink no-underline hover:text-ink md:inline-flex"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={saving}
          className="flex h-14 items-center justify-center rounded-[14px] bg-brand px-6 text-[16px] font-bold text-white hover:bg-brand-dark disabled:opacity-50 md:inline-flex md:h-[52px] md:rounded-xl md:text-[15px]"
        >
          {button}
        </button>
      </div>
    </form>
  );
}
