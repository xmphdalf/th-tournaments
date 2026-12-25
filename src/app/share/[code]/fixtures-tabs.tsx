"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { MatchStatus, Sport } from "@/generated/prisma/client";
import { LogoMark } from "@/components/ui/logo";
import { cn } from "@/lib/cn";
import { slug } from "@/lib/fixtures-csv";
import { formatDate, formatTime } from "@/lib/format";
import {
  playerTab,
  statusWord,
  type ShareLive,
  type SharePlayer,
  type ShareRow,
  type ShareTab,
  type ShareTag,
} from "@/lib/share-view";
import { PlayerSearch } from "./player-search";
import { zoneLabel } from "@/lib/zone";

// Mocks: Share-Fixtures (desktop), M-Share-Fixtures (phone), Share-Print and
// Share-Print-Player (A4).
// The server makes every word (src/lib/share-view.ts); here only the tab, the day and the player change,
// so switching is instant and a live refresh keeps the open tab.

type Tournament = { name: string; dates: string; link: string };

const TAG: Record<Sport, string> = {
  TABLE_TENNIS: "bg-tt-bg text-tt",
  CARROM: "bg-carrom-bg text-carrom",
  FOOSBALL: "bg-foosball-bg text-foosball",
  PICKLEBALL: "bg-pickleball-bg text-pickleball",
  CRICKET: "bg-brand-tint text-brand-dark",
};

const CHIP: Record<MatchStatus, string> = {
  DONE: "bg-done-bg text-done",
  LIVE: "bg-live-bg text-live-dark",
  WALKOVER: "bg-warn-chip text-warn",
  UPCOMING: "bg-surface text-muted-2",
  WAITING: "bg-surface text-muted-2",
};

export function FixturesTabs({
  tabs,
  players,
  initial,
  initialPlayer,
  csvHref,
  tournament,
}: {
  tabs: ShareTab[];
  players: SharePlayer[];
  initial: string;
  /** The player in the address, or "". */
  initialPlayer: string;
  /** "/share/<code>/fixtures.csv" */
  csvHref: string;
  tournament: Tournament;
}) {
  const [key, setKey] = useState(initial);
  const [day, setDay] = useState("all");
  const [who, setWho] = useState(initialPlayer);
  const player = players.find((p) => p.key === who);
  const everyone = !player;
  const tab = player ? playerTab(player, tabs) : (tabs.find((t) => t.key === key) ?? tabs[0]!);
  const nav = useRef<HTMLElement>(null);

  // Bring the open tab into view in its row, never moving the page.
  useEffect(() => {
    const row = nav.current;
    const on = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, [key, everyone]);

  const open = (next: string) => {
    setKey(next);
    setDay("all");
    // The address follows the tab, so a reload or a copied link opens the same game.
    window.history.replaceState(null, "", `?game=${next}`);
  };

  // One player across every game, or back to the tab and day as they were.
  const find = (next: SharePlayer | null) => {
    setWho(next?.key ?? "");
    window.history.replaceState(null, "", next ? `?player=${next.key}` : `?game=${key}`);
  };

  // "< All games" goes away when pressed: from there, carry on at the open tab.
  const back = useRef(false);
  useEffect(() => {
    if (!everyone || !back.current) return;
    back.current = false;
    nav.current?.querySelector<HTMLElement>("[aria-current]")?.focus({ preventScroll: true });
  }, [everyone]);

  const oneDay = !tab.mixed && tab.days.some((d) => d.key === day) ? day : "all";
  const days = oneDay === "all" ? tab.days : tab.days.filter((d) => d.key === oneDay);
  const csv = `${csvHref}?${player ? "player" : "game"}=${tab.key}`;
  const hasRows = tab.days.length > 0;

  return (
    <>
      {/* Sits under the title: 10px on a desktop, where the page's gap is 28. */}
      <div className="md:-mt-[18px] md:flex md:flex-wrap md:items-center md:gap-x-6 md:gap-y-3 print:hidden">
        <p className="m-0 hidden text-[15px] text-muted md:block md:flex-[1_1_420px]">
          {`Fixtures and results, view only. Times are in ${zoneLabel()}. Scores update while a match is live.`}
        </p>
        {players.length > 0 && <PlayerSearch players={players} picked={player} onPick={find} />}
      </div>

      {player && (
        <div className="-mb-2.5 md:-mb-4 print:hidden">
          <button
            type="button"
            onClick={() => {
              back.current = true;
              find(null);
            }}
            className="-ml-2 h-11 cursor-pointer rounded-lg px-2 text-[14.5px] font-semibold text-brand hover:text-brand-dark"
          >
            {"< All games"}
          </button>
        </div>
      )}
      {!player && (
        <nav
          ref={nav}
          aria-label="Games"
          className="relative -mx-5 flex [scrollbar-width:none] gap-2 overflow-x-auto px-5 py-1 md:mx-0 md:-mb-2 md:flex-wrap md:gap-0 md:border-b md:border-border md:p-0 print:hidden [&::-webkit-scrollbar]:hidden"
        >
          {tabs.map((t) => {
            const on = t.key === tab.key;
            return (
              <button
                key={t.key}
                type="button"
                aria-current={on ? "page" : undefined}
                onClick={() => open(t.key)}
                className={cn(
                  "inline-flex h-11 flex-none cursor-pointer items-center rounded-full border px-3.5 text-[14px] font-semibold whitespace-nowrap normal-nums",
                  "md:h-12 md:rounded-none md:border-0 md:bg-transparent md:px-[11px] md:text-[14.5px]",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 md:focus-visible:-outline-offset-2 focus-visible:outline-brand",
                  on
                    ? "border-brand bg-brand text-white md:font-bold md:text-ink md:shadow-[inset_0_-3px_0_var(--color-brand)]"
                    : "border-border bg-white text-ink md:font-medium md:text-muted",
                )}
              >
                {t.label}
              </button>
            );
          })}
        </nav>
      )}

      <section
        aria-labelledby="tab-title"
        className="flex flex-col gap-3.5 md:gap-[18px] print:hidden"
      >
        <div className="md:flex md:flex-wrap md:items-end md:gap-3.5">
          <div className="min-w-0 md:flex-[1_1_360px]">
            <h2 id="tab-title" className="m-0 text-[20px] font-bold md:text-[22px]">
              {tab.title}
            </h2>
            {tab.line && (
              <p className="mt-1 mb-0 text-[13.5px] leading-[1.45] text-muted md:text-[14px] md:leading-[normal]">
                {tab.line}
              </p>
            )}
          </div>
          {hasRows && (
            <div className="hidden flex-wrap gap-2.5 md:flex">
              <a href={csv} download className={EXPORT}>
                <DownloadIcon />
                {tab.exports.csv}
              </a>
              <button type="button" onClick={() => window.print()} className={EXPORT}>
                <PrintIcon />
                {tab.exports.print}
              </button>
            </div>
          )}
        </div>

        {!tab.mixed && hasRows && (
          <div
            role="group"
            aria-label="Day"
            className="relative -mx-5 -my-0.5 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-5 py-0.5 md:m-0 md:flex-wrap md:overflow-visible md:p-0 [&::-webkit-scrollbar]:hidden"
          >
            {[{ key: "all", chip: "All days" }, ...tab.days].map((d) => {
              const on = d.key === oneDay;
              return (
                <button
                  key={d.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDay(d.key)}
                  className={cn(
                    // 40px on phone as drawn; the ::before keeps 44px to tap.
                    "relative h-10 min-w-11 flex-none cursor-pointer rounded-full before:absolute before:-inset-y-[3px] before:inset-x-0 md:h-11 border px-3 text-[13.5px] font-semibold whitespace-nowrap normal-nums md:px-3.5 md:text-[14px]",
                    on ? "border-ink bg-ink text-white" : "border-border bg-white text-ink",
                  )}
                >
                  {d.chip}
                </button>
              );
            })}
          </div>
        )}

        {tab.live.length > 0 && (
          <div className="flex flex-col gap-2.5">
            <h3 className="m-0 inline-flex items-center gap-1.5 text-[13px] font-bold text-live-dark">
              <span aria-hidden="true" className="size-2 rounded-full bg-live" />
              Live now
            </h3>
            <div className="grid gap-2.5 md:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] md:gap-3">
              {tab.live.map((m) => (
                <LiveCard key={m.id} m={m} named={player !== undefined} />
              ))}
            </div>
          </div>
        )}

        {days.map((d) => (
          <div key={d.key} className="flex flex-col">
            <h3 className="mt-2 mb-0.5 text-[14px] font-bold text-muted-2 md:mt-3 md:mb-1 md:text-[15px]">
              {d.title}
            </h3>
            {d.rows.map((r) => (
              <Row key={r.id} r={r} mixed={tab.mixed} />
            ))}
          </div>
        ))}

        {player?.more && (
          <p className="m-0 text-[13px] text-muted md:text-[14px]">
            {"Later rounds show here once they're decided."}
          </p>
        )}

        {!hasRows && (
          <p className="m-0 rounded-[14px] bg-surface p-3.5 text-[14px] text-muted md:rounded-2xl md:p-4 md:text-[15px]">
            {tab.empty}
          </p>
        )}

        {hasRows && (
          <div className="mt-1.5 grid grid-cols-2 gap-2.5 md:hidden">
            <a href={csv} download className={EXPORT_PHONE}>
              <DownloadIcon />
              {tab.exports.csvShort}
            </a>
            <button type="button" onClick={() => window.print()} className={EXPORT_PHONE}>
              <PrintIcon />
              {tab.exports.printShort}
            </button>
          </div>
        )}
      </section>

      <PrintSheet tab={tab} t={tournament} />
    </>
  );
}

const EXPORT =
  "inline-flex h-[46px] cursor-pointer items-center gap-2 rounded-xl border border-border bg-white px-4 text-[14px] font-semibold text-ink no-underline hover:bg-surface hover:text-ink";
const EXPORT_PHONE =
  "flex h-[50px] cursor-pointer items-center justify-center gap-2 rounded-[14px] border border-border bg-white text-[14px] font-semibold text-ink no-underline hover:text-ink";

/** `row`: a desktop row's tag, a touch bigger than the phone's and the live card's. */
function Tag({ tag, row, className }: { tag: ShareTag; row?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex flex-none items-center rounded-full font-bold whitespace-nowrap",
        row ? "h-[22px] px-2 text-[12px]" : "h-5 px-[7px] text-[11.5px]",
        TAG[tag.sport],
        className,
      )}
    >
      {tag.text}
    </span>
  );
}

/** `named`: a player's live match says its game on a desktop too. */
function LiveCard({ m, named }: { m: ShareLive; named: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl border-[1.5px] border-live px-4 py-3.5 md:gap-2 md:px-[18px] md:py-4">
      <span className="flex items-center gap-2 text-[12.5px] text-muted md:text-[13px]">
        <Tag tag={m.tag} className="md:hidden" />
        {named && (
          <span className="hidden md:contents">
            <Tag tag={m.tag} row />
          </span>
        )}
        {m.where}
      </span>
      {[
        [m.a, m.scoreA],
        [m.b, m.scoreB],
      ].map(([name, score], i) => (
        <span key={i} className="flex justify-between gap-3 text-[15.5px] md:text-[16px]">
          <b className="min-w-0 font-semibold">{name}</b>
          <b className="text-[19px] font-extrabold tabular-nums md:text-[20px]">{score}</b>
        </span>
      ))}
      <span className="text-[12.5px] font-semibold text-live-dark tabular-nums md:text-[13px]">
        {m.now}
      </span>
    </div>
  );
}

function StatusChip({ status }: { status: MatchStatus }) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center rounded-full px-2 text-[11.5px] font-bold md:h-6 md:px-[9px] md:text-[12px]",
        CHIP[status],
      )}
    >
      {statusWord(status)}
    </span>
  );
}

function Names({ r }: { r: ShareRow }) {
  return (
    <>
      <b className={r.boldA ? "font-bold" : "font-medium"}>{r.a}</b>{" "}
      <span className="text-muted">vs</span>{" "}
      <b className={r.boldB ? "font-bold" : "font-medium"}>{r.b}</b>
    </>
  );
}

function Row({ r, mixed }: { r: ShareRow; mixed: boolean }) {
  const tone = r.status === "WAITING" ? "text-muted-2" : "text-ink";
  return (
    <div className="-mx-2.5 border-t border-divider rounded-[10px] px-2.5">
      {/* Phone */}
      <div className="flex gap-3 py-3 lg:hidden">
        <span className="w-[58px] flex-none pt-0.5 text-[13px] text-muted">{r.time}</span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className={cn("text-[15px] leading-[1.35] wrap-anywhere", tone)}>
            <Names r={r} />
          </span>
          <span className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted">
            {mixed && <Tag tag={r.tag} />}
            <span>{[r.round, r.venue].filter(Boolean).join(" · ")}</span>
          </span>
          {r.note && <span className="text-[12.5px] text-muted">{r.note}</span>}
        </span>
        <span className="flex flex-none flex-col items-end gap-1">
          <StatusChip status={r.status} />
          {r.score && <span className="text-[14px] font-bold">{r.score}</span>}
        </span>
      </div>
      {/* Desktop */}
      <div className="hidden min-h-[76px] grid-cols-[88px_minmax(0,1fr)_130px_110px_170px] items-center gap-3 py-2 lg:grid">
        <span className="text-[14px] text-muted">{r.time}</span>
        <span className="flex min-w-0 items-center gap-2.5">
          {mixed && <Tag tag={r.tag} row />}
          <span className="min-w-0">
            <span className={cn("block truncate text-[16px]", tone)} title={`${r.a} vs ${r.b}`}>
              <Names r={r} />
            </span>
            {r.note && <span className="block truncate text-[13px] text-muted">{r.note}</span>}
          </span>
        </span>
        <span className="text-[14px] text-muted">{r.round}</span>
        <span className="text-[14px] text-muted">{r.venue}</span>
        <span className="flex items-center justify-end gap-2">
          <span className="text-[15px] font-bold">{r.score}</span>
          <StatusChip status={r.status} />
        </span>
      </div>
    </div>
  );
}

/**
 * "Print this game": one clean A4 list, all days, whatever day is picked on screen.
 * The page margin is 0 and the sheet brings its own (56/60px, the mock's), because browsers stamp
 * their date and address into a page margin. The empty table head and foot repeat on every page,
 * so a long game keeps its margins from page to page.
 */
function PrintSheet({ tab, t }: { tab: ShareTab; t: Tournament }) {
  const [at, setAt] = useState<Date | null>(null);
  const file = `${slug(t.name)}-${tab.key}-fixtures`;
  useEffect(() => {
    let title = document.title;
    // The browser draws the page right after this event, so the time has to be in by then.
    // The title is the name a saved PDF gets, the same as the CSV's.
    const before = () => {
      if (document.title !== file) title = document.title;
      document.title = file;
      flushSync(() => setAt(new Date()));
    };
    const after = () => {
      document.title = title;
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [file]);
  return (
    <table
      role="presentation"
      data-print-sheet
      className="hidden w-full table-fixed border-collapse text-ink tabular-nums print:table"
    >
      <thead>
        <tr>
          <td className="h-14 p-0">
            <style>{"@page { size: A4; margin: 0; }"}</style>
          </td>
        </tr>
      </thead>
      <tfoot>
        <tr>
          <td className="h-14 p-0" />
        </tr>
      </tfoot>
      <tbody>
        <tr>
          <td className="px-[60px] py-0 align-top">
            <div className="flex min-h-[calc(100vh-112px)] flex-col gap-[22px]">
              <div className="flex items-center gap-2.5 border-b-2 border-ink pb-4">
                <LogoMark className="h-[29px] w-[26px]" />
                <span className="text-[15px] font-semibold">{t.name}</span>
                <span className="flex-1" />
                <span className="text-[12px] whitespace-nowrap text-muted-2">
                  {`${t.dates} · times in ${zoneLabel()}`}
                </span>
              </div>
              <div>
                <h1 className="m-0 text-[30px] font-bold tracking-[-0.02em]">{tab.title}</h1>
                {tab.line && <p className="mt-1.5 mb-0 text-[13px] text-muted-2">{tab.line}</p>}
              </div>
              <div className="flex flex-col gap-4">
                {tab.days.length === 0 && <p className="m-0 text-[13px]">{tab.empty}</p>}
                {tab.days.map((d) => (
                  <div key={d.key} className="flex flex-col">
                    <h2 className="m-0 mb-1 break-after-avoid text-[13px] font-bold tracking-[0.04em] text-muted-2 uppercase">
                      {d.date}
                    </h2>
                    {d.rows.map((r) => (
                      <PrintRow key={r.id} r={r} tab={tab} />
                    ))}
                  </div>
                ))}
              </div>
              <span className="flex-1" />
              <div className="flex break-inside-avoid justify-between gap-4 border-t border-border pt-3 text-[11.5px] text-muted-2">
                <span className="min-w-0 flex-1">
                  {`${at ? `Printed ${formatDate(at)}, ${formatTime(at)}. ` : ""}Times can still change, so check the link.`}
                </span>
                <span className="font-semibold whitespace-nowrap">{t.link}</span>
              </div>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function PrintRow({ r, tab }: { r: ShareRow; tab: ShareTab }) {
  const decided = r.status === "DONE" || r.status === "LIVE" || r.status === "WALKOVER";
  return (
    <div
      className={cn(
        "grid break-inside-avoid items-baseline gap-2.5 border-t border-border py-2 text-[13px]",
        // Today and a player add the game's name, and a game on two tables its place.
        tab.mixed
          ? "grid-cols-[62px_minmax(0,1fr)_232px_76px]"
          : tab.places
            ? "grid-cols-[62px_minmax(0,1fr)_190px_76px]"
            : "grid-cols-[70px_minmax(0,1fr)_120px_90px]",
      )}
    >
      <span className="text-muted-2">{r.time}</span>
      <span>
        <b className={r.boldA ? "font-bold" : "font-medium"}>{r.a}</b>{" "}
        <span className="text-muted-2">vs</span>{" "}
        <b className={r.boldB ? "font-bold" : "font-medium"}>{r.b}</b>
        {r.note && <span className="block text-[11.5px] text-muted-2">{r.note}</span>}
      </span>
      <span className="text-muted-2">
        {[tab.mixed && r.tag.text, r.round, tab.places && r.venue].filter(Boolean).join(" · ")}
      </span>
      <span className="text-right font-semibold">
        {decided ? `${statusWord(r.status)} ${r.score}`.trim() : ""}
      </span>
    </div>
  );
}

const ICON = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

const DownloadIcon = () => (
  <svg {...ICON}>
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </svg>
);
const PrintIcon = () => (
  <svg {...ICON}>
    <path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M7 14h10v6H7z" />
  </svg>
);
