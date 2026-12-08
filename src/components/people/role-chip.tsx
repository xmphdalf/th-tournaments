import { cn } from "@/lib/cn";
import type { PersonRow } from "@/lib/queries/site";

const ROLE = {
  Admin: "bg-ink text-white",
  Scorer: "bg-brand-tint text-brand-dark",
  Player: "bg-chip text-muted-2",
  Viewer: "border border-border text-muted",
} as const;

export function RoleChip({ role, className }: { role: PersonRow["role"]; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full px-[9px] text-[12px] font-bold md:h-[26px] md:px-2.5 md:text-[12.5px]",
        ROLE[role],
        className,
      )}
    >
      {role}
    </span>
  );
}
