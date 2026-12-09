"use client";

import { useRef, useState, useSyncExternalStore, useTransition } from "react";
import { buttonClass } from "@/components/ui/button";
import { resetCalendarLink } from "@/lib/calendar-actions";
import { cn } from "@/lib/cn";

type Device = "apple" | "android" | "desktop";
function device(): Device {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))
    return "apple";
  if (/Android/.test(ua)) return "android";
  return "desktop";
}
const noop = () => () => {};

/**
 * Subscribe to "my matches" (requirements §13, decided 9 Dec), by device: iPhone opens the
 * webcal link in Calendar's own Subscribe sheet; Android and laptops go to Google Calendar's
 * add-by-URL. A laptop also gets Apple Calendar and the link to copy (Outlook and others).
 */
export function SubscribeCalendar({
  links,
}: {
  links: { feed: string; apple: string; google: string };
}) {
  const on = useSyncExternalStore<Device>(noop, device, () => "desktop");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reset, setReset] = useState(false);
  const done = useRef<HTMLParagraphElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const primary = buttonClass("primary", "xl", "w-full no-underline md:h-12 md:w-auto");
  const secondary = buttonClass("secondary", "lg", "w-full no-underline md:h-12 md:w-auto");

  async function copy() {
    try {
      await navigator.clipboard.writeText(links.feed);
      setCopyError(null);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopyError("Couldn't copy. Press and hold the link to copy it.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2.5 md:flex-row md:flex-wrap">
        {on === "apple" ? (
          <a href={links.apple} className={primary}>
            Subscribe in Calendar
          </a>
        ) : (
          <a href={links.google} target="_blank" rel="noreferrer" className={primary}>
            Subscribe in Google Calendar
          </a>
        )}
        {on === "desktop" && (
          <a href={links.apple} className={secondary}>
            Apple Calendar
          </a>
        )}
        <button type="button" onClick={copy} className={secondary}>
          {copied ? "Link copied" : "Copy link"}
        </button>
      </div>
      <span role="status" className="sr-only">
        {copied ? "Link copied" : ""}
      </span>
      {copyError && (
        <p role="alert" className="-mt-3 mb-0 text-sm font-semibold text-live-dark">
          {copyError}
        </p>
      )}
      <p className="m-0 text-[13px] text-muted md:text-sm">
        For Outlook or another calendar, copy the link and add it there as a calendar from the
        internet.
      </p>
      <p className="m-0 break-all text-[13px] text-muted">{links.feed}</p>
      <div className="flex flex-col gap-2 border-t border-divider pt-5">
        <span className="text-[15px] font-semibold">Shared it by mistake?</span>
        <span className="text-[13.5px] text-muted md:text-sm">
          Reset the link. The old one stops working, so subscribe again with the new one.
        </span>
        {error && (
          <p role="alert" className="m-0 text-sm font-semibold text-live-dark">
            {error}
          </p>
        )}
        {reset && (
          <p ref={done} tabIndex={-1} role="status" className="m-0 text-sm font-semibold text-done">
            New link made. Subscribe again with it.
          </p>
        )}
        {confirming ? (
          <div className="flex flex-col gap-2 md:flex-row">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await resetCalendarLink();
                  if (res?.error) setError(res.error);
                  else {
                    setReset(true);
                    requestAnimationFrame(() => done.current?.focus());
                  }
                  setConfirming(false);
                })
              }
              className={secondary}
            >
              Reset the link
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="inline-flex h-11 items-center justify-center px-2 text-sm font-semibold text-muted"
            >
              Keep it
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="inline-flex h-11 items-center self-start text-sm font-semibold text-brand"
          >
            Reset link
          </button>
        )}
      </div>
    </div>
  );
}
