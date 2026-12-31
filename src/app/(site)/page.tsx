import Link from "next/link";
import { AddToCalendar } from "@/components/site/add-to-calendar";
import { HomeSignupCards } from "@/components/site/home-signup";
import { AutoRefresh } from "@/components/site/auto-refresh";
import { AppHeader } from "@/components/shell/app-header";
import { ButtonLink } from "@/components/ui/button";
import { Chip, LiveTag } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { LogoMark } from "@/components/ui/logo";
import { SportIcon } from "@/components/ui/sport";
import { TrophyIcon } from "@/components/ui/trophy";
import { calendarLinks, type CalendarLinks } from "@/lib/calendar-links";
import { cn } from "@/lib/cn";
import { formatDateRange } from "@/lib/format";
import { requireSession } from "@/lib/guards";
import { getHome, type MyMatch } from "@/lib/queries/site";
import { getHomeSignup } from "@/lib/signup/queries";

// Mocks: design/mock/Main.dc.html (role: player / viewer / scorer), Home-Viewer;
// M-Home.dc.html (role), M-Home-Viewer, M-Home-Scorer.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string | string[] }>;
}) {
  const viewer = await requireSession();
  const { t: pastId } = await searchParams;
  const home = await getHome(viewer, new Date(), typeof pastId === "string" ? pastId : undefined);
  // Sign-ups open for the next tournament (M-Signup-Home). A past tournament's page shows none.
  const signup =
    home.tournament?.status === "ENDED" ? null : await getHomeSignup(viewer.personId, viewer.email);
  const next = home.mine[0];
  const nextCalendar = next?.calendar ? await calendarLinks(next.id, next.calendar) : null;
  // Still signing up and no fixtures yet: the sign-up view says more than an empty tournament.
  const signingUp =
    signup !== null && home.tournament?.id === signup.id && signup.status === "UPCOMING";
  const t = signingUp && !home.hasFixtures ? null : home.tournament;
  const ended = t?.status === "ENDED";
  const running = t?.status === "RUNNING";

  return (
    <>
      {/* A past tournament gets the phone header's back link, as game pages do. */}
      <AppHeader back={ended ? { label: "Home", href: "/" } : undefined} />
      {home.live.length > 0 && <AutoRefresh />}
      <main className="mx-auto flex max-w-[1104px] leading-[normal] flex-col gap-8 pt-5 pb-8 text-ink md:gap-14 md:px-8 md:pt-12 md:pb-20">
        {signup && t && (
          <section aria-label="Sign-ups" className="px-5 md:px-0">
            <HomeSignupCards signup={signup} named={signup.id !== t.id} />
          </section>
        )}

        {home.mine.length > 0 && (
          <section aria-labelledby="mine" className="flex flex-col gap-3 md:gap-[18px]">
            <div className="flex items-baseline justify-between px-5 md:px-0">
              <h2 id="mine" className="m-0 text-[18px] font-bold md:text-[20px]">
                Your matches
              </h2>
              <span className="flex items-baseline gap-3 text-[13px] text-muted md:text-[14px]">
                {home.mine.length} coming up
                {/* Subscribe to them (§13, 9 Dec): not in the mock. */}
                <Link
                  href="/calendar"
                  className="-my-3.5 inline-flex h-11 items-center font-semibold no-underline"
                >
                  Sync to calendar
                </Link>
              </span>
            </div>
            <div className="flex snap-x snap-mandatory scroll-px-5 gap-2.5 overflow-x-auto px-5 md:grid md:grid-cols-[repeat(auto-fit,minmax(280px,1fr))] md:gap-3 md:overflow-visible md:px-0">
              {home.mine.map((m, i) => (
                <MyMatchCard
                  key={m.id}
                  match={m}
                  next={i === 0}
                  calendar={i === 0 ? nextCalendar : null}
                />
              ))}
            </div>
          </section>
        )}

        {t ? (
          <section aria-labelledby="tour" className="flex flex-col gap-3.5 px-5 md:gap-5 md:px-0">
            {ended && (
              <Link
                href="/"
                className="hidden h-11 items-center self-start text-[14px] font-medium text-muted no-underline md:inline-flex"
              >
                &lt; Home
              </Link>
            )}
            <div className="md:flex md:flex-wrap md:items-center md:gap-3">
              <h1
                id="tour"
                className="m-0 text-[26px] leading-[1.2] font-bold tracking-[-0.02em] md:text-[32px] md:leading-normal"
              >
                {t.name}
              </h1>
              <div className="mt-2 flex items-center gap-2.5 md:contents">
                <Chip
                  tone={running ? "done" : "neutral"}
                  dot={!ended}
                  className="h-6 gap-1.5 px-[9px] text-[12px] md:h-[26px] md:px-2.5 md:text-[12.5px]"
                >
                  {ended ? "Ended" : running ? "Running" : "Coming soon"}
                </Chip>
                {!t.onSite && (
                  <Chip
                    tone="tint"
                    className="h-6 px-[9px] text-[12px] md:h-[26px] md:px-2.5 md:text-[12.5px]"
                  >
                    Private
                  </Chip>
                )}
                <span className="hidden flex-1 md:block" />
                <span className="text-[13px] text-muted md:text-[14px]">
                  {formatDateRange(t.startsOn, t.endsOn)}
                  <span className="hidden md:inline">
                    {home.cricketSoon ? " · cricket coming soon" : ""}
                  </span>
                </span>
              </div>
            </div>

            {/* Desktop: cards */}
            <div className="hidden gap-3 md:grid md:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
              {home.sports.map((s) => (
                <MaybeLink
                  key={s.sport}
                  href={s.href}
                  className="flex flex-col gap-[22px] rounded-[18px] border border-border p-5 text-ink no-underline hover:text-ink"
                >
                  <span className="flex items-center justify-between">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-surface">
                      <SportIcon sport={s.sport} size={22} />
                    </span>
                    {s.live && <LiveTag />}
                  </span>
                  <span>
                    <span className="block text-[16px] font-bold">{s.name}</span>
                    <span className="mt-1 block text-[14px] text-muted">{s.status}</span>
                    {s.hype && (
                      <span className="mt-2.5 block text-[14px] font-semibold text-brand">
                        Get hyped &gt;
                      </span>
                    )}
                  </span>
                </MaybeLink>
              ))}
            </div>

            {/* Phone: list */}
            <div className="overflow-hidden rounded-[18px] border border-border md:hidden">
              {home.sports.map((s, i) => (
                <MaybeLink
                  key={s.sport}
                  href={s.href}
                  className={cn(
                    "flex items-center gap-3.5 px-4 py-3 text-ink no-underline hover:text-ink",
                    i > 0 && "border-t border-divider",
                  )}
                >
                  <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-surface">
                    <SportIcon sport={s.sport} size={20} />
                  </span>
                  <span className="flex-1">
                    <span className="block text-[15.5px] font-bold">{s.name}</span>
                    <span className="mt-0.5 block text-[13px] text-muted">{s.status}</span>
                    {s.hype && (
                      <span className="mt-1 block text-[13px] font-semibold text-brand">
                        Get hyped &gt;
                      </span>
                    )}
                  </span>
                  {s.live && (
                    <span className="inline-flex items-center gap-[5px] text-[11.5px] font-bold text-live-dark">
                      <span aria-hidden="true" className="size-1.5 rounded-full bg-live" />
                      Live
                    </span>
                  )}
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className={cn("text-placeholder", !s.href && "invisible")}
                  >
                    <path d="M9 5l7 7-7 7" />
                  </svg>
                </MaybeLink>
              ))}
            </div>
          </section>
        ) : signup ? (
          <section aria-labelledby="tour" className="flex flex-col gap-6 px-5 md:gap-8 md:px-0">
            <div className="md:flex md:flex-wrap md:items-center md:gap-3">
              <h1
                id="tour"
                className="m-0 text-[26px] leading-[1.2] font-bold tracking-[-0.02em] md:text-[32px] md:leading-normal"
              >
                {signup.name}
              </h1>
              <div className="mt-2 flex items-center gap-2.5 md:contents">
                <Chip
                  tone="tint"
                  className="h-6 px-[9px] text-[12px] md:h-[26px] md:px-2.5 md:text-[12.5px]"
                >
                  Sign-ups open
                </Chip>
                <span className="hidden flex-1 md:block" />
                <span className="text-[13px] text-muted md:text-[14px]">
                  {formatDateRange(signup.startsOn, signup.endsOn)}
                </span>
              </div>
            </div>
            <HomeSignupCards signup={signup} named={false} />
            <section aria-labelledby="g" className="flex flex-col gap-2.5 md:gap-3.5">
              <h2 id="g" className="m-0 text-[18px] font-bold md:text-[20px]">
                Games
              </h2>
              <div className="overflow-hidden rounded-[18px] border border-border md:grid md:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] md:gap-3 md:overflow-visible md:rounded-none md:border-0">
                {signup.games.map((g, i) => (
                  <div
                    key={g.event}
                    className={cn(
                      "px-4 py-3 md:rounded-[18px] md:border md:border-border md:p-5",
                      i > 0 && "border-t border-divider",
                    )}
                  >
                    <span className="block text-[15.5px] font-bold">{g.name}</span>
                    <span className="mt-0.5 block text-[13px] text-muted">{g.status}</span>
                  </div>
                ))}
              </div>
            </section>
          </section>
        ) : (
          <section className="flex flex-col items-start gap-4 px-5 md:px-0">
            <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:text-[32px]">
              No tournament running right now
            </h1>
            {viewer.isAdmin && (
              <ButtonLink href="/admin/tournaments/new">New tournament</ButtonLink>
            )}
          </section>
        )}

        {home.live.length > 0 && (
          <section aria-labelledby="live" className="flex flex-col gap-2.5 px-5 md:gap-1.5 md:px-0">
            <div className="flex items-center gap-2 md:mb-2 md:gap-2.5">
              <span aria-hidden="true" className="size-2 rounded-full bg-live" />
              <h2 id="live" className="m-0 text-[18px] font-bold md:text-[20px]">
                Live now
              </h2>
            </div>
            {home.live.map((m) => (
              <Link
                key={m.id}
                href={`/matches/${m.id}`}
                className="text-ink no-underline hover:text-ink"
              >
                {/* Desktop row */}
                <span className="hidden grid-cols-[120px_minmax(0,1fr)_auto_minmax(0,1fr)_120px] items-center gap-4 border-t border-divider py-5 md:grid lg:grid-cols-[160px_minmax(0,1fr)_auto_minmax(0,1fr)_160px] lg:gap-5">
                  <span className="text-[14px] text-muted">{m.title}</span>
                  <span className="truncate text-right text-[17px] font-semibold">{m.a}</span>
                  <span className="text-[26px] font-extrabold tracking-[0.02em] tabular-nums">
                    {m.games}
                  </span>
                  <span className="truncate text-[17px] font-semibold">{m.b}</span>
                  <span className="text-right text-[14px] text-muted tabular-nums">{m.now}</span>
                </span>
                {/* Phone card */}
                <span className="flex flex-col gap-2.5 rounded-card bg-surface p-4 md:hidden">
                  {/* Each half stays whole: on a narrow phone the score line drops under the title. */}
                  <span className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[13px] text-muted">
                    <span>{m.title}</span>
                    <span className="ml-auto whitespace-nowrap tabular-nums">{m.now}</span>
                  </span>
                  <span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                    <span className="truncate text-[16px] font-semibold">{m.a}</span>
                    <span className="text-[24px] font-extrabold tabular-nums">{m.games}</span>
                    <span className="truncate text-right text-[16px] font-semibold">{m.b}</span>
                  </span>
                </span>
              </Link>
            ))}
          </section>
        )}

        {/* Finished games' winners (§13, 31 Dec; no mock: the sport tiles and the Hall of winners).
            No section before the first game is won. */}
        {t && home.winners.length > 0 && (
          <section
            aria-labelledby="winners"
            className="flex flex-col gap-2.5 px-5 md:gap-3.5 md:px-0"
          >
            <h2 id="winners" className="m-0 text-[18px] font-bold md:text-[20px]">
              Winners
            </h2>
            <ul className="m-0 list-none overflow-hidden rounded-[18px] border border-border p-0 md:grid md:grid-cols-[repeat(auto-fill,minmax(220px,1fr))] md:gap-3 md:overflow-visible md:rounded-none md:border-0">
              {home.winners.map((w, i) => (
                <li
                  key={w.gameId}
                  className={cn(
                    "md:rounded-[18px] md:border md:border-border",
                    i > 0 && "border-t border-divider",
                  )}
                >
                  <Link
                    href={`/games/${w.gameId}`}
                    className="flex h-full items-center gap-3.5 px-4 py-3 text-ink no-underline hover:text-ink md:p-5"
                  >
                    <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-surface text-brand md:size-11">
                      <TrophyIcon />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15.5px] font-bold md:text-[16px]">{w.name}</span>
                      <span className="mt-0.5 block text-[13px] text-muted md:mt-1 md:text-[14px]">
                        {w.game}
                      </span>
                    </span>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className="flex-none text-placeholder md:hidden"
                    >
                      <path d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* No past tournaments: hide the section (design.md §5). Each opens read-only. */}
        {home.past.length > 0 && (
          <section aria-labelledby="past" className="flex flex-col gap-2.5 px-5 md:gap-3.5 md:px-0">
            <h2 id="past" className="m-0 text-[18px] font-bold md:text-[20px]">
              Past tournaments
            </h2>
            {home.past.map((p) => (
              <Link
                key={p.id}
                href={`/?t=${p.id}`}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-divider py-4 text-[16px] font-semibold text-ink no-underline hover:text-ink"
              >
                {p.name}
                <span className="text-[14px] font-normal whitespace-nowrap text-muted">
                  {formatDateRange(p.startsOn, p.endsOn)}
                </span>
                {p.winners.length > 0 && (
                  <span className="flex w-full items-start gap-1.5 text-[14px] leading-normal font-normal text-muted">
                    <span className="mt-0.5 text-brand">
                      <TrophyIcon size={16} />
                    </span>
                    <span>Won by {[...new Set(p.winners.map((w) => w.name))].join(" · ")}</span>
                  </span>
                )}
              </Link>
            ))}
          </section>
        )}
      </main>
    </>
  );
}

function MyMatchCard({
  match,
  next,
  calendar,
}: {
  match: MyMatch;
  next: boolean;
  calendar: CalendarLinks | null;
}) {
  // The whole card opens the match (a stretched link), so "Add to calendar" can sit inside it.
  return (
    <div
      className={cn(
        "relative flex w-[290px] flex-none snap-start flex-col gap-3.5 rounded-[18px] p-5 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-brand md:w-auto md:gap-[18px] md:rounded-[20px] md:p-6",
        next ? "bg-brand text-white" : "bg-surface text-ink",
      )}
    >
      {next && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden overflow-hidden rounded-[20px] md:block"
        >
          <LogoMark className="absolute -top-[30px] -right-[30px] h-[166px] w-[150px] text-white opacity-[0.08]" />
        </span>
      )}
      <span
        className={cn(
          "pointer-events-none relative text-[13px] font-semibold",
          next ? "text-white/85" : "text-muted",
        )}
      >
        {match.title}
      </span>
      <Link
        href={`/matches/${match.id}`}
        className={cn(
          "text-[26px] font-bold tracking-[-0.02em] no-underline after:absolute after:inset-0 after:content-[''] focus-visible:outline-none md:text-[30px]",
          next ? "text-white hover:text-white" : "text-ink hover:text-ink",
        )}
      >
        vs {match.opponent}
        <span className="sr-only">
          , {match.title}, {match.when}
          {match.venue ? `, ${match.venue}` : ""}
        </span>
      </Link>
      <span
        className={cn(
          "pointer-events-none relative flex justify-between gap-3 text-[14px]",
          next ? "text-white/90" : "text-muted",
        )}
      >
        <b className={cn("font-bold", next ? "text-white" : "text-ink")}>{match.when}</b>
        <span className="text-right">{match.venue}</span>
      </span>
      {calendar && (
        <div className="relative z-10 self-start">
          <AddToCalendar google={calendar.google} ics={calendar.ics} tone="brand" align="start" />
        </div>
      )}
    </div>
  );
}

/** A sport tile opens its game; a sport whose games aren't chosen yet has nothing to open. */
function MaybeLink({
  href,
  className,
  children,
}: {
  href: string | null;
  className: string;
  children: React.ReactNode;
}) {
  if (href) {
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    );
  }
  return <div className={className}>{children}</div>;
}
