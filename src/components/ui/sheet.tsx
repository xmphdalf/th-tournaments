import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * The "No-show", "Edit match" and similar panels.
 * Desktop (md+): a 520px panel sliding in from the right over a dim backdrop.
 * Phone: the same content as a full-screen page, no backdrop.
 * `closeHref` is where the × goes (usually the page underneath). Put the footer buttons in `footer`.
 */
export function Sheet({
  eyebrow,
  title,
  subtitle,
  closeHref,
  footer,
  children,
  titleId = "sheet-title",
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  closeHref: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
  titleId?: string;
}) {
  return (
    <div className="fixed inset-0 z-40 md:bg-[rgba(21,26,58,0.35)]">
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          "flex h-full w-full flex-col gap-[18px] overflow-y-auto bg-white p-5 text-ink",
          "md:absolute md:top-0 md:right-0 md:bottom-0 md:w-[520px] md:max-w-full md:gap-[22px] md:px-8 md:py-7",
          "md:shadow-[-8px_0_32px_rgba(31,34,51,0.18)]",
        )}
      >
        <div className="flex items-start gap-3">
          <div className="flex-1">
            {eyebrow && <div className="text-[13px] text-muted">{eyebrow}</div>}
            <h2 id={titleId} className="mt-1.5 text-[22px] font-bold">
              {title}
            </h2>
            {subtitle && <div className="mt-1 text-sm text-muted">{subtitle}</div>}
          </div>
          <Link
            href={closeHref}
            aria-label="Close"
            className="flex size-11 flex-none items-center justify-center rounded-[10px] text-muted-2"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </Link>
        </div>
        {children}
        {footer && <div className="mt-auto flex gap-3 pt-2">{footer}</div>}
      </aside>
    </div>
  );
}
