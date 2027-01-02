"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { rulesText, STAGES, type GameRules } from "@/lib/scoring/rules";
import { RulesEditor } from "./rules-editor";
import type { EntryType, ScheduleStyle, ScoringMode, Sport } from "@/generated/prisma/enums";
import { generateGameFixtures } from "@/lib/admin-actions";
import { cn } from "@/lib/cn";
import { shortNames } from "@/components/admin/names";
import { DatePicker, dayLabel, shortDayLabel } from "@/components/ui/date-picker";
import {
  firstMatchTimes,
  isMatchLength,
  MATCH_MINUTES_RANGE,
  summarizeFixtures,
} from "@/lib/fixtures";
import { timeLabel } from "@/components/ui/when-picker";
import { FORMAT_CARD, listLabels } from "./names";
import type { FormatChoice } from "./setup-rules";

type Person = { id: string; name: string };

const INPUT =
  "h-12 min-w-0 rounded-[10px] border border-border-strong bg-white px-3 text-[15px] font-medium text-ink md:px-3.5";
const LABEL = "flex flex-col gap-1.5 text-[13px] font-semibold md:gap-2 md:text-[13.5px]";
/** Formats that end in a final, which can be kept for the last day (2 Jan). */
const HAS_FINAL: FormatChoice["format"][] = [
  "KNOCKOUT",
  "ROUND_ROBIN_THEN_FINAL",
  "GROUPS_THEN_KNOCKOUT",
];

function SplitIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function SetupForm(props: {
  gameId: string;
  sport: Sport;
  entryType: EntryType;
  pairs: { a: Person; b: Person }[];
  single: Person[];
  signedUp: number;
  format: FormatChoice;
  starts: string;
  ends: string;
  venueCount: number;
  /** First match of the day, minutes after midnight IST. */
  firstMatch: number;
  /** One match's slot in minutes. */
  matchMinutes: number;
  /** People who can score (People › Add a scorer), and the game's default scorers (10 Dec). */
  scorerPool: { id: string; name: string; plays: boolean }[];
  scorerIds: string[];
  /** The tournament's daily hours and days off (10 Dec). */
  dayStart: number;
  dayEnd: number;
  daysOff: string[];
  weekends: boolean;
  /** How the times use the dates, and the final on the last day (2 Jan). */
  scheduleStyle: ScheduleStyle;
  finalOnLastDay: boolean;
  venueLabel: string;
  rules: { long: string; short: string };
  /** The game's own rules, for the editor behind "Edit" (requirements §7). */
  gameRules: GameRules;
  mode: ScoringMode;
}) {
  const doubles = props.entryType === "DOUBLES";
  // First names, with an initial where two people share one (#19).
  const first = shortNames([
    ...props.pairs.flatMap((p) => [p.a.name, p.b.name]),
    ...props.single.map((p) => p.name),
  ]);
  const [pairs, setPairs] = useState(props.pairs);
  const [single, setSingle] = useState(props.single);
  const [starts, setStarts] = useState(props.starts);
  const [ends, setEnds] = useState(props.ends);
  const [venues, setVenues] = useState(String(props.venueCount));
  const [firstMatch, setFirstMatch] = useState(props.firstMatch);
  const [matchMinutes, setMatchMinutes] = useState(props.matchMinutes);
  const [weekends, setWeekends] = useState(props.weekends);
  const [scheduleStyle, setScheduleStyle] = useState<ScheduleStyle>(props.scheduleStyle);
  const [finalOnLastDay, setFinalOnLastDay] = useState(props.finalOnLastDay);
  const [scorerIds, setScorerIds] = useState<string[]>(props.scorerIds);
  const startTimes = firstMatchTimes(props.dayStart, props.dayEnd, matchMinutes);
  // Any length (10 Dec) that leaves room for one match inside the tournament's hours.
  const longest = Math.min(MATCH_MINUTES_RANGE[1], props.dayEnd - props.dayStart);
  const [lengthText, setLengthText] = useState(String(props.matchMinutes));
  const typed = Number(lengthText);
  const lengthBad = !isMatchLength(typed) || typed > longest;
  const [mode, setMode] = useState<ScoringMode>(props.mode);
  const [format, setFormat] = useState<FormatChoice>(props.format);
  const [choosing, setChoosing] = useState(false);
  const [editingRules, setEditingRules] = useState(false);
  const editRules = useRef<HTMLButtonElement>(null);
  // Back to "Edit" after Cancel or Save, once it's on the page again.
  const closeRules = () => {
    setEditingRules(false);
    requestAnimationFrame(() => editRules.current?.focus());
  };
  // Doubles: who is picking a partner, and who they pick (both from the unpaired list).
  const [picking, setPicking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const entries = useMemo(
    () => (doubles ? pairs.map((p) => [p.a.id, p.b.id]) : single.map((p) => [p.id])),
    [doubles, pairs, single],
  );
  // The rules line follows the format picked: a knockout-only game doesn't mention groups.
  const rulesLine =
    props.sport === "CRICKET"
      ? props.rules
      : rulesText(props.sport, props.gameRules, format.format);
  const summary = useMemo(() => {
    try {
      return summarizeFixtures({
        sport: props.sport,
        entryType: props.entryType,
        ...format,
        entryIds: entries.map((e) => e.join("+")),
        matchMinutes,
      });
    } catch (e) {
      return { error: e instanceof Error ? e.message : "These fixtures can't be made." };
    }
  }, [entries, props.sport, props.entryType, format, matchMinutes]);

  const parts = "text" in summary ? summary.text.split(" · ") : [];
  const phoneLine = parts.length
    ? `${parts[1]} · ${parts.at(-1)!.replace(/ of \w+ time$/, "")}`
    : "";
  const card = FORMAT_CARD[format.format];
  const grouped = format.format === "GROUPS" || format.format === "GROUPS_THEN_KNOCKOUT";
  const needPartner = doubles ? single.length : 0;

  function pairWith(aId: string, bId: string) {
    const a = single.find((p) => p.id === aId);
    const b = single.find((p) => p.id === bId);
    if (!a || !b || a.id === b.id) return;
    setPairs([...pairs, { a, b }]);
    setSingle(single.filter((p) => p.id !== a.id && p.id !== b.id));
    setPicking(null);
  }

  function chooseFormat(next: FormatChoice["format"]) {
    const groupedNext = next === "GROUPS" || next === "GROUPS_THEN_KNOCKOUT";
    const count = Math.max(2, Math.round(entries.length / 4));
    setFormat(
      groupedNext
        ? {
            format: next,
            groupCount: format.groupCount ?? count,
            advancePerGroup:
              next === "GROUPS_THEN_KNOCKOUT" ? (format.advancePerGroup ?? 2) : undefined,
          }
        : { format: next },
    );
  }

  function split(i: number) {
    const p = pairs[i]!;
    setPairs(pairs.filter((_, j) => j !== i));
    setSingle([...single, p.a, p.b]);
  }

  function generate() {
    setError(null);
    startTransition(async () => {
      const result = await generateGameFixtures({
        gameId: props.gameId,
        ...format,
        entries,
        starts: dayLabel(starts),
        ends: dayLabel(ends),
        venueCount: Number(venues),
        firstMatch,
        matchMinutes,
        scorerIds,
        weekends,
        scheduleStyle,
        finalOnLastDay: canKeepFinal && finalOnLastDay,
        mode,
      });
      if (result?.error) setError(result.error);
    });
  }

  // The final can wait for the last day only when there is one and the dates span two days.
  const canKeepFinal = HAS_FINAL.includes(format.format) && ends > starts;

  const countLine = doubles
    ? [
        `${pairs.length} pairs`,
        needPartner ? `${needPartner} ${needPartner === 1 ? "needs" : "need"} a partner` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : `${single.length} signed up`;

  return (
    <>
      <section aria-labelledby="s2" className="flex flex-col gap-2.5 md:gap-3">
        <div className="flex items-baseline justify-between">
          <h2 id="s2" className="m-0 text-base font-bold md:text-[17px]">
            {doubles ? "Pairs" : "Players"}{" "}
            <span className="text-[13px] font-medium text-muted md:hidden">· {countLine}</span>
          </h2>
          <span className="hidden text-[13.5px] text-muted md:inline">
            {doubles ? `${props.signedUp} signed up · ${countLine}` : countLine}
          </span>
        </div>
        <div className="flex flex-col gap-2.5 md:flex-row md:flex-wrap md:gap-2">
          {doubles &&
            pairs.map((p, i) => {
              const label = `${first(p.a.name)} & ${first(p.b.name)}`;
              return (
                <span
                  key={p.a.id}
                  className="flex h-12 items-center justify-between rounded-xl bg-surface pr-1 pl-3.5 text-[15px] font-semibold md:inline-flex md:h-11 md:justify-start md:gap-1 md:rounded-full md:bg-chip md:text-[14.5px]"
                >
                  {label}
                  <button
                    type="button"
                    aria-label={`Split ${label}`}
                    onClick={() => split(i)}
                    className="flex size-11 items-center justify-center rounded-full text-muted md:size-10"
                  >
                    <SplitIcon />
                  </button>
                </span>
              );
            })}
          {doubles &&
            single.map((p) => (
              <span
                key={p.id}
                className="flex h-[52px] items-center justify-between gap-2 rounded-xl border border-dashed border-warn-dot bg-warn-bg pr-1.5 pl-3.5 text-[15px] font-semibold text-warn md:inline-flex md:h-11 md:justify-start md:gap-2 md:rounded-full md:text-[14.5px]"
              >
                <span className="min-w-0 truncate">{first(p.name)} · no partner</span>
                {picking === p.id ? (
                  <select
                    autoFocus
                    aria-label={`Partner for ${p.name}`}
                    defaultValue=""
                    onChange={(e) => pairWith(p.id, e.target.value)}
                    onBlur={() => setPicking(null)}
                    className="h-10 max-w-[55%] flex-none rounded-[10px] border border-border-strong bg-white px-2 text-sm font-semibold text-ink md:h-9 md:max-w-none md:rounded-full"
                  >
                    <option value="" disabled>
                      Pick partner
                    </option>
                    {single
                      .filter((o) => o.id !== p.id)
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                  </select>
                ) : single.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setPicking(p.id)}
                    className="inline-flex h-10 flex-none items-center rounded-[10px] bg-white px-3 text-sm font-semibold whitespace-nowrap text-brand md:h-9 md:rounded-full md:text-[13.5px]"
                  >
                    Pick partner
                  </button>
                ) : null}
              </span>
            ))}
          {!doubles &&
            single.map((p) => (
              <span
                key={p.id}
                className="flex h-12 items-center rounded-xl bg-surface px-3.5 text-[15px] font-semibold md:inline-flex md:h-11 md:rounded-full md:bg-chip md:text-[14.5px]"
              >
                {first(p.name)}
              </span>
            ))}
        </div>
        {needPartner > 0 && (
          <div className="hidden text-[13px] text-muted md:block">
            {listLabels(single.map((p) => first(p.name)))} can play if someone else needs a partner.
          </div>
        )}
      </section>

      <section aria-labelledby="s3" className="flex flex-col gap-2.5 md:gap-3">
        <h2 id="s3" className="m-0 text-base font-bold md:text-[17px]">
          Format
        </h2>
        <div className="flex flex-col gap-2 rounded-card bg-brand-tint p-[18px] md:gap-2.5 md:px-6 md:py-[22px]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[15.5px] font-bold md:text-[17px]">
              <span className="md:hidden">{card.short}</span>
              <span className="hidden md:inline">{card.long}</span>
            </span>
            <button
              type="button"
              aria-expanded={choosing}
              onClick={() => setChoosing(!choosing)}
              className="inline-flex h-11 items-center text-sm font-semibold text-brand"
            >
              {choosing ? "Done" : "Change"}
            </button>
          </div>
          {choosing && (
            <div className="flex flex-col gap-2.5 py-1">
              <div role="radiogroup" aria-label="Format" className="flex flex-col gap-1.5">
                {(Object.keys(FORMAT_CARD) as FormatChoice["format"][]).map((f) => (
                  <label
                    key={f}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-xl border bg-white px-3.5 text-[15px] font-semibold",
                      format.format === f ? "border-select-border" : "border-border",
                    )}
                  >
                    <input
                      type="radio"
                      name="format"
                      checked={format.format === f}
                      onChange={() => chooseFormat(f)}
                      className="size-[18px] accent-brand"
                    />
                    {FORMAT_CARD[f].long}
                  </label>
                ))}
              </div>
              {grouped && (
                <div className="grid grid-cols-2 gap-2.5">
                  <label className={LABEL}>
                    How many groups
                    <input
                      type="number"
                      min={1}
                      max={26}
                      value={format.groupCount ?? ""}
                      onChange={(e) => setFormat({ ...format, groupCount: Number(e.target.value) })}
                      className={INPUT}
                    />
                  </label>
                  {format.format === "GROUPS_THEN_KNOCKOUT" && (
                    <label className={LABEL}>
                      Go through per group
                      <input
                        type="number"
                        min={1}
                        value={format.advancePerGroup ?? ""}
                        onChange={(e) =>
                          setFormat({ ...format, advancePerGroup: Number(e.target.value) })
                        }
                        className={INPUT}
                      />
                    </label>
                  )}
                </div>
              )}
            </div>
          )}
          <span className="tabular text-[13px] text-muted-2 md:text-sm">
            {"error" in summary ? (
              summary.error
            ) : (
              <>
                <span className="md:hidden">{phoneLine}</span>
                <span className="hidden md:inline">{summary.text}</span>
              </>
            )}
          </span>
        </div>
      </section>

      <section aria-labelledby="s4" className="flex flex-col gap-2.5 md:gap-3">
        <h2 id="s4" className="m-0 text-base font-bold md:text-[17px]">
          When &amp; where
        </h2>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-3">
          <div className={LABEL}>
            Starts
            <DatePicker
              value={starts}
              onChange={(v) => {
                setStarts(v);
                if (ends < v) setEnds(v);
              }}
              ariaLabel="Starts"
            />
          </div>
          <div className={LABEL}>
            Ends
            <DatePicker value={ends} onChange={setEnds} min={starts} ariaLabel="Ends" />
          </div>
          <label className={LABEL}>
            {props.venueLabel}
            <input
              type="number"
              min={1}
              value={venues}
              onChange={(e) => setVenues(e.target.value)}
              className={INPUT}
            />
          </label>
          <label className={LABEL}>
            First match
            <select
              value={firstMatch}
              onChange={(e) => setFirstMatch(Number(e.target.value))}
              className={INPUT}
            >
              {startTimes.map((m) => (
                <option key={m} value={m}>
                  {timeLabel(m)}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Match length
            <span className="relative">
              <input
                type="number"
                inputMode="numeric"
                min={MATCH_MINUTES_RANGE[0]}
                max={longest}
                step={1}
                value={lengthText}
                onChange={(e) => {
                  setLengthText(e.target.value);
                  const v = Number(e.target.value);
                  if (!isMatchLength(v) || v > longest) return;
                  setMatchMinutes(v);
                  const fits = firstMatchTimes(props.dayStart, props.dayEnd, v);
                  if (!fits.includes(firstMatch)) setFirstMatch(fits.at(-1) ?? props.dayStart);
                }}
                onBlur={() => setLengthText(String(matchMinutes))}
                aria-invalid={lengthBad}
                aria-describedby="length-hint"
                // The browser's own up and down arrows would sit on top of "min".
                className={cn(
                  INPUT,
                  "w-full [appearance:textfield] pr-12 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
                )}
              />
              <span
                aria-hidden
                className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[15px] font-normal text-muted"
              >
                min
              </span>
            </span>
          </label>
          <label className="col-span-2 flex min-h-12 items-center gap-3 rounded-xl border border-border px-3.5 py-2.5 text-[15px] font-semibold md:col-span-1 md:self-end">
            <input
              type="checkbox"
              checked={weekends}
              onChange={(e) => setWeekends(e.target.checked)}
              className="size-5 flex-none accent-brand"
            />
            <span>
              Include weekends
              <span className="mt-0.5 block text-[13px] font-normal text-muted">
                Off: matches go Monday to Friday. You can still move one to a weekend.
              </span>
            </span>
          </label>
        </div>
        <p
          id="length-hint"
          className={cn(
            "m-0 text-[13px] md:text-[13.5px]",
            lengthBad ? "font-semibold text-live-dark" : "text-muted",
          )}
        >
          Match length: {MATCH_MINUTES_RANGE[0]} to {longest} minutes
          {lengthBad ? `. Still using ${matchMinutes} min.` : "."}
        </p>
        <p className="m-0 text-[13px] text-muted md:text-[13.5px]">
          Tournament hours {timeLabel(props.dayStart)} – {timeLabel(props.dayEnd)}
          {props.daysOff.length ? ` · days off ${props.daysOff.map(shortDayLabel).join(", ")}` : ""}
          . Change them on Edit tournament.
        </p>
        <div
          role="radiogroup"
          aria-labelledby="schedule-label"
          className="flex flex-col gap-1.5 md:gap-2"
        >
          <span id="schedule-label" className="text-[13px] font-semibold md:text-[13.5px]">
            Schedule
          </span>
          {(
            [
              ["SPREAD", "Spread over the dates", "A few matches each evening, across every day."],
              [
                "FILL",
                "Fill each evening",
                `Every slot up to ${timeLabel(props.dayEnd)}, then the next day.`,
              ],
            ] as const
          ).map(([value, title, hint]) => (
            <label
              key={value}
              className={cn(
                "flex min-h-12 items-center gap-3 rounded-xl border bg-white px-3.5 py-2.5 text-[15px] font-semibold",
                scheduleStyle === value ? "border-select-border" : "border-border",
              )}
            >
              <input
                type="radio"
                name="scheduleStyle"
                checked={scheduleStyle === value}
                onChange={() => setScheduleStyle(value)}
                className="size-[18px] flex-none accent-brand"
              />
              <span>
                {title}
                <span className="mt-0.5 block text-[13px] font-normal text-muted">{hint}</span>
              </span>
            </label>
          ))}
        </div>
        {canKeepFinal && (
          <label className="flex min-h-12 items-center gap-3 rounded-xl border border-border px-3.5 py-2.5 text-[15px] font-semibold">
            <input
              type="checkbox"
              checked={finalOnLastDay}
              onChange={(e) => setFinalOnLastDay(e.target.checked)}
              className="size-5 flex-none accent-brand"
            />
            <span>
              Play the final on the last day
              <span className="mt-0.5 block text-[13px] font-normal text-muted">
                The other matches go on the days before it.
              </span>
            </span>
          </label>
        )}
      </section>

      <section aria-labelledby="s6" className="flex flex-col gap-2.5 md:gap-3">
        <h2 id="s6" className="m-0 text-base font-bold md:text-[17px]">
          Scorers
        </h2>
        {props.scorerPool.length ? (
          <>
            <p id="s6-hint" className="m-0 -mt-1 text-[13px] text-muted md:text-[13.5px]">
              Pick one or more. The matches are shared out between them, and nobody scores a match
              they play in or two at once. You can change any match later.
            </p>
            <div
              role="group"
              aria-labelledby="s6"
              aria-describedby="s6-hint"
              className="flex flex-wrap gap-2"
            >
              {props.scorerPool.map((p) => {
                const on = scorerIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setScorerIds(on ? scorerIds.filter((x) => x !== p.id) : [...scorerIds, p.id])
                    }
                    className={cn(
                      "h-11 touch-manipulation rounded-full px-4 text-[14px] text-ink",
                      on
                        ? "border-2 border-brand bg-select-bg font-bold"
                        : "border border-border-strong bg-white font-semibold",
                    )}
                  >
                    {p.name}
                    {p.plays && <span className="font-normal text-muted"> · plays</span>}
                  </button>
                );
              })}
            </div>
            <p aria-live="polite" className="m-0 text-[13px] text-muted md:text-[13.5px]">
              {scorerIds.length
                ? `${scorerIds.length} ${scorerIds.length === 1 ? "scorer" : "scorers"} picked`
                : "None picked: assign scorers per match after generating."}
            </p>
          </>
        ) : (
          <p className="m-0 text-[13px] text-muted md:text-[13.5px]">
            No scorers yet. Add them in{" "}
            <Link href="/admin/people" className="font-semibold text-brand">
              People
            </Link>
            , or assign scorers per match after generating.
          </p>
        )}
      </section>

      <section aria-labelledby="s5" className="flex flex-col gap-2.5 md:gap-3">
        <h2 id="s5" className="m-0 text-base font-bold md:text-[17px]">
          Rules &amp; scoring
        </h2>
        {editingRules && props.sport !== "CRICKET" ? (
          <RulesEditor
            gameId={props.gameId}
            sport={props.sport}
            initial={props.gameRules}
            stages={STAGES[format.format]}
            notStarted={null}
            onClose={closeRules}
          />
        ) : (
          <div className="flex items-center justify-between gap-2.5 rounded-[14px] border border-border px-4 py-3.5 md:gap-3 md:px-[18px] md:py-4">
            <span className="text-[13.5px] text-muted-2 md:text-[14.5px]">
              <span className="md:hidden">{rulesLine.short}</span>
              <span className="hidden md:inline">{rulesLine.long}</span>
            </span>
            <button
              type="button"
              ref={editRules}
              onClick={() => setEditingRules(true)}
              aria-label="Edit rules"
              className="inline-flex h-11 min-w-11 flex-none items-center justify-center px-1 text-sm font-semibold text-brand"
            >
              Edit
            </button>
          </div>
        )}
        {/* Foosball scores the same in both modes (requirements §8), so there's nothing to pick. */}
        {props.sport !== "FOOSBALL" && !props.gameRules.pickWinner && (
          <div className="flex flex-col gap-2 rounded-[14px] border border-border px-4 py-3.5 md:flex-row md:items-center md:justify-between md:gap-4 md:px-[18px] md:py-4">
            <span className="text-[14.5px] font-semibold md:hidden">Default scoring mode</span>
            <span className="hidden md:block">
              <span className="block text-[15px] font-semibold">Default scoring mode</span>
              <span className="mt-0.5 block text-[13.5px] text-muted">
                Scorers can switch during a match
              </span>
            </span>
            <div
              role="radiogroup"
              aria-label="Default scoring mode"
              className="grid grid-cols-2 gap-1 rounded-xl bg-chip p-1 md:flex"
            >
              {(["SIMPLE", "DETAILED"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => setMode(m)}
                  className={cn(
                    "h-11 rounded-[9px] text-sm font-semibold md:px-4",
                    mode === m
                      ? "bg-white text-brand shadow-[0_1px_2px_rgba(31,34,51,0.1)]"
                      : "text-muted-2",
                  )}
                >
                  {m === "SIMPLE" ? "Simple" : "Detailed"}
                </button>
              ))}
            </div>
            <span className="text-[12.5px] text-muted md:hidden">
              Scorers can switch during a match
            </span>
          </div>
        )}
      </section>

      {error && (
        <p role="alert" className="m-0 text-sm font-semibold text-live-dark">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-3 md:pt-2">
        <Link
          href="/admin"
          className="hidden h-[52px] items-center rounded-xl border border-border-strong px-5 text-[15px] font-semibold text-ink no-underline hover:text-ink md:inline-flex"
        >
          Cancel
        </Link>
        <button
          type="button"
          onClick={generate}
          disabled={pending || editingRules || "error" in summary}
          className="flex h-14 flex-1 items-center justify-center rounded-[14px] bg-brand text-base font-bold text-white disabled:opacity-50 md:inline-flex md:h-[52px] md:flex-none md:rounded-xl md:px-6 md:text-[15px]"
        >
          Generate {"total" in summary ? summary.total : ""} fixtures
        </button>
      </div>
    </>
  );
}
