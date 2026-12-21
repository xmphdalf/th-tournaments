import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { MatchStatus } from "@/generated/prisma/client";
import { AutoRefresh } from "@/components/site/auto-refresh";
import { PrintButton } from "@/components/site/print-button";
import { buttonClass } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { LogoMark } from "@/components/ui/logo";
import { ScrollRow } from "@/components/ui/scroll-row";
import { cn } from "@/lib/cn";
import {
  formatCalendarDate,
  formatDate,
  formatDateRange,
  formatTime,
  istDayKey,
} from "@/lib/format";
import { getTournamentFixtures, type FixtureGame, type FixtureRow } from "@/lib/queries/site";
import { isShareCode } from "@/lib/share-link";

// The view-only link (requirements §13, 21 Dec). No mock: it reuses the game page's match rows
// (Game-TT / M-Game-TT "Matches") and the home page's title, with no sign-in and no links into
// the signed-in site. Only first names, times, places and scores: never emails or phone numbers.

type Props = { params: Promise<{ code: string }> };

const load = (code: string) =>
  isShareCode(code) ? getTournamentFixtures({ shareCode: code }) : Promise.resolve(null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const t = await load(code);
  return {
    title: t ? `${t.name} · Fixtures` : "TH Tournaments",
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

const TONE: Record<MatchStatus, string> = {
  LIVE: "text-live-dark",
  UPCOMING: "text-muted-2",
  WAITING: "text-muted",
  DONE: "text-done",
  WALKOVER: "text-warn",
};

const FORMAT: Record<string, string> = {
  KNOCKOUT: "Knockout",
  GROUPS_THEN_KNOCKOUT: "Groups, then knockout",
  ROUND_ROBIN: "Everyone plays everyone",
  ROUND_ROBIN_THEN_FINAL: "Everyone plays everyone, top 2 in the final",
  GROUPS: "Groups",
};

export default async function SharedFixturesPage({ params }: Props) {
  const { code } = await params;
  const t = await load(code);
  if (!t) notFound();
  const now = new Date();
  const ready = t.games.filter((g) => g.matches.length > 0);

  return (
    <>
      <header className="border-b border-divider bg-white text-ink print:border-0">
        <div className="mx-auto flex h-14 max-w-[1104px] items-center gap-2 pr-2 pl-4 md:min-h-[72px] md:px-8">
          <span className="flex h-11 items-center gap-2 md:gap-2.5">
            <LogoMark className="h-[27px] w-6 md:h-[31px] md:w-7" />
            <span className="text-base md:text-[17px]">
              <b className="font-extrabold">TH</b> <span className="font-normal">Tournaments</span>
            </span>
          </span>
          <span className="flex-1" />
          <Link
            href="/signin"
            className="inline-flex h-11 items-center px-1.5 text-sm font-semibold text-brand print:hidden"
          >
            Sign in
          </Link>
        </div>
      </header>
      {t.anyLive && <AutoRefresh seconds={5} />}
      <main className="mx-auto flex max-w-[1104px] flex-col gap-7 px-5 pt-5 pb-10 leading-[normal] text-ink md:gap-10 md:px-8 md:pt-10 md:pb-20 print:gap-5 print:pt-2 print:pb-0">
        <section aria-labelledby="tour" className="flex flex-col gap-3 md:gap-4">
          <div className="md:flex md:flex-wrap md:items-center md:gap-3">
            <h1
              id="tour"
              className="m-0 text-[26px] leading-[1.2] font-bold tracking-[-0.02em] md:text-[32px] md:leading-normal"
            >
              {t.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2.5 md:contents">
              <Chip
                tone={t.status === "RUNNING" ? "done" : "neutral"}
                dot={t.status === "RUNNING"}
                className="h-6 gap-1.5 px-[9px] text-[12px] md:h-[26px] md:px-2.5 md:text-[12.5px]"
              >
                {t.status === "RUNNING" ? "Running" : t.status === "ENDED" ? "Ended" : "Upcoming"}
              </Chip>
              <span className="hidden flex-1 md:block" />
              <span className="text-[13px] text-muted md:text-[14px]">
                {formatDateRange(t.startsOn, t.endsOn)}
              </span>
            </div>
          </div>
          <p className="m-0 text-[14px] leading-normal text-muted md:text-[15px]">
            Fixtures and results, view only. Times are in IST.
            {t.anyLive && (
              <span className="print:hidden"> Scores update while a match is live.</span>
            )}
          </p>
          <div className="flex flex-wrap gap-2.5 print:hidden">
            <a
              href={`/share/${code}/fixtures.csv`}
              download
              className={buttonClass("secondary", "md", "no-underline hover:text-ink")}
            >
              Download CSV
            </a>
            <PrintButton />
          </div>
        </section>

        {ready.length > 1 && (
          <ScrollRow label="Games" className="print:hidden">
            {ready.map((g) => (
              <a
                key={g.id}
                href={`#${g.id}`}
                className="inline-flex h-11 flex-none items-center rounded-full border border-border bg-white px-3.5 text-[13.5px] font-semibold whitespace-nowrap text-muted-2 no-underline hover:text-muted-2 md:h-9"
              >
                {g.name}
              </a>
            ))}
          </ScrollRow>
        )}

        {t.games.length === 0 && (
          <p className="m-0 text-[15px] text-muted">No games are set up yet.</p>
        )}
        {t.games.map((g) => (
          <GameFixtures key={g.id} game={g} now={now} />
        ))}

        <p className="m-0 border-t border-divider pt-5 text-[13px] text-muted md:text-[14px] print:hidden">
          Playing or scoring? Sign in with your work account to see your matches and the standings.
        </p>
      </main>
    </>
  );
}

/** One game: its line, then its matches by day. */
function GameFixtures({ game: g, now }: { game: FixtureGame; now: Date }) {
  const days = new Map<string, FixtureRow[]>();
  for (const m of g.matches) {
    const key = m.scheduledAt ? istDayKey(m.scheduledAt) : "";
    days.set(key, [...(days.get(key) ?? []), m]);
  }
  const played = g.matches.filter((m) => m.status === "DONE" || m.status === "WALKOVER").length;
  const line = [
    g.format ? FORMAT[g.format] : null,
    g.matches.length
      ? `${g.matches.length} ${g.matches.length === 1 ? "match" : "matches"}${played ? `, ${played} played` : ""}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const today = istDayKey(now);

  return (
    <section
      id={g.id}
      aria-labelledby={`${g.id}-h`}
      className="flex scroll-mt-4 flex-col gap-3 md:gap-4 print:break-before-auto"
    >
      <div>
        <h2 id={`${g.id}-h`} className="m-0 text-[20px] font-bold md:text-[22px]">
          {g.name}
        </h2>
        {line && <p className="mt-1 mb-0 text-[13px] text-muted md:text-[14px]">{line}</p>}
      </div>
      {g.matches.length === 0 ? (
        <p className="m-0 rounded-2xl bg-surface px-4 py-3.5 text-[14px] text-muted">
          Fixtures aren&apos;t out yet
          {g.startsOn ? `. It starts ${formatCalendarDate(g.startsOn)}.` : "."}
        </p>
      ) : (
        [...days.entries()].map(([key, rows]) => (
          <div key={key || "later"} className="flex flex-col">
            <h3 className="m-0 mb-1 text-[14px] font-bold text-muted-2 md:text-[15px]">
              {key
                ? `${key === today ? "Today · " : ""}${formatDate(rows[0]!.scheduledAt!)}`
                : "Time to be set"}
            </h3>
            {rows.map((m) => (
              <Row key={m.id} m={m} />
            ))}
          </div>
        ))
      )}
    </section>
  );
}

function Row({ m }: { m: FixtureRow }) {
  const time = m.scheduledAt ? formatTime(m.scheduledAt) : "";
  const sub = [time, m.round, m.venue].filter(Boolean).join(" · ");
  return (
    <div className="flex items-center gap-3 border-t border-divider py-3.5 break-inside-avoid md:grid md:grid-cols-[90px_minmax(0,1fr)_110px_140px_minmax(120px,auto)] md:gap-4 md:py-3.5">
      <span className="hidden text-[14px] text-muted tabular-nums md:block">{time}</span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[15.5px] md:block md:truncate md:text-[16px] print:line-clamp-none">
          <b className="font-semibold">{m.a}</b> <span className="text-muted">vs</span>{" "}
          <b className="font-semibold">{m.b}</b>
        </span>
        {sub && <span className="mt-[3px] block text-[13px] text-muted md:hidden">{sub}</span>}
      </span>
      <span className="hidden truncate text-[14px] text-muted md:block">{m.round}</span>
      <span className="hidden truncate text-[14px] text-muted md:block">{m.venue}</span>
      <span
        className={cn(
          "max-w-[45%] flex-none text-right text-[14px] font-semibold tabular-nums md:max-w-none md:justify-self-end",
          TONE[m.status],
        )}
      >
        {m.statusText}
        {m.liveNow && (
          <span className="mt-0.5 block text-[13px] font-medium text-muted">{m.liveNow}</span>
        )}
      </span>
    </div>
  );
}
