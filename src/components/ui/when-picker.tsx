"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { FIRST_MATCH_TIMES } from "@/lib/fixtures";
import { DatePicker, shortDayLabel } from "./date-picker";

/**
 * A match time: the app's calendar for the day plus a half-hour time list, in IST. Gives the
 * same words the admin forms already read ("Tue 8 Dec 2026, 2:30 pm"), so the server is
 * unchanged. Starts from the match's time as an ISO instant.
 */

const IST = "Asia/Kolkata";

function istParts(iso: string): { day: string; minutes: number } {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-CA", { timeZone: IST });
  const [h, m] = d
    .toLocaleTimeString("en-GB", {
      timeZone: IST,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
    .split(":")
    .map(Number);
  return { day, minutes: h! * 60 + m! };
}

export function timeLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** "Tue 8 Dec, 2:30 pm" (the year only when it isn't this year), or "" without a day. */
export function whenText(day: string, minutes: number): string {
  return day ? `${shortDayLabel(day)}, ${timeLabel(minutes)}` : "";
}

const SLOTS = FIRST_MATCH_TIMES; // 7:00 am to 9:30 pm, as in set-up

export function WhenPicker({
  at,
  onChange,
  className,
  labelledBy,
}: {
  /** The match's time now (ISO), or null. */
  at: string | null;
  onChange: (text: string) => void;
  className?: string;
  /** Id of the caption ("When", "New time"), so the pair reads as one field. */
  labelledBy?: string;
}) {
  const start = at ? istParts(at) : { day: "", minutes: 18 * 60 };
  const [day, setDay] = useState(start.day);
  const [minutes, setMinutes] = useState(start.minutes);
  const slots = SLOTS.includes(start.minutes)
    ? SLOTS
    : [...SLOTS, start.minutes].sort((a, b) => a - b);

  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      className={cn("grid grid-cols-[minmax(0,1fr)_auto] gap-2", className)}
    >
      <DatePicker
        value={day}
        ariaLabel="Day"
        onChange={(d) => {
          setDay(d);
          onChange(whenText(d, minutes));
        }}
      />
      <select
        aria-label="Time"
        value={minutes}
        onChange={(e) => {
          const m = Number(e.target.value);
          setMinutes(m);
          if (day) onChange(whenText(day, m));
        }}
        className="h-12 rounded-[10px] border border-border-strong bg-white px-3 text-[15px] font-medium text-ink"
      >
        {slots.map((m) => (
          <option key={m} value={m}>
            {timeLabel(m)}
          </option>
        ))}
      </select>
    </div>
  );
}
