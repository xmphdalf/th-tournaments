import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/site/auto-refresh";
import { BrandName } from "@/components/brand";
import { LogoMark } from "@/components/ui/logo";
import { appName } from "@/lib/config";
import { cn } from "@/lib/cn";
import { formatDateRange } from "@/lib/format";
import { getTournamentFixtures } from "@/lib/queries/site";
import { isShareCode } from "@/lib/share-link";
import { firstTab, noFixturesText, sharePlayers, shareTabs } from "@/lib/share-view";
import { publicOrigin, withoutScheme } from "@/lib/site-origin";
import { FixturesTabs } from "./fixtures-tabs";
import { zoneLabel } from "@/lib/zone";

// The view-only link (requirements §13, 21 and 23 Dec). Mocks: Share-Fixtures, M-Share-Fixtures,
// Share-Print, Share-Print-Player. No sign-in and no links into the signed-in site. Only first names, times, places
// and scores: never emails or phone numbers.

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ game?: string | string[]; player?: string | string[] }>;
};

const load = (code: string) =>
  isShareCode(code) ? getTournamentFixtures({ shareCode: code }) : Promise.resolve(null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const t = await load(code);
  return {
    title: t ? `${t.name} · Fixtures` : appName(),
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

export default async function SharedFixturesPage({ params, searchParams }: Props) {
  const [{ code }, { game, player }] = await Promise.all([params, searchParams]);
  const t = await load(code);
  if (!t) notFound();
  const tabs = shareTabs(t);
  const players = sharePlayers(t);
  const dates = formatDateRange(t.startsOn, t.endsOn);
  const running = t.status === "RUNNING";
  const csvHref = `/share/${code}/fixtures.csv`;
  const link = `${publicOrigin(process.env.BETTER_AUTH_URL, await headers())}/share/${code}`;

  return (
    <>
      <header className="border-b border-divider bg-white leading-[normal] text-ink print:hidden">
        <div className="mx-auto flex h-14 max-w-[1104px] items-center gap-2 pr-2 pl-4 md:h-[72px] md:gap-2.5 md:px-8">
          <LogoMark className="h-[27px] w-6 md:h-[31px] md:w-7" />
          <span className="text-[16px] md:text-[17px]">
            <BrandName />
          </span>
          <span className="flex-1" />
          <Link
            href="/signin"
            className="inline-flex h-11 items-center px-2 text-[14px] font-semibold no-underline md:px-1.5"
          >
            Sign in
          </Link>
        </div>
      </header>
      {t.anyLive && <AutoRefresh seconds={5} />}
      <main className="mx-auto flex max-w-[1104px] flex-col gap-[18px] px-5 pt-5 pb-10 leading-[normal] text-ink tabular-nums md:gap-7 md:px-8 md:pt-10 md:pb-20 print:block print:p-0">
        <section aria-labelledby="tour" className="flex flex-col gap-2 md:gap-2.5 print:hidden">
          <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:gap-3">
            <h1
              id="tour"
              className="m-0 text-[26px] leading-[1.2] font-bold tracking-[-0.02em] md:text-[32px] md:leading-[normal]"
            >
              {t.name}
            </h1>
            <div className="flex items-center gap-2.5 md:contents">
              <span
                className={cn(
                  "inline-flex h-6 items-center gap-1.5 rounded-full px-[9px] text-[12px] font-bold md:h-[26px] md:px-2.5 md:text-[12.5px]",
                  running ? "bg-done-bg text-done" : "bg-surface text-muted-2",
                )}
              >
                {running && <span aria-hidden="true" className="size-1.5 rounded-full bg-done" />}
                {running ? "Running" : t.status === "ENDED" ? "Ended" : "Upcoming"}
              </span>
              <span className="hidden flex-1 md:block" />
              <span className="text-[13px] text-muted md:text-[14px]">
                <span className="md:hidden">{`${dates} · times in ${zoneLabel()}`}</span>
                <span className="hidden md:inline">{dates}</span>
              </span>
            </div>
          </div>
        </section>

        {tabs.length === 0 ? (
          <p className="m-0 rounded-[14px] bg-surface p-3.5 text-[14px] text-muted md:rounded-2xl md:p-4 md:text-[15px]">
            {noFixturesText(t)}
          </p>
        ) : (
          <FixturesTabs
            tabs={tabs}
            players={players}
            initialPlayer={typeof player === "string" ? player : ""}
            initial={firstTab(tabs, typeof game === "string" ? game : undefined)}
            csvHref={csvHref}
            tournament={{ name: t.name, dates, link: withoutScheme(link) }}
          />
        )}

        <footer className="-mt-1 border-t border-divider pt-4 text-[13px] leading-[1.5] text-muted md:mt-0 md:leading-[normal] md:flex md:flex-wrap md:items-center md:gap-x-5 md:gap-y-2 md:pt-5 md:text-[14px] print:hidden">
          <span className="md:flex-[1_1_420px]">
            Playing or scoring? Sign in with your work account to see your matches and the
            standings.
          </span>{" "}
          {tabs.length > 0 && (
            <a
              href={csvHref}
              download
              className="relative inline-block font-semibold no-underline before:absolute before:inset-x-0 before:-inset-y-3.5"
            >
              <span className="md:hidden">All games (CSV)</span>
              <span className="hidden md:inline">Download all games (CSV)</span>
            </a>
          )}
        </footer>
      </main>
    </>
  );
}
