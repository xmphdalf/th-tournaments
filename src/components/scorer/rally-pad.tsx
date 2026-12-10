"use client";

import { agree } from "@/lib/format";
import { useState } from "react";
import { cn } from "@/lib/cn";
import type { PadEvent } from "@/lib/queries/scorer";
import type { MatchInfo, Score } from "@/lib/scoring/reduce";
import { isDeciderTight } from "@/lib/scoring/foosball";
import { matchRulesOf } from "@/lib/scoring/rules";
import { isDeuce } from "@/lib/scoring/table-tennis";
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
  UndoButton,
  useTapGuard,
} from "./pad-parts";
import { useMatchEvents } from "./use-match-events";
import { headerGames, padView, sideName } from "./view";

/**
 * Tap-to-score pad for Table Tennis, Foosball and Pickleball (Scorer-TT, Scorer-Foosball,
 * Scorer-Pickleball and their W- versions). Tap the side that won the point or rally.
 * Carrom scored by picking the winner (10 Dec) uses it too: one tap per round, no points.
 */
export function RallyPad({
  matchId,
  info,
  events: initial,
  title,
  nameA,
  nameB,
  membersA,
  membersB,
}: {
  matchId: string;
  info: MatchInfo;
  events: PadEvent[];
  title: string;
  nameA: string;
  nameB: string;
  membersA: string[];
  membersB: string[];
}) {
  const { projection, send, error, canUndo } = useMatchEvents(matchId, info, initial);
  const [asking, setAsking] = useState(false);
  const guard = useTapGuard();
  const sport = info.sport;
  const fb = sport === "FOOSBALL";
  const pb = sport === "PICKLEBALL";
  const pick = sport === "CARROM";
  const score = projection.score as Score;
  const view = padView(projection, info.bestOf);
  // This match's own rules (requirements §7: editable per game).
  const rules = info.rules ?? matchRulesOf(info.sport, null);
  const target = rules.target;
  const { gameNo, gA, gB, before } = headerGames(score, view);
  const detailed = !fb && !pick && score.mode === "DETAILED";
  // Rounds won so far, counting a round just finished (pick-the-winner shows these big).
  const wonA = score.games.filter((g) => g.a > g.b).length;
  const wonB = score.games.filter((g) => g.b > g.a).length;
  const playing = view.kind === "playing" && !asking;

  const prevLine = before.length
    ? before
        .map((g, i) =>
          pick
            ? `R${i + 1} ${sideName(g.a > g.b ? "A" : "B", nameA, nameB)}`
            : `R${i + 1} ${g.a}–${g.b}`,
        )
        .join(" · ")
    : fb
      ? `first to ${target}`
      : "first round";
  const info1 = pb ? `Round ${gameNo} · to ${target}, win by 2` : null;

  // Who serves, and the hint lines on the cards.
  const server = view.kind === "playing" ? score.serving : null;
  const cur = view.kind === "playing" ? view.current : { a: 0, b: 0 };
  let deuce = "";
  if (view.kind === "playing" && !pb) {
    if (detailed && !fb && isDeuce(cur, target)) deuce = "Deuce · win by 2";
    if (fb && before.length === info.bestOf - 1 && isDeciderTight(cur, target))
      deuce = `Decider · win by 2, max ${rules.deciderCap}`;
  }
  const members = (s: Side) => (s === "A" ? membersA : membersB);
  const n = score.serverNumber ?? 1;
  const serverName = server ? (members(server)[n - 1] ?? sideName(server, nameA, nameB)) : "";
  const receiverHint = (() => {
    if (!pb || !detailed || !server) return "";
    const next = n === 1 ? members(server)[1] : members(server === "A" ? "B" : "A")[0];
    return next ? `Win the rally = serve passes to ${next}` : "";
  })();
  const servingScore = server === "A" ? cur.a : cur.b;
  const call = server
    ? `${servingScore} – ${server === "A" ? cur.b : cur.a} – ${n}`
    : `${cur.a} – ${cur.b}`;

  const serveLine = (s: Side) => {
    if (server !== s) return pb ? receiverHint : "";
    if (pb) return detailed ? "Serving · win the rally = +1" : "Serving";
    return detailed ? "Serving" : "";
  };
  const ring = (s: Side) => playing && server === s && (detailed || false);

  const undoLabel = fb
    ? "Undo last goal"
    : pb
      ? "Undo last rally"
      : pick
        ? "Undo last round"
        : "Undo last point";
  const point = (s: Side) => guard(s, () => send({ type: "POINT", side: s }));
  const cantContinue = () => view.kind === "playing" && setAsking(true);

  const card = (s: Side) => (
    <button
      type="button"
      onClick={() => playing && point(s)}
      aria-label={
        pb
          ? `${(s === "A" ? membersA : membersB).join(" and ") || sideName(s, nameA, nameB)} won the rally`
          : pick
            ? `${sideName(s, nameA, nameB)} won round ${gameNo}`
            : `${fb ? "Goal" : "Point"} to ${sideName(s, nameA, nameB)}`
      }
      className={cn(
        "flex min-h-0 flex-1 touch-manipulation select-none flex-col items-center justify-center gap-0.5 rounded-3xl border-[3px] bg-surface text-ink md:gap-2 md:rounded-[28px] md:border-4",
        ring(s) ? "border-brand" : "border-transparent",
      )}
    >
      <span className={cn("font-semibold md:text-[24px]", pb ? "text-[17px]" : "text-[18px]")}>
        {sideName(s, nameA, nameB)}
      </span>
      <span
        className={cn(
          "font-extrabold leading-none tabular-nums md:text-[200px]",
          pb ? "text-[96px]" : "text-[104px]",
        )}
      >
        {pick ? (s === "A" ? wonA : wonB) : s === "A" ? cur.a : cur.b}
      </span>
      <span
        className={cn(
          "h-5 text-[13px] md:h-[22px] md:text-[15px]",
          server === s ? "font-bold text-brand" : "font-semibold text-muted",
        )}
      >
        {pick ? `rounds won · tap if they won round ${gameNo}` : serveLine(s)}
      </span>
    </button>
  );

  const winnerName = (s: Side | null) => (s ? sideName(s, nameA, nameB) : "");
  let panel: React.ReactNode = null;
  if (view.kind === "published") {
    panel = (
      <PublishedPanel
        headline={`${winnerName(view.winner)} ${agree(winnerName(view.winner), "wins", "win")} the match`}
      />
    );
  } else if (asking && view.kind === "playing") {
    panel = (
      <RetirePanel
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
    panel = (
      <OverPanel
        label={`Round ${gameNo} over`}
        headline={`${winnerName(view.winner)} ${agree(winnerName(view.winner), "takes", "take")} the round`}
        score={pick ? `${wonA} – ${wonB} in rounds` : `${view.last.a} – ${view.last.b}`}
        action={`Start round ${gameNo + 1}`}
        onAction={() => guard("next", () => send({ type: "GAME_END" }))}
      />
    );
  } else if (view.kind === "match-over") {
    panel = (
      <OverPanel
        label={view.retired ? `${winnerName(view.retired)} retired` : "Match over"}
        headline={`${winnerName(view.winner)} ${agree(winnerName(view.winner), "wins", "win")} the match`}
        score={
          view.retired || !view.last
            ? `${gA} – ${gB} in rounds`
            : pick
              ? `${wonA} – ${wonB} in rounds`
              : `${view.last.a} – ${view.last.b}`
        }
        action="Finish & publish result"
        onAction={() => guard("publish", () => send({ type: "PUBLISH" }))}
        note
      />
    );
  }

  const modeSwitch = (web?: boolean) =>
    !fb && !pick && view.kind !== "published" ? (
      <ModeSwitch
        web={web}
        mode={score.mode}
        onChange={(mode) => send({ type: "MODE_CHANGE", mode })}
      />
    ) : null;

  const undo = () => canUndo && guard("undo", () => send({ type: "UNDO" }));

  return (
    <div className="flex h-dvh flex-col bg-white leading-[normal] text-ink md:h-auto">
      <SaveError message={error} />
      <PadHeader
        title={title}
        action={view.kind === "published" ? null : <CantContinueButton onClick={cantContinue} />}
      />
      {/* Phone: round line and mode switch */}
      <div className="flex h-[54px] shrink-0 items-center gap-2.5 px-4 pt-2.5 md:hidden">
        <span className="flex min-w-0 flex-1 items-baseline overflow-hidden whitespace-nowrap text-[13.5px] tabular-nums text-muted">
          {info1 ?? (
            <>
              <span className="shrink-0">
                Round {gameNo} · rounds{" "}
                <b className="text-ink">
                  {gA}–{gB}
                </b>
              </span>
              <span className="ml-1 min-w-0 truncate">· {prevLine}</span>
            </>
          )}
        </span>
        {modeSwitch()}
      </div>

      <main className="flex min-h-0 flex-1 flex-col md:mx-auto md:w-full md:max-w-[1040px] md:flex-none md:gap-5 md:px-8 md:pt-8 md:pb-16">
        {/* Web: top row */}
        <div className="hidden flex-wrap items-center gap-3.5 md:flex">
          <MyMatchesLink />
          <span className="flex-1" />
          <span className="text-[14px] tabular-nums text-muted">
            {title} · Round {gameNo} ·{" "}
            {pb ? `to ${target}, win by 2` : `rounds ${gA}–${gB} · ${prevLine}`}
          </span>
          {modeSwitch(true)}
          {view.kind !== "published" && <CantContinueButton web onClick={cantContinue} />}
        </div>

        {pb && view.kind === "playing" && !asking && (
          <div className="mx-4 mt-3 shrink-0 md:mx-0 md:mt-0">
            {detailed ? (
              <div className="flex items-center justify-between rounded-2xl bg-brand-tint px-4 py-3.5">
                <span>
                  <span className="block text-[12.5px] font-semibold text-brand-dark">
                    Call the score
                  </span>
                  <span className="block text-[30px] font-extrabold tracking-[0.04em] tabular-nums">
                    {call}
                  </span>
                </span>
                {server && (
                  <span className="text-right text-[13px] leading-normal text-ink-2">
                    <b>{serverName}</b> serving
                    <br />
                    server {n} · {servingScore % 2 === 0 ? "right" : "left"} side
                  </span>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-surface px-4 py-3 text-[13.5px] leading-normal text-muted-2">
                Tap the team that won each rally. Only the serving team can score, and the app
                handles that for you.
              </div>
            )}
          </div>
        )}

        {panel ?? (
          <>
            <div
              className={cn(
                "flex min-h-0 flex-1 flex-col px-4 pt-3 md:grid md:h-[440px] md:flex-none md:grid-cols-2 md:gap-4 md:p-0",
                pb ? "gap-2.5" : "gap-2",
              )}
            >
              {card("A")}
              {!pb && (
                <div className="h-[18px] shrink-0 text-center text-[13px] font-bold text-warn md:hidden">
                  {deuce}
                </div>
              )}
              {card("B")}
            </div>
            {!pb && (
              <div className="hidden h-5 text-center text-[14px] font-bold text-warn md:block">
                {deuce}
              </div>
            )}
          </>
        )}

        {/* After "Finish & publish" only an admin can change the result (req §8), so no Undo. */}
        {view.kind !== "published" && (
          <footer className="flex h-20 shrink-0 items-center px-4 md:h-auto md:justify-center md:px-0">
            <UndoButton
              label={undoLabel}
              icon={!pb}
              onClick={undo}
              className="flex-1 md:min-w-60 md:flex-none"
            />
          </footer>
        )}
      </main>
    </div>
  );
}
