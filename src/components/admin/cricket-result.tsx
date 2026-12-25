"use client";

import { cn } from "@/lib/cn";
import { NAME_FIT } from "@/components/ui/fit";
import { BALLS_PER_OVER, oversText, type InningsSummary } from "@/lib/scoring/cricket";

type Side = "A" | "B";
type Line = { runs: string; wickets: string; overs: string };
export type CricketDraft = { first: Side; main: Record<Side, Line>; super: Record<Side, Line> };

const BLANK: Line = { runs: "", wickets: "", overs: "" };
const other = (s: Side): Side => (s === "A" ? "B" : "A");

const lineOf = (x?: InningsSummary): Line =>
  x
    ? { runs: String(x.runs), wickets: String(x.wickets), overs: oversText(x.balls) }
    : { ...BLANK };

/** The form's starting values from the saved innings (the last super over, if any). */
export function draftOf(innings: InningsSummary[]): CricketDraft {
  const first = innings[0]?.batting ?? "A";
  const main = { A: { ...BLANK }, B: { ...BLANK } };
  for (const x of innings.slice(0, 2)) main[x.batting] = lineOf(x);
  const sup = { A: { ...BLANK }, B: { ...BLANK } };
  const rest = innings.slice(2);
  for (const x of rest.slice(Math.max(0, rest.length - 2))) sup[x.batting] = lineOf(x);
  return { first, main, super: sup };
}

/** "9.4" → 58 balls. Null when it isn't overs and balls (a ball count over 5). */
export function ballsOf(text: string): number | null {
  const m = /^(\d{1,2})(?:\.(\d))?$/.exec(text.trim());
  if (!m) return null;
  const rest = Number(m[2] ?? 0);
  if (rest >= BALLS_PER_OVER) return null;
  return Number(m[1]) * BALLS_PER_OVER + rest;
}

const filled = (l: Line) => l.runs !== "" && l.overs !== "";

/** The two main innings are in and level: the super over rows show. */
export function needsSuper(d: CricketDraft): boolean {
  return filled(d.main.A) && filled(d.main.B) && Number(d.main.A.runs) === Number(d.main.B.runs);
}

/**
 * The innings to save, in batting order, or a reason they can't be read yet. The side that
 * batted second bats first in the super over.
 */
export function inningsOf(d: CricketDraft): { innings: InningsSummary[] } | { problem: string } {
  const order: Side[] = [d.first, other(d.first)];
  const rows: [Side, Line, string][] = order.map((s) => [
    s,
    d.main[s],
    "Enter both innings' runs and overs.",
  ]);
  if (needsSuper(d)) {
    for (const s of [other(d.first), d.first])
      rows.push([s, d.super[s], "Enter the super over's runs and overs for both sides."]);
  }
  const out: InningsSummary[] = [];
  for (const [side, l, missing] of rows) {
    if (!filled(l)) return { problem: missing };
    const balls = ballsOf(l.overs);
    if (balls === null) return { problem: "Write overs like 9.4 (9 overs and 4 balls)." };
    out.push({
      batting: side,
      runs: Number(l.runs),
      wickets: l.wickets === "" ? 0 : Number(l.wickets),
      balls,
    });
  }
  return { innings: out };
}

const INPUT =
  "h-11 min-w-0 rounded-[10px] bg-white px-2.5 text-base font-semibold text-ink md:px-3";

/** Edit match, cricket: each side's runs, wickets and overs, who batted first, and a super over. */
export function CricketResult(props: {
  names: { a: string; b: string };
  draft: CricketDraft;
  start: CricketDraft;
  onChange: (d: CricketDraft) => void;
}) {
  const { draft: d, start } = props;
  const name = (s: Side) => (s === "A" ? props.names.a : props.names.b);
  const set = (part: "main" | "super", side: Side, key: keyof Line, value: string) =>
    props.onChange({ ...d, [part]: { ...d[part], [side]: { ...d[part][side], [key]: value } } });

  const rows = (part: "main" | "super") =>
    (
      [
        ["runs", "Runs", "numeric"],
        ["wickets", "Wickets", "numeric"],
        ["overs", "Overs", "decimal"],
      ] as const
    ).map(([key, label, mode]) => (
      <div key={key} className="contents">
        <span className="text-[13.5px] text-muted md:text-sm">{label}</span>
        {(["A", "B"] as const).map((side) => (
          <input
            key={side}
            type="text"
            inputMode={mode}
            placeholder={key === "overs" ? (part === "super" ? "1" : "10") : "0"}
            value={d[part][side][key]}
            aria-label={`${part === "super" ? "Super over " : ""}${label} ${name(side)}`}
            onChange={(e) => set(part, side, key, e.target.value.replace(/[^\d.]/g, ""))}
            className={cn(
              INPUT,
              d[part][side][key] !== start[part][side][key]
                ? "border-2 border-brand"
                : "border border-border-strong",
            )}
          />
        ))}
      </div>
    ));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 text-sm text-muted-2 md:flex-row md:items-center md:gap-2">
        <span className="text-[13.5px] md:text-sm">Who batted first?</span>
        <div className="grid grid-cols-2 gap-2 md:flex">
          {(["A", "B"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={d.first === s}
              onClick={() => props.onChange({ ...d, first: s })}
              className={cn(
                "h-11 rounded-[10px] bg-white px-4 text-sm font-semibold text-ink",
                NAME_FIT,
                d.first === s
                  ? "border-2 border-brand bg-select-bg"
                  : "border border-border-strong",
              )}
            >
              {name(s)}
            </button>
          ))}
        </div>
      </div>
      <div className="tabular grid grid-cols-[64px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2 md:grid-cols-[70px_minmax(0,1fr)_minmax(0,1fr)] md:gap-x-3">
        <span />
        {(["A", "B"] as const).map((s) => (
          <span
            key={s}
            className="text-[13px] leading-tight font-semibold [overflow-wrap:anywhere] text-muted"
          >
            {name(s)}
          </span>
        ))}
        {rows("main")}
      </div>
      {needsSuper(d) && (
        <div className="flex flex-col gap-2">
          <h4 className="m-0 text-[14.5px] font-bold">Super over</h4>
          <p className="m-0 -mt-1 text-[13px] text-muted">
            The scores are level. {name(other(d.first))} batted first in the super over.
          </p>
          <div className="tabular grid grid-cols-[64px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2 md:grid-cols-[70px_minmax(0,1fr)_minmax(0,1fr)] md:gap-x-3">
            {rows("super")}
          </div>
        </div>
      )}
    </div>
  );
}
