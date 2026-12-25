"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { checkClash, previewMatchEdit, saveMatchEdit, type EditPreview } from "@/lib/admin-actions";
import { cn } from "@/lib/cn";
import { NAME_FIT } from "@/components/ui/fit";
import { WhenPicker } from "@/components/ui/when-picker";
import { listLabels } from "./names";
import { CricketResult, draftOf, inningsOf, type CricketDraft } from "./cricket-result";
import type { InningsSummary } from "@/lib/scoring/cricket";

type Game = { a: string; b: string };

const FIELD = "flex flex-col gap-1.5 text-[13px] font-semibold";
const CONTROL =
  "h-12 min-w-0 rounded-[10px] border border-border-strong bg-white text-[14.5px] font-medium text-ink md:text-[15px]";

export function EditMatchForm(props: {
  matchId: string;
  closeHref: string;
  names: { a: string; b: string } | null;
  bestOf: number;
  /** Carrom scored by picking the winner: each round is 1–0. */
  pickWinner?: boolean;
  games: { a: number; b: number }[];
  /** Cricket: the saved innings totals; the result is runs, wickets and overs, not rounds. */
  cricket?: { innings: InningsSummary[] } | null;
  when: string;
  /** The match's time as an ISO instant, for the calendar. */
  at: string | null;
  venue: string;
  venues: string[];
  scorerId: string;
  scorers: { id: string; name: string; playing: boolean }[];
  canWalkover: boolean;
  adminName: string;
  /** Hand edits for a match not started (§13): "Change who plays", "Delete match". */
  swapHref?: string | null;
  deleteHref?: string | null;
}) {
  const start = useMemo(
    () =>
      Array.from({ length: props.bestOf }, (_, i) => ({
        a: props.games[i] ? String(props.games[i].a) : "",
        b: props.games[i] ? String(props.games[i].b) : "",
      })),
    [props.bestOf, props.games],
  );
  const [games, setGames] = useState<Game[]>(start);
  const cricketStart = useMemo(
    () => (props.cricket ? draftOf(props.cricket.innings) : null),
    [props.cricket],
  );
  const [cricket, setCricket] = useState<CricketDraft | null>(cricketStart);
  const [when, setWhen] = useState(props.when);
  const [venue, setVenue] = useState(props.venue);
  // A scorer who now plays in the match can't keep it: start from "—" so a new one is picked.
  const scorerPlays = props.scorers.some((s) => s.id === props.scorerId && s.playing);
  const [scorerId, setScorerId] = useState(scorerPlays ? "" : props.scorerId);
  const [withdrew, setWithdrew] = useState<"A" | "B" | null>(null);
  const [preview, setPreview] = useState<EditPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const cricketTouched =
    !!cricket && !!cricketStart && JSON.stringify(cricket) !== JSON.stringify(cricketStart);
  const touched = cricket
    ? cricketTouched
    : games.some((g, i) => g.a !== start[i]!.a || g.b !== start[i]!.b);
  const read = useMemo(() => (cricket ? inningsOf(cricket) : null), [cricket]);
  const innings = read && "innings" in read ? read.innings : null;
  const filled = useMemo(
    () =>
      games
        .filter((g) => g.a !== "" && g.b !== "")
        .map((g) => ({ a: Number(g.a), b: Number(g.b) })),
    [games],
  );

  useEffect(() => {
    if (!touched || withdrew) return;
    let live = true;
    const t = setTimeout(() => {
      if (cricket && !innings) return setPreview(null);
      previewMatchEdit(props.matchId, cricket ? [] : filled, innings)
        .then((p) => live && setPreview(p))
        .catch(() => live && setPreview(null));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [filled, innings, cricket, touched, withdrew, props.matchId]);

  // Warn (don't block) when the new time or place is already taken (#34).
  const [clash, setClash] = useState<string | null>(null);
  const moved = when !== props.when || venue !== props.venue;
  useEffect(() => {
    if (!moved) return;
    let live = true;
    const t = setTimeout(() => {
      checkClash(props.matchId, when, venue)
        .then((c) => live && setClash(c))
        .catch(() => live && setClash(null));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [moved, when, venue, props.matchId]);

  const shown = touched && !withdrew ? preview : null;
  const resets = shown?.resets ?? [];
  const saveLabel = resets.length
    ? `Save and reset ${listLabels(resets.map((r) => r.label))}`
    : "Save";

  function setGame(i: number, side: "a" | "b", value: string) {
    setGames(games.map((g, j) => (j === i ? { ...g, [side]: value } : g)));
    setWithdrew(null);
  }

  function save() {
    setError(null);
    startTransition(async () => {
      if (cricket && touched && !withdrew && read && "problem" in read) {
        setError(read.problem);
        return;
      }
      const result = await saveMatchEdit({
        matchId: props.matchId,
        when,
        venue,
        scorerId,
        games: touched && !withdrew && !cricket ? filled : null,
        innings: touched && !withdrew && cricket ? innings : null,
        withdrew,
      });
      if (result?.error) setError(result.error);
    });
  }

  const played = resets.filter((r) => r.wasPlayed).map((r) => r.label);
  const note =
    resets.length === 0
      ? null
      : played.length === 0
        ? resets.length === 1
          ? "It hasn't been played, so nothing else is lost."
          : "They haven't been played, so nothing else is lost."
        : `${listLabels(played)} ${played.length === 1 ? "has" : "have"} been played: ${
            played.length === 1 ? "its result" : "their results"
          } will be lost.`;

  return (
    <>
      {/* "When" gets the room: a day and a time side by side ("Wed 9 Dec" + "6:00 pm"). */}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-[1fr_120px] md:gap-3">
        <div className={cn(FIELD, "col-span-2 md:col-span-1")}>
          <span id="em-when">When</span>
          <WhenPicker at={props.at} onChange={setWhen} labelledBy="em-when" />
        </div>
        <label className={cn(FIELD, "col-span-2 md:col-span-1")}>
          Where
          <select
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            className={cn(CONTROL, "px-2 md:px-2.5")}
          >
            {props.venues.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className={cn(FIELD, "col-span-2")}>
          Scorer
          <select
            id="scorer"
            value={scorerId}
            onChange={(e) => setScorerId(e.target.value)}
            className={cn(CONTROL, "px-2 md:px-2.5")}
          >
            {(!props.scorerId || scorerPlays) && <option value="">—</option>}
            {props.scorers.map((s) => (
              <option key={s.id} value={s.id} disabled={s.playing}>
                {s.playing ? `${s.name} · playing` : s.name}
              </option>
            ))}
          </select>
          <span className="text-[13px] font-normal text-muted">
            Not on the list?{" "}
            <Link href="/admin/people?add=1" className="font-semibold no-underline">
              Add a scorer
            </Link>
          </span>
        </label>
      </div>
      {moved && clash && (
        <p
          role="status"
          className="m-0 -mt-1 rounded-xl bg-warn-bg px-3.5 py-2.5 text-[13.5px] text-warn"
        >
          {clash}
        </p>
      )}

      {props.names && (
        <section aria-labelledby="res" className="flex flex-col gap-2.5">
          <h3 id="res" className="m-0 text-base font-bold">
            Result
          </h3>
          {cricket && cricketStart && (
            <CricketResult
              names={props.names}
              draft={cricket}
              start={cricketStart}
              onChange={(d) => {
                setCricket(d);
                setWithdrew(null);
              }}
            />
          )}
          {touched &&
            !withdrew &&
            cricket &&
            (read && "problem" in read ? read.problem : shown?.problem) && (
              <p role="status" className="m-0 text-[13.5px] text-muted">
                {read && "problem" in read ? read.problem : shown?.problem}
              </p>
            )}
          {!cricket && props.pickWinner && (
            <p id="pick-hint" className="m-0 -mt-1 text-[13px] text-muted">
              The scorer picks each round&apos;s winner, so a round is 1–0.
            </p>
          )}
          {!cricket && (
            <div className="tabular grid grid-cols-[64px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2 md:grid-cols-[70px_minmax(0,1fr)_minmax(0,1fr)] md:gap-x-3">
              <span />
              <span className="text-[13px] leading-tight font-semibold [overflow-wrap:anywhere] text-muted">
                {props.names.a}
              </span>
              <span className="text-[13px] leading-tight font-semibold [overflow-wrap:anywhere] text-muted">
                {props.names.b}
              </span>
              {games.map((g, i) => (
                <div key={i} className="contents">
                  <span className="text-[13.5px] text-muted md:text-sm">Round {i + 1}</span>
                  {(["a", "b"] as const).map((side) => (
                    <input
                      key={side}
                      type="number"
                      min={0}
                      max={props.pickWinner ? 1 : undefined}
                      aria-describedby={props.pickWinner ? "pick-hint" : undefined}
                      inputMode="numeric"
                      value={g[side]}
                      aria-label={`Round ${i + 1} ${side === "a" ? props.names!.a : props.names!.b}`}
                      onChange={(e) => setGame(i, side, e.target.value)}
                      className={cn(
                        "h-11 min-w-0 rounded-[10px] bg-white px-2.5 text-base font-semibold text-ink md:px-3",
                        g.a !== start[i]!.a || g.b !== start[i]!.b
                          ? "border-2 border-brand"
                          : "border border-border-strong",
                      )}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
          {shown && (shown.changesWinner || resets.length > 0) && (
            <div
              role="alert"
              className="rounded-xl border border-warn-border bg-warn-bg p-3.5 text-[13.5px] leading-[1.55] text-ink-2 md:px-4 md:text-sm"
            >
              {shown.changesWinner && shown.winner && (
                <>
                  <b className="text-warn">This changes the winner to {shown.winner}.</b>
                  <br className="hidden md:block" />
                  <span className="md:hidden"> </span>
                </>
              )}
              {resets.map((r) => (
                <span key={r.label}>
                  {r.label} resets to <b>{r.players}</b>.{" "}
                </span>
              ))}
              {note}
            </div>
          )}
        </section>
      )}

      {props.canWalkover && props.names && (
        <section
          aria-labelledby="wo"
          className="flex flex-col gap-2.5 border-t border-divider pt-4 md:pt-[18px]"
        >
          <h3 id="wo" className="m-0 text-base font-bold">
            Or record a walkover
          </h3>
          <div className="flex flex-col gap-2.5 text-sm text-muted-2 md:flex-row md:items-center md:gap-2">
            <span className="text-[13.5px] md:text-sm">Who withdrew?</span>
            <div className="grid grid-cols-2 gap-2 md:flex">
              {(["A", "B"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={withdrew === s}
                  onClick={() => setWithdrew(withdrew === s ? null : s)}
                  className={cn(
                    "h-12 rounded-xl bg-white text-[15px] font-semibold text-ink md:h-11 md:rounded-[10px] md:px-4 md:text-sm",
                    NAME_FIT,
                    withdrew === s
                      ? "border-2 border-brand bg-select-bg"
                      : "border border-border-strong",
                  )}
                >
                  {s === "A" ? props.names!.a : props.names!.b}
                </button>
              ))}
            </div>
          </div>
          {withdrew && props.names && (
            <p role="status" className="m-0 rounded-xl bg-surface px-4 py-3 text-sm text-ink-2">
              <b className="text-ink">What changes:</b> a walkover to{" "}
              <b className="text-ink">{withdrew === "A" ? props.names.b : props.names.a}</b>, with{" "}
              {cricket ? "no balls bowled" : "no rounds played"}. A walkover counts as a win (2
              pts).
            </p>
          )}
        </section>
      )}

      {(props.swapHref || props.deleteHref) && (
        <div className="-my-2 flex flex-wrap gap-x-6">
          {props.swapHref && (
            <Link
              href={props.swapHref}
              className="inline-flex h-11 items-center text-sm font-semibold no-underline"
            >
              Change who plays
            </Link>
          )}
          {props.deleteHref && (
            <Link
              href={props.deleteHref}
              className="inline-flex h-11 items-center text-sm font-semibold no-underline"
            >
              Delete match
            </Link>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="m-0 text-sm font-semibold text-live-dark">
          {error}
        </p>
      )}
      <span className="hidden flex-1 md:block" />
      <div className="flex flex-col gap-2 md:gap-2.5">
        <div className="flex flex-col-reverse gap-2 md:flex-row md:gap-2.5">
          <Link
            href={props.closeHref}
            className="flex h-12 items-center justify-center text-[15px] font-semibold text-muted-2 no-underline hover:text-muted-2 md:h-[52px] md:flex-1 md:rounded-xl md:border md:border-border-strong md:text-ink"
          >
            Cancel
          </Link>
          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="flex h-14 items-center justify-center rounded-[14px] bg-brand text-base font-bold text-white disabled:opacity-50 md:h-[52px] md:flex-[2] md:rounded-xl md:text-[15px]"
          >
            {saveLabel}
          </button>
        </div>
        {props.names && (
          <span className="text-center text-[12.5px] text-muted md:text-left md:text-[13px]">
            The match page will show &quot;Result edited by {props.adminName}&quot;.
          </span>
        )}
      </div>
    </>
  );
}
