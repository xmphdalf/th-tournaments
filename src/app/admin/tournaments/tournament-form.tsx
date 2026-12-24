"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useBrand } from "@/components/brand";
import { cn } from "@/lib/cn";
import { DatePicker, parseIso, shortDayLabel, toIso } from "@/components/ui/date-picker";
import { timeLabel } from "@/components/ui/when-picker";
import { DAY_END_TIMES, FIRST_MATCH_TIMES } from "@/lib/fixtures";
import { gameName, PLAYABLE_SPORTS, SPORT_NAME, type PlayableSport } from "@/lib/games";
import { previewRegistrations, type ImportPreview } from "@/lib/import-actions";
import { EVENT_GAMES } from "@/lib/import/plan";
import type { EventKey, Issue } from "@/lib/import/registrations";
import type { EntryType, Sport } from "@/generated/prisma/client";
import { saveTournament } from "./actions";

// Mocks: Admin-NewTournament.dc.html (mode new and edit), M-Admin-NewTournament.dc.html.

export type TournamentFormValues = {
  id?: string;
  name: string;
  /** YYYY-MM-DD */
  startsOn: string;
  endsOn: string;
  /** Daily window for matches, minutes after midnight in the app time zone (10 Dec). */
  dayStart: number;
  dayEnd: number;
  /** YYYY-MM-DD dates with no matches. */
  daysOff: string[];
  sports: PlayableSport[];
  /** Edit mode: sports with a game already set up, which can't be unticked, and their status. */
  lockedSports?: Partial<Record<PlayableSport, "Running" | "Ended">>;
  /** Edit mode: set-up page per event that isn't set up yet. */
  setupIds?: Partial<Record<EventKey, string>>;
  /** Events whose game is already set up (Edit only). */
  setUpEvents?: EventKey[];
  lastImport: { fileName: string; text: string } | null;
};

const TICKABLE: EventKey[] = [
  "TT_SINGLES",
  "TT_DOUBLES",
  "CARROM_SINGLES",
  "CARROM_DOUBLES",
  "FOOSBALL_SINGLES",
  "FOOSBALL_DOUBLES",
  "PICKLEBALL_DOUBLES",
];
/** What each sport can run, shown beside it (requirements §4). */
const KINDS: Record<PlayableSport, string> = {
  TABLE_TENNIS: "Singles, doubles",
  CARROM: "Singles, doubles",
  FOOSBALL: "Singles, doubles",
  PICKLEBALL: "Doubles",
};
const DOUBLES = new Set<EventKey>([
  "TT_DOUBLES",
  "CARROM_DOUBLES",
  "FOOSBALL_DOUBLES",
  "PICKLEBALL_DOUBLES",
]);
const SHORT: Partial<Record<EventKey, string>> = {
  TT_SINGLES: "TT singles",
  TT_DOUBLES: "TT doubles",
  CARROM_SINGLES: "Carrom singles",
  CARROM_DOUBLES: "Carrom doubles",
  FOOSBALL_SINGLES: "Foosball singles",
  FOOSBALL_DOUBLES: "Foosball doubles",
  PICKLEBALL_DOUBLES: "Pickleball doubles",
};

const FIELD: Record<string, string> = {
  timestamp: "Time sent · the latest answer counts",
  name: "Name",
  email: "Email · used to sign in",
  phone: "Phone",
  gender: "Gender",
  games: "Games · each option matched",
  partner_TT_DOUBLES: "Partner",
  partner_CARROM_DOUBLES: "Partner",
  partner_FOOSBALL_DOUBLES: "Partner",
  partner_PICKLEBALL_DOUBLES: "Partner",
  cricketOwner: "Saved for cricket, later",
};

const CTA: Record<Issue["kind"], [string, string] | null> = {
  PAIR_CONFLICT: ["Choose pair", "Choose"],
  NO_PARTNER: ["Pick partner", "Pick"],
  PARTNER_NOT_FOUND: ["Pick partner", "Pick"],
  OUTSIDE_DOMAIN: ["Edit email", "Edit"],
  UNKNOWN_GAME: null,
};

function eventName(e: EventKey) {
  const g = EVENT_GAMES[e];
  return gameName(g.sport as Sport, g.entryType as EntryType);
}

/** Every date from start to end, as YYYY-MM-DD; none when the dates aren't picked yet. */
function datesBetween(start: string, end: string): string[] {
  const a = parseIso(start);
  const b = parseIso(end);
  if (!a || !b) return [];
  const out: string[] = [];
  const last = Date.UTC(b.y, b.m, b.d);
  for (let t = Date.UTC(a.y, a.m, a.d); t <= last && out.length < 62; t += 86_400_000) {
    const d = new Date(t);
    out.push(toIso({ y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() }));
  }
  return out;
}

function count(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

const label = "flex flex-col gap-1.5 text-[13px] font-semibold md:gap-2 md:text-[13.5px]";
const input =
  "h-12 min-w-0 rounded-[10px] border border-border-strong px-3 text-[15px] font-medium text-ink md:px-3.5";

function FileIcon() {
  return (
    <span className="flex size-10 flex-none items-center justify-center rounded-[10px] bg-done-bg text-done">
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6" />
      </svg>
    </span>
  );
}

export function TournamentForm({
  mode,
  initial,
  siteHost = "",
}: {
  mode: "new" | "edit";
  initial: TournamentFormValues;
  /** The site's address without the scheme, for the sign-up link preview on New tournament. */
  siteHost?: string;
}) {
  const router = useRouter();
  const { domain } = useBrand();
  const [sports, setSports] = useState<PlayableSport[]>(initial.sports);
  const locked = initial.lockedSports ?? {};
  // The form events of the ticked sports: the import summary and issues follow them.
  const games = TICKABLE.filter((k) => sports.some((sp) => sp === EVENT_GAMES[k].sport));
  const [startsOn, setStartsOn] = useState(initial.startsOn);
  const [endsOn, setEndsOn] = useState(initial.endsOn);
  const [dayStart, setDayStart] = useState(initial.dayStart);
  const [dayEnd, setDayEnd] = useState(initial.dayEnd);
  const [daysOff, setDaysOff] = useState<string[]>(initial.daysOff);
  const dates = datesBetween(startsOn, endsOn);
  const offInRange = daysOff.filter((d) => dates.includes(d));
  const [file, setFile] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, startReading] = useTransition();
  const [saving, startSaving] = useTransition();
  // New tournament: a sign-up link (17 Dec) or the CSV as before. Edit keeps the CSV here;
  // its sign-up link is on Sign-ups.
  const [way, setWay] = useState<"link" | "csv">(mode === "new" ? "link" : "csv");
  const link = mode === "new" && way === "link";
  const [closesOnPicked, setClosesOn] = useState<string | null>(null);
  // Default: the day before it starts (closing at 6:00 pm, the select's default).
  const closesOn =
    closesOnPicked ??
    (startsOn
      ? new Date(Date.parse(`${startsOn}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
      : "");

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setError(null);
    if (!f) return;
    setFile(f.name);
    const fd = new FormData();
    fd.set("file", f);
    startReading(async () => {
      const res = await previewRegistrations(fd);
      if (res.ok) setPreview(res.data);
      else {
        setPreview(null);
        setError(res.error);
      }
    });
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    // Say what's missing in the app's own words, not the browser's bubble (#8).
    const missing = !String(fd.get("name") ?? "").trim()
      ? "Give the tournament a name."
      : !startsOn || !endsOn
        ? "Pick the start and end dates."
        : null;
    if (missing) {
      setError(missing);
      return;
    }
    setError(null);
    startSaving(async () => {
      const res = await saveTournament(fd);
      if (res.ok) router.push(link ? `/admin/tournaments/${res.tournamentId}/signups` : "/admin");
      else setError(res.error);
    });
  }

  // Only issues for the games this tournament runs: a pair problem in a game that isn't
  // ticked has no set-up to fix it in (requirements §5.5). Ticking a game brings them back.
  // A game already set up has its pairs fixed in set-up, so its pair issues are done (#48).
  const issues = (preview?.issues ?? []).filter(
    (i) => !i.event || (games.includes(i.event) && !initial.setUpEvents?.includes(i.event)),
  );
  const needLook = issues.length;
  const repeats = preview ? preview.responses - preview.people - preview.badRows.length : 0;
  const fileText = preview
    ? mode === "edit"
      ? `Re-uploaded today · ${count(preview.responses, "response")} · ${count(preview.newPeople, "new person", "new people")} since last time. Games already set up keep their fixtures.`
      : `${count(preview.responses, "response")} · ${count(preview.people, "person", "people")}${repeats > 0 ? ` after removing ${count(repeats, "repeat submission")}` : ""}`
    : (initial.lastImport?.text ?? "");
  const fileName = file ?? initial.lastImport?.fileName ?? null;
  const shown = [...TICKABLE.filter((k) => games.includes(k)), "CRICKET" as const];
  const partnerQuestions =
    preview?.columnMap.filter((c) => c.field?.startsWith("partner_")).length ?? 0;
  const matched = preview
    ? [
        ...(["name", "email", "phone", "gender", "games"] as const)
          .filter((f) => preview.columnMap.some((c) => c.field === f))
          .map((f) => f),
        ...(partnerQuestions ? [count(partnerQuestions, "partner question")] : []),
      ].join(", ")
    : "";
  const button =
    mode === "edit"
      ? "Save changes"
      : link
        ? "Create and open sign-ups"
        : preview
          ? // Everyone on the form is imported (a cricket-only person is kept for later), so this
            // matches the "41 people" line above, as in the mock.
            `Create tournament · ${count(preview.people, "person", "people")}`
          : "Create tournament";

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-[30px] md:gap-10">
      {initial.id && <input type="hidden" name="tournamentId" value={initial.id} />}

      <section aria-labelledby="s1" className="flex flex-col gap-3 md:gap-3.5">
        <h2 id="s1" className="m-0 text-[16px] font-bold md:text-[18px]">
          1 · Details
        </h2>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-[2fr_1fr_1fr] md:gap-3">
          <label className={cn(label, "col-span-2 md:col-span-1")}>
            Name
            <input type="text" name="name" defaultValue={initial.name} className={input} />
          </label>
          <div className={label}>
            Starts
            <DatePicker
              name="startsOn"
              value={startsOn}
              onChange={(v) => {
                setStartsOn(v);
                if (endsOn < v) setEndsOn(v);
              }}
              ariaLabel="Starts"
            />
          </div>
          <div className={label}>
            Ends
            <DatePicker
              name="endsOn"
              value={endsOn}
              onChange={setEndsOn}
              min={startsOn}
              ariaLabel="Ends"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-[2fr_1fr_1fr] md:gap-3">
          <label className={label}>
            Matches from
            <select
              name="dayStart"
              value={dayStart}
              onChange={(e) => {
                const v = Number(e.target.value);
                setDayStart(v);
                if (dayEnd < v + 30) setDayEnd(Math.min(v + 4 * 60, DAY_END_TIMES.at(-1)!));
              }}
              className={cn(input, "bg-white")}
            >
              {FIRST_MATCH_TIMES.map((m) => (
                <option key={m} value={m}>
                  {timeLabel(m)}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Matches end by
            <select
              name="dayEnd"
              value={dayEnd}
              onChange={(e) => setDayEnd(Number(e.target.value))}
              className={cn(input, "bg-white")}
            >
              {DAY_END_TIMES.filter((m) => m >= dayStart + 30).map((m) => (
                <option key={m} value={m}>
                  {timeLabel(m)}
                </option>
              ))}
            </select>
          </label>
          <p className="col-span-2 m-0 text-[13px] text-muted md:order-first md:col-span-1 md:self-end md:pb-3.5 md:text-[13.5px]">
            Every game plays inside these hours. A game can still start later.
          </p>
        </div>
        <div
          role="group"
          aria-labelledby="days-off"
          aria-describedby="days-off-hint"
          className="flex flex-col gap-2"
        >
          <div>
            <span id="days-off" className="text-[13px] font-semibold md:text-[13.5px]">
              Days off
            </span>
            <span id="days-off-hint" className="block text-[13px] text-muted md:text-[13.5px]">
              {dates.length
                ? "Tap a day to keep it free. No game puts a match on it."
                : "Pick the dates first."}
            </span>
          </div>
          {dates.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {dates.map((d) => {
                const on = offInRange.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setDaysOff(on ? daysOff.filter((x) => x !== d) : [...daysOff, d])
                    }
                    className={cn(
                      "h-11 touch-manipulation rounded-full px-4 text-[14px] text-ink tabular",
                      on
                        ? "border-2 border-brand bg-select-bg font-bold"
                        : "border border-border-strong bg-white font-semibold",
                    )}
                  >
                    {shortDayLabel(d)}
                    {on && <span className="font-semibold text-muted-2"> · off</span>}
                  </button>
                );
              })}
            </div>
          )}
          {offInRange.map((d) => (
            <input key={d} type="hidden" name="daysOff" value={d} />
          ))}
        </div>
      </section>

      <section aria-labelledby="s2" className="flex flex-col gap-2 md:gap-3.5">
        <div className="mb-1 md:mb-0">
          <h2 id="s2" className="m-0 text-[16px] font-bold md:text-[18px]">
            2 · Sports
          </h2>
          <p className="mt-1.5 mb-0 hidden text-[14px] text-muted md:block">
            Tick the sports on your form. You pick singles, doubles or both when you set each one
            up.
          </p>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          {PLAYABLE_SPORTS.map((sp) => {
            const on = sports.includes(sp);
            const fixed = locked[sp];
            return (
              <label
                key={sp}
                className={cn(
                  "flex h-12 items-center gap-3 rounded-xl border px-3.5 text-[15px] font-semibold md:h-[52px] md:px-4",
                  fixed
                    ? "border-border bg-surface text-muted"
                    : on
                      ? "border-select-border bg-select-bg text-ink"
                      : "border-border text-ink",
                )}
              >
                <input
                  type="checkbox"
                  name="sports"
                  value={sp}
                  checked={on}
                  disabled={!!fixed}
                  aria-describedby={fixed ? `kind-${sp}` : undefined}
                  onChange={() => setSports((g) => (on ? g.filter((x) => x !== sp) : [...g, sp]))}
                  className="size-5 accent-brand"
                />
                {fixed && <input type="hidden" name="sports" value={sp} />}
                {SPORT_NAME[sp]}
                <span
                  id={`kind-${sp}`}
                  className="ml-auto text-[12.5px] font-medium text-muted md:text-[13px]"
                >
                  {fixed ?? KINDS[sp]}
                </span>
              </label>
            );
          })}
          {/* Every tournament has cricket, coming soon (it's made with the tournament and counts
              who's interested), so it shows ticked and can't be unticked, like a running sport. */}
          <label className="flex h-12 items-center gap-3 rounded-xl border border-border bg-surface px-3.5 text-[15px] font-semibold text-muted md:h-[52px] md:px-4">
            <input
              type="checkbox"
              checked
              disabled
              readOnly
              aria-label="Cricket"
              aria-describedby="kind-CRICKET"
              className="size-5 accent-brand"
            />
            Cricket
            <span
              id="kind-CRICKET"
              className="ml-auto text-[12.5px] font-medium text-muted md:text-[13px]"
            >
              <span className="md:hidden">Soon</span>
              <span className="hidden md:inline">Coming soon</span>
            </span>
          </label>
        </div>
      </section>

      <section aria-labelledby="s3" className="flex flex-col gap-3.5 md:gap-4">
        <div>
          <h2 id="s3" className="m-0 text-[16px] font-bold md:text-[18px]">
            3 · Registrations
          </h2>
          <p className="mt-1.5 mb-0 text-[13px] text-muted md:text-[14px]">
            {mode === "new" ? (
              "How will people sign up? You can add a CSV later on Edit tournament."
            ) : (
              <>
                <span className="md:hidden">Your form &gt; Responses &gt; Download (.csv)</span>
                <span className="hidden md:inline">
                  In your form tool: Responses &gt; Download responses (.csv). One row per person.
                </span>
              </>
            )}
          </p>
        </div>

        {mode === "new" && (
          <div role="radiogroup" aria-labelledby="s3" className="grid gap-2.5 md:grid-cols-2">
            {(
              [
                [
                  "link",
                  "Sign-up link",
                  "People sign up here with their own account. Doubles partners pick each other.",
                ],
                [
                  "csv",
                  "Upload a CSV",
                  "From an online form or a spreadsheet. One row per person.",
                ],
              ] as const
            ).map(([value, title, desc]) => (
              <label
                key={value}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-[14px] px-4 py-3.5 md:px-[18px] md:py-4",
                  way === value
                    ? "border-2 border-brand bg-select-bg"
                    : "border border-border bg-white",
                )}
              >
                <input
                  type="radio"
                  name="way"
                  value={value}
                  checked={way === value}
                  onChange={() => setWay(value)}
                  className="mt-px size-5 flex-none accent-brand"
                />
                <span>
                  <span className="block text-[15px] font-bold md:text-[15.5px]">{title}</span>
                  <span className="mt-1 block text-[13px] leading-normal text-muted-2 md:text-[13.5px]">
                    {desc}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}

        {link && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-[1fr_1fr_2fr] md:items-end">
              <label className="flex flex-col gap-2 text-[13.5px] font-semibold">
                Sign-ups close
                <input
                  type="date"
                  name="closesOn"
                  value={closesOn}
                  max={startsOn || undefined}
                  onChange={(e) => setClosesOn(e.target.value)}
                  className="h-12 min-w-0 rounded-[10px] border border-border-strong bg-white px-3 text-[15px] font-medium text-ink"
                />
              </label>
              <label className="flex flex-col gap-2 text-[13.5px] font-semibold">
                At
                <select
                  name="closesAt"
                  defaultValue={18 * 60}
                  className="h-12 min-w-0 rounded-[10px] border border-border-strong bg-white px-2.5 text-[15px] font-medium text-ink"
                >
                  {Array.from({ length: 48 }, (_, i) => i * 30).map((m) => (
                    <option key={m} value={m}>
                      {timeLabel(m)}
                    </option>
                  ))}
                </select>
              </label>
              <p className="col-span-2 m-0 text-[13px] leading-normal text-muted md:col-span-1 md:mb-1 md:text-[13.5px]">
                After this, only admins can change who plays. You can close early or reopen.
              </p>
            </div>
            <div className="rounded-[14px] bg-surface px-4 py-3.5 md:px-5 md:py-[18px]">
              <div className="mb-2 text-[14px] font-bold">What the sign-up asks</div>
              {[
                ["Name and email", "from their account"],
                [
                  "Games",
                  games.length === 1 ? "the 1 ticked above" : `the ${games.length} ticked above`,
                ],
                ["Partner for doubles", "another player, who confirms"],
              ].map(([q, from], i) => (
                <div
                  key={q}
                  className={cn(
                    "flex min-h-11 items-center gap-3 text-[14px] md:text-[14.5px]",
                    i > 0 && "border-t border-border",
                  )}
                >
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
                    className="flex-none text-muted"
                  >
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                  <span>
                    <span className="font-semibold">{q}</span>
                    <span className="text-muted"> · {from}</span>
                  </span>
                </div>
              ))}
              {(
                [
                  ["askPhone", "Phone number", "only admins see it", true],
                  ["askGender", "Gender", "no game uses it yet", false],
                ] as const
              ).map(([name, q, note, on]) => (
                <label
                  key={name}
                  className="flex min-h-11 cursor-pointer items-center gap-3 border-t border-border text-[14px] md:text-[14.5px]"
                >
                  <input
                    type="checkbox"
                    name={name}
                    defaultChecked={on}
                    className="size-[18px] flex-none accent-brand"
                  />
                  <span>
                    <span className="font-semibold">{q}</span>
                    <span className="text-muted"> · {note}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="flex items-center gap-3.5 rounded-[14px] border border-dashed border-select-border px-4 py-3.5 md:px-[18px] md:py-4">
              <span className="flex size-10 flex-none items-center justify-center rounded-[10px] bg-brand-tint text-brand">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px] font-semibold md:text-[15px]">
                  {siteHost}/join/…
                </span>
                <span className="mt-0.5 block text-[12.5px] text-muted md:text-[13px]">
                  You get the link to share as soon as the tournament is created.
                </span>
              </span>
            </div>
          </div>
        )}

        {!link && (
          <>
            <div className="flex items-center gap-3 rounded-[14px] border border-border p-3.5 md:gap-3.5 md:px-[18px] md:py-4">
              <FileIcon />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px] font-semibold md:text-[15px]">
                  {fileName ?? "No file yet"}
                </span>
                {(reading || fileText) && (
                  <span className="mt-0.5 block text-[12.5px] text-muted md:text-[13px]">
                    {reading ? "Reading…" : fileText}
                  </span>
                )}
              </span>
              <input
                id="file"
                type="file"
                name="file"
                accept=".csv,text/csv"
                onChange={onFile}
                className="sr-only"
              />
              <label
                htmlFor="file"
                className="inline-flex h-11 cursor-pointer items-center px-2.5 text-[14px] font-semibold text-brand md:hidden"
              >
                {fileName ? "Change" : "Choose"}
              </label>
              <label
                htmlFor="file"
                className="hidden h-11 cursor-pointer items-center rounded-[10px] border border-border-strong bg-white px-3.5 text-[14px] font-semibold text-ink md:inline-flex"
              >
                {fileName ? "Choose another file" : "Choose file"}
              </label>
            </div>

            {preview && (
              <>
                <div className="rounded-[14px] bg-surface px-4 py-3.5 text-[13.5px] leading-[1.6] text-muted-2 md:hidden">
                  <b className="text-ink">Matched:</b> {matched}.
                  {preview.columnMap.some((c) => c.field === "cricketOwner") &&
                    " The cricket question is saved for later."}
                </div>
                <div className="hidden rounded-[14px] bg-surface px-5 py-[18px] md:block">
                  <div className="mb-2.5 text-[14px] font-bold">Form questions we matched</div>
                  <div className="grid grid-cols-[1fr_auto_1fr] gap-x-3.5 gap-y-2 text-[14px]">
                    {preview.columnMap.map((c, i) => (
                      <Matched key={i} question={c.question} field={c.field} />
                    ))}
                  </div>
                </div>

                <Summary preview={preview} shown={shown} setUp={initial.setUpEvents ?? []} />

                {preview.badRows.length > 0 && (
                  <div className="rounded-[14px] border border-border bg-surface px-3.5 py-1 md:px-5 md:py-1.5">
                    <div className="pt-2.5 pb-1 text-[14px] font-bold md:pt-3 md:pb-1.5">
                      {preview.badRows.length === 1
                        ? "1 row can't be imported"
                        : `${preview.badRows.length} rows can't be imported`}
                    </div>
                    {preview.badRows.map((b, n) => (
                      <div
                        key={n}
                        className="border-t border-divider py-2.5 text-[13.5px] md:py-3 md:text-[14.5px]"
                      >
                        <b className="font-semibold">{b.name || b.email || "A row"}</b>
                        <span className="text-muted-2">
                          {" "}
                          · {b.reason}. Fix it in the form&apos;s responses and upload again.
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {needLook > 0 && (
                  <div className="rounded-[14px] border border-warn-border bg-warn-soft px-3.5 py-1 md:px-5 md:py-1.5">
                    <div className="pt-2.5 pb-1 text-[14px] font-bold text-warn md:pt-3 md:pb-1.5">
                      {needLook === 1 ? "1 row needs a look" : `${needLook} rows need a look`}
                    </div>
                    {issues.map((i, n) => {
                      const cta = CTA[i.kind];
                      // Edit email → that person in People; pairs → the game's set-up (req §5.6).
                      const personId = preview.personIds[i.email];
                      const setupId = i.event ? initial.setupIds?.[i.event] : undefined;
                      const href =
                        i.kind === "OUTSIDE_DOMAIN"
                          ? personId && `/admin/people?edit=${personId}`
                          : setupId && `/admin/games/${setupId}/setup`;
                      const later = i.kind === "OUTSIDE_DOMAIN" ? "in People" : "in set-up";
                      const ev = i.event && SHORT[i.event] ? `${SHORT[i.event]}: ` : "";
                      return (
                        <div
                          key={n}
                          className="flex items-center gap-2.5 border-t border-warn-divider py-2.5 md:gap-3.5 md:py-3"
                        >
                          <span className="flex-1 text-[13.5px] leading-[1.45] md:text-[14.5px] md:leading-[normal]">
                            <b className="font-semibold">{i.name}</b>
                            <span className="block text-muted-2 md:inline">
                              <span className="hidden md:inline"> · </span>
                              {i.kind === "OUTSIDE_DOMAIN" ? (
                                <>
                                  <span className="md:hidden">Outside {domain}, can’t sign in</span>
                                  <span className="hidden md:inline">{i.detail}</span>
                                </>
                              ) : (
                                `${ev}${i.detail}`
                              )}
                            </span>
                          </span>
                          {cta && href ? (
                            <Link
                              href={href}
                              className="inline-flex h-11 items-center px-1.5 text-[13.5px] font-semibold whitespace-nowrap text-brand no-underline md:px-3 md:text-[14px]"
                            >
                              <span className="md:hidden">{cta[1]}</span>
                              <span className="hidden md:inline">{cta[0]}</span>
                            </Link>
                          ) : cta ? (
                            <span className="px-1.5 text-[13px] whitespace-nowrap text-muted md:px-3">
                              {cta[0]} {later}
                            </span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>

      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:border-t md:border-border md:pt-5">
        <span
          role={error ? "alert" : undefined}
          className={cn(
            "flex-1 text-[14px]",
            error ? "text-live-dark" : "hidden text-muted md:block",
          )}
        >
          {error ??
            (link
              ? "Sign-ups open as soon as you create it. You’ll see people on Sign-ups as they join."
              : preview
                ? `Everyone comes in as a Player.${needLook ? ` You can fix the ${needLook} rows now or later in People.` : ""}`
                : "")}
        </span>
        <Link
          href="/admin"
          className="hidden h-[52px] items-center rounded-xl border border-border-strong px-5 text-[15px] font-semibold text-ink no-underline hover:text-ink md:inline-flex"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={saving || reading}
          className="flex h-14 items-center justify-center rounded-[14px] bg-brand px-6 text-[16px] font-bold text-white hover:bg-brand-dark disabled:opacity-50 md:inline-flex md:h-[52px] md:rounded-xl md:text-[15px]"
        >
          {button}
        </button>
      </div>
    </form>
  );
}

function Matched({ question, field }: { question: string; field: string | null }) {
  const text = field ? FIELD[field] : "Not used";
  const later = !field || field === "cricketOwner";
  return (
    <>
      <span className="text-muted-2">{question}</span>
      <span aria-hidden="true" className="text-placeholder">
        &gt;
      </span>
      <span className={cn("font-semibold", later ? "text-muted" : "text-ink")}>{text}</span>
    </>
  );
}

function Summary({
  preview,
  shown,
  setUp = [],
}: {
  preview: ImportPreview;
  shown: EventKey[];
  /** Games already set up: their pairs are fixed there, and they keep their fixtures. */
  setUp?: EventKey[];
}) {
  const rows = shown.map((e) => {
    const s = preview.summary.find((x) => x.event === e);
    const signedUp = s?.signedUp ?? 0;
    if (e === "CRICKET") {
      return {
        e,
        name: "Cricket",
        n: `${signedUp} interested`,
        ready: `Saved for later · ${preview.cricketOwners} want to own a team`,
        readyShort: "Saved for later",
        tone: "text-muted",
      };
    }
    if (setUp.includes(e)) {
      return {
        e,
        name: eventName(e),
        n: count(signedUp, "player"),
        ready: "Set up",
        readyShort: "Set up",
        tone: "text-done",
      };
    }
    const look = s?.needLook ?? 0;
    const kinds = preview.issues.filter((i) => i.event === e).map((i) => i.kind);
    const lookText = !look
      ? ""
      : kinds.every((k) => k === "NO_PARTNER")
        ? ` · ${look} ${look === 1 ? "needs" : "need"} a partner`
        : ` · ${look} ${look === 1 ? "needs" : "need"} a look`;
    const ready = DOUBLES.has(e)
      ? `${count(s?.pairs ?? 0, "pair")}${lookText}`
      : `${signedUp} ready${lookText}`;
    return {
      e,
      name: eventName(e),
      n: count(signedUp, "player"),
      ready,
      readyShort: ready,
      tone: look ? "text-warn" : "text-done",
    };
  });
  return (
    <>
      <div className="md:hidden">
        {rows.map((r) => (
          <div key={r.e} className="flex justify-between gap-3 border-t border-divider py-3">
            <span>
              <span className="block text-[15px] font-semibold">{r.name}</span>
              <span className="mt-0.5 block text-[12.5px] text-muted">{r.n}</span>
            </span>
            <span className={cn("max-w-40 text-right text-[13px] font-semibold", r.tone)}>
              {r.readyShort}
            </span>
          </div>
        ))}
      </div>
      <table className="hidden w-full border-collapse text-[15px] tabular-nums md:table">
        <thead>
          <tr className="text-left text-[13px] text-muted">
            <th scope="col" className="pb-2.5 font-semibold">
              Game
            </th>
            <th scope="col" className="pb-2.5 font-semibold">
              Signed up
            </th>
            <th scope="col" className="pb-2.5 font-semibold">
              Ready
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.e} className="border-t border-divider">
              <td className="py-[13px] font-semibold">{r.name}</td>
              <td className="py-[13px] text-muted-2">{r.n}</td>
              <td className={cn("py-[13px] font-semibold", r.tone)}>{r.ready}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
