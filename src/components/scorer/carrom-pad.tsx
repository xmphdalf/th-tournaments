"use client";

import { agree } from "@/lib/format";
import { useState } from "react";
import { cn } from "@/lib/cn";
import type { PadEvent } from "@/lib/queries/scorer";
import { queenCounts as queenScores, roundPoints } from "@/lib/scoring/carrom";
import { matchRulesOf } from "@/lib/scoring/rules";
import type { CarromRound, MatchInfo, Score } from "@/lib/scoring/reduce";
import type { Side } from "@/lib/scoring/types";
import {
  CantContinueButton,
  ModeSwitch,
  MyMatchesLink,
  OverPanel,
  PadHeader,
  PublishedPanel,
  RetirePanel,
  SaveError,
  useTapGuard,
} from "./pad-parts";
import { NAME_FIT } from "@/components/ui/fit";
import { useMatchEvents } from "./use-match-events";
import { headerGames, padView, sideName } from "./view";

type Form = {
  winner: Side | null;
  coinsLeft: number;
  queen: boolean;
  foulsA: number;
  foulsB: number;
  points: number | null;
};
const EMPTY: Form = {
  winner: null,
  coinsLeft: 0,
  queen: false,
  foulsA: 0,
  foulsB: 0,
  points: null,
};

/** "Kaushik +6 · Pooja −1" */
function roundLine(r: CarromRound, nameA: string, nameB: string): string {
  const parts = [`${sideName(r.winner, nameA, nameB)} +${r.points}`];
  if (r.foulsA) parts.push(`${nameA} −${r.foulsA}`);
  if (r.foulsB) parts.push(`${nameB} −${r.foulsB}`);
  return parts.join(" · ");
}

/**
 * Carrom pad (Scorer-Carrom, Scorer-Carrom-Simple, Scorer-Carrom-GameOver, W-Scorer-Carrom):
 * one round at a time. Detailed counts coins left, queen and fouls; Simple takes the points.
 */
export function CarromPad({
  matchId,
  info,
  events: initial,
  title,
  nameA,
  nameB,
}: {
  matchId: string;
  info: MatchInfo;
  events: PadEvent[];
  title: string;
  nameA: string;
  nameB: string;
}) {
  const { projection, send, error, canUndo } = useMatchEvents(matchId, info, initial);
  const [asking, setAsking] = useState(false);
  const [form, setForm] = useState<Form>(EMPTY);
  const guard = useTapGuard();
  const score = projection.score as Score;
  const view = padView(projection, info.bestOf);
  // This match's own rules (requirements §7: editable per game).
  const rules = info.rules ?? matchRulesOf("CARROM", null);
  const queenLimit = rules.queenLimit!;
  const target = rules.target;
  const { gameNo, gA, gB } = headerGames(score, view);
  const detailed = score.mode === "DETAILED";
  const rounds = view.kind === "playing" ? (score.rounds ?? []) : [];
  const shown =
    view.kind === "playing"
      ? view.current
      : view.kind === "published"
        ? (score.games.at(-1) ?? null)
        : view.last;
  const sa = shown?.a ?? 0;
  const sb = shown?.b ?? 0;
  const name = (s: Side) => sideName(s, nameA, nameB);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const roundNo = rounds.length + 1;
  const formShown = view.kind === "playing" && !asking;

  // Save label and what gets sent.
  const w = form.winner;
  const loser: Side | null = w ? (w === "A" ? "B" : "A") : null;
  let save = "Save";
  let ready = false;
  if (w && detailed) {
    const delta = roundPoints(
      {
        winner: w,
        coinsLeft: form.coinsLeft,
        queenCoveredByWinner: form.queen,
        foulsA: form.foulsA,
        foulsB: form.foulsB,
      },
      shown ?? { a: 0, b: 0 },
      queenLimit,
    );
    const gain = w === "A" ? delta.a + form.foulsA : delta.b + form.foulsB;
    save = `Save · ${roundLine({ winner: w, points: gain, queen: form.queen, foulsA: form.foulsA, foulsB: form.foulsB }, nameA, nameB)}`;
    ready = gain > 0 || form.foulsA + form.foulsB > 0;
  } else if (w && form.points) {
    save = `Save · ${name(w)} +${form.points}`;
    ready = true;
  }
  const submit = () =>
    guard("save", () => {
      if (!w || !ready) return;
      const ok = send(
        detailed
          ? {
              type: "ROUND",
              winner: w,
              coinsLeft: form.coinsLeft,
              queenCoveredByWinner: form.queen,
              foulsA: form.foulsA,
              foulsB: form.foulsB,
            }
          : { type: "ROUND", winner: w, points: form.points ?? 0 },
      );
      if (ok) setForm(EMPTY);
    });
  const undo = () => canUndo && guard("undo", () => send({ type: "UNDO" }));
  const queenCounts = w ? queenScores(w === "A" ? sa : sb, queenLimit) : true;

  const step = (
    label: string,
    onClick: () => void,
    opts: { off?: boolean; big?: boolean; webInk?: boolean },
  ) => (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "size-11 touch-manipulation rounded-xl border border-border-strong bg-white text-[20px] font-semibold",
        opts.big && "md:size-12",
        opts.off && !opts.webInk ? "text-placeholder" : "text-ink",
      )}
    >
      {label.startsWith("Fewer") || label.startsWith("Remove") ? "−" : "+"}
    </button>
  );

  const winnerRadios = (
    <div>
      <div className="mb-2 text-[13px] font-semibold text-muted md:text-[14px]">
        Who won the board?
      </div>
      <div role="radiogroup" aria-label="Board winner" className="grid grid-cols-2 gap-2">
        {(["A", "B"] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={w === s}
            onClick={() => set({ winner: s })}
            className={cn(
              "touch-manipulation rounded-xl md:h-[52px] md:text-[16px]",
              NAME_FIT,
              detailed ? "h-12 text-[15px]" : "h-14 text-[16px]",
              w === s
                ? "bg-brand font-bold text-white"
                : "border border-border-strong bg-white font-semibold text-ink",
            )}
          >
            {name(s)}
          </button>
        ))}
      </div>
    </div>
  );

  const history = rounds
    .map((r, i) => `B${i + 1} ${roundLine(r, nameA, nameB).split(" · ")[0]}`)
    .slice(-3)
    .join(" · ");

  const saveRow = (className: string) => (
    <div className={cn("grid grid-cols-[1fr_2fr] gap-2", className)}>
      <button
        type="button"
        onClick={undo}
        className="h-14 touch-manipulation rounded-[14px] border border-border-strong bg-white text-[15px] font-semibold text-ink"
      >
        Undo
      </button>
      <button
        type="button"
        onClick={submit}
        disabled={!ready}
        className="h-14 touch-manipulation truncate rounded-[14px] bg-brand px-2 text-[15px] font-bold text-white disabled:opacity-50 md:text-[16px]"
      >
        {save}
      </button>
    </div>
  );

  const roundForm = (
    <section
      aria-label={`Board ${roundNo}`}
      className={cn(
        "mx-4 flex min-h-0 flex-1 flex-col overflow-y-auto rounded-[22px] bg-surface p-[18px] md:mx-0 md:flex-none md:gap-[22px] md:overflow-visible md:rounded-3xl md:border md:border-border md:bg-white md:p-7",
        detailed ? "gap-3.5" : "gap-4",
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="m-0 flex-none text-[17px] font-bold whitespace-nowrap md:text-[20px]">
          Board {roundNo}
        </h2>
        <span className="min-w-0 text-right text-[12.5px] text-muted md:hidden">{history}</span>
      </div>
      {winnerRadios}
      {detailed ? (
        <>
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-semibold md:text-[16px]">
              {loser ? `${name(loser)}'s coins left` : "Coins left"}
            </span>
            <span className="flex items-center gap-1 md:gap-1.5">
              {step(
                `Fewer coins left${loser ? ` for ${name(loser)}` : ""}`,
                () => set({ coinsLeft: Math.max(0, form.coinsLeft - 1) }),
                { off: form.coinsLeft === 0, big: true },
              )}
              <span className="w-9 text-center text-[22px] font-extrabold tabular-nums md:w-11 md:text-[24px]">
                {form.coinsLeft}
              </span>
              {step(
                `More coins left${loser ? ` for ${name(loser)}` : ""}`,
                () => set({ coinsLeft: Math.min(9, form.coinsLeft + 1) }),
                { off: form.coinsLeft === 9, big: true },
              )}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={form.queen}
            onClick={() => set({ queen: !form.queen })}
            className="flex h-12 touch-manipulation items-center justify-between text-left text-ink md:h-auto"
          >
            <span>
              <span className="block text-[15px] font-semibold md:text-[16px]">Queen covered</span>
              <span className="block text-[12.5px] text-muted md:text-[13px]">
                {queenCounts
                  ? `+3 for ${w ? name(w) : "the winner"}`
                  : `No queen points at ${queenLimit} or more`}
              </span>
            </span>
            <span
              aria-hidden="true"
              className={cn(
                "relative h-8 w-[52px] shrink-0 rounded-full",
                form.queen ? "bg-brand" : "bg-border-strong",
              )}
            >
              <span
                className={cn(
                  "absolute top-1 size-6 rounded-full bg-white",
                  form.queen ? "left-6" : "left-1",
                )}
              />
            </span>
          </button>
          <div className="flex flex-col gap-2 border-t border-border pt-3 md:gap-2.5 md:border-divider md:pt-4">
            <div className="text-[13px] font-semibold text-muted md:text-[14px]">
              Fouls this board · each costs 1 point
            </div>
            {(["A", "B"] as const).map((s) => {
              const n = s === "A" ? form.foulsA : form.foulsB;
              const key = s === "A" ? "foulsA" : "foulsB";
              return (
                <div key={s} className="flex items-center justify-between">
                  <span
                    className={cn("text-[15px]", n > 0 ? "font-semibold text-warn" : "text-ink")}
                  >
                    {name(s)}
                  </span>
                  <span className="flex items-center gap-1">
                    {step(
                      `Remove a foul for ${name(s)}`,
                      () => set({ [key]: Math.max(0, n - 1) }),
                      { off: n === 0, webInk: true },
                    )}
                    <span
                      className={cn(
                        "w-9 text-center text-[18px] font-extrabold tabular-nums",
                        n > 0 && "text-warn",
                      )}
                    >
                      {n}
                    </span>
                    {step(
                      `Add a foul for ${name(s)}`,
                      () => set({ [key]: Math.min(9, n + 1) }),
                      {},
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div>
          <div className="mb-2 text-[13px] font-semibold text-muted md:text-[14px]">
            Points for the board
          </div>
          <div role="radiogroup" aria-label="Points" className="grid grid-cols-6 gap-1.5">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={form.points === v}
                onClick={() => set({ points: v })}
                className={cn(
                  "h-12 touch-manipulation rounded-[10px] text-[16px] font-bold tabular-nums",
                  form.points === v
                    ? "bg-brand text-white"
                    : "border border-border-strong bg-white text-ink",
                )}
              >
                {v}
              </button>
            ))}
          </div>
          <p className="mt-2.5 mb-0 text-[12.5px] leading-normal text-muted">
            Count the loser&apos;s coins left. Add 3 if the winner covered the queen. Fouls
            aren&apos;t counted in Simple: switch to Detailed if one happens.
          </p>
        </div>
      )}
      {saveRow("hidden md:grid")}
    </section>
  );

  const edge = "mx-4 md:mx-0";
  let panel: React.ReactNode = null;
  if (view.kind === "published") {
    panel = (
      <PublishedPanel
        className={edge}
        headline={`${view.winner ? `${name(view.winner)} ${agree(name(view.winner), "wins", "win")}` : ""} the match`}
      />
    );
  } else if (asking && view.kind === "playing") {
    panel = (
      <RetirePanel
        className={edge}
        nameA={nameA}
        nameB={nameB}
        onCancel={() => setAsking(false)}
        onPick={(s) => {
          setAsking(false);
          send({ type: "RETIRE", side: s });
        }}
      />
    );
  } else if (view.kind === "game-over") {
    // headerGames shows the tally before the game just won; the label counts it.
    const [wa, wb] = [gA + (view.winner === "A" ? 1 : 0), gB + (view.winner === "B" ? 1 : 0)];
    const lead = wa === wb ? null : wa > wb ? "A" : "B";
    panel = (
      <OverPanel
        className={edge}
        label={`Round ${gameNo} over · ${lead ? `${name(lead)} leads ${Math.max(wa, wb)}–${Math.min(wa, wb)} in rounds` : `${wa}–${wb} in rounds`}`}
        headline={`${name(view.winner)} ${agree(name(view.winner), "takes", "take")} the round`}
        score={`${view.last.a} – ${view.last.b}`}
        action={`Start round ${gameNo + 1}`}
        onAction={() => guard("next", () => send({ type: "GAME_END" }))}
      />
    );
  } else if (view.kind === "match-over") {
    panel = (
      <OverPanel
        className={edge}
        label={view.retired ? `${name(view.retired)} retired` : "Match over"}
        headline={`${name(view.winner)} ${agree(name(view.winner), "wins", "win")} the match`}
        score={
          view.retired || !view.last ? `${gA} – ${gB} in rounds` : `${view.last.a} – ${view.last.b}`
        }
        action="Finish & publish result"
        onAction={() => guard("publish", () => send({ type: "PUBLISH" }))}
        note
      />
    );
  }

  const modeSwitch = (web?: boolean) =>
    formShown ? (
      <ModeSwitch
        web={web}
        mode={score.mode}
        onChange={(mode) => send({ type: "MODE_CHANGE", mode })}
      />
    ) : null;
  const trailing = (s: Side) => (s === "A" ? sa < sb : sb < sa);

  return (
    <div className="flex h-dvh flex-col bg-white leading-[normal] text-ink md:h-auto">
      <SaveError message={error} />
      <PadHeader
        title={title}
        action={
          view.kind === "published" ? null : (
            <CantContinueButton onClick={() => view.kind === "playing" && setAsking(true)} />
          )
        }
      />
      <main className="flex min-h-0 flex-1 flex-col md:mx-auto md:w-full md:max-w-[1040px] md:flex-none md:gap-6 md:px-8 md:pt-8 md:pb-16">
        <div className="hidden flex-wrap items-center gap-3.5 md:flex">
          <MyMatchesLink />
          <span className="flex-1" />
          <span className="text-[14px] text-muted">
            {title} · Round {gameNo} to {target}
          </span>
          {/* The scorer can switch at any time (requirements §8), on the web too. */}
          {modeSwitch(true)}
          {view.kind !== "published" && (
            <CantContinueButton web onClick={() => view.kind === "playing" && setAsking(true)} />
          )}
        </div>

        {/* Phone: score and the mode switch */}
        <section
          aria-label="Score"
          className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center px-5 pt-3 pb-1 text-center tabular-nums md:hidden"
        >
          {(["A", "B"] as const).map((s) => (
            <div key={s} className={s === "B" ? "order-3" : undefined}>
              <div className="text-[15px] font-semibold">{name(s)}</div>
              <div
                className={cn(
                  "text-[52px] leading-[1.1] font-extrabold",
                  trailing(s) && "text-muted-2",
                )}
              >
                {s === "A" ? sa : sb}
              </div>
            </div>
          ))}
          <div className="order-2 text-[12.5px] leading-normal text-muted">
            Round {gameNo}
            <br />
            to {target}
          </div>
        </section>
        <div
          className={cn(
            "flex shrink-0 justify-end px-4 pb-2.5 md:hidden",
            formShown ? "h-[51px]" : "h-2.5",
          )}
        >
          {modeSwitch()}
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-start md:gap-5">
          <section
            aria-label="Score"
            className="hidden flex-col gap-6 rounded-3xl bg-surface p-7 tabular-nums md:flex"
          >
            <div className="grid grid-cols-2 text-center">
              {(["A", "B"] as const).map((s) => (
                <div key={s}>
                  <div className="text-[18px] font-semibold">{name(s)}</div>
                  <div
                    className={cn(
                      "text-[96px] leading-[1.1] font-extrabold",
                      trailing(s) && "text-muted",
                    )}
                  >
                    {s === "A" ? sa : sb}
                  </div>
                </div>
              ))}
            </div>
            {rounds.length > 0 && (
              <div className="flex flex-col">
                <div className="mb-1.5 text-[13px] font-semibold text-muted">Boards so far</div>
                {rounds.map((r, i) => (
                  <div
                    key={i}
                    className="flex justify-between border-t border-border py-2.5 text-[15px]"
                  >
                    <span>Board {i + 1}</span>
                    <b>{roundLine(r, nameA, nameB)}</b>
                  </div>
                ))}
              </div>
            )}
          </section>

          {panel ?? roundForm}
        </div>
        {formShown
          ? saveRow("shrink-0 px-4 pt-3 pb-4 md:hidden")
          : view.kind !== "published" && (
              <div className="shrink-0 px-4 pt-3 pb-4 md:flex md:justify-center md:px-0 md:pt-0">
                <button
                  type="button"
                  onClick={undo}
                  className="h-14 w-full touch-manipulation rounded-[14px] border border-border-strong bg-white text-[15px] font-semibold text-ink md:w-auto md:min-w-60 md:px-5"
                >
                  {view.kind === "match-over" && view.retired ? "Undo" : "Undo last board"}
                </button>
              </div>
            )}
      </main>
    </div>
  );
}
