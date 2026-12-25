"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { cricketAuctionStep, deleteCricketAuction, startCricketAuction } from "@/lib/admin-actions";
import { auctionTick, captainBid, toggleShortlist } from "@/lib/auction-actions";
import {
  bidStep,
  canBid,
  maxBid,
  modeOf,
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
export type AuctionPlayer = Person & {
  owner: boolean;
  matches: number;
  runs: number;
  wickets: number;
  best: string;
  sr: string;
};

const INPUT =
  "h-12 min-w-0 rounded-[10px] border border-border-strong bg-white px-3 text-[15px] font-medium text-ink md:h-11";
const PRIMARY =
  "inline-flex h-12 items-center justify-center rounded-xl bg-brand px-5 text-[15px] font-bold text-white disabled:opacity-50 md:h-11";
const SECONDARY =
  "inline-flex h-12 items-center justify-center rounded-xl border border-border-strong bg-white px-4 text-[14.5px] font-semibold text-ink disabled:opacity-50 md:h-11";

/** Admin-Auction, before it starts: who bids, teams, captains, purse, base price, squad size. */
export function AuctionSetup(props: {
  gameId: string;
  people: Person[];
  defaults: {
    mode: "HOST" | "CAPTAINS";
    openSeconds: number;
    bidSeconds: number;
    budget: number;
    basePrice: number;
    squad: number;
    teams: number;
    captains: string[];
  };
}) {
  const router = useRouter();
  const [mode, setMode] = useState(props.defaults.mode);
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
  const [open, setOpen] = useState(String(props.defaults.openSeconds));
  const [after, setAfter] = useState(String(props.defaults.bidSeconds));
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
        settings: {
          mode,
          budget: Number(budget),
          basePrice: Number(base),
          squad: Number(squad),
          ...(mode === "CAPTAINS" ? { openSeconds: Number(open), bidSeconds: Number(after) } : {}),
        },
        teams,
      });
      if (r?.error) setError(r.error);
      else router.refresh();
    });
  }

  const taken = new Set(teams.map((t) => t.captain).filter(Boolean));
  const number = (label: string, value: string, set: (v: string) => void, unit: string) => (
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
  );
  return (
    <div className="flex flex-col gap-6 md:gap-7">
      <section aria-labelledby="a-mode" className="flex flex-col gap-3">
        <h2 id="a-mode" className="m-0 text-[17px] font-bold md:text-[18px]">
          Who bids?
        </h2>
        <div role="radiogroup" aria-labelledby="a-mode" className="grid gap-2 md:grid-cols-2">
          {(
            [
              [
                "CAPTAINS",
                "Captains bid on their phones",
                "Each captain opens the auction and taps Bid. A player is up for a set time, and every bid starts the clock again.",
              ],
              [
                "HOST",
                "A host takes the bids",
                "You call each player up and tap in the bids from the room, then sell.",
              ],
            ] as const
          ).map(([m, title, line]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                "rounded-[14px] px-4 py-3.5 text-left text-ink",
                mode === m
                  ? "border-2 border-brand bg-select-bg"
                  : "border border-border-strong bg-white",
              )}
            >
              <b className="block text-[15px]">{title}</b>
              <span className="mt-0.5 block text-[13px] text-muted">{line}</span>
            </button>
          ))}
        </div>
        {mode === "CAPTAINS" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {number("Time for the first bid", open, setOpen, "seconds")}
            {number("Time after each bid", after, setAfter, "seconds")}
          </div>
        )}
      </section>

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
          {number("Purse per team", budget, setBudget, "points")}
          {number("Base price", base, setBase, "points")}
          {number("Players per team", squad, setSquad, "with the captain")}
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

/** Seconds left until `endsAt`, ticking, for a captains' auction. */
function useSecondsLeft(endsAt: number | undefined) {
  // No clock until the page is in the browser: the server's time would never match.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!endsAt) return;
    const tickNow = () => setNow(Date.now());
    const first = setTimeout(tickNow, 0);
    const t = setInterval(tickNow, 250);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [endsAt]);
  return endsAt && now !== null ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : null;
}

/**
 * Keeps a captains' auction moving and everyone's screen current: every 2 seconds the server
 * applies a clock that ran out, and the page reads the auction again.
 */
function useLiveAuction(gameId: string, on: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!on) return;
    const t = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      await auctionTick(gameId);
      router.refresh();
    }, 2000);
    return () => clearInterval(t);
  }, [gameId, on, router]);
}

/**
 * The live board. The admin's controls; or (readOnly) the room's view of it, where a captain in
 * a captains' auction also gets their own Bid button.
 */
export function AuctionBoard(props: {
  gameId: string;
  auction: Auction;
  version: number;
  people: Person[];
  readOnly?: boolean;
  setupHref?: string;
  /** The viewer's team when they're a captain (-1 otherwise). */
  myTeam?: number;
  shortlist?: string[];
}) {
  const router = useRouter();
  const a = props.auction;
  const captains = modeOf(a) === "CAPTAINS";
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const name = (id: string) => props.people.find((p) => p.id === id)?.name ?? "Someone";
  const left = useSecondsLeft(a.current?.endsAt);
  useLiveAuction(props.gameId, captains && a.status === "LIVE");

  function step(action: AuctionAction) {
    setError(null);
    start(async () => {
      const r = await cricketAuctionStep({ gameId: props.gameId, version: props.version, action });
      if (r?.error) setError(r.error);
      router.refresh();
    });
  }
  function bidAsCaptain() {
    if (!a.current) return;
    setError(null);
    const amount = nextBid(a);
    const playerId = a.current.id;
    start(async () => {
      const r = await captainBid({ gameId: props.gameId, playerId, amount });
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
  const host = !props.readOnly;
  const mine = props.myTeam ?? -1;
  const starred = new Set(props.shortlist ?? []);

  const clock =
    captains && a.current ? (
      a.paused ? (
        <span className="text-[15px] font-bold text-warn">Paused</span>
      ) : left !== null ? (
        <span
          role="timer"
          aria-label={`${left} seconds left`}
          className={cn(
            "text-[15px] font-bold tabular-nums",
            left <= 5 ? "text-live-dark" : "text-ink-2",
          )}
        >
          0:{String(left).padStart(2, "0")} left
        </span>
      ) : null
    ) : null;

  const upNow = a.current && (
    <section
      aria-labelledby="up-now"
      className="flex flex-col gap-3 rounded-3xl bg-brand-tint p-4 md:rounded-[28px] md:p-6"
    >
      <span className="flex items-center justify-between gap-3">
        <span id="up-now" className="text-[13px] font-semibold text-brand-dark">
          Up for bids · base {a.settings.basePrice}
        </span>
        {clock}
      </span>
      <span className="text-[32px] leading-tight font-extrabold tracking-[-0.02em] md:text-[40px]">
        {name(a.current.id)}
        {starred.has(a.current.id) && (
          <span className="ml-2 align-middle text-[13px] font-bold text-brand">
            ★ On your shortlist
          </span>
        )}
      </span>
      <span className="text-[16px] font-semibold tabular-nums md:text-[18px]">
        {top ? `Highest bid: ${a.teams[top.team]!.name} · ${top.amount} points` : "No bids yet"}
      </span>

      {/* A captain's own bid, from their phone. */}
      {props.readOnly && captains && mine >= 0 && !done && (
        <div className="flex flex-col gap-2 rounded-2xl bg-white p-3.5">
          <span className="text-[14px] text-muted-2 tabular-nums">
            {a.teams[mine]!.name} · {purse(a, mine)} points left · {squadSize(a, mine)}/
            {a.settings.squad} players
          </span>
          {(() => {
            const can = canBid(a, mine);
            return (
              <button
                type="button"
                disabled={pending || !can.ok || !!a.paused}
                onClick={bidAsCaptain}
                className={cn(PRIMARY, "h-14 text-[17px]")}
              >
                {a.paused
                  ? "Paused"
                  : can.ok
                    ? `Bid ${nextBid(a)} for ${a.teams[mine]!.name}`
                    : can.why === "Highest bid"
                      ? "You have the highest bid"
                      : can.why}
              </button>
            );
          })()}
        </div>
      )}

      {host && (
        <>
          <div className="flex flex-col gap-2 rounded-2xl bg-white/70 p-3 md:p-3.5">
            <span className="text-[13.5px] font-semibold text-ink-2">
              {captains
                ? `Captains bid from their phones. To bid ${nextBid(a)} for a team here:`
                : `Who bids ${nextBid(a)}?`}
            </span>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-2.5">
              {a.teams.map((t, i) => {
                const can = canBid(a, i);
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={pending || !can.ok || !!a.paused}
                    onClick={() => step({ type: "BID", team: i })}
                    aria-label={can.ok ? `${t.name} bids ${nextBid(a)}` : `${t.name}: ${can.why}`}
                    className="flex min-h-[56px] touch-manipulation flex-col items-start justify-center rounded-[14px] border border-border-strong bg-white px-3.5 py-2 text-left text-ink disabled:border-border disabled:text-muted"
                  >
                    <span className={cn("text-[15px] font-bold", NAME_FIT)}>{t.name}</span>
                    <span className="text-[13px] tabular-nums">
                      {can.ok ? `bids ${nextBid(a)}` : can.why}
                    </span>
                  </button>
                );
              })}
            </div>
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
            {captains && (
              <button
                type="button"
                disabled={pending}
                onClick={() => step({ type: a.paused ? "RESUME" : "PAUSE" })}
                className={SECONDARY}
              >
                {a.paused ? "Carry on" : "Pause"}
              </button>
            )}
          </div>
          <p className="m-0 text-[13px] text-muted">
            {captains
              ? "Bidding closes by itself when the clock runs out. You can also close it now."
              : `Then up ${bidStep(nextBid(a))} at a time.`}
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
        {a.paused
          ? "Paused"
          : up
            ? a.round === 2
              ? "Second go for the unsold"
              : "Up next"
            : "Everyone has come up"}
      </span>
      <span className="text-[26px] leading-tight font-extrabold md:text-[32px]">
        {up ? name(up) : unsold.length ? `${unsold.length} unsold` : "All players placed"}
      </span>
      {host && (
        <div className="flex flex-col gap-2 md:flex-row md:flex-wrap">
          {captains && a.paused && (
            <button
              type="button"
              disabled={pending}
              onClick={() => step({ type: "RESUME" })}
              className={PRIMARY}
            >
              Carry on
            </button>
          )}
          {!captains && up && (
            <button
              type="button"
              disabled={pending}
              onClick={() => step({ type: "CALL", id: up })}
              className={PRIMARY}
            >
              Call up {name(up)}
            </button>
          )}
          {!captains && !up && unsold.length > 0 && a.round === 1 && (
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
            className={up || captains ? SECONDARY : PRIMARY}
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
      {host && (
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
        {captains ? "Captains bid" : "Host takes bids"} ·{" "}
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
              <li
                key={i}
                className={cn(
                  "flex flex-col gap-2 rounded-[14px] border p-3.5",
                  i === mine ? "border-brand" : "border-border",
                )}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-[16px] font-bold">
                    {t.name}
                    {i === mine && <span className="ml-2 text-[12px] text-brand">Your team</span>}
                  </span>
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

      {host &&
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

/**
 * The players going into the auction (25 Dec), before it starts and while it runs: what each has
 * done in this app, where they stand, and the viewer's own shortlist (nobody else sees it). A
 * host's auction lets the admin call a waiting player up from here.
 */
export function AuctionPlayers(props: {
  gameId: string;
  players: AuctionPlayer[];
  shortlist: string[];
  canShortlist: boolean;
  auction: Auction | null;
  version: number;
  /** The admin running a host's auction: Call up buttons. */
  host?: boolean;
}) {
  const router = useRouter();
  const [mine, setMine] = useState(() => new Set(props.shortlist));
  const [only, setOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const a = props.auction;
  const captainOf = new Map(a?.teams.map((t) => [t.captain, t.name]) ?? []);
  const lot = new Map(a?.lots.map((l) => [l.id, l]) ?? []);
  const where = (id: string) => {
    if (!a) return null;
    if (captainOf.has(id)) return `Captain · ${captainOf.get(id)}`;
    const l = lot.get(id);
    if (a.current?.id === id) return "Up for bids";
    if (l?.status === "SOLD") return `${a.teams[l.team!]?.name} · ${l.price}`;
    if (l?.status === "UNSOLD") return "Unsold";
    return "Waiting";
  };
  const shown = props.players.filter(
    (p) =>
      (!only || mine.has(p.id)) &&
      (!query.trim() || p.name.toLowerCase().includes(query.trim().toLowerCase())),
  );

  function star(id: string) {
    setError(null);
    const next = new Set(mine);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setMine(next);
    start(async () => {
      const r = await toggleShortlist({ gameId: props.gameId, playerId: id });
      if (r?.error) {
        setError(r.error);
        setMine(new Set(props.shortlist));
      }
    });
  }
  function call(id: string) {
    start(async () => {
      const r = await cricketAuctionStep({
        gameId: props.gameId,
        version: props.version,
        action: { type: "CALL", id },
      });
      if (r?.error) setError(r.error);
      router.refresh();
    });
  }
  const canCall = !!props.host && !!a && modeOf(a) === "HOST" && a.status === "LIVE" && !a.current;

  return (
    <section aria-labelledby="players" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="players" className="m-0 text-[17px] font-bold md:text-[18px]">
          Players in the auction
        </h2>
        <span className="text-[13px] text-muted">
          {props.players.length} signed up
          {props.canShortlist ? ` · ${mine.size} on your shortlist` : ""}
        </span>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="sr-only" htmlFor="find-player">
          Find a player
        </label>
        <input
          id="find-player"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a player"
          className={cn(INPUT, "sm:w-64")}
        />
        {props.canShortlist && (
          <div
            role="group"
            aria-label="Show"
            className="flex gap-1 self-start rounded-xl bg-chip p-1"
          >
            {(
              [
                [false, "Everyone"],
                [true, "My shortlist"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={only === v}
                onClick={() => setOnly(v)}
                className={cn(
                  "h-10 rounded-[10px] px-3.5 text-[14px] font-semibold",
                  only === v ? "bg-white text-ink shadow-sm" : "text-muted-2",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {props.canShortlist && (
        <p className="m-0 text-[13px] text-muted">
          Star the players you want. Only you see your shortlist.
        </p>
      )}
      {error && (
        <p role="alert" className="m-0 text-sm font-semibold text-live-dark">
          {error}
        </p>
      )}
      {shown.length ? (
        <ul className="m-0 list-none p-0">
          {shown.map((p) => {
            const w = where(p.id);
            return (
              <li key={p.id} className="flex items-center gap-2 border-t border-divider py-2">
                {props.canShortlist && (
                  <button
                    type="button"
                    aria-pressed={mine.has(p.id)}
                    aria-label={`${mine.has(p.id) ? "Take off" : "Add to"} your shortlist: ${p.name}`}
                    onClick={() => star(p.id)}
                    className={cn(
                      "flex size-11 flex-none items-center justify-center rounded-full text-[20px]",
                      mine.has(p.id) ? "text-brand" : "text-muted",
                    )}
                  >
                    {mine.has(p.id) ? "★" : "☆"}
                  </button>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">
                    <Link href={`/cricket/players/${p.id}`} className="text-ink no-underline">
                      {p.name}
                    </Link>
                    {p.owner && (
                      <span className="ml-2 text-[12px] font-semibold text-muted">
                        Would run a team
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-muted tabular-nums">
                    {p.matches
                      ? `${p.matches} ${p.matches === 1 ? "match" : "matches"} · ${p.runs} runs · best ${p.best} · SR ${p.sr} · ${p.wickets} ${p.wickets === 1 ? "wicket" : "wickets"}`
                      : "No matches here yet"}
                  </span>
                </span>
                {canCall && w === "Waiting" ? (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => call(p.id)}
                    aria-label={`Call up ${p.name}`}
                    className="h-10 flex-none rounded-[10px] border border-border-strong bg-white px-3 text-[13.5px] font-semibold"
                  >
                    Call up
                  </button>
                ) : (
                  w && (
                    <span className="max-w-[40%] flex-none text-right text-[13px] text-muted tabular-nums">
                      {w}
                    </span>
                  )
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 border-t border-divider pt-2.5 text-[14px] text-muted">
          {only ? "Nobody on your shortlist yet." : "Nobody matches."}
        </p>
      )}
    </section>
  );
}
