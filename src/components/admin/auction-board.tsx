"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cricketAuctionStep, deleteCricketAuction, startCricketAuction } from "@/lib/admin-actions";
import {
  bidStep,
  canBid,
  maxBid,
  nextBid,
  nextUp,
  purse,
  squadSize,
  topBid,
  type Auction,
  type AuctionAction,
} from "@/lib/cricket/auction";
import { cn } from "@/lib/cn";
import { NAME_FIT } from "@/components/ui/fit";

type Person = { id: string; name: string };

const INPUT =
  "h-12 min-w-0 rounded-[10px] border border-border-strong bg-white px-3 text-[15px] font-medium text-ink md:h-11";
const PRIMARY =
  "inline-flex h-12 items-center justify-center rounded-xl bg-brand px-5 text-[15px] font-bold text-white disabled:opacity-50 md:h-11";
const SECONDARY =
  "inline-flex h-12 items-center justify-center rounded-xl border border-border-strong bg-white px-4 text-[14.5px] font-semibold text-ink disabled:opacity-50 md:h-11";

/** Admin-Auction, before it starts: teams, captains, purse, base price and squad size. */
export function AuctionSetup(props: {
  gameId: string;
  people: Person[];
  defaults: { budget: number; basePrice: number; squad: number; teams: number; captains: string[] };
}) {
  const router = useRouter();
  const [count, setCount] = useState(props.defaults.teams);
  const [teams, setTeams] = useState(() =>
    Array.from({ length: props.defaults.teams }, (_, i) => ({
      name: `Team ${i + 1}`,
      captain: props.defaults.captains[i] ?? "",
    })),
  );
  const [budget, setBudget] = useState(String(props.defaults.budget));
  const [base, setBase] = useState(String(props.defaults.basePrice));
  const [squad, setSquad] = useState(String(props.defaults.squad));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function resize(n: number) {
    const c = Math.max(2, Math.min(16, n || 2));
    setCount(c);
    setTeams((t) =>
      c > t.length
        ? [
            ...t,
            ...Array.from({ length: c - t.length }, (_, i) => ({
              name: `Team ${t.length + i + 1}`,
              captain: props.defaults.captains[t.length + i] ?? "",
            })),
          ]
        : t.slice(0, c),
    );
  }

  function go() {
    setError(null);
    start(async () => {
      const r = await startCricketAuction({
        gameId: props.gameId,
        settings: { budget: Number(budget), basePrice: Number(base), squad: Number(squad) },
        teams,
      });
      if (r?.error) setError(r.error);
      else router.refresh();
    });
  }

  const taken = new Set(teams.map((t) => t.captain).filter(Boolean));
  return (
    <div className="flex flex-col gap-6 md:gap-7">
      <section aria-labelledby="a-teams" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <h2 id="a-teams" className="m-0 flex-1 text-[17px] font-bold md:text-[18px]">
            Teams and captains
          </h2>
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
            How many teams
            <input
              type="number"
              inputMode="numeric"
              min={2}
              max={16}
              value={count}
              onChange={(e) => resize(Number(e.target.value))}
              className={cn(INPUT, "w-28")}
            />
          </label>
        </div>
        <p className="m-0 -mt-1 text-[13.5px] text-muted">
          Each captain leads a team and doesn&apos;t cost points. Those who said they&apos;d run a
          team come first.
        </p>
        <ul className="m-0 grid list-none gap-2.5 p-0 md:grid-cols-2">
          {teams.map((t, i) => (
            <li key={i} className="flex flex-col gap-2 rounded-[14px] border border-border p-3.5">
              <label className="sr-only" htmlFor={`a-team-${i}`}>
                Team {i + 1} name
              </label>
              <input
                id={`a-team-${i}`}
                value={t.name}
                maxLength={40}
                onChange={(e) =>
                  setTeams(teams.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))
                }
                className={cn(INPUT, "font-bold")}
              />
              <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                Captain
                <select
                  value={t.captain}
                  aria-label={`Captain of team ${i + 1}`}
                  onChange={(e) =>
                    setTeams(teams.map((x, j) => (j === i ? { ...x, captain: e.target.value } : x)))
                  }
                  className={INPUT}
                >
                  <option value="">Pick a captain</option>
                  {props.people.map((p) => (
                    <option
                      key={p.id}
                      value={p.id}
                      disabled={taken.has(p.id) && p.id !== t.captain}
                    >
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="a-rules" className="flex flex-col gap-3">
        <h2 id="a-rules" className="m-0 text-[17px] font-bold md:text-[18px]">
          Points and squads
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {(
            [
              ["Purse per team", budget, setBudget, "points"],
              ["Base price", base, setBase, "points"],
              ["Players per team", squad, setSquad, "with the captain"],
            ] as const
          ).map(([label, value, set, unit]) => (
            <label key={label} className="flex flex-col gap-1.5 text-[13px] font-semibold">
              {label}
              <span className="flex items-center gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  value={value}
                  onChange={(e) => set(e.target.value)}
                  className={cn(INPUT, "w-32")}
                />
                <span className="text-[13px] font-normal text-muted">{unit}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="m-0 text-[13.5px] leading-[1.55] text-muted">
          Every player starts at the base price. Bids go up 10 points at a time below 200, then 25.
          A team always keeps enough points to fill its squad at the base price. Players nobody buys
          come back once at the end; after that, you can still place them in set-up.
        </p>
      </section>

      {error && (
        <p role="alert" className="m-0 text-sm font-semibold text-live-dark">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <button type="button" onClick={go} disabled={pending} className={PRIMARY}>
          Start the auction
        </button>
        <span className="text-[13px] text-muted md:ml-2">
          {props.people.length} signed up · {props.people.length - teams.length} to bid for
        </span>
      </div>
    </div>
  );
}

/** The live board: the admin's controls, or (readOnly) the room's view of it. */
export function AuctionBoard(props: {
  gameId: string;
  auction: Auction;
  version: number;
  people: Person[];
  readOnly?: boolean;
  setupHref?: string;
}) {
  const router = useRouter();
  const a = props.auction;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const name = (id: string) => props.people.find((p) => p.id === id)?.name ?? "Someone";

  function step(action: AuctionAction) {
    setError(null);
    start(async () => {
      const r = await cricketAuctionStep({ gameId: props.gameId, version: props.version, action });
      if (r?.error) setError(r.error);
      router.refresh();
    });
  }
  function startOver() {
    start(async () => {
      const r = await deleteCricketAuction(props.gameId);
      if (r?.error) setError(r.error);
      router.refresh();
    });
  }

  const top = topBid(a);
  const waiting = a.lots.filter((l) => l.status === "WAITING");
  const unsold = a.lots.filter((l) => l.status === "UNSOLD");
  const sold = a.lots.filter((l) => l.status === "SOLD").length;
  const up = nextUp(a);
  const done = a.status === "DONE";

  const upNow = a.current && (
    <section
      aria-labelledby="up-now"
      className="flex flex-col gap-3 rounded-3xl bg-brand-tint p-4 md:rounded-[28px] md:p-6"
    >
      <span id="up-now" className="text-[13px] font-semibold text-brand-dark">
        Up for bids · base {a.settings.basePrice}
      </span>
      <span className="text-[32px] leading-tight font-extrabold tracking-[-0.02em] md:text-[40px]">
        {name(a.current.id)}
      </span>
      <span className="text-[16px] font-semibold tabular-nums md:text-[18px]">
        {top ? `${a.teams[top.team]!.name} · ${top.amount} points` : "No bids yet"}
      </span>
      {!props.readOnly && (
        <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-2.5">
            {a.teams.map((t, i) => {
              const can = canBid(a, i);
              return (
                <button
                  key={i}
                  type="button"
                  disabled={pending || !can.ok}
                  onClick={() => step({ type: "BID", team: i })}
                  className="flex min-h-[60px] touch-manipulation flex-col items-start justify-center rounded-[14px] border border-border-strong bg-white px-3.5 py-2 text-left text-ink disabled:border-border disabled:text-muted"
                >
                  <span className={cn("text-[15px] font-bold", NAME_FIT)}>{t.name}</span>
                  <span className="text-[13px] tabular-nums">
                    {can.ok ? `Bid ${nextBid(a)}` : can.why}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-col gap-2 md:flex-row md:flex-wrap">
            <button
              type="button"
              disabled={pending || !top}
              onClick={() => step({ type: "SELL" })}
              className={PRIMARY}
            >
              {top ? `Sold to ${a.teams[top.team]!.name} for ${top.amount}` : "Sold"}
            </button>
            <button
              type="button"
              disabled={pending || !!top}
              onClick={() => step({ type: "PASS" })}
              className={SECONDARY}
            >
              Nobody bids · unsold
            </button>
            <button
              type="button"
              disabled={pending || !top}
              onClick={() => step({ type: "UNDO_BID" })}
              className={SECONDARY}
            >
              Take back the last bid
            </button>
          </div>
          <p className="m-0 text-[13px] text-muted">
            Next bid {nextBid(a)} · then up {bidStep(nextBid(a))} at a time
          </p>
        </>
      )}
    </section>
  );

  const between = !a.current && !done && (
    <section
      aria-labelledby="next-up"
      className="flex flex-col gap-3 rounded-3xl bg-surface p-4 md:rounded-[28px] md:p-6"
    >
      <span id="next-up" className="text-[13px] font-semibold text-muted">
        {up ? (a.round === 2 ? "Second go for the unsold" : "Up next") : "Everyone has come up"}
      </span>
      <span className="text-[26px] leading-tight font-extrabold md:text-[32px]">
        {up ? name(up) : unsold.length ? `${unsold.length} unsold` : "All players placed"}
      </span>
      {!props.readOnly && (
        <div className="flex flex-col gap-2 md:flex-row md:flex-wrap">
          {up && (
            <button
              type="button"
              disabled={pending}
              onClick={() => step({ type: "CALL", id: up })}
              className={PRIMARY}
            >
              Call up {name(up)}
            </button>
          )}
          {!up && unsold.length > 0 && a.round === 1 && (
            <button
              type="button"
              disabled={pending}
              onClick={() => step({ type: "BRING_BACK" })}
              className={PRIMARY}
            >
              Bring back the {unsold.length} unsold
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => step({ type: "FINISH" })}
            className={up ? SECONDARY : PRIMARY}
          >
            Finish the auction
          </button>
        </div>
      )}
    </section>
  );

  const finished = done && (
    <section
      aria-labelledby="done"
      className="flex flex-col gap-3 rounded-3xl bg-surface p-4 md:rounded-[28px] md:p-6"
    >
      <span id="done" className="text-[26px] font-extrabold md:text-[30px]">
        Auction done
      </span>
      <span className="text-[14px] text-muted">
        {sold} bought · {unsold.length + waiting.length} not in a team yet
        {props.readOnly ? "" : ": you can place them in set-up"}
      </span>
      {!props.readOnly && (
        <div className="flex flex-col gap-2 md:flex-row md:flex-wrap">
          {props.setupHref && (
            <Link href={props.setupHref} className={cn(PRIMARY, "no-underline hover:text-white")}>
              Use these teams in set-up
            </Link>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => step({ type: "REOPEN" })}
            className={SECONDARY}
          >
            Reopen the auction
          </button>
        </div>
      )}
    </section>
  );

  return (
    <div className="flex flex-col gap-6 md:gap-7">
      <p className="m-0 text-[14px] text-muted tabular-nums">
        {done ? "Done" : a.round === 2 ? "Second go for the unsold" : "Round 1"} · {sold} bought ·{" "}
        {waiting.length} waiting · {unsold.length} unsold
      </p>
      {error && (
        <p role="alert" className="m-0 text-sm font-semibold text-live-dark">
          {error}
        </p>
      )}
      {upNow}
      {between}
      {finished}

      <section aria-labelledby="purses" className="flex flex-col gap-3">
        <h2 id="purses" className="m-0 text-[17px] font-bold md:text-[18px]">
          Teams
        </h2>
        <ul className="m-0 grid list-none gap-2.5 p-0 md:grid-cols-2 lg:grid-cols-3">
          {a.teams.map((t, i) => {
            const bought = a.lots.filter((l) => l.status === "SOLD" && l.team === i);
            return (
              <li key={i} className="flex flex-col gap-2 rounded-[14px] border border-border p-3.5">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-[16px] font-bold">{t.name}</span>
                  <span className="text-[13px] text-muted tabular-nums">
                    {squadSize(a, i)}/{a.settings.squad} players
                  </span>
                </span>
                <span className="text-[13.5px] text-muted-2 tabular-nums">
                  {purse(a, i)} of {a.settings.budget} points left
                  {!done && squadSize(a, i) < a.settings.squad
                    ? ` · bids up to ${Math.max(0, maxBid(a, i))}`
                    : ""}
                </span>
                <ul className="m-0 flex list-none flex-col p-0 text-[14px]">
                  <li className="flex justify-between gap-2 border-t border-divider py-1.5">
                    <span className="font-semibold">{name(t.captain)}</span>
                    <span className="text-muted">Captain</span>
                  </li>
                  {bought.map((l) => (
                    <li
                      key={l.id}
                      className="flex justify-between gap-2 border-t border-divider py-1.5"
                    >
                      <span>{name(l.id)}</span>
                      <span className="text-muted tabular-nums">{l.price}</span>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </section>

      {(waiting.length > 0 || unsold.length > 0) && (
        <section aria-labelledby="pool" className="flex flex-col gap-3">
          <h2 id="pool" className="m-0 text-[17px] font-bold md:text-[18px]">
            Players
          </h2>
          <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {[...waiting, ...unsold].map((l) => (
              <li
                key={l.id}
                className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-surface px-3.5 py-2"
              >
                <span className="min-w-0 truncate text-[14.5px] font-semibold">{name(l.id)}</span>
                {l.status === "UNSOLD" ? (
                  <span className="text-[13px] text-muted">Unsold</span>
                ) : props.readOnly || done || a.current ? (
                  <span className="text-[13px] text-muted">Waiting</span>
                ) : (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => step({ type: "CALL", id: l.id })}
                    aria-label={`Call up ${name(l.id)}`}
                    className="h-10 rounded-[10px] border border-border-strong bg-white px-3 text-[13.5px] font-semibold"
                  >
                    Call up
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!props.readOnly &&
        (asking ? (
          <div
            role="alert"
            className="flex flex-col gap-2.5 rounded-xl border border-warn-border bg-warn-bg p-3.5 text-[14px] md:flex-row md:items-center"
          >
            <span className="flex-1">
              Start over? Every bid and purchase goes; the sign-ups stay.
            </span>
            <button type="button" disabled={pending} onClick={startOver} className={SECONDARY}>
              Yes, start over
            </button>
            <button type="button" onClick={() => setAsking(false)} className={SECONDARY}>
              Keep the auction
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="h-11 self-start text-[14px] font-semibold text-muted-2"
          >
            Start over
          </button>
        ))}
    </div>
  );
}
