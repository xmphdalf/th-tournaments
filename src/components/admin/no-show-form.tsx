"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { decideNoShow } from "@/lib/admin-actions";
import { cn } from "@/lib/cn";
import { WhenPicker } from "@/components/ui/when-picker";

type Choice = "RESCHEDULE" | "WALKOVER" | "REPLACE" | "BOTH_OUT";

const CONTROL =
  "h-12 min-w-0 rounded-[10px] border border-border-strong bg-white text-[15px] font-medium text-ink";
const FIELD = "flex flex-col gap-1.5 text-[13px] font-semibold text-ink";

type Person = { id: string; name: string };

function first(name: string) {
  return name.split(/\s+/)[0] ?? name;
}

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
  someoneElse: boolean;
  /** People not in this game, minus the match's scorer. */
  candidates: Person[];
  /** Doubles: the missing pair's two players, to say which one isn't here. */
  partners: Person[];
  when: string;
  /** The match's time as an ISO instant, for the calendar. */
  at: string | null;
  venue: string;
  venues: string[];
  scorer: string | null;
  scorerNote: string;
  walkoverText: string;
  /** Both missing: what "Both out" does, or null where it isn't offered (the final). */
  bothOutText: string | null;
  closeHref: string;
}) {
  const one = !!props.present;
  const [choice, setChoice] = useState<Choice | null>(
    one && (props.suggestion || props.someoneElse) ? "REPLACE" : one ? null : "RESCHEDULE",
  );
  const [pick, setPick] = useState<"suggested" | "other">(props.suggestion ? "suggested" : "other");
  const [when, setWhen] = useState(props.when);
  const [venue, setVenue] = useState(props.venue);
  const [inPersonId, setInPersonId] = useState("");
  const [outPersonId, setOutPersonId] = useState("");
  const doubles = props.partners.length > 0;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const other = props.candidates.find((p) => p.id === inPersonId);
  const outName = props.partners.find((p) => p.id === outPersonId)?.name;
  const stays = props.partners.find((p) => p.id !== outPersonId)?.name;
  const replacement =
    pick === "suggested"
      ? props.suggestion?.name
      : other && (!doubles || outName)
        ? doubles
          ? `${first(stays!)} & ${first(other.name)}`
          : other.name
        : null;
  const scores = props.scorer ? `${props.scorer} still scores it.` : "It has no scorer yet.";

  // Name the match, not just its round: "Group A moves to…" read as if the whole group moved.
  const what =
    (/^(Group|League)/.test(props.label) || !props.label) && props.present
      ? `${props.present} vs ${props.missing}`
      : props.label || props.missing;
  let action = "Decide";
  let ready = false;
  let changes: React.ReactNode = null;
  if (choice === "RESCHEDULE") {
    action = "Reschedule";
    ready = when.trim().length > 0;
    changes = (
      <>
        {what} moves to <b className="text-ink">{when.trim() || "a new time"}</b>
        {venue ? ` on ${venue}` : ""}; {scores} Nothing else changes.
      </>
    );
  } else if (choice === "WALKOVER") {
    action = `Walkover to ${props.present}`;
    ready = true;
    changes = (
      <>
        {what} is recorded as a walkover to <b className="text-ink">{props.present}</b>, with no
        games played. {props.walkoverText}
      </>
    );
  } else if (choice === "BOTH_OUT") {
    action = "Both out";
    ready = true;
    changes = (
      <>
        {what} is recorded as a walkover with <b className="text-ink">no winner</b>.{" "}
        {props.bothOutText}
      </>
    );
  } else if (choice === "REPLACE") {
    action = replacement ? `Replace with ${replacement}` : `Replace ${props.missing}`;
    ready = !!replacement;
    if (replacement) {
      changes = (
        <>
          {what} becomes{" "}
          <b className="text-ink">
            {props.present} vs {replacement}
          </b>
          , same time and table if {replacement} {doubles && pick === "other" ? "are" : "is"} free
          (if not, pick a new time);{" "}
          {props.scorer ? `${props.scorer} still scores it.` : "it has no scorer yet."}{" "}
          {(doubles && pick === "other" && outName) || props.missing}&apos;s other games aren&apos;t
          affected.
        </>
      );
    }
  }

  function save() {
    const suggested = props.suggestion;
    if (choice === "RESCHEDULE") {
      setError(null);
      startTransition(async () => {
        const result = await decideNoShow({ matchId: props.matchId, choice, when, venue });
        if (result?.error) setError(result.error);
      });
      return;
    }
    if (choice === "REPLACE" && pick === "other") {
      if (!other) return;
      setError(null);
      startTransition(async () => {
        const result = await decideNoShow({
          matchId: props.matchId,
          choice,
          inPersonId: other.id,
          ...(doubles ? { outPersonId } : {}),
        });
        if (result?.error) setError(result.error);
      });
      return;
    }
    if (choice === "WALKOVER" || choice === "BOTH_OUT") {
      setError(null);
      startTransition(async () => {
        const result = await decideNoShow({ matchId: props.matchId, choice });
        if (result?.error) setError(result.error);
      });
      return;
    }
    if (choice !== "REPLACE" || !suggested) return;
    setError(null);
    startTransition(async () => {
      const result = await decideNoShow({
        matchId: props.matchId,
        choice,
        inEntryId: suggested.entryId,
      });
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
            <div className={cn(FIELD, "col-span-2")}>
              <span id="ns-when">New time</span>
              <WhenPicker at={props.at} onChange={setWhen} labelledBy="ns-when" />
            </div>
            <label className={cn(FIELD, "col-span-2")}>
              Where
              <select
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className={cn(CONTROL, "px-2")}
              >
                {props.venues.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
        </Option>
        {!one && props.bothOutText && (
          <Option
            selected={choice === "BOTH_OUT"}
            title="Both out"
            text={props.bothOutText}
            onSelect={() => setChoice("BOTH_OUT")}
          />
        )}
        {one && (
          <Option
            selected={choice === "WALKOVER"}
            title={`Walkover to ${props.present}`}
            text={props.walkoverText}
            onSelect={() => setChoice("WALKOVER")}
          />
        )}
        {one && (props.suggestion || props.someoneElse) && (
          <Option
            selected={choice === "REPLACE"}
            title={`Replace ${props.missing}`}
            text={
              doubles
                ? `Someone takes the missing partner's place, and the pair keeps its slot in ${what}.`
                : `Someone else plays ${props.present} in ${what}. ${props.missing} is out of ${props.gameName}.`
            }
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
              {props.someoneElse && (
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
              {pick === "other" && props.someoneElse && (
                <div className="mt-1 flex flex-col gap-2.5">
                  {doubles && (
                    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
                      <legend className="mb-1.5 text-[13px] font-semibold">
                        Who isn&apos;t here?
                      </legend>
                      <div className="grid grid-cols-2 gap-2">
                        {props.partners.map((p) => (
                          <label
                            key={p.id}
                            className={cn(
                              "flex h-12 items-center gap-2.5 rounded-xl border bg-white px-3 text-[15px] font-semibold",
                              outPersonId === p.id ? "border-select-border" : "border-border",
                            )}
                          >
                            <input
                              type="radio"
                              name="out"
                              checked={outPersonId === p.id}
                              onChange={() => setOutPersonId(p.id)}
                              className="size-[18px] accent-brand"
                            />
                            {first(p.name)}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  <label className={FIELD}>
                    {doubles ? "Who comes in" : "Who plays instead"}
                    <select
                      value={inPersonId}
                      onChange={(e) => setInPersonId(e.target.value)}
                      className={cn(CONTROL, "px-2")}
                    >
                      <option value="">Pick someone</option>
                      {props.candidates.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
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
      {one ? (
        <p className="m-0 text-[13px] leading-normal text-muted">
          A walkover counts as a win (2 pts). Games are recorded as won without playing (1–0 or 2–0,
          depending on the format), and no round points are recorded. In group and
          everyone-plays-everyone games, results {props.missing} already played stay and the
          replacement takes over {props.missing}&apos;s row. Until you decide, the site shows {what}{" "}
          as Upcoming · Waiting for the organiser.
        </p>
      ) : (
        <p className="m-0 text-[13px] leading-normal text-muted">
          {props.bothOutText ? "" : "The final needs a winner, so it can only be rescheduled. "}
          Until you decide, the site shows {what} as Upcoming · Waiting for the organiser.
        </p>
      )}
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
