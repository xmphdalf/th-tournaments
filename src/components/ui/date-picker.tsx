"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { dayKey } from "@/lib/zone";

/**
 * A date field with a calendar that opens under it, in the app's own look (the browser's
 * date picker differs per device and reads mm/dd/yyyy). Values are calendar dates as
 * "YYYY-MM-DD". Shows "Tue 8 Dec 2026". With `name`, a hidden input carries the value in forms.
 */

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const SHORT_MONTHS = MONTHS.map((m) => m.slice(0, 3));
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Ymd = { y: number; m: number; d: number };

export function parseIso(iso: string | null | undefined): Ymd | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return m ? { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) } : null;
}

export function toIso({ y, m, d }: Ymd): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "Tue 8 Dec 2026" */
export function dayLabel(iso: string): string {
  const v = parseIso(iso);
  if (!v) return "";
  const wd = (new Date(Date.UTC(v.y, v.m, v.d)).getUTCDay() + 6) % 7;
  return `${DAYS[wd]} ${v.d} ${SHORT_MONTHS[v.m]} ${v.y}`;
}

/** "Tue 8 Dec", with the year only when it isn't this year (the mock's date style). */
export function shortDayLabel(iso: string): string {
  const full = dayLabel(iso);
  return iso.slice(0, 4) === todayIso().slice(0, 4) ? full.slice(0, -5) : full;
}

/** Today in the app's time zone as "YYYY-MM-DD". */
function todayIso(): string {
  return dayKey(new Date());
}

function CalendarIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={dir === "left" ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6"} />
    </svg>
  );
}

export function DatePicker({
  value,
  defaultValue,
  onChange,
  name,
  min,
  max,
  id,
  ariaLabel,
  className,
}: {
  /** Controlled value ("YYYY-MM-DD" or ""). */
  value?: string;
  /** Uncontrolled start value. */
  defaultValue?: string;
  onChange?: (iso: string) => void;
  /** Hidden input name, for plain form posts. */
  name?: string;
  min?: string;
  max?: string;
  id?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const [own, setOwn] = useState(defaultValue ?? "");
  const current = value ?? own;
  const picked = parseIso(current);
  const start = picked ?? parseIso(todayIso())!;
  const [view, setView] = useState({ y: start.y, m: start.m });
  const [open, setOpen] = useState(false);
  // Where the calendar sits, from the field's left edge, so it stays on screen (it was cut off at the left on a phone).
  const [shift, setShift] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const autoId = useId();
  const fieldId = id ?? autoId;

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

  function toggle() {
    if (!open) {
      setView({ y: start.y, m: start.m });
      const box = ref.current?.getBoundingClientRect();
      if (box) {
        const width = Math.min(328, window.innerWidth - 24);
        // Keep 12px from both screen edges.
        const right = window.innerWidth - 12 - (box.left + width);
        setShift(Math.max(12 - box.left, Math.min(0, right)));
      }
    }
    setOpen(!open);
  }

  function pick(iso: string) {
    if (value === undefined) setOwn(iso);
    onChange?.(iso);
    setOpen(false);
  }

  function move(step: number) {
    const m = view.m + step;
    setView({ y: view.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 });
  }

  // Monday-first grid for the shown month.
  const first = (new Date(Date.UTC(view.y, view.m, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: first }, () => null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ];
  const today = todayIso();

  return (
    <div ref={ref} className={cn("relative", className)}>
      {name && <input type="hidden" name={name} value={current} />}
      <button
        id={fieldId}
        type="button"
        aria-label={
          ariaLabel ? `${ariaLabel}: ${current ? dayLabel(current) : "not set"}` : undefined
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className="flex h-12 w-full min-w-0 items-center justify-between gap-2 rounded-[10px] border border-border-strong bg-white px-3 text-left text-[15px] font-medium text-ink md:px-3.5"
      >
        <span className={cn("truncate", !current && "text-placeholder")}>
          {current ? shortDayLabel(current) : "Pick a date"}
        </span>
        <span className="flex-none text-muted-2">
          <CalendarIcon />
        </span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Choose a date"
          className={cn(
            "absolute top-[54px] z-50 w-[328px] max-w-[calc(100vw-24px)] rounded-[14px] border border-border bg-white p-2.5 shadow-[0_8px_24px_rgba(31,34,51,0.14)]",
          )}
          style={{ left: shift }}
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => move(-1)}
              className="flex size-11 items-center justify-center rounded-[10px] text-muted-2 hover:bg-surface"
            >
              <Chevron dir="left" />
            </button>
            <span className="text-[15px] font-bold text-ink">
              {MONTHS[view.m]} {view.y}
            </span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => move(1)}
              className="flex size-11 items-center justify-center rounded-[10px] text-muted-2 hover:bg-surface"
            >
              <Chevron dir="right" />
            </button>
          </div>
          <div className="mt-1 grid grid-cols-7 text-center text-[12px] font-semibold text-muted">
            {DAYS.map((d) => (
              <span key={d} className="py-1.5">
                {d.slice(0, 2)}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((d, i) => {
              if (d === null) return <span key={`b${i}`} />;
              const iso = toIso({ y: view.y, m: view.m, d });
              const selected = iso === current;
              const disabled = (!!min && iso < min) || (!!max && iso > max);
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  aria-label={dayLabel(iso)}
                  onClick={() => pick(iso)}
                  className={cn(
                    "flex h-11 items-center justify-center rounded-[10px] text-[15px] font-semibold tabular-nums",
                    selected
                      ? "bg-brand text-white"
                      : disabled
                        ? "text-faint"
                        : "text-ink hover:bg-brand-tint",
                    !selected && iso === today && "ring-1 ring-brand ring-inset",
                  )}
                >
                  {d}
                </button>
              );
            })}
          </div>
          {!disabledDay(today, min, max) && (
            <div className="mt-2 flex justify-end border-t border-divider pt-2">
              <button
                type="button"
                onClick={() => pick(today)}
                className="inline-flex h-11 items-center rounded-[10px] px-3 text-[14px] font-semibold text-brand hover:bg-surface"
              >
                Today
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function disabledDay(iso: string, min?: string, max?: string) {
  return (!!min && iso < min) || (!!max && iso > max);
}
