"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { liveLine, resultLine, shortLine } from "@/lib/cricket/view";
import type { PadEvent } from "@/lib/queries/scorer";
import type { MatchInfo, Score } from "@/lib/scoring/reduce";
import {
  batsAlone,
  battersFor,
  canBowl,
  cricketRules,
  current,
  decided,
  legalCount,
  nextInningsKind,
  oversText,
  runRate,
  WICKET_KINDS,
  WICKET_NAME,
  BALLS_PER_OVER,
  type Ball,
  type Extra,
  type WicketKind,
} from "@/lib/scoring/cricket";
import type { Side } from "@/lib/scoring/types";
import {
  CantContinueButton,
  ModeSwitch,
  MyMatchesLink,
  OverPanel,
  PadHeader,
  PANEL_EDGE,
  PublishedPanel,
  RetirePanel,
  SaveError,
  UndoButton,
  useTapGuard,
} from "./pad-parts";
import { useMatchEvents } from "./use-match-events";

type Person = { id: string; name: string };
/** Undefined: as the score has it. Null: ask again (Change). A string: the scorer's pick. */
type Choice = { striker?: string | null; nonStriker?: string | null; bowler?: string | null };

/** The bottom sheet's step: an extra's runs, or the wicket form. */
type Sheet = null | Extra | "W";

const KEY =
  "flex touch-manipulation select-none items-center justify-center rounded-2xl font-extrabold tabular-nums text-ink";

/**
 * Cricket ball by ball (25 Dec). One tap per delivery: runs, an extra, or a wicket. In Detailed
 * the pad also keeps who is on strike, at the other end and bowling, and asks for whoever is
 * missing: the openers, a new batter after a wicket, a bowler each over. The rules (strike
 * rotation, overs, all out, the chase, super overs) are in src/lib/scoring/cricket.ts.
 */
export function CricketPad({
  matchId,
  info,
  events: initial,
  title,
  nameA,
  nameB,
  squadA,
  squadB,
}: {
  matchId: string;
  info: MatchInfo;
  events: PadEvent[];
  title: string;
  nameA: string;
  nameB: string;
  squadA: Person[];
  squadB: Person[];
}) {
  const { events, projection, send, error, canUndo } = useMatchEvents(matchId, info, initial);
  const guard = useTapGuard();
  const rules = cricketRules(info.rules);
  const score = projection.score as Score;
  const c = score?.cricket ?? null;
  const inn = c ? current(c) : null;
  const last = c?.innings.at(-1) ?? null;
  const detailed = score?.mode === "DETAILED";
  const team = (s: Side) => (s === "A" ? nameA : nameB);
  const squad = (s: Side) => (s === "A" ? squadA : squadB);
  const nameOf = (id: string | null | undefined) =>
    [...squadA, ...squadB].find((p) => p.id === id)?.name ?? "";

  // The scorer's picks hold until the next ball is saved (or anything else changes the score).
  const [picked, setPicked] = useState<{ at: number; v: Choice }>({ at: -1, v: {} });
  const choice = picked.at === events.length ? picked.v : {};
  const choose = (v: Choice) => setPicked({ at: events.length, v: { ...choice, ...v } });
  const [sheet, setSheet] = useState<Sheet>(null);
  const [asking, setAsking] = useState(false);

  const status = projection.status;
  const won = c ? decided(c) : null;
  const retired = score?.retired ?? null;
  const published = status === "DONE" || status === "WALKOVER";

  const crease = inn?.crease;
  const pick = (k: keyof Choice) =>
    choice[k] !== undefined ? (choice[k] ?? null) : (crease?.[k] ?? null);
  const striker = pick("striker");
  const nonStriker = pick("nonStriker");
  const bowler = pick("bowler");
  const alone = inn ? batsAlone(inn, rules, info.teams) : false;
  const batting = inn?.batting ?? "A";
  const fielding: Side = batting === "A" ? "B" : "A";
  const need: "striker" | "nonStriker" | "bowler" | null =
    !detailed || !inn
      ? null
      : !striker
        ? "striker"
        : !nonStriker && !alone
          ? "nonStriker"
          : !bowler
            ? "bowler"
            : null;
  const playing = !!inn && !retired && !asking && !published;

  function ball(b: Ball) {
    if (!inn) return;
    const players = detailed
      ? {
          striker: striker ?? undefined,
          ...(nonStriker && !alone ? { nonStriker } : {}),
          bowler: bowler ?? undefined,
        }
      : {};
    if (send({ type: "BALL", ...b, ...players })) setSheet(null);
  }
  const tap = (key: string, b: Ball) => guard(key, () => ball(b));

  // ── who can come in, who can bowl ──
  const outIds = new Set(inn?.batters.filter((x) => x.out).map((x) => x.id) ?? []);
  const battedIds = new Set(inn?.batters.map((x) => x.id) ?? []);
  const room = inn ? battersFor(rules, info.teams, batting) - battedIds.size : 0;
  const batters = squad(batting).filter(
    (p) =>
      !outIds.has(p.id) &&
      p.id !== (need === "striker" ? nonStriker : striker) &&
      (battedIds.has(p.id) || room > 0),
  );
  const bowlerIds = squad(fielding).map((p) => p.id);

  // ── panels instead of the keys ──
  let panel: React.ReactNode = null;
  if (published) {
    const w = projection.winner;
    panel = <PublishedPanel headline={w ? `${team(w)} won the match` : "No winner"} />;
  } else if (asking) {
    panel = (
      <RetirePanel
        nameA={nameA}
        nameB={nameB}
        hint="The other team wins the match."
        onCancel={() => setAsking(false)}
        onPick={(s) => {
          setAsking(false);
          send({ type: "RETIRE", side: s });
        }}
      />
    );
  } else if (retired || won) {
    panel = (
      <OverPanel
        label={retired ? `${team(retired)} couldn't continue` : "Match over"}
        headline={
          retired
            ? `${team(retired === "A" ? "B" : "A")} won the match`
            : (resultLine(score, nameA, nameB, true) ?? "Match over")
        }
        score={shortLine(score) || "–"}
        action="Finish & publish result"
        onAction={() => guard("publish", () => send({ type: "PUBLISH" }))}
        note
      />
    );
  } else if (c && last && !inn) {
    const kind = nextInningsKind(c);
    const chasing: Side = last.batting === "A" ? "B" : "A";
    panel = (
      <OverPanel
        label={
          kind === "super"
            ? `Scores level · ${last.runs} each`
            : `${last.superOver ? "Super over" : `Innings ${c.innings.length}`} over · ${team(chasing)} need ${last.runs + 1}`
        }
        headline={kind === "super" ? "Super over" : team(last.batting)}
        score={kind === "super" ? shortLine(score) : `${last.runs}/${last.wickets}`}
        action={
          kind === "super"
            ? "Start the super over"
            : kind === "super-second"
              ? `Start ${team(chasing)}'s super over`
              : "Start innings 2"
        }
        onAction={() => guard("next", () => send({ type: "GAME_END" }))}
      />
    );
  } else if (need) {
    const title =
      need === "striker"
        ? (inn?.batters.length ?? 0) === 0
          ? "Who's on strike?"
          : striker === null && nonStriker
            ? "Who comes in?"
            : "Who's on strike?"
        : need === "nonStriker"
          ? "Who's at the other end?"
          : (inn?.balls ?? 0) === 0 && !inn?.crease.lastBowler
            ? "Who's bowling?"
            : "Who bowls the next over?";
    const people = need === "bowler" ? squad(fielding) : batters;
    panel = (
      <section
        aria-labelledby="pick"
        className={cn(
          "flex flex-1 flex-col gap-3 rounded-3xl bg-surface p-4 md:min-h-[440px] md:flex-none md:rounded-[28px] md:p-6",
          PANEL_EDGE,
        )}
      >
        <h2 id="pick" className="m-0 text-[20px] font-bold md:text-[24px]">
          {title}
        </h2>
        <p className="m-0 -mt-1.5 text-[13.5px] text-muted md:text-[14px]">
          {team(need === "bowler" ? fielding : batting)}
          {need === "bowler" && rules.bowlerOvers > 0
            ? ` · up to ${rules.bowlerOvers} ${rules.bowlerOvers === 1 ? "over" : "overs"} each`
            : ""}
        </p>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-2.5">
          {people.map((p) => {
            const can = need === "bowler" && inn ? canBowl(inn, rules, bowlerIds, p.id) : null;
            const off = can !== null && !can.ok;
            const line = inn?.batters.find((x) => x.id === p.id);
            const figures = inn?.bowlers.find((x) => x.id === p.id);
            return (
              <button
                key={p.id}
                type="button"
                disabled={off}
                onClick={() => choose({ [need]: p.id })}
                className="flex min-h-14 touch-manipulation flex-col items-start justify-center rounded-[14px] border border-border-strong bg-white px-3.5 py-2 text-left text-ink disabled:border-border disabled:text-muted"
              >
                <span className="text-[16px] font-semibold">{p.name}</span>
                <span className="text-[12.5px] text-muted tabular-nums">
                  {off
                    ? can.why
                    : need === "bowler"
                      ? figures
                        ? `${oversText(figures.balls)}-${figures.maidens}-${figures.runs}-${figures.wickets}`
                        : ""
                      : line
                        ? `${line.runs} (${line.balls}) · not out`
                        : ""}
                </span>
              </button>
            );
          })}
        </div>
        {people.length === 0 && (
          <p className="m-0 text-[14px] text-muted">
            Nobody left to pick. Switch to Simple to carry on.
          </p>
        )}
        {choice[need] === null && (crease?.[need] ?? null) !== null && (
          <button
            type="button"
            onClick={() => choose({ [need]: undefined })}
            className="h-12 self-start touch-manipulation text-[15px] font-semibold text-brand"
          >
            Keep {nameOf(crease?.[need])}
          </button>
        )}
      </section>
    );
  }

  // ── the scoreboard ──
  const board = inn ?? last;
  const chase = board && board.target !== null && !board.closed;
  const ballsLeft = board ? board.maxBalls - board.balls : 0;
  const lastOver = board?.overs.at(-1) ?? [];
  const thisOver = legalCount(lastOver) >= BALLS_PER_OVER ? [] : lastOver;
  const inningsWord = board
    ? board.superOver
      ? "Super over"
      : `Innings ${Math.min(c?.innings.length ?? 1, 2)}`
    : "";

  const scoreboard = board && (
    <div className="flex shrink-0 flex-col gap-2 rounded-2xl bg-brand-tint px-4 py-3.5 md:rounded-[22px] md:px-6 md:py-5">
      <div className="flex items-end justify-between gap-3">
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold text-brand-dark md:text-[14px]">
            {team(board.batting)} batting
          </span>
          <span className="block text-[44px] leading-none font-extrabold tracking-[-0.02em] tabular-nums md:text-[64px]">
            {board.runs}/{board.wickets}
          </span>
        </span>
        <span className="text-right text-[14px] text-ink-2 tabular-nums md:text-[16px]">
          <b className="text-[18px] md:text-[22px]">{oversText(board.balls)}</b> /{" "}
          {board.maxBalls / BALLS_PER_OVER} overs
          <span className="block text-[12.5px] text-muted md:text-[13.5px]">
            Run rate {runRate(board.runs, board.balls)}
          </span>
        </span>
      </div>
      {chase && (
        <p className="m-0 text-[14px] font-semibold text-ink md:text-[15px]">
          Need {board.target! - board.runs} off {ballsLeft} {ballsLeft === 1 ? "ball" : "balls"}
          <span className="font-normal text-muted">
            {" "}
            · needed rate {ballsLeft ? runRate(board.target! - board.runs, ballsLeft) : "–"}
          </span>
        </p>
      )}
      <div className="flex min-h-8 flex-wrap items-center gap-1.5" aria-label="This over">
        <span className="mr-0.5 text-[12.5px] text-muted md:text-[13px]">This over</span>
        {thisOver.length ? (
          thisOver.map((l, i) => <BallChip key={i} label={l} />)
        ) : (
          <span className="text-[12.5px] text-muted">new over</span>
        )}
      </div>
    </div>
  );

  const creaseBox = detailed && inn && (striker || nonStriker || bowler) && (
    <div className="flex shrink-0 flex-col rounded-2xl border border-border px-4 md:rounded-[22px] md:px-5">
      {[striker, nonStriker].map((id, i) => {
        if (!id) return null;
        const line = inn.batters.find((x) => x.id === id);
        return (
          <div key={id} className="flex items-center gap-2 border-b border-divider py-2.5">
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold md:text-[16px]">
              {nameOf(id)}
              {i === 0 && (
                <span className="ml-1.5 text-[12px] font-bold text-brand">On strike</span>
              )}
            </span>
            <span className="text-[14px] tabular-nums md:text-[15px]">
              <b>{line?.runs ?? 0}</b> <span className="text-muted">({line?.balls ?? 0})</span>
            </span>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0 py-2">
        {/* The bowler gets the whole line, so a long name isn't cut short (25 Dec). */}
        <span className="w-full min-w-0 py-1 text-[14px] [overflow-wrap:anywhere] text-muted md:w-auto md:flex-1 md:text-[15px]">
          Bowling: <b className="text-ink">{bowler ? nameOf(bowler) : "–"}</b>
          {(() => {
            const f = inn.bowlers.find((x) => x.id === bowler);
            return f ? ` · ${oversText(f.balls)}-${f.maidens}-${f.runs}-${f.wickets}` : "";
          })()}
        </span>
        {striker && nonStriker && (
          <button
            type="button"
            onClick={() => choose({ striker: nonStriker, nonStriker: striker })}
            className="h-11 touch-manipulation text-[14px] font-semibold text-brand"
          >
            Swap ends
          </button>
        )}
        <button
          type="button"
          onClick={() => choose({ striker: null })}
          className="h-11 touch-manipulation text-[14px] font-semibold text-brand"
        >
          Change batter
        </button>
        {bowler && (
          <button
            type="button"
            onClick={() => choose({ bowler: null })}
            className="h-11 touch-manipulation text-[14px] font-semibold text-brand"
          >
            Change bowler
          </button>
        )}
      </div>
    </div>
  );

  const keys = playing && !need && (
    <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-[1fr_1fr_auto] gap-2 md:h-[440px] md:flex-none md:gap-3">
      {[0, 1, 2, 3, 4, 5, 6].map((r) => (
        <button
          key={r}
          type="button"
          aria-label={r === 0 ? "Dot ball, no run" : `${r} ${r === 1 ? "run" : "runs"}`}
          onClick={() => tap(`r${r}`, { runs: r })}
          className={cn(
            KEY,
            "min-h-[60px] text-[30px] md:text-[44px]",
            r === 4 || r === 6 ? "bg-brand-tint text-brand-dark" : "bg-surface",
          )}
        >
          {r}
        </button>
      ))}
      <button
        type="button"
        onClick={() => setSheet("W")}
        className={cn(KEY, "min-h-[60px] bg-live-bg text-[18px] text-live-dark md:text-[22px]")}
      >
        Wicket
      </button>
      {(
        [
          ["WD", "Wide"],
          ["NB", "No-ball"],
          ["B", "Bye"],
          ["LB", "Leg bye"],
        ] as const
      ).map(([x, label]) => (
        <button
          key={x}
          type="button"
          onClick={() => setSheet(x)}
          className="h-14 touch-manipulation rounded-[14px] border border-border-strong bg-white text-[14.5px] font-semibold text-ink md:text-[15px]"
        >
          {label}
        </button>
      ))}
    </div>
  );

  const undo = () => canUndo && guard("undo", () => send({ type: "UNDO" }));
  const modeSwitch = (web?: boolean) =>
    published ? null : (
      <ModeSwitch
        web={web}
        mode={score?.mode ?? null}
        onChange={(mode) => send({ type: "MODE_CHANGE", mode })}
      />
    );
  const cantContinue = () => inn && !retired && setAsking(true);
  const headLine = `${inningsWord}${inningsWord ? " · " : ""}${liveLine(score, nameA, nameB)}`;

  return (
    <div className="flex h-dvh flex-col bg-white leading-[normal] text-ink md:h-auto">
      <SaveError message={error} />
      <PadHeader
        title={title}
        action={published ? null : <CantContinueButton onClick={cantContinue} />}
      />
      <div className="flex h-[54px] shrink-0 items-center gap-2.5 px-4 pt-2.5 md:hidden">
        <span className="min-w-0 flex-1 truncate text-[13.5px] text-muted tabular-nums">
          {headLine}
        </span>
        {modeSwitch()}
      </div>

      <main className="flex min-h-0 flex-1 flex-col md:mx-auto md:w-full md:max-w-[1040px] md:flex-none md:gap-5 md:px-8 md:pt-8 md:pb-16">
        <div className="hidden flex-wrap items-center gap-3.5 md:flex">
          <MyMatchesLink />
          <span className="flex-1" />
          <span className="text-[14px] text-muted tabular-nums">
            {title} · {headLine}
          </span>
          {modeSwitch(true)}
          {!published && <CantContinueButton web onClick={cantContinue} />}
        </div>

        {panel ?? (
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 px-4 pt-3 md:grid md:flex-none md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-start md:gap-5 md:p-0">
            <div className="flex shrink-0 flex-col gap-2.5 md:gap-4">
              {scoreboard}
              {creaseBox}
            </div>
            {keys}
          </div>
        )}

        {sheet && inn && (
          <BallSheet
            sheet={sheet}
            detailed={detailed}
            striker={striker ? nameOf(striker) : null}
            nonStriker={nonStriker && !alone ? nameOf(nonStriker) : null}
            fielders={squad(fielding)}
            onCancel={() => setSheet(null)}
            onBall={(b) => guard("sheet", () => ball(b))}
          />
        )}

        {!published && (
          <footer className="flex h-20 shrink-0 items-center px-4 md:h-auto md:justify-center md:px-0">
            <UndoButton
              label="Undo last ball"
              onClick={undo}
              className="flex-1 md:min-w-60 md:flex-none"
            />
          </footer>
        )}
      </main>
    </div>
  );
}

/** One ball of the over: W and RO in red, 4 and 6 in the brand tint. */
export function BallChip({ label }: { label: string }) {
  const wicket = /W|RO/.test(label);
  const boundary = label === "4" || label === "6";
  return (
    <span
      className={cn(
        "inline-flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-[13px] font-bold tabular-nums",
        wicket
          ? "bg-live-bg text-live-dark"
          : boundary
            ? "bg-white text-brand-dark"
            : "border border-border bg-white text-ink",
      )}
    >
      {label}
    </span>
  );
}

/** The sheet for an extra's runs, or the wicket form. */
function BallSheet({
  sheet,
  detailed,
  striker,
  nonStriker,
  fielders,
  onCancel,
  onBall,
}: {
  sheet: Exclude<Sheet, null>;
  detailed: boolean;
  striker: string | null;
  nonStriker: string | null;
  fielders: Person[];
  onCancel: () => void;
  onBall: (b: Ball) => void;
}) {
  const [kind, setKind] = useState<WicketKind | null>(null);
  const [runs, setRuns] = useState(0);
  const [who, setWho] = useState<"STRIKER" | "NON_STRIKER">("STRIKER");
  const [fielder, setFielder] = useState("");
  const [on, setOn] = useState<"" | "WD" | "NB">("");

  const choice = (label: string, onClick: () => void, key: string | number, selected = false) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      aria-pressed={selected || undefined}
      className={cn(
        "min-h-14 touch-manipulation rounded-[14px] px-3 text-[17px] font-bold text-ink tabular-nums",
        selected ? "border-2 border-brand bg-select-bg" : "border border-border-strong bg-white",
      )}
    >
      {label}
    </button>
  );

  let body: React.ReactNode;
  let heading: string;
  if (sheet === "WD") {
    heading = "Wide · runs run as well";
    body = (
      <div className="grid grid-cols-5 gap-2">
        {[0, 1, 2, 3, 4].map((n) =>
          choice(
            n ? `+${n}` : "Just wide",
            () => onBall({ runs: 0, extra: "WD", extraRuns: n }),
            n,
          ),
        )}
      </div>
    );
  } else if (sheet === "NB") {
    heading = "No-ball · runs off the bat";
    body = (
      <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
        {[0, 1, 2, 3, 4, 6].map((n) =>
          choice(n ? String(n) : "None", () => onBall({ runs: n, extra: "NB" }), n),
        )}
      </div>
    );
  } else if (sheet === "B" || sheet === "LB") {
    heading = sheet === "B" ? "Byes · runs" : "Leg byes · runs";
    body = (
      <div className="grid grid-cols-4 gap-2">
        {[1, 2, 3, 4].map((n) =>
          choice(String(n), () => onBall({ runs: 0, extra: sheet, extraRuns: n }), n),
        )}
      </div>
    );
  } else {
    heading = "Wicket · how?";
    const runOut = kind === "RUN_OUT";
    const withFielder = detailed && (kind === "CAUGHT" || kind === "STUMPED" || runOut);
    // What a wide or a no-ball still allows (Laws of Cricket).
    const canWide = kind === "STUMPED" || kind === "HIT_WICKET" || runOut;
    const canNoBall = runOut;
    const save = () => {
      if (!kind) return;
      const extra = on === "WD" && canWide ? "WD" : on === "NB" && canNoBall ? "NB" : undefined;
      onBall({
        runs: runOut && extra !== "WD" ? runs : 0,
        ...(extra ? { extra } : {}),
        ...(extra === "WD" && runOut && runs ? { extraRuns: runs } : {}),
        wicket: {
          kind,
          ...(runOut && who === "NON_STRIKER" ? { out: "NON_STRIKER" as const } : {}),
          ...(withFielder && fielder ? { fielder } : {}),
        },
      });
    };
    body = (
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {WICKET_KINDS.map((k) => choice(WICKET_NAME[k], () => setKind(k), k, kind === k))}
        </div>
        {runOut && (
          <>
            <span className="text-[14px] font-semibold">Runs completed</span>
            <div className="grid grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((n) => choice(String(n), () => setRuns(n), `run${n}`, runs === n))}
            </div>
            {detailed && striker && nonStriker && (
              <>
                <span className="text-[14px] font-semibold">Who&apos;s out?</span>
                <div className="grid grid-cols-2 gap-2">
                  {choice(striker, () => setWho("STRIKER"), "s", who === "STRIKER")}
                  {choice(nonStriker, () => setWho("NON_STRIKER"), "n", who === "NON_STRIKER")}
                </div>
              </>
            )}
          </>
        )}
        {withFielder && (
          <label className="flex flex-col gap-1.5 text-[14px] font-semibold">
            {kind === "CAUGHT" ? "Caught by" : kind === "STUMPED" ? "Stumped by" : "Run out by"}
            <select
              value={fielder}
              onChange={(e) => setFielder(e.target.value)}
              className="h-12 rounded-[10px] border border-border-strong bg-white px-3 text-[15px] font-medium"
            >
              <option value="">Not sure</option>
              {fielders.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {(canWide || canNoBall) && (
          <>
            <span className="text-[14px] font-semibold">The ball was</span>
            <div className="grid grid-cols-3 gap-2">
              {choice("Fair", () => setOn(""), "fair", on === "")}
              {canWide && choice("Wide", () => setOn("WD"), "wd", on === "WD")}
              {canNoBall && choice("No-ball", () => setOn("NB"), "nb", on === "NB")}
            </div>
          </>
        )}
        <button
          type="button"
          disabled={!kind}
          onClick={save}
          className="h-14 touch-manipulation rounded-[14px] bg-brand text-[16px] font-bold text-white disabled:opacity-50"
        >
          Save wicket
        </button>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sheet-title"
      className="fixed inset-0 z-30 flex items-end bg-ink/40 md:items-center md:justify-center"
      onClick={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div className="flex max-h-[90dvh] w-full flex-col gap-3 overflow-y-auto rounded-t-3xl bg-white p-5 md:w-[520px] md:rounded-3xl md:p-6">
        <h2 id="sheet-title" className="m-0 text-[19px] font-bold md:text-[21px]">
          {heading}
        </h2>
        {body}
        <button
          type="button"
          onClick={onCancel}
          className="h-12 touch-manipulation text-[15px] font-semibold text-muted-2"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
