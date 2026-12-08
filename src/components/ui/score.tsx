import { cn } from "@/lib/cn";

/**
 * Score pieces used by the match page (public) and the admin match sheet.
 *
 * <Scoreline a={7} b={5} />                the big "7 : 5" (96px phone, 120px desktop)
 * <GameScoreRow label="Game 1" score="11 – 8" status="Dev" />    one line of the Games list
 * Numbers are tabular so columns line up.
 */
export function Scoreline({ a, b, className }: { a: number; b: number; className?: string }) {
  return (
    <div
      className={cn(
        "text-[96px] leading-none md:text-[120px] font-extrabold tracking-[-0.04em] tabular-nums",
        className,
      )}
    >
      {a}
      <span className="mx-3.5 font-normal text-faint">:</span>
      {b}
    </div>
  );
}

export function GameScoreRow({
  label,
  score,
  status,
  tone = "default",
}: {
  label: string;
  score: string;
  status: string;
  tone?: "default" | "live" | "muted";
}) {
  return (
    <div className="flex items-center gap-3 border-t border-divider py-3.5 tabular-nums">
      <span className="w-16 text-[13.5px] text-muted">{label}</span>
      <span className="flex-1 text-base font-semibold">{score}</span>
      <span
        className={cn(
          "text-[13.5px] font-semibold",
          tone === "live" ? "text-live-dark" : tone === "muted" ? "text-muted" : "text-ink",
        )}
      >
        {status}
      </span>
    </div>
  );
}
