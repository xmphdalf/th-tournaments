import type { MatchStatus } from "@/generated/prisma/client";
import { cn } from "@/lib/cn";

/**
 * Chips and status words from the mocks.
 *
 * <Chip tone="done">Ended</Chip>        small pill, 26px, optional leading dot
 * <MatchChip status="LIVE" />           the chip on a match page (28px)
 * <LiveTag />                           red dot + "Live", no box (sport cards, bracket rows)
 * <StatusText status="DONE">Done</StatusText>   coloured word in a match row ("Live · 1–0")
 */
export type ChipTone = "live" | "done" | "warn" | "neutral" | "tint" | "ink";

const TONE: Record<ChipTone, string> = {
  live: "bg-live-bg text-live-dark",
  done: "bg-done-bg text-done",
  warn: "bg-warn-chip text-warn",
  neutral: "bg-chip text-muted-2",
  tint: "bg-brand-tint text-brand-dark",
  ink: "bg-ink text-white",
};

const DOT: Record<ChipTone, string> = {
  live: "bg-live",
  done: "bg-ok-dot",
  warn: "bg-warn-dot",
  neutral: "bg-muted",
  tint: "bg-brand",
  ink: "bg-white",
};

export function Chip({
  tone = "neutral",
  dot = false,
  className,
  children,
}: {
  tone?: ChipTone;
  dot?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-bold whitespace-nowrap",
        TONE[tone],
        className,
      )}
    >
      {dot && <span aria-hidden="true" className={cn("size-[7px] rounded-full", DOT[tone])} />}
      {children}
    </span>
  );
}

const MATCH_TONE: Record<MatchStatus, ChipTone> = {
  LIVE: "live",
  UPCOMING: "neutral",
  WAITING: "neutral",
  DONE: "done",
  WALKOVER: "warn",
};

const MATCH_WORD: Record<MatchStatus, string> = {
  LIVE: "Live",
  UPCOMING: "Upcoming",
  WAITING: "Waiting",
  DONE: "Done",
  WALKOVER: "Walkover",
};

export function MatchChip({ status, className }: { status: MatchStatus; className?: string }) {
  return (
    <Chip tone={MATCH_TONE[status]} dot={status === "LIVE"} className={cn("h-7", className)}>
      {MATCH_WORD[status]}
    </Chip>
  );
}

export function LiveTag({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-xs font-bold text-live-dark", className)}
    >
      <span aria-hidden="true" className="size-[7px] rounded-full bg-live" />
      Live
    </span>
  );
}

const TEXT: Record<MatchStatus, string> = {
  LIVE: "text-live-dark",
  UPCOMING: "text-muted-2",
  WAITING: "text-muted",
  DONE: "text-done",
  WALKOVER: "text-warn",
};

export function StatusText({
  status,
  className,
  children,
}: {
  status: MatchStatus;
  className?: string;
  children: React.ReactNode;
}) {
  return <span className={cn("text-sm font-semibold", TEXT[status], className)}>{children}</span>;
}
