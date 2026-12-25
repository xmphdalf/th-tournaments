import Link from "next/link";
import { whyNotRedo } from "@/lib/draw-edits";
import type { MatchStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/cn";
import { formatTime, formatWhen } from "@/lib/format";
import { gameName } from "@/lib/games";
import type { DetailMatch, GameDetail } from "./data";
import {
  entryCount,
  entryName,
  entryTypeWord,
  gameProgress,
  isFriendly,
  matchLabel,
  matchPlayers,
  statusLine,
  tournamentShort,
  walkoverNote,
  walkoverSide,
} from "./names";

export type MatchFilter = "all" | "upcoming" | "live" | "done";

const FILTERS: MatchFilter[] = ["all", "upcoming", "live", "done"];

/** `?show=upcoming&groups=1` → the filter tab and whether the group stage is shown. */
export function readFilter(sp: Record<string, string | string[] | undefined>) {
  const show = typeof sp.show === "string" ? sp.show : "all";
  const filter = (FILTERS as string[]).includes(show) ? (show as MatchFilter) : "all";
  const showGroups = sp.groups === "1" ? true : sp.groups === "0" ? false : null;
  return { filter, showGroups };
}

const RANK: Record<MatchStatus, number> = {
  LIVE: 0,
  UPCOMING: 1,
  WAITING: 2,
  DONE: 3,
  WALKOVER: 4,
};
const IN_FILTER: Record<MatchFilter, (s: MatchStatus) => boolean> = {
  all: () => true,
  upcoming: (s) => s === "UPCOMING" || s === "WAITING",
  live: (s) => s === "LIVE",
  done: (s) => s === "DONE" || s === "WALKOVER",
};
const STATUS_COLOR: Record<MatchStatus, string> = {
  LIVE: "text-live-dark",
  UPCOMING: "text-muted-2",
  WAITING: "text-muted",
  DONE: "text-done",
  WALKOVER: "text-warn",
};

function Chevron() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
      className="text-muted"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

type Row = {
  id: string;
  label: string;
  players: string;
  when: string;
  where: string;
  scorer: string | null;
  assign: boolean;
  status: MatchStatus;
  statusText: string;
};

function toRow(m: DetailMatch, all: DetailMatch[], now: Date): Row {
  // The walkover side is in the score; older rows only mark the entry as withdrawn.
  const withdrew =
    m.status !== "WALKOVER"
      ? null
      : (walkoverSide(m.score) ??
        (m.entryA?.withdrawnAt ? "A" : m.entryB?.withdrawnAt ? "B" : null));
  const note = m.status === "WALKOVER" ? walkoverNote(m.score) : null;
  const when =
    m.status === "WALKOVER"
      ? note
        ? note
        : withdrew && withdrew !== "BOTH"
          ? `${entryName(withdrew === "A" ? m.entryA : m.entryB)} withdrew`
          : "Walkover"
      : m.status === "LIVE" && m.startedAt
        ? `Started ${formatTime(m.startedAt)}`
        : m.scheduledAt
          ? formatWhen(m.scheduledAt, now)
          : "—";
  return {
    id: m.id,
    label: matchLabel(m),
    players: matchPlayers(m, all),
    when,
    where: m.status === "WALKOVER" ? "—" : (m.venue ?? "—"),
    scorer: m.scorer ? m.scorer.name.split(/\s+/)[0]! : null,
    assign: !m.scorer && m.status !== "WALKOVER",
    status: m.status,
    statusText: statusLine(m.status, m.score),
  };
}

/** Admin-Game: a game's matches with their time, venue, scorer and status. */
export function GameManage({
  game,
  filter,
  showGroups,
}: {
  game: GameDetail;
  filter: MatchFilter;
  showGroups: boolean | null;
}) {
  const now = new Date();
  const progress = gameProgress(game.format, game.matches);
  const group = game.matches.filter((m) => m.stage === "GROUP" && !isFriendly(m));
  const knockout = game.matches.filter((m) => m.stage === "KNOCKOUT");
  // Once the groups are over, the knockout is what's left to run: hide the group stage.
  const canHide = group.length > 0 && knockout.length > 0;
  // Everyone-plays-everyone has a league, not groups (#51).
  const stageWord =
    game.format === "ROUND_ROBIN" || game.format === "ROUND_ROBIN_THEN_FINAL"
      ? "League"
      : "Group stage";
  const groupsDone = group.every((m) => m.status === "DONE" || m.status === "WALKOVER");
  const groupsShown = !canHide || (showGroups ?? !groupsDone);
  const visible = game.matches.filter((m) => groupsShown || m.stage !== "GROUP" || isFriendly(m));
  const rows = visible
    .filter((m) => IN_FILTER[filter](m.status))
    .sort(
      (a, b) =>
        RANK[a.status] - RANK[b.status] ||
        (RANK[a.status] < 3
          ? (a.scheduledAt?.getTime() ?? 0) - (b.scheduledAt?.getTime() ?? 0)
          : 0),
    )
    .map((m) => toRow(m, game.matches, now));

  const base = `/admin/games/${game.id}`;
  // Only while nothing has been played (§13).
  const canRedo = whyNotRedo(game.matches) === null;
  const href = (f: MatchFilter, groups = showGroups) => {
    const q = new URLSearchParams();
    if (f !== "all") q.set("show", f);
    if (groups !== null) q.set("groups", groups ? "1" : "0");
    const s = q.toString();
    return s ? `${base}?${s}` : base;
  };
  const tabs: { key: MatchFilter; label: string; phone: string }[] = [
    { key: "all", label: `All · ${visible.length}`, phone: "All" },
    { key: "upcoming", label: "Upcoming", phone: "Upcoming" },
    { key: "live", label: "Live", phone: "Live" },
    { key: "done", label: "Done", phone: "Done" },
  ];
  const name = gameName(game.sport, game.entryType);
  // Cricket's teams say it already: "3 teams · League", not "Team · 3 teams".
  const sub = [
    game.entryType === "TEAM" ? null : entryTypeWord(game.entryType),
    entryCount(game.entries.length, game.entryType),
    progress.stage,
  ]
    .filter(Boolean)
    .join(" · ");
  const quiet =
    "h-11 items-center rounded-[10px] border border-border-strong bg-white px-4 text-sm font-semibold text-ink no-underline hover:text-ink";

  return (
    <main className="mx-auto flex max-w-[1280px] flex-col gap-5 px-5 pt-5 pb-8 leading-[normal] text-ink md:gap-8 md:px-8 md:pt-10 md:pb-20">
      <div>
        <Link
          href="/admin"
          className="hidden text-sm font-medium text-muted no-underline md:inline"
        >
          &lt; {tournamentShort(game.tournament.name)}
        </Link>
        <div className="flex flex-col md:mt-3.5 md:flex-row md:flex-wrap md:items-center md:gap-3">
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:text-[32px]">{name}</h1>
          <span className="mt-1 text-[13px] text-muted md:mt-0 md:text-[15px]">{sub}</span>
          <span className="hidden flex-1 md:block" />
          <Link
            href={`/admin/people?game=${game.id}`}
            className={cn(quiet, "hidden md:inline-flex")}
          >
            Players
          </Link>
          <Link
            href={`/admin/games/${game.id}/rules`}
            className={cn(quiet, "hidden md:inline-flex")}
          >
            Rules
          </Link>
          <Link href={`${base}/add`} className={cn(quiet, "hidden md:inline-flex")}>
            Add match
          </Link>
          {canRedo && (
            <Link href={`${base}/redo`} className={cn(quiet, "hidden md:inline-flex")}>
              Redo the draw
            </Link>
          )}
          <Link href={`/games/${game.id}`} className={cn(quiet, "hidden md:inline-flex")}>
            View public page
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <nav
          aria-label="Filter matches"
          className="grid w-full grid-cols-4 gap-1 rounded-xl bg-chip p-1 md:flex md:w-auto"
        >
          {tabs.map((t) => (
            <Link
              key={t.key}
              href={href(t.key)}
              aria-current={filter === t.key ? "page" : undefined}
              className={cn(
                "flex h-11 items-center justify-center rounded-[9px] text-[13.5px] font-semibold no-underline md:inline-flex md:px-4 md:text-sm",
                filter === t.key
                  ? "bg-white text-brand shadow-[0_1px_2px_rgba(31,34,51,0.1)] hover:text-brand"
                  : "text-muted-2 hover:text-muted-2",
              )}
            >
              <span className="md:hidden">{t.phone}</span>
              <span className="hidden md:inline">{t.label}</span>
            </Link>
          ))}
        </nav>
        {canHide && (
          <span className="hidden text-sm text-muted md:inline">
            {groupsShown ? (
              <>
                {stageWord} shown ·{" "}
                <Link href={href(filter, false)} className="font-semibold no-underline">
                  hide
                </Link>
              </>
            ) : (
              <>
                {stageWord} hidden ·{" "}
                <Link href={href(filter, true)} className="font-semibold no-underline">
                  show
                </Link>
              </>
            )}
          </span>
        )}
      </div>

      {/*
       * The table needs 960px, so it starts at lg (1024px). On a tablet (768 to 1023px) it cut
       * off Scorer, Status and Edit; tablets get the phone's cards instead, two to a row.
       */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[960px] border-collapse text-[15px]">
          <thead>
            <tr className="text-left text-[13px] text-muted">
              <th scope="col" className="w-[90px] pb-3 font-semibold">
                Match
              </th>
              <th scope="col" className="pb-3 font-semibold">
                Players
              </th>
              <th scope="col" className="pb-3 font-semibold">
                When
              </th>
              <th scope="col" className="pb-3 font-semibold">
                Where
              </th>
              <th scope="col" className="pb-3 font-semibold">
                Scorer
              </th>
              <th scope="col" className="pb-3 font-semibold">
                Status
              </th>
              <th scope="col" className="w-[60px] pb-3 font-semibold">
                <span className="sr-only">Edit</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-divider">
                <td className="py-3.5 font-bold">{r.label}</td>
                <td className="py-3.5">{r.players}</td>
                <td className="py-3.5 text-muted-2">{r.when}</td>
                <td className="py-3.5 text-muted-2">{r.where}</td>
                <td className="py-2.5">
                  {r.scorer ? (
                    <Link
                      href={`/admin/matches/${r.id}#scorer`}
                      className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-white pr-2.5 pl-3 text-sm font-medium text-ink no-underline hover:text-ink"
                    >
                      {r.scorer}
                      <Chevron />
                    </Link>
                  ) : r.assign ? (
                    <Link
                      href={`/admin/matches/${r.id}#scorer`}
                      className="inline-flex h-11 items-center rounded-lg border-[1.5px] border-dashed border-warn-dot bg-warn-bg px-3 text-sm font-semibold text-warn no-underline hover:text-warn"
                    >
                      Assign scorer
                    </Link>
                  ) : null}
                </td>
                <td className={cn("py-3.5 text-sm font-semibold", STATUS_COLOR[r.status])}>
                  {r.statusText}
                </td>
                <td className="py-3.5 text-right">
                  <Link
                    href={`/admin/matches/${r.id}`}
                    className="inline-flex h-11 items-center text-sm font-semibold no-underline"
                  >
                    Edit
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-5 md:grid md:grid-cols-2 md:gap-4 lg:hidden">
        {rows.map((r) => (
          <article
            key={r.id}
            className="flex flex-col gap-2.5 rounded-card border border-border p-4"
          >
            <div className="flex items-center justify-between">
              <b className="text-sm font-bold">{r.label}</b>
              <span className={cn("text-[13px] font-semibold", STATUS_COLOR[r.status])}>
                {r.statusText}
              </span>
            </div>
            <div className="text-base font-semibold">{r.players}</div>
            <div className="text-[13.5px] text-muted">
              {r.when} · {r.where}
            </div>
            <div className="flex items-center gap-2">
              {r.scorer ? (
                <Link
                  href={`/admin/matches/${r.id}#scorer`}
                  className="flex h-11 flex-1 items-center justify-between rounded-[10px] border border-border bg-white px-3 text-sm font-medium text-ink no-underline hover:text-ink"
                >
                  Scorer: {r.scorer}
                  <Chevron />
                </Link>
              ) : r.assign ? (
                <Link
                  href={`/admin/matches/${r.id}#scorer`}
                  className="flex h-11 flex-1 items-center justify-center rounded-[10px] border-[1.5px] border-dashed border-warn-dot bg-warn-bg text-sm font-semibold text-warn no-underline hover:text-warn"
                >
                  Assign scorer
                </Link>
              ) : null}
              <Link
                href={`/admin/matches/${r.id}`}
                className="inline-flex h-11 items-center px-3.5 text-sm font-semibold no-underline"
              >
                Edit
              </Link>
            </div>
          </article>
        ))}
      </div>

      {game.unplaced.length > 0 && (
        <p
          id="unplaced"
          className="m-0 rounded-xl border border-dashed border-warn-dot bg-warn-bg px-4 py-3 text-[14px] text-warn"
        >
          <b>Not in the draw yet:</b> {game.unplaced.join(", ")}. They signed up after the fixtures
          were made, so they don&apos;t play unless you bring them in (for example with Replace when
          someone doesn&apos;t turn up).
        </p>
      )}

      {/* Phone: the header buttons desktop has (not in M-Admin-Game). */}
      <div className="flex flex-wrap gap-x-6 md:hidden">
        <Link
          href={`/admin/people?game=${game.id}`}
          className="inline-flex h-11 items-center text-sm font-semibold no-underline"
        >
          Players
        </Link>
        <Link
          href={`/admin/games/${game.id}/rules`}
          className="inline-flex h-11 min-w-11 items-center text-sm font-semibold no-underline"
        >
          Rules
        </Link>
        <Link
          href={`${base}/add`}
          className="inline-flex h-11 items-center text-sm font-semibold no-underline"
        >
          Add match
        </Link>
        {canRedo && (
          <Link
            href={`${base}/redo`}
            className="inline-flex h-11 items-center text-sm font-semibold no-underline"
          >
            Redo the draw
          </Link>
        )}
      </div>

      <p className="m-0 hidden text-[13px] text-muted md:block">
        Edit changes the time, table, scorer or result, or records a walkover. If a new result
        changes who goes through, you&apos;ll see what resets before saving. Players in a match
        can&apos;t be picked as its scorer.
      </p>
    </main>
  );
}
