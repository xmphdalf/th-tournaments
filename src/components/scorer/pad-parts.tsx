"use client";

import Link from "next/link";
import { useRef } from "react";
import { cn } from "@/lib/cn";
import type { Mode } from "@/lib/scoring/reduce";
import type { Side } from "@/lib/scoring/types";

/** Phone header of the scorer screens: back chevron, title, optional action on the right. */
export function PadHeader({
  title,
  back = "/scorer",
  backLabel = "Back to my matches",
  action,
}: {
  title: string;
  back?: string;
  backLabel?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="flex h-[61px] shrink-0 items-center gap-1 border-b border-divider bg-white px-2 md:hidden">
      <Link
        href={back}
        aria-label={backLabel}
        className="flex size-11 shrink-0 items-center justify-center text-ink"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </Link>
      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{title}</span>
      {action}
    </header>
  );
}

/** "< My matches" on the web screens. */
export function MyMatchesLink({
  href = "/scorer",
  label = "< My matches",
}: {
  href?: string;
  label?: string;
}) {
  return (
    <Link
      href={href}
      className="inline-flex h-11 shrink-0 items-center text-[14px] font-medium text-muted"
    >
      {label}
    </Link>
  );
}

/** The phone's "Can't continue?" in the header; on the web a bordered button. */
export function CantContinueButton({ onClick, web }: { onClick: () => void; web?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-11 shrink-0 touch-manipulation",
        web
          ? "rounded-[10px] border border-border bg-white px-4 text-[14px] font-semibold text-muted-2"
          : "px-2.5 text-[13.5px] font-semibold text-muted",
      )}
    >
      Can&apos;t continue?
    </button>
  );
}

/** Simple / Detailed switch. */
export function ModeSwitch({
  mode,
  onChange,
  web,
}: {
  mode: Mode | null;
  onChange: (mode: Mode) => void;
  web?: boolean;
}) {
  return (
    <div
      className="flex shrink-0 gap-0.5 rounded-[10px] bg-chip p-[3px]"
      role="radiogroup"
      aria-label="Scoring mode"
    >
      {(["SIMPLE", "DETAILED"] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => mode !== m && onChange(m)}
          className={cn(
            "h-[38px] touch-manipulation rounded-lg font-semibold",
            web ? "px-3 text-[13.5px]" : "px-2.5 text-[13px]",
            mode === m ? "bg-white text-brand" : "bg-transparent text-muted-2",
          )}
        >
          {m === "SIMPLE" ? "Simple" : "Detailed"}
        </button>
      ))}
    </div>
  );
}

/** Blocks a second tap on the same control within a short time (accidental double taps). */
export function useTapGuard(ms = 300) {
  const last = useRef<Record<string, number>>({});
  return (key: string, fn: () => void) => {
    const now = Date.now();
    if (now - (last.current[key] ?? 0) < ms) return;
    last.current[key] = now;
    fn();
  };
}

/** The big grey box that replaces the tap cards (phone: fills the space; web: 440px tall). */
const panel =
  "flex flex-1 flex-col justify-center rounded-3xl p-6 text-center md:h-[440px] md:flex-none md:items-center md:rounded-[28px] md:p-0";

/** Where a panel sits on the phone: under the game line, 16px from the sides. */
export const PANEL_EDGE = "mx-4 mt-3 md:mx-0 md:mt-0";

/** "Who can't continue?" confirm. */
export function RetirePanel({
  nameA,
  nameB,
  onPick,
  onCancel,
  className = PANEL_EDGE,
  hint = "The other player wins the match.",
}: {
  nameA: string;
  nameB: string;
  onPick: (side: Side) => void;
  onCancel: () => void;
  className?: string;
  /** Cricket: "The other team wins the match." */
  hint?: string;
}) {
  const pick =
    "h-[52px] touch-manipulation rounded-[14px] border border-border-strong bg-white text-[16px] font-semibold text-ink md:min-w-40";
  return (
    <div className={cn(panel, "gap-3 bg-surface md:gap-3.5", className)}>
      <span className="text-[20px] font-bold md:text-[26px]">Who can&apos;t continue?</span>
      <span className="mb-2 text-[14px] text-muted md:mb-0 md:text-[15px]">{hint}</span>
      <div className="contents md:mt-2 md:flex md:gap-2.5">
        <button type="button" onClick={() => onPick("A")} className={pick}>
          {nameA}
        </button>
        <button type="button" onClick={() => onPick("B")} className={pick}>
          {nameB}
        </button>
      </div>
      <button
        type="button"
        onClick={onCancel}
        className="h-12 touch-manipulation text-[15px] font-semibold text-brand"
      >
        Cancel, keep scoring
      </button>
    </div>
  );
}

/** "Round 1 over · Kunal takes the round · 25 – 13 · Start round 2", or the match-over version. */
export function OverPanel({
  label,
  headline,
  score,
  action,
  onAction,
  note,
  className = PANEL_EDGE,
}: {
  label: string;
  headline: string;
  score: string;
  action: string;
  onAction: () => void;
  note?: boolean;
  className?: string;
}) {
  return (
    <div className={cn(panel, "items-center gap-2.5 bg-surface md:gap-3", className)}>
      <span className="text-[15px] text-muted md:text-[16px]">{label}</span>
      <span className="text-[30px] font-bold md:text-[40px]">{headline}</span>
      <span className="text-[44px] font-extrabold tabular-nums md:text-[64px]">{score}</span>
      <button
        type="button"
        onClick={onAction}
        className="mt-3.5 h-[52px] touch-manipulation rounded-[14px] bg-brand px-[26px] text-[16px] font-bold text-white md:mt-3 md:h-14 md:px-8"
      >
        {action}
      </button>
      {note && (
        <span className="text-[13px] text-muted md:text-[14px]">
          After publishing, only an admin can change this result.
        </span>
      )}
    </div>
  );
}

/** "Result published" after Finish & publish. */
export function PublishedPanel({
  headline,
  className = PANEL_EDGE,
}: {
  headline: string;
  className?: string;
}) {
  return (
    <div className={cn(panel, "items-center gap-3 bg-done-bg", className)}>
      <span className="text-[26px] font-bold text-done md:text-[32px]">Result published</span>
      <span className="text-[15px] text-ink md:text-[16px]">
        {headline} · it&apos;s live on the site now.
      </span>
      <Link
        href="/scorer"
        className="mt-2.5 inline-flex h-[52px] items-center rounded-[14px] bg-white px-6 text-[15px] font-bold text-ink"
      >
        Back to my matches
      </Link>
    </div>
  );
}

/** Undo with the curved arrow. */
export function UndoButton({
  label,
  onClick,
  className,
  icon = true,
}: {
  label: string;
  onClick: () => void;
  className?: string;
  icon?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-[52px] touch-manipulation items-center justify-center gap-2 rounded-[14px] border border-border-strong bg-white px-5 text-[15px] font-semibold text-ink",
        className,
      )}
    >
      {icon && (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
        </svg>
      )}
      {label}
    </button>
  );
}

/** The server's message after a 409 or a failed save. Floats, so nothing below moves. */
export function SaveError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="pointer-events-none fixed inset-x-4 top-[68px] z-20 m-0 rounded-xl bg-warn-bg px-4 py-3 text-center text-[14px] font-semibold text-warn shadow-md md:left-1/2 md:right-auto md:w-[420px] md:-translate-x-1/2"
    >
      {message}
    </p>
  );
}

/** Games won by each side. */
export function gamesWon(games: { a: number; b: number }[]): [number, number] {
  return [games.filter((g) => g.a > g.b).length, games.filter((g) => g.b > g.a).length];
}
