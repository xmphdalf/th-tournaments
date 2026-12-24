"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { FIRST_MATCH_TIMES, timeLabel } from "@/lib/fixtures";
import { DatePicker, shortDayLabel } from "./date-picker";
import { dayKey, minutesOfDay } from "@/lib/zone";

/**
 * A match time: the app's calendar for the day plus a half-hour time list, in the app's time zone. Gives the
 * same words the admin forms already read ("Tue 8 Dec 2026, 2:30 pm"), so the server is
 * unchanged. Starts from the match's time as an ISO instant.
 */

function localParts(iso: string): { day: string; minutes: number } {
  const d = new Date(iso);
  return { day: dayKey(d), minutes: minutesOfDay(d) };
}

export { timeLabel };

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
  const start = at ? localParts(at) : { day: "", minutes: 18 * 60 };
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
