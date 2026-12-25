import Link from "next/link";
import { AppHeader } from "@/components/shell/app-header";
import { CricketCardSlider } from "@/components/site/cricket-card-slider";
import { SportIcon } from "@/components/ui/sport";
import { cn } from "@/lib/cn";
import { localYear } from "@/lib/format";
import { cricketContent, hallLine } from "@/lib/cricket/content";
import { scoreCard } from "@/lib/cricket/score";
import { cricketScoreName } from "@/lib/config";
import { currentViewer } from "@/lib/guards";
import {
  getCricketGame,
  getCurrentTournament,
  getMyCricketHere,
  getMyCricketPlayer,
} from "@/lib/queries/site";

// The cricket page (25 Dec: cricket is scored here now): the viewer's own card, with their history
// and the matches scored in the app, then "Did you know" cards and the Hall of winners, and a
// link to this tournament's cricket. Everything that names a year says the current year in the
// app time zone. The line under the heading, the cards and the winners are the installation's
// own content (src/lib/cricket/content.ts).

function Trophy({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex size-10 flex-none items-center justify-center rounded-xl text-brand md:size-11",
        className,
      )}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4" />
      </svg>
    </span>
  );
}

const tile =
  "flex w-[210px] flex-none snap-start flex-col gap-[18px] rounded-[18px] p-[18px] md:w-auto md:gap-[22px] md:p-5";

export default async function CricketPage() {
  const [tournament, viewer] = await Promise.all([getCurrentTournament(), currentViewer()]);
  const [player, here, game] = await Promise.all([
    viewer ? getMyCricketPlayer(viewer) : null,
    getMyCricketHere(viewer?.personId ?? null),
    getCricketGame(tournament?.id),
  ]);
  const year = localYear();
  const { intro, cards, winners } = cricketContent();
  const back = tournament?.shortName ?? "Home";
  return (
    <>
      <AppHeader back={{ label: back, href: "/" }} />
      <main className="mx-auto flex max-w-[1104px] flex-col gap-7 pt-5 pb-8 leading-[normal] text-ink md:gap-8 md:px-8 md:pt-10 md:pb-20">
        <div className="flex flex-col gap-[18px] px-5 md:px-0">
          <Link
            href="/"
            className="hidden self-start text-[14px] font-medium text-muted no-underline hover:text-muted md:block"
          >
            &lt; {back}
          </Link>
          <div className="flex flex-wrap items-center gap-4">
            <span className="hidden size-14 flex-none items-center justify-center rounded-2xl bg-brand-tint md:flex">
              <SportIcon sport="CRICKET" size={28} />
            </span>
            <div className="min-w-0 flex-[1_1_320px]">
              <div className="flex flex-wrap items-center gap-2.5 md:gap-3">
                <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:text-[32px]">
                  Cricket
                </h1>
              </div>
              <p className="m-0 mt-1.5 text-[13px] leading-[1.5] text-muted md:mt-1 md:text-[14px] md:leading-[normal]">
                {intro}
              </p>
            </div>
            {game && (
              <Link
                href={`/games/${game.id}`}
                className="inline-flex h-12 items-center rounded-xl bg-brand px-5 text-[15px] font-bold text-white no-underline hover:bg-brand-dark hover:text-white md:h-11"
              >
                {game.status === "NOT_SET_UP" ? "This tournament's cricket" : "Fixtures and scores"}{" "}
                &gt;
              </Link>
            )}
          </div>
        </div>

        <section
          aria-label={cards.length ? "Did you know" : "Your score"}
          aria-roledescription={cards.length ? "carousel" : undefined}
          className="flex flex-col px-5 md:px-0"
        >
          <CricketCardSlider
            mine={scoreCard(player, cricketScoreName(), here)}
            deck={cards}
            year={year}
          />
          {viewer?.personId && here?.matches ? (
            <Link
              href={`/cricket/players/${viewer.personId}`}
              className="mt-2 inline-flex min-h-11 items-center self-start text-[14.5px] font-semibold text-brand no-underline"
            >
              All your stats &gt;
            </Link>
          ) : null}
        </section>

        {winners.length > 0 && (
          <section aria-labelledby="hall" className="flex flex-col gap-3 md:gap-[18px]">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 md:px-0">
              <h2 id="hall" className="m-0 text-[18px] font-bold md:text-[20px]">
                Hall of winners
              </h2>
              <span className="text-[13px] text-muted md:hidden">Swipe</span>
              <span className="hidden text-[14px] text-muted md:inline">
                {hallLine(winners.length)}
              </span>
            </div>
            <ul className="m-0 flex list-none snap-x snap-mandatory scroll-px-5 gap-2.5 overflow-x-auto px-5 md:grid md:grid-cols-[repeat(auto-fit,minmax(170px,1fr))] md:gap-3 md:overflow-visible md:px-0">
              {winners.map((h) => (
                <li key={h.year} className={cn(tile, "border border-border")}>
                  <span className="flex items-center justify-between">
                    <Trophy className="bg-surface" />
                    <span className="text-[14px] font-bold text-muted tabular-nums">{h.year}</span>
                  </span>
                  <span>
                    <span className="block text-[16px] font-bold">{h.team}</span>
                    <span className="mt-1 block text-[13.5px] leading-[1.45] text-muted md:text-[14px] md:leading-[normal]">
                      {h.result}
                    </span>
                    {h.potm && (
                      <span className="mt-2 block text-[13px] leading-[1.4] font-semibold text-brand md:leading-[normal]">
                        {h.potm}
                      </span>
                    )}
                  </span>
                </li>
              ))}
              <li
                className={cn(tile, "border-[1.5px] border-dashed border-brand-dash bg-brand-tint")}
              >
                <span className="flex items-center justify-between">
                  <Trophy className="bg-white" />
                  <span className="text-[14px] font-bold text-brand-dark tabular-nums">{year}</span>
                </span>
                <span className="text-brand-dark">
                  <span className="block text-[16px] font-bold">Could be yours.</span>
                  <span className="mt-1 block text-[14px]">Play well.</span>
                </span>
              </li>
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
