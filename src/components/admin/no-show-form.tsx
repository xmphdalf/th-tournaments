"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { decideNoShow } from "@/lib/admin-actions";
import { cn } from "@/lib/cn";

type Choice = "RESCHEDULE" | "WALKOVER" | "REPLACE";

const FIELD = "flex flex-col gap-1.5 text-[13px] font-semibold";
const CONTROL =
  "h-12 min-w-0 rounded-[10px] border border-border-strong bg-white px-3 text-[15px] font-medium text-ink";

function Option({
  selected,
  title,
  text,
  onSelect,
  children,
}: {
  selected: boolean;
  title: string;
  text: string;
  onSelect: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-[14px] px-[18px] py-4",
        selected ? "border-2 border-brand bg-select-bg" : "border border-border-strong bg-white",
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        onClick={onSelect}
        className="bg-transparent p-0 text-left text-ink"
      >
        <b className="block text-base">{title}</b>
        <span className="mt-1 block text-sm text-muted">{text}</span>
      </button>
      {selected && children}
    </div>
  );
}

export function NoShowForm(props: {
  matchId: string;
  label: string;
  gameName: string;
  present: string | null;
  missing: string;
  suggestion: { entryId: string; name: string; feederLabel: string | null } | null;
  others: { id: string; name: string }[];
  scorer: string | null;
  scorerNote: string;
  walkoverText: string;
  rowPronoun: string;
  when: string;
  venue: string;
  venues: string[];
  closeHref: string;
}) {
  const one = !!props.present;
  const [choice, setChoice] = useState<Choice | null>(
    one && (props.suggestion || props.others.length) ? "REPLACE" : one ? null : "RESCHEDULE",
  );
  const [pick, setPick] = useState<"suggested" | "other">(props.suggestion ? "suggested" : "other");
  const [personId, setPersonId] = useState("");
  const [when, setWhen] = useState(props.when);
  const [venue, setVenue] = useState(props.venue);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const other = props.others.find((o) => o.id === personId);
  const replacement = pick === "suggested" ? props.suggestion?.name : other?.name;
  const scores = props.scorer ? `${props.scorer} still scores it.` : "It has no scorer yet.";

  let action = "Decide";
  let ready = false;
  let changes: React.ReactNode = null;
  if (choice === "RESCHEDULE") {
    action = "Reschedule";
    ready = when.trim() !== "" && when !== props.when;
    changes = (
      <>
        {props.label} moves to <b className="text-ink">{when || "a new time"}</b>
        {venue ? `, ${venue}` : ""}; {scores} Nothing else changes.
      </>
    );
  } else if (choice === "WALKOVER") {
    action = `Walkover to ${props.present}`;
    ready = true;
    changes = (
      <>
        {props.label} is recorded as a walkover to <b className="text-ink">{props.present}</b>, with
        no games played. {props.walkoverText}
      </>
    );
  } else if (choice === "REPLACE") {
    action = replacement ? `Replace with ${replacement}` : `Replace ${props.missing}`;
    ready = !!replacement;
    changes = (
      <>
        {props.label} becomes{" "}
        <b className="text-ink">
          {props.present} vs {replacement ?? "the replacement"}
        </b>
        , same time and table if {replacement ?? "they're"} {replacement ? "is " : ""}free (if not,
        pick a new time);{" "}
        {props.scorer ? `${props.scorer} still scores it.` : "it has no scorer yet."}{" "}
        {props.missing}&apos;s other games aren&apos;t affected.
      </>
    );
  }

  function save() {
    if (!choice) return;
    setError(null);
    startTransition(async () => {
      const result = await decideNoShow(
        choice === "RESCHEDULE"
          ? { matchId: props.matchId, choice, when, venue }
          : choice === "WALKOVER"
            ? { matchId: props.matchId, choice }
            : pick === "suggested"
              ? { matchId: props.matchId, choice, inEntryId: props.suggestion?.entryId }
              : { matchId: props.matchId, choice, inPersonId: personId },
      );
      if (result?.error) setError(result.error);
    });
  }

  return (
    <>
      <div role="radiogroup" aria-label="What happens" className="flex flex-col gap-2.5">
        <Option
          selected={choice === "RESCHEDULE"}
          title="Reschedule"
          text="Pick a new time. Nothing else changes."
          onSelect={() => setChoice("RESCHEDULE")}
        >
          <div className="grid grid-cols-2 gap-2.5">
            <label className={FIELD}>
              When
              <input
                type="text"
                value={when}
                onChange={(e) => setWhen(e.target.value)}
                className={CONTROL}
              />
            </label>
            <label className={FIELD}>
              Where
              <select
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className={cn(CONTROL, "px-2.5")}
              >
                {props.venues.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
        </Option>
        {one && (
          <Option
            selected={choice === "WALKOVER"}
            title={`Walkover to ${props.present}`}
            text={props.walkoverText}
            onSelect={() => setChoice("WALKOVER")}
          />
        )}
        {one && (props.suggestion || props.others.length > 0) && (
          <Option
            selected={choice === "REPLACE"}
            title={`Replace ${props.missing}`}
            text={`Someone else plays ${props.present} in ${props.label}. ${props.missing} is out of ${props.gameName}.`}
            onSelect={() => setChoice("REPLACE")}
          >
            <div className="flex flex-col gap-1.5">
              {props.suggestion && (
                <label
                  className={cn(
                    "flex h-[52px] items-center gap-3 rounded-xl border bg-white px-3.5",
                    pick === "suggested" ? "border-select-border" : "border-border",
                  )}
                >
                  <input
                    type="radio"
                    name="rep"
                    checked={pick === "suggested"}
                    onChange={() => setPick("suggested")}
                    className="size-[18px] accent-brand"
                  />
                  <span className="flex-1">
                    <b className="text-[15px] font-semibold">{props.suggestion.name}</b>
                    <span className="text-[13px] text-muted">
                      {" "}
                      · lost to {props.missing}
                      {props.suggestion.feederLabel ? ` in ${props.suggestion.feederLabel}` : ""}
                    </span>
                  </span>
                  <span className="text-xs font-bold text-brand-dark">Suggested</span>
                </label>
              )}
              {props.others.length > 0 && (
                <label
                  className={cn(
                    "flex min-h-[52px] items-center gap-3 rounded-xl border bg-white px-3.5",
                    pick === "other" ? "border-select-border" : "border-border",
                  )}
                >
                  <input
                    type="radio"
                    name="rep"
                    checked={pick === "other"}
                    onChange={() => setPick("other")}
                    className="size-[18px] flex-none accent-brand"
                  />
                  <span className="flex-1">
                    <b className="text-[15px] font-semibold">Someone else</b>
                    <span className="text-[13px] text-muted">
                      {" "}
                      · anyone not in {props.gameName}
                      {props.scorer ? `, except ${props.scorer} (${props.scorerNote})` : ""}
                    </span>
                  </span>
                </label>
              )}
              {pick === "other" && props.others.length > 0 && (
                <select
                  aria-label="Who plays instead"
                  value={personId}
                  onChange={(e) => setPersonId(e.target.value)}
                  className={cn(CONTROL, "px-2.5")}
                >
                  <option value="">Pick someone</option>
                  {props.others.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </Option>
        )}
      </div>

      {changes && (
        <div
          role="status"
          className="rounded-xl bg-surface px-4 py-3.5 text-sm leading-[1.55] text-ink-2"
        >
          <b className="text-ink">What changes:</b> {changes}
        </div>
      )}
      <p className="m-0 text-[13px] leading-normal text-muted">
        A walkover counts as a win (2 pts). Games are recorded as won without playing (1–0 or 2–0,
        depending on the format), and no round points are recorded. In group and
        everyone-plays-everyone games, results {props.missing} already played stay and the
        replacement takes over {props.rowPronoun} row. Until you decide, the site shows{" "}
        {props.label} as Upcoming · Waiting for the organiser.
      </p>
      {error && (
        <p role="alert" className="m-0 text-sm font-semibold text-live-dark">
          {error}
        </p>
      )}
      <span className="hidden flex-1 md:block" />
      <div className="flex flex-col-reverse gap-2 md:flex-row md:gap-2.5">
        <Link
          href={props.closeHref}
          className="flex h-[52px] items-center justify-center rounded-xl border border-border-strong text-[15px] font-semibold text-ink no-underline hover:text-ink md:flex-1"
        >
          Cancel
        </Link>
        <button
          type="button"
          onClick={save}
          disabled={!ready || pending}
          className="flex h-14 items-center justify-center rounded-xl bg-brand text-[15px] font-bold text-white disabled:opacity-50 md:h-[52px] md:flex-[2]"
        >
          {action}
        </button>
      </div>
    </>
  );
}
