import Link from "next/link";
import { cn } from "@/lib/cn";
import { LogoMark } from "@/components/ui/logo";
import { AccountMenu } from "./account-menu";

/**
 * The one header, drawn from two mocks: TopBar (desktop, from md up) and MHeader (phone).
 * Mocks: design/mock/TopBar.dc.html, MHeader.dc.html.
 *
 * - mode "site": links come from the role: Manage (admin), Score matches / Score (scorer).
 * - mode "admin": "Admin" label, Tournament / People tabs, and "View site" / "Site".
 * - mode "scorer": "Scorer" label and "View site" / "Site".
 * - `back` is the phone-only back link that replaces the logo (e.g. "< Dec 2026"). Desktop keeps the logo.
 *
 * Use <AppHeader> in pages: it reads the viewer for you. <Header> takes plain props.
 */
export type HeaderMode = "site" | "admin" | "scorer";
export type AdminTab = "tournament" | "people";

export type HeaderProps = {
  mode?: HeaderMode;
  /** Active admin tab (admin mode). */
  active?: AdminTab;
  /** Avatar initials, e.g. "KS". */
  initials: string;
  /** Shown in the account menu, above "Sign out". */
  name?: string;
  email?: string;
  /** Site mode: show "Manage" (viewer is an admin). */
  manage?: boolean;
  /** Site mode: show "Score matches" / "Score" (viewer is a scorer). */
  score?: boolean;
  /** Phone only. */
  back?: { label: string; href: string };
};

const ADMIN_TABS: { id: AdminTab; label: string; href: string }[] = [
  { id: "tournament", label: "Tournament", href: "/admin" },
  { id: "people", label: "People", href: "/admin/people" },
];

const linkClass =
  "inline-flex h-11 flex-none items-center px-1.5 text-sm font-semibold text-brand md:px-1";

function Label({ tone, children }: { tone: "admin" | "scorer"; children: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] flex-none items-center rounded-full px-2 text-[11.5px] font-bold md:h-6 md:px-[9px] md:text-xs",
        tone === "admin" ? "bg-ink text-white" : "bg-brand-tint text-brand-dark",
      )}
    >
      {children}
    </span>
  );
}

function AdminNav({ active, className }: { active: AdminTab; className: string }) {
  return (
    <nav aria-label="Admin" className={className}>
      {ADMIN_TABS.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={t.id === active ? "page" : undefined}
          className={cn(
            "text-sm md:rounded-lg md:px-3 md:py-2 md:text-[14.5px]",
            "inline-flex h-11 items-center rounded-[10px] px-3.5 md:h-auto",
            t.id === active
              ? "bg-brand-tint font-semibold text-brand"
              : "bg-transparent font-medium text-muted-2",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function Header({
  mode = "site",
  active = "tournament",
  initials,
  name,
  email,
  manage = false,
  score = false,
  back,
}: HeaderProps) {
  const isAdmin = mode === "admin";
  const showManage = mode === "site" && manage;
  const showScore = mode === "site" && score;
  // On the phone the wordmark only fits when there is no Manage / Score link.
  const phoneWord = mode === "site" && !manage && !score;

  const logo = (
    <Link
      href="/"
      className={cn(
        "h-11 items-center gap-2 text-text md:gap-2.5",
        back ? "hidden md:flex" : "flex",
      )}
    >
      <LogoMark className="h-[27px] w-6 md:h-[31px] md:w-7" />
      <span className={cn("text-base md:inline md:text-[17px]", phoneWord ? "" : "hidden")}>
        <b className="font-extrabold">TH</b> <span className="font-normal">Tournaments</span>
      </span>
    </Link>
  );

  return (
    <header className="border-b border-divider bg-white font-sans text-ink">
      <div
        className={cn(
          "mx-auto flex h-14 items-center gap-1.5 pr-2 pl-4",
          "md:h-auto md:min-h-[72px] md:flex-wrap md:gap-x-6 md:gap-y-3 md:px-8",
          isAdmin ? "max-w-[1344px]" : "max-w-[1104px]",
        )}
      >
        {back && (
          <Link
            href={back.href}
            className="-ml-1.5 flex h-11 min-w-0 items-center gap-1 text-[15px] font-semibold text-ink md:hidden"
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
            {/* A long tournament or game name is cut short, so the header stays one line. */}
            <span className="min-w-0 truncate">{back.label}</span>
          </Link>
        )}
        {logo}
        {isAdmin && <Label tone="admin">Admin</Label>}
        {isAdmin && <AdminNav active={active} className="hidden gap-0.5 md:flex" />}
        {mode === "scorer" && <Label tone="scorer">Scorer</Label>}
        <span className="flex-1" />
        {mode !== "site" && (
          <Link href="/" className={linkClass}>
            <span className="md:hidden">Site</span>
            <span className="hidden md:inline">View site</span>
          </Link>
        )}
        {showScore && (
          <Link href="/scorer" className={linkClass}>
            <span className="md:hidden">Score</span>
            <span className="hidden md:inline">Score matches</span>
          </Link>
        )}
        {showManage && (
          <Link href="/admin" className={linkClass}>
            Manage
          </Link>
        )}
        <AccountMenu initials={initials} name={name} email={email} />
      </div>
      {isAdmin && (
        <AdminNav
          active={active}
          className="flex h-12 items-center gap-1 overflow-x-auto px-3 whitespace-nowrap md:hidden"
        />
      )}
    </header>
  );
}
