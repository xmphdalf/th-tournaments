"use client";

import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/signin/actions";

/** The avatar in the header: who's signed in, and Sign out. */
export function AccountMenu({
  initials,
  name,
  email,
}: {
  initials: string;
  name?: string;
  email?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative flex-none">
      <button
        type="button"
        aria-label="Account"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="size-11 rounded-full bg-ink text-xs font-bold text-white md:text-[13px]"
      >
        {initials}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute top-[52px] right-0 z-50 w-64 rounded-[14px] border border-border bg-white p-1.5 text-left shadow-[0_8px_24px_rgba(31,34,51,0.14)]"
        >
          {(name || email) && (
            <div className="border-b border-divider px-3 pt-2 pb-2.5">
              {name && <div className="truncate text-[15px] font-semibold text-ink">{name}</div>}
              {email && <div className="truncate text-[13px] text-muted">{email}</div>}
            </div>
          )}
          <form action={signOut}>
            <button
              type="submit"
              role="menuitem"
              className="mt-1 flex h-11 w-full items-center rounded-[10px] px-3 text-[15px] font-semibold text-ink hover:bg-surface"
            >
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
