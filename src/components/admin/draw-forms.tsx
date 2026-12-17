"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { WhenPicker } from "@/components/ui/when-picker";
import {
  addGameMatch,
  deleteGameMatch,
  previewSwap,
  redoGameDraw,
  saveSwap,
  type ActionResult,
  type SwapPreview,
} from "@/lib/admin-actions";
import { cn } from "@/lib/cn";
import { NAME_FIT } from "@/components/ui/fit";

// Hand edits after the fixtures (requirements §13, 8 Dec). No mocks of their own: they use the
// Edit match sheet's fields, its "What changes" note and its footer (Admin-EditMatch).

const FIELD = "flex flex-col gap-1.5 text-[13px] font-semibold";
const CONTROL =
  "h-12 min-w-0 rounded-[10px] border border-border-strong bg-white px-2 text-[14.5px] font-medium text-ink md:px-2.5 md:text-[15px]";
const NOTE = "m-0 rounded-xl bg-surface px-4 py-3 text-sm text-ink-2";
const cap = (w: string) => w[0]!.toUpperCase() + w.slice(1);

export type Option = { id: string; name: string; note?: string };

function Footer({
  closeHref,
  label,
  pending,
  disabled,
  onClick,
  error,
}: {
  closeHref: string;
  label: string;
  pending: boolean;
  disabled?: boolean;
  onClick: () => void;
  error: string | null;
}) {
  return (
    <>
      {error && (
        <p role="alert" className="m-0 text-sm font-semibold text-live-dark">
          {error}
        </p>
      )}
      <span className="hidden flex-1 md:block" />
      <div className="flex flex-col-reverse gap-2 md:flex-row md:gap-2.5">
        <Link
          href={closeHref}
          className="flex h-12 items-center justify-center text-[15px] font-semibold text-muted-2 no-underline hover:text-muted-2 md:h-[52px] md:flex-1 md:rounded-xl md:border md:border-border-strong md:text-ink"
        >
          Cancel
        </Link>
        <button
          type="button"
          onClick={onClick}
          disabled={pending || disabled}
          className="flex h-14 items-center justify-center rounded-[14px] bg-brand px-4 text-base font-bold text-white disabled:opacity-50 md:h-[52px] md:flex-[2] md:rounded-xl md:text-[15px]"
        >
          {label}
        </button>
      </div>
    </>
  );
}

function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>) => {
    setError(null);
    start(async () => {
      const res = await fn();
      if (res?.error) setError(res.error);
    });
  };
  return { error, pending, run };
}

/** "Change who plays": swap one side of this match with another player or pair of the game. */
export function SwapForm(props: {
  matchId: string;
  closeHref: string;
  sides: { side: "A" | "B"; name: string }[];
  others: Option[];
  word: "player" | "pair";
}) {
  const [side, setSide] = useState(props.sides[0]!.side);
  const [other, setOther] = useState("");
  // Each preview remembers the pick it was made for, so a stale one is never saved.
  const [preview, setPreview] = useState<{ key: string; p: SwapPreview } | null>(null);
  const { error, pending, run } = useAction();
  const key = `${side}:${other}`;

  useEffect(() => {
    if (!other) return;
    let live = true;
    const k = `${side}:${other}`;
    previewSwap(props.matchId, side, other)
      .then((p) => live && setPreview({ key: k, p }))
      .catch(() => live && setPreview({ key: k, p: { error: "That didn't work. Try again." } }));
    return () => {
      live = false;
    };
  }, [props.matchId, side, other]);
  const shown = other && preview?.key === key ? preview.p : null;
  const ok = shown && "lines" in shown ? shown : null;

  return (
    <>
      {props.sides.length > 1 && (
        <div className="flex flex-col gap-2">
          <span id="sw-who" className="text-[13px] font-semibold">
            Who moves out?
          </span>
          <div role="group" aria-labelledby="sw-who" className="grid grid-cols-2 gap-2">
            {props.sides.map((s) => (
              <button
                key={s.side}
                type="button"
                aria-pressed={side === s.side}
                onClick={() => setSide(s.side)}
                className={cn(
                  "h-12 rounded-xl bg-white text-[15px] font-semibold text-ink md:h-11 md:rounded-[10px] md:text-sm",
                  NAME_FIT,
                  side === s.side
                    ? "border-2 border-brand bg-select-bg"
                    : "border border-border-strong",
                )}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <label className={FIELD}>
        Swap with
        <select value={other} onChange={(e) => setOther(e.target.value)} className={CONTROL}>
          <option value="">Pick a {props.word}</option>
          {props.others.map((o) => (
            <option key={o.id} value={o.id}>
              {o.note ? `${o.name} · ${o.note}` : o.name}
            </option>
          ))}
        </select>
      </label>
      {shown && "error" in shown && (
        <p role="status" className={NOTE}>
          {shown.error}
        </p>
      )}
      {ok && (
        <div role="status" className={NOTE}>
          <b className="text-ink">What changes:</b> {ok.x} and {ok.y} swap places. Only their
          matches that haven&apos;t started change.
          <ul className="mt-2 mb-0 flex list-none flex-col gap-1 p-0">
            {ok.lines.map((l, i) => (
              <li key={i}>
                {l.label && <span className="text-muted">{l.label} · </span>}
                {l.before} &gt; <b className="text-ink">{l.after}</b>
                {l.note && <span className="block text-warn">{l.note}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Footer
        closeHref={props.closeHref}
        label={ok ? `Swap ${ok.x} and ${ok.y}` : "Swap"}
        pending={pending}
        disabled={!ok}
        error={error}
        onClick={() => run(() => saveSwap(props.matchId, side, other))}
      />
    </>
  );
}

/** "Add match": a play-off that counts in the table, or a friendly that doesn't. */
export function AddMatchForm(props: {
  gameId: string;
  closeHref: string;
  entries: Option[];
  /** Groups per entry, so a match that counts stays inside one group. */
  groupOf: Record<string, string | null>;
  hasTable: boolean;
  venues: string[];
  scorers: { id: string; name: string; personIds: string[] }[];
  playersOf: Record<string, string[]>;
  word: "player" | "pair";
  /** Prefilled from the "level on every tie-break" card: a play-off between them. */
  initialA?: string;
  initialB?: string;
}) {
  const [a, setA] = useState(props.initialA ?? "");
  const [b, setB] = useState(props.initialB ?? "");
  const [counts, setCounts] = useState(props.hasTable);
  const [when, setWhen] = useState("");
  const [venue, setVenue] = useState(props.venues[0] ?? "");
  const [scorerId, setScorerId] = useState("");
  const { error, pending, run } = useAction();
  const playing = new Set([...(props.playersOf[a] ?? []), ...(props.playersOf[b] ?? [])]);
  const chosen = props.scorers.find((s) => s.id === scorerId);
  // A scorer who now plays can't keep the match: back to "—".
  const scorer = chosen && chosen.personIds.some((p) => playing.has(p)) ? "" : scorerId;
  const sameGroup = !!a && !!b && props.groupOf[a] === props.groupOf[b];
  const name = (id: string) => props.entries.find((e) => e.id === id)?.name ?? "";
  const ready = !!a && !!b && a !== b && !!when && (!counts || sameGroup);

  const sideSelect = (value: string, set: (v: string) => void, label: string, not: string) => (
    <label className={FIELD}>
      {label}
      <select value={value} onChange={(e) => set(e.target.value)} className={CONTROL}>
        <option value="">Pick a {props.word}</option>
        {props.entries
          .filter((e) => e.id !== not)
          .map((e) => (
            <option key={e.id} value={e.id}>
              {e.note ? `${e.name} · ${e.note}` : e.name}
            </option>
          ))}
      </select>
    </label>
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 md:gap-3">
        {sideSelect(a, setA, `${cap(props.word)} 1`, b)}
        {sideSelect(b, setB, `${cap(props.word)} 2`, a)}
      </div>
      {props.hasTable && (
        <label className="flex min-h-12 items-center gap-3 rounded-xl border border-border px-3.5 py-2.5 text-[15px] font-semibold">
          <input
            type="checkbox"
            checked={counts}
            onChange={(e) => setCounts(e.target.checked)}
            className="size-5 flex-none accent-brand"
          />
          <span>
            Play-off
            <span className="mt-0.5 block text-[13px] font-normal text-muted">
              Settles the order between the two in the table. Off for a friendly.
            </span>
          </span>
        </label>
      )}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-[1fr_120px] md:gap-3">
        <div className={cn(FIELD, "col-span-2 md:col-span-1")}>
          <span id="am-when">When</span>
          <WhenPicker at={null} onChange={setWhen} labelledBy="am-when" />
        </div>
        <label className={cn(FIELD, "col-span-2 md:col-span-1")}>
          Where
          <select value={venue} onChange={(e) => setVenue(e.target.value)} className={CONTROL}>
            {props.venues.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <label className={FIELD}>
        Scorer
        <select value={scorer} onChange={(e) => setScorerId(e.target.value)} className={CONTROL}>
          <option value="">—</option>
          {props.scorers.map((s) => {
            const plays = s.personIds.some((p) => playing.has(p));
            return (
              <option key={s.id} value={s.id} disabled={plays}>
                {plays ? `${s.name} · playing` : s.name}
              </option>
            );
          })}
        </select>
        <span className="text-[13px] font-normal text-muted">
          Not on the list?{" "}
          <Link href="/admin/people?add=1" className="font-semibold no-underline">
            Add a scorer
          </Link>
        </span>
      </label>
      {a && b && (
        <p role="status" className={NOTE}>
          <b className="text-ink">What changes:</b>{" "}
          {counts && !sameGroup
            ? "A play-off must be between two of the same group."
            : `${name(a)} vs ${name(b)} is added as ${
                counts
                  ? "a play-off. It settles their order in the table and adds no points"
                  : props.hasTable
                    ? "a friendly. It's listed with the matches but never counts in the table"
                    : "a friendly. It's listed with the matches and doesn't change the draw"
              }.`}
        </p>
      )}
      <Footer
        closeHref={props.closeHref}
        label="Add match"
        pending={pending}
        disabled={!ready}
        error={error}
        onClick={() =>
          run(() =>
            addGameMatch({
              gameId: props.gameId,
              entryAId: a,
              entryBId: b,
              counts,
              when,
              venue,
              scorerId: scorer,
            }),
          )
        }
      />
    </>
  );
}

/** Delete a match, or redo the draw: a "What changes" note and one named button. */
export function ConfirmForm(props: {
  kind: "delete" | "redo";
  id: string;
  closeHref: string;
  changes: string;
  label: string;
  /** Why it can't be done, instead of the button. */
  blocked?: string | null;
}) {
  const { error, pending, run } = useAction();
  return (
    <>
      <p role="status" className={NOTE}>
        <b className="text-ink">{props.blocked ? "Can't do this:" : "What changes:"}</b>{" "}
        {props.blocked ?? props.changes}
      </p>
      <Footer
        closeHref={props.closeHref}
        label={props.label}
        pending={pending}
        disabled={!!props.blocked}
        error={error}
        onClick={() =>
          run(() => (props.kind === "delete" ? deleteGameMatch(props.id) : redoGameDraw(props.id)))
        }
      />
    </>
  );
}
