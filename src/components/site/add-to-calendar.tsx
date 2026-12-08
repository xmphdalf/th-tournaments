"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/cn";

type Device = "ios" | "android" | "desktop";

function device(): Device {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac, but with touch.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))
    return "ios";
  if (/Android/.test(ua)) return "android";
  return "desktop";
}
const noop = () => () => {};

/**
 * "Add to calendar" on an upcoming match (requirements §13). One tap on a phone: iPhone gets
 * the .ics file, which iOS opens in its own "Add to Calendar" sheet; Android gets Google
 * Calendar with the match filled in. A laptop can't tell, so it offers both.
 */
export function AddToCalendar({
  google,
  ics,
  tone = "plain",
  align = "center",
}: {
  google: string;
  ics: string;
  /** "brand": on the blue next-match card. */
  tone?: "plain" | "brand";
  /** Where the laptop menu opens: under the button's middle, or from its left edge. */
  align?: "center" | "start";
}) {
  const on = useSyncExternalStore<Device>(noop, device, () => "desktop");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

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

  // On the blue next-match card: the mocks' white button ("Resume scoring", W-Scorer-Home).
  const button = cn(
    buttonClass(tone === "brand" ? "on-brand" : "secondary"),
    "relative gap-2 no-underline",
    tone === "brand" ? "hover:text-brand-dark" : "hover:text-ink",
  );
  const label = (
    <>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M12 13v5M9.5 15.5h5" />
      </svg>
      Add to calendar
    </>
  );

  if (on === "ios") {
    return (
      <a href={`${ics}?inline=1`} className={button}>
        {label}
      </a>
    );
  }
  if (on === "android") {
    return (
      <a href={google} target="_blank" rel="noreferrer" className={button}>
        {label}
      </a>
    );
  }

  const item =
    "flex h-11 items-center rounded-[10px] px-3 text-[14.5px] font-semibold text-ink no-underline hover:bg-surface hover:text-ink";
  return (
    <div
      ref={ref}
      className="relative inline-flex max-md:flex-col max-md:items-start"
      onBlur={(e) => {
        if (!ref.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className={button}
      >
        {label}
      </button>
      <div
        id={menuId}
        hidden={!open}
        className={cn(
          "z-20 w-[240px] rounded-[14px] border border-border bg-white p-1.5 text-left shadow-[0_8px_24px_rgba(31,34,51,0.14)]",
          // Narrow screens: in the page flow, so a scrolling row can't clip it.
          "max-md:static max-md:mt-2",
          "md:absolute md:top-[calc(100%+6px)]",
          align === "start" ? "md:left-0" : "md:left-1/2 md:-translate-x-1/2",
        )}
      >
        <a
          href={google}
          target="_blank"
          rel="noreferrer"
          className={item}
          onClick={() => setOpen(false)}
        >
          Google Calendar
        </a>
        <a href={ics} download className={item} onClick={() => setOpen(false)}>
          Apple or Outlook (.ics)
        </a>
      </div>
    </div>
  );
}
