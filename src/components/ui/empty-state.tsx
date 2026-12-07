import { cn } from "@/lib/cn";

/** The dashed box for "None yet. Dec 2026 will show here once it's over." */
export function EmptyState({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <p
      className={cn(
        "m-0 rounded-card border border-dashed border-border-strong p-6 text-center text-[15px] text-muted",
        className,
      )}
    >
      {children}
    </p>
  );
}
