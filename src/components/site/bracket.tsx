import Link from "next/link";
import { cn } from "@/lib/cn";
import type { BracketCard as Card, BracketColumn } from "@/lib/queries/site";

const ROW_TONE = {
  win: "font-bold text-ink",
  plain: "font-medium text-ink",
  lose: "font-medium text-muted",
  tbd: "font-medium text-muted",
} as const;

export function BracketCard({ card }: { card: Card }) {
  return (
    <Link
      href={`/matches/${card.id}`}
      className={cn(
        "block overflow-hidden rounded-[14px] text-ink no-underline hover:text-ink",
        card.live ? "border-[1.5px] border-live-border" : "border border-border",
      )}
    >
      {card.rows.map((r, i) => (
        <span
          key={i}
          className={cn(
            "flex h-11 items-center gap-2.5 px-3.5",
            i > 0 && "border-t border-divider",
          )}
        >
          <span className={cn("flex-1 truncate text-[15px]", ROW_TONE[r.tone])}>{r.name}</span>
          <span className={cn("text-[15px] tabular-nums", ROW_TONE[r.tone])}>{r.score}</span>
        </span>
      ))}
      {card.note && (
        <span
          className={cn(
            "flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-semibold",
            card.live ? "bg-live-soft text-live-dark" : "bg-surface text-muted",
          )}
        >
          {card.live && <span aria-hidden="true" className="size-[7px] rounded-full bg-live" />}
          {card.note}
        </span>
      )}
    </Link>
  );
}

/** Desktop: every round side by side (Game-TT). */
export function BracketColumns({ columns }: { columns: BracketColumn[] }) {
  return (
    <section aria-label="Bracket" className="hidden overflow-x-auto md:block">
      <div
        className="grid gap-10"
        style={{
          gridTemplateColumns: `repeat(${columns.length}, minmax(220px, 1fr))`,
          minWidth: columns.length * 220 + (columns.length - 1) * 40,
        }}
      >
        {columns.map((col) => (
          <div key={col.round} className="flex flex-col gap-3">
            <div className="text-[13px] font-semibold text-muted">{col.title}</div>
            <div className="flex min-h-[460px] flex-col justify-around gap-3">
              {col.cards.map((c) => (
                <BracketCard key={c.id} card={c} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
