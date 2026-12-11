"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

/**
 * A row of chips that scrolls sideways on the phone instead of making the page wider
 * (a page wider than the screen makes phone browsers shrink the whole page to fit).
 * It runs edge to edge under the page's 20px side padding, and brings the current chip
 * (`aria-current`) into view when the page opens, so "Final" isn't hidden off the right edge.
 */
export function ScrollRow({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = ref.current;
    const current = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !current) return;
    // Scroll the row only, never the page.
    const left = current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2;
    row.scrollLeft = Math.max(0, left);
  }, []);
  return (
    <nav
      ref={ref}
      aria-label={label}
      className={cn(
        "relative -mx-5 flex gap-2 overflow-x-auto scroll-px-5 px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        "*:flex-none *:whitespace-nowrap",
        className,
      )}
    >
      {children}
    </nav>
  );
}
