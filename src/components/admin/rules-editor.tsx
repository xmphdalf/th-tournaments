"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { cn } from "@/lib/cn";
import { saveGameRules } from "@/lib/admin-actions";
import { LIMITS, type GameRules, type RuleSport, type Stage } from "@/lib/scoring/rules";

// No mock of its own (decided 8 Dec, requirements §13): Admin-NewGame's "Rules & scoring" row
// opens it ("Edit"), with the carrom pad's − / + steppers and the set-up page's rows.

const STAGE: Record<Stage, string> = {
  group: "Group and league matches",
  knockout: "Knockout matches",
  semi: "Semi-finals",
  final: "Final",
};

function Stepper({
  label,
  value,
  shown,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  shown: string;
  min: number;
  max: number;
  step?: number;
  onChange: (n: number) => void;
}) {
  // aria-disabled, not disabled, so focus stays on the button at a limit.
  const btn =
    "size-11 flex-none touch-manipulation rounded-xl border border-border-strong bg-white text-[20px] font-semibold text-ink aria-disabled:text-placeholder";
  const low = value - step < min;
  const high = value + step > max;
  return (
    <div className="flex flex-none items-center gap-1">
      <button
        type="button"
        aria-label={`Lower ${label}`}
        aria-disabled={low}
        onClick={() => !low && onChange(value - step)}
        className={btn}
      >
        −
      </button>
      <output
        aria-live="polite"
        className="w-[72px] text-center text-[15px] font-semibold tabular-nums md:w-[84px]"
      >
        {shown}
      </output>
      <button
        type="button"
        aria-label={`Raise ${label}`}
        aria-disabled={high}
        onClick={() => !high && onChange(value + step)}
        className={btn}
      >
        +
      </button>
    </div>
  );
}

function Row({
  title,
  hint,
  stack = false,
  labelId,
  children,
}: {
  title: string;
  hint?: string;
  /** Phone: the control goes under the title (wide controls). */
  stack?: boolean;
  /** The control labels itself with `${labelId}-t` (a radiogroup), so the row adds no group. */
  labelId?: string;
  children: React.ReactNode;
}) {
  const auto = useId();
  const id = labelId ?? auto;
  return (
    <div
      className={cn(
        "flex justify-between gap-3 border-t border-divider py-3 first:border-t-0 md:items-center md:gap-4 md:py-3.5",
        stack ? "flex-col items-stretch md:flex-row" : "items-center",
      )}
    >
      <span className="min-w-0 flex-1">
        <span id={`${id}-t`} className="block text-[14.5px] font-semibold md:text-[15px]">
          {title}
        </span>
        {hint && (
          <span id={`${id}-h`} className="mt-0.5 block text-[13px] text-muted">
            {hint}
          </span>
        )}
      </span>
      {labelId ? (
        children
      ) : (
        <div
          role="group"
          aria-labelledby={`${id}-t`}
          aria-describedby={hint ? `${id}-h` : undefined}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * The rules editor. In set-up it opens in place of the rules line; after fixtures it's its own
 * page. Saving reaches only matches not started (§13); live and done ones keep their rules.
 */
export function RulesEditor({
  gameId,
  sport,
  initial,
  stages,
  notStarted,
  started = 0,
  onClose,
  doneHref,
}: {
  gameId: string;
  sport: RuleSport;
  initial: GameRules;
  /** Which best-of rows to show: the format's stages (all three before a format is fixed). */
  stages: Stage[];
  /** Matches that will take the new rules (null before fixtures exist). */
  notStarted: number | null;
  /** Matches live or done, which keep their rules. */
  started?: number;
  onClose?: () => void;
  /** After saving on the rules page, go back here. */
  doneHref?: string;
}) {
  const router = useRouter();
  const [r, setR] = useState<GameRules>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const [lo, hi] = LIMITS.target[sport];
  const goals = sport === "FOOSBALL";
  const first = useRef<HTMLDivElement>(null);
  // Opened in place of "Edit": move focus into it, so keyboard users aren't left on nothing.
  const inPlace = Boolean(onClose);
  useEffect(() => {
    if (inPlace) first.current?.querySelector("button")?.focus();
  }, [inPlace]);

  const setTarget = (target: number) =>
    setR((x) => ({
      ...x,
      target,
      // Keep the linked rules sensible as the target moves.
      deciderCap:
        x.deciderCap === undefined
          ? undefined
          : Math.max(target + 1, x.deciderCap + target - x.target),
      queenLimit:
        x.queenLimit === undefined
          ? undefined
          : Math.max(1, Math.min(target, x.queenLimit + target - x.target)),
    }));
  const bestOfShown = (n: number) => (n === 1 ? "1 round" : `Best of ${n}`);

  function save() {
    setError(null);
    start(async () => {
      const res = await saveGameRules(gameId, r);
      if (res?.error) {
        setError(res.error);
        return;
      }
      if (doneHref) router.push(doneHref);
      else {
        router.refresh();
        onClose?.();
      }
    });
  }

  const button =
    notStarted === null
      ? "Save rules"
      : notStarted === 0
        ? "Save rules"
        : `Save · ${notStarted} ${notStarted === 1 ? "match" : "matches"} not started`;

  return (
    <div className="flex flex-col gap-4">
      <div ref={first} className="rounded-[14px] border border-border px-4 py-1 md:px-[18px]">
        {sport === "CARROM" && (
          <Row
            title="Scoring"
            stack
            labelId="carrom-scoring"
            hint={
              r.pickWinner
                ? "The scorer picks who won each round"
                : "Boards, coins, queen and fouls count to a total"
            }
          >
            <div
              role="radiogroup"
              aria-labelledby="carrom-scoring-t"
              aria-describedby="carrom-scoring-h"
              className="grid grid-cols-2 gap-1 rounded-xl bg-chip p-1 md:flex"
            >
              {(
                [
                  [true, "Pick the winner"],
                  [false, "Count points"],
                ] as const
              ).map(([v, text]) => (
                <button
                  key={text}
                  type="button"
                  role="radio"
                  aria-checked={Boolean(r.pickWinner) === v}
                  onClick={() => setR((x) => ({ ...x, pickWinner: v }))}
                  className={cn(
                    "h-11 touch-manipulation rounded-[9px] px-3 text-sm font-semibold",
                    Boolean(r.pickWinner) === v
                      ? "bg-white text-brand shadow-[0_1px_2px_rgba(31,34,51,0.1)]"
                      : "text-muted-2",
                  )}
                >
                  {text}
                </button>
              ))}
            </div>
          </Row>
        )}
        {sport === "CRICKET" && (
          <>
            <Row title="Overs per innings" hint="A tie goes to a super over: one over a side">
              <Stepper
                label="Overs per innings"
                value={r.target}
                shown={String(r.target)}
                min={lo}
                max={hi}
                onChange={(target) => setR((x) => ({ ...x, target }))}
              />
            </Row>
            <Row title="Players per side" hint="Who bat. A team can have more in its squad">
              <Stepper
                label="Players per side"
                value={r.players ?? 8}
                shown={String(r.players ?? 8)}
                min={LIMITS.players[0]}
                max={LIMITS.players[1]}
                onChange={(players) => setR((x) => ({ ...x, players }))}
              />
            </Row>
            <Row title="Overs per bowler" hint="Most overs one bowler can bowl in an innings">
              <Stepper
                label="Overs per bowler"
                value={r.bowlerOvers ?? 0}
                shown={r.bowlerOvers ? String(r.bowlerOvers) : "No limit"}
                min={LIMITS.bowlerOvers[0]}
                max={Math.min(LIMITS.bowlerOvers[1], r.target)}
                onChange={(bowlerOvers) => setR((x) => ({ ...x, bowlerOvers }))}
              />
            </Row>
            <Row
              title="Last batter"
              stack
              labelId="cricket-last"
              hint={
                r.lastBatter
                  ? "Bats on alone once everyone else is out"
                  : "The innings ends when one batter is left"
              }
            >
              <div
                role="radiogroup"
                aria-labelledby="cricket-last-t"
                aria-describedby="cricket-last-h"
                className="grid grid-cols-2 gap-1 rounded-xl bg-chip p-1 md:flex"
              >
                {(
                  [
                    [false, "All out"],
                    [true, "Bats alone"],
                  ] as const
                ).map(([v, text]) => (
                  <button
                    key={text}
                    type="button"
                    role="radio"
                    aria-checked={Boolean(r.lastBatter) === v}
                    onClick={() => setR((x) => ({ ...x, lastBatter: v }))}
                    className={cn(
                      "h-11 touch-manipulation rounded-[9px] px-3 text-sm font-semibold",
                      Boolean(r.lastBatter) === v
                        ? "bg-white text-brand shadow-[0_1px_2px_rgba(31,34,51,0.1)]"
                        : "text-muted-2",
                    )}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </Row>
          </>
        )}
        {!r.pickWinner && sport !== "CRICKET" && (
          <Row
            title={goals ? "Goals to win a round" : "Points to win a round"}
            hint={
              sport === "TABLE_TENNIS" || sport === "PICKLEBALL" ? "Always won by 2" : undefined
            }
          >
            <Stepper
              label={goals ? "Goals to win a round" : "Points to win a round"}
              value={r.target}
              shown={String(r.target)}
              min={lo}
              max={hi}
              onChange={setTarget}
            />
          </Row>
        )}
        {r.deciderCap !== undefined && (
          <Row title="Decider max" hint="The deciding round is won by 2, up to this score">
            <Stepper
              label="Decider max"
              value={r.deciderCap}
              shown={String(r.deciderCap)}
              min={r.target + 1}
              max={r.target + 10}
              onChange={(deciderCap) => setR((x) => ({ ...x, deciderCap }))}
            />
          </Row>
        )}
        {r.queenLimit !== undefined && !r.pickWinner && (
          <Row title="Queen counts below" hint={`No queen points at ${r.queenLimit} or more`}>
            <Stepper
              label="Queen counts below"
              value={r.queenLimit}
              shown={String(r.queenLimit)}
              min={1}
              max={r.target}
              onChange={(queenLimit) => setR((x) => ({ ...x, queenLimit }))}
            />
          </Row>
        )}
        {(sport === "CRICKET" ? [] : stages).map((s) => (
          <Row key={s} title={STAGE[s]}>
            <Stepper
              label={STAGE[s]}
              value={r.bestOf[s]}
              shown={bestOfShown(r.bestOf[s])}
              min={LIMITS.bestOf[0]}
              max={LIMITS.bestOf[1]}
              step={2}
              onChange={(n) => setR((x) => ({ ...x, bestOf: { ...x.bestOf, [s]: n } }))}
            />
          </Row>
        ))}
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
        <span
          aria-live="polite"
          className={cn(
            "flex-1 text-[13.5px] md:text-[14px]",
            error ? "text-live-dark" : "text-muted",
          )}
        >
          {error ??
            (started > 0
              ? `${started} ${started === 1 ? "match is" : "matches are"} live or decided and ${started === 1 ? "keeps its" : "keep their"} rules.`
              : "")}
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="hidden h-11 items-center rounded-[10px] border border-border-strong bg-white px-4 text-sm font-semibold text-ink md:inline-flex"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="flex h-14 items-center justify-center rounded-[14px] bg-brand px-5 text-base font-bold text-white hover:bg-brand-dark disabled:opacity-50 md:inline-flex md:h-11 md:rounded-[10px] md:text-sm"
        >
          {button}
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 items-center justify-center text-sm font-semibold text-muted md:hidden"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
