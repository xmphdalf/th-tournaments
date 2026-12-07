import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * Link-based tabs (the current one comes from the URL, so no client state).
 *
 * <SegmentedTabs label="View" items={[{ label: "Bracket", href: "?v=bracket", current: true }, ...]} />
 *   grey track, white selected segment: Bracket / Groups / Standings and similar
 * <PillTabs label="Event" items={...} />
 *   separate pills, dark when selected: Singles / Doubles
 */
export type TabItem = { label: string; href: string; current?: boolean };

export function SegmentedTabs({
  label,
  items,
  className,
}: {
  label: string;
  items: TabItem[];
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={cn("flex gap-1 overflow-x-auto rounded-xl bg-chip p-1", className)}
    >
      {items.map((t) => (
        <Link
          key={t.label}
          href={t.href}
          aria-current={t.current ? "page" : undefined}
          className={cn(
            "inline-flex h-9 flex-none items-center rounded-[9px] px-4 text-sm font-semibold",
            t.current
              ? "bg-white text-brand shadow-[0_1px_2px_rgba(31,34,51,0.1)]"
              : "text-muted-2",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function PillTabs({
  label,
  items,
  className,
}: {
  label: string;
  items: TabItem[];
  className?: string;
}) {
  return (
    <nav aria-label={label} className={cn("flex gap-2", className)}>
      {items.map((t) => (
        <Link
          key={t.label}
          href={t.href}
          aria-current={t.current ? "page" : undefined}
          className={cn(
            "inline-flex h-9 items-center rounded-full px-3.5 text-[13.5px] font-semibold",
            t.current ? "bg-ink text-white" : "border border-border text-muted-2",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
