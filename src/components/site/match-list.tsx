import Link from "next/link";
import type { MatchStatus } from "@/generated/prisma/client";
import { cn } from "@/lib/cn";
import type { MatchRow } from "@/lib/queries/site";

const TONE: Record<MatchStatus, string> = {
  LIVE: "text-live-dark",
  UPCOMING: "text-muted-2",
  WAITING: "text-muted",
  DONE: "text-done",
  WALKOVER: "text-warn",
};

/**
 * The "Matches" list on a game page (Game-TT, Game-Carrom and their phone versions).
 * `third` is the desktop's third column: the round ("QF 4") or the venue ("Carrom 1").
 */
export function MatchList({ rows, third }: { rows: MatchRow[]; third: "round" | "venue" }) {
  return (
    <section aria-labelledby="sched" className="flex flex-col">
      <h2 id="sched" className="m-0 mb-2 text-[18px] font-bold md:mb-3 md:text-[20px]">
        Matches
      </h2>
      {rows.map((x) => {
        const desktopWhen =
          third === "round" && x.status === "LIVE" && x.venue ? `${x.when} · ${x.venue}` : x.when;
        const phoneSub =
          third === "round"
            ? `${x.round} · ${desktopWhen}`
            : [x.when, x.status === "WALKOVER" ? null : x.venue].filter(Boolean).join(" · ");
        return (
          <Link
            key={x.id}
            href={`/matches/${x.id}`}
            className="flex items-center gap-3 border-t border-divider py-3.5 text-ink no-underline hover:text-ink md:grid md:grid-cols-[150px_minmax(0,1fr)_120px_110px] md:gap-4 md:py-4"
          >
            <span className="hidden text-[14px] text-muted md:block">{desktopWhen}</span>
            <span className="min-w-0 flex-1">
              {/* Phone: two lines, so both sides of a doubles match show in full. */}
              <span className="line-clamp-2 text-[15.5px] md:block md:truncate md:text-[16px]">
                <b className="font-semibold">{x.a}</b> <span className="text-muted">vs</span>{" "}
                <b className="font-semibold">{x.b}</b>
              </span>
              <span className="mt-[3px] block text-[13px] text-muted md:hidden">{phoneSub}</span>
            </span>
            <span className="hidden text-[14px] text-muted md:block">
              {third === "round" ? x.round : x.venue}
            </span>
            <span
              className={cn(
                // Phone: a long result ("Done · Nirav couldn't continue") wraps, names keep room.
                "max-w-[45%] flex-none text-right text-[14px] font-semibold tabular-nums md:max-w-none md:justify-self-end md:whitespace-nowrap",
                TONE[x.status],
              )}
            >
              {x.statusText}
            </span>
          </Link>
        );
      })}
    </section>
  );
}
