import Link from "next/link";

function CloseIcon() {
  return (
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
  );
}

/**
 * The edit-match sheet (Admin-EditMatch): a 480px panel over the game page on desktop; on the
 * phone a page of its own with an "Edit match" bar. It differs from ui/Sheet (520px, no bar).
 */
export function EditSheet({
  eyebrow,
  title,
  closeHref,
  bar = "Edit match",
  children,
}: {
  eyebrow: string;
  title: string;
  closeHref: string;
  /** The phone bar's title. */
  bar?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="leading-[normal] text-ink md:fixed md:inset-0 md:z-40 md:bg-[rgba(21,26,58,0.35)]">
      <header className="flex h-[60px] items-center border-b border-divider pr-2 pl-5 md:hidden">
        <span className="flex-1 text-base font-bold">{bar}</span>
        <Link
          href={closeHref}
          aria-label="Close"
          className="flex size-11 items-center justify-center text-muted-2"
        >
          <CloseIcon />
        </Link>
      </header>
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="em-title"
        className="flex flex-col gap-6 bg-white p-5 md:absolute md:top-0 md:right-0 md:bottom-0 md:w-[480px] md:max-w-full md:overflow-y-auto md:px-8 md:py-7 md:shadow-[-8px_0_32px_rgba(31,34,51,0.18)]"
      >
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <div className="text-[13px] text-muted">{eyebrow}</div>
            <h2 id="em-title" className="mt-1.5 mb-0 text-2xl font-bold">
              {title}
            </h2>
          </div>
          <Link
            href={closeHref}
            aria-label="Close"
            className="hidden size-11 items-center justify-center rounded-[10px] text-muted-2 md:flex"
          >
            <CloseIcon />
          </Link>
        </div>
        {children}
      </aside>
    </div>
  );
}
