import type { Sport } from "@/generated/prisma/client";
import { cn } from "@/lib/cn";

// Icon paths from the mocks (24×24 stroke icons).
const ICON: Record<Sport, string> = {
  TABLE_TENNIS: "M10 3a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM15 15l5 5M19.5 5.5h.01",
  PICKLEBALL:
    "M8 3h8a3 3 0 0 1 3 3v6a5 5 0 0 1-5 5h-4a5 5 0 0 1-5-5V6a3 3 0 0 1 3-3zM12 17v4M10 8h.01M14 8h.01M12 11h.01",
  FOOSBALL:
    "M2 12h20M12 3.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM9.5 9h5l-1 7h-3zM10.5 16l-1 4.5M13.5 16l1 4.5",
  CARROM: "M4 4h16v16H4zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM7 7h.01M17 7h.01M7 17h.01M17 17h.01",
  CRICKET:
    "M5 19l-1.5 1.5M6 18l9.5-9.5 2 2L8 20H6zM15.5 8.5 19 5M18.5 16a2 2 0 1 1 0 4 2 2 0 0 1 0-4z",
};

// Full class names so Tailwind can see them.
const TEXT: Record<Sport, string> = {
  TABLE_TENNIS: "text-tt",
  PICKLEBALL: "text-pickleball",
  FOOSBALL: "text-foosball",
  CARROM: "text-carrom",
  CRICKET: "text-brand",
};
const BG: Record<Sport, string> = {
  TABLE_TENNIS: "bg-tt-bg",
  PICKLEBALL: "bg-pickleball-bg",
  FOOSBALL: "bg-foosball-bg",
  CARROM: "bg-carrom-bg",
  CRICKET: "bg-brand-tint",
};

/** The sport's line icon in its colour. */
export function SportIcon({
  sport,
  size = 22,
  className,
}: {
  sport: Sport;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(TEXT[sport], className)}
    >
      <path d={ICON[sport]} />
    </svg>
  );
}

/**
 * The rounded square behind the icon.
 * "list": 44px, grey tile (home sport cards, game rows). "header": 56px, tinted (game page header).
 */
export function SportTile({
  sport,
  size = "list",
  className,
}: {
  sport: Sport;
  size?: "list" | "header";
  className?: string;
}) {
  const header = size === "header";
  return (
    <span
      className={cn(
        "flex flex-none items-center justify-center",
        header ? "size-14 rounded-2xl" : "size-11 rounded-xl bg-surface",
        header && BG[sport],
        className,
      )}
    >
      <SportIcon sport={sport} size={header ? 28 : 22} />
    </span>
  );
}
