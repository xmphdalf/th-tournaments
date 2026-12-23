import Link from "next/link";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/cn";
import { db } from "@/lib/db";
import { formatCalendarDate, formatDateRange, tournamentStatus } from "@/lib/format";
import { closingLabel, signupState } from "@/lib/signup/rules";
import { VisibilityPicker } from "./visibility";
import { tournamentOverview, type Attention, type GameRow } from "./data";

const ATTENTION: Record<Attention["kind"], { box: string; dot: string; action: string }> = {
  noShow: { box: "bg-live-bg", dot: "bg-live", action: "Decide" },
  noScorer: { box: "bg-warn-bg", dot: "bg-warn-dot", action: "Assign" },
  setUp: { box: "bg-surface", dot: "bg-brand", action: "Set up" },
  unplaced: { box: "bg-surface", dot: "bg-brand", action: "See who" },
  tied: { box: "bg-warn-bg", dot: "bg-warn-dot", action: "Add play-off" },
};

function attentionHref(a: Attention): string {
  if (a.kind === "noShow") return `/admin/matches/${a.matchId}/no-show`;
  return a.href;
}

function AttentionCard({ item }: { item: Attention }) {
  const style = ATTENTION[item.kind];
  const titlePhone = item.kind === "setUp" ? item.titlePhone : item.title;
  const detailPhone = item.kind === "noShow" ? item.detailPhone : item.detail;
  return (
    <Link
      href={attentionHref(item)}
      className={cn(
        "flex items-center gap-3 rounded-[14px] p-4 text-ink no-underline hover:text-ink md:gap-3.5 md:rounded-card md:px-5 md:py-[18px]",
        style.box,
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-[9px] flex-none rounded-full md:size-2.5", style.dot)}
      />
      <span className="flex-1">
        <b className="text-[15px] font-semibold md:text-base">
          <span className="md:hidden">{titlePhone}</span>
          <span className="hidden md:inline">{item.title}</span>
        </b>
        <span className="mt-0.5 block text-[13px] text-muted md:text-sm">
          <span className="md:hidden">{detailPhone}</span>
          <span className="hidden md:inline">{item.detail}</span>
        </span>
      </span>
      <span className="text-sm font-semibold text-brand">{style.action}</span>
    </Link>
  );
}

function Bar({ pct }: { pct: number }) {
  return (
    <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-divider">
      <span className="block h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
    </span>
  );
}

function GamesTable({ rows }: { rows: GameRow[] }) {
  return (
    <table className="hidden w-full border-collapse text-[15px] md:table">
      <thead>
        <tr className="text-left text-[13px] text-muted">
          <th scope="col" className="pb-3 font-semibold">
            Game
          </th>
          <th scope="col" className="pb-3 font-semibold">
            Format
          </th>
          <th scope="col" className="pb-3 font-semibold">
            Players
          </th>
          <th scope="col" className="pb-3 font-semibold">
            Progress
          </th>
          <th scope="col" className="pb-3 font-semibold">
            Scorers
          </th>
          <th scope="col" className="pb-3 font-semibold">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((g) => (
          <tr key={g.id} className="border-t border-divider">
            <td className="py-[18px] font-bold">{g.name}</td>
            <td className="py-[18px] text-muted-2">{g.format}</td>
            <td className="tabular py-[18px] text-muted-2">{g.players}</td>
            <td className="w-[220px] py-[18px] pr-4">
              <span className="mb-1.5 block text-sm text-muted-2">{g.progress}</span>
              <Bar pct={g.pct} />
            </td>
            <td className="py-[18px] text-muted-2">{g.scorers}</td>
            <td className="py-[18px] text-right">
              {g.cta && (
                <Link
                  href={g.cta.href}
                  className="inline-flex h-11 items-center font-semibold no-underline"
                >
                  {g.cta.label}
                </Link>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function GameCards({ rows }: { rows: GameRow[] }) {
  return (
    <div className="flex flex-col gap-2.5 md:hidden">
      {rows.map((g) => (
        <Link
          key={g.id}
          href={g.phoneHref}
          className="flex flex-col gap-2.5 rounded-card border border-border p-4 text-ink no-underline hover:text-ink"
        >
          <span className="flex items-baseline justify-between">
            <b className="text-base font-bold">{g.name}</b>
            <span className="text-[13px] text-muted">{g.playersPhone}</span>
          </span>
          <span className="text-[13.5px] text-muted-2">{g.progressPhone}</span>
          <Bar pct={g.pct} />
          <span className="text-[13px] text-muted">Scorers: {g.scorers}</span>
        </Link>
      ))}
    </div>
  );
}

const STATUS_CHIP = {
  RUNNING: { tone: "done", word: "Running" },
  UPCOMING: { tone: "neutral", word: "Coming soon" },
  ENDED: { tone: "neutral", word: "Ended" },
} as const;

/** Admin-Games: the tournament page for admins. Also drawn under the no-show sheet. */
export async function TournamentOverview({
  tournament,
}: {
  tournament: { id: string; name: string; startsOn: Date; endsOn: Date };
}) {
  const { rows, attention, add } = await tournamentOverview(tournament.id);
  // Sign-up link (17 Dec): where it stands, and the way to Sign-ups.
  const signup = await db.tournament.findUnique({
    where: { id: tournament.id },
    select: {
      signupCode: true,
      signupClosesAt: true,
      startsOn: true,
      endsOn: true,
      endedAt: true,
      isPublic: true,
      shareCode: true,
      _count: { select: { registrations: true } },
    },
  });
  const signupOpen = signup ? signupState(signup) === "OPEN" : false;
  const status = STATUS_CHIP[tournamentStatus(tournament)];
  const after = formatDateRange(tournament.endsOn, tournament.endsOn).split(" – ")[0];
  const editHref = `/admin/tournaments/${tournament.id}/edit`;
  // Once it has ended, the next tournament can be made (requirements §2).
  const ended = tournamentStatus(tournament) === "ENDED";
  const early = signup && tournamentStatus(signup) === "UPCOMING" ? signup : null;
  return (
    <main className="mx-auto flex max-w-[1280px] flex-col gap-6 px-5 pt-5 pb-8 leading-[normal] text-ink md:gap-9 md:px-8 md:pt-10 md:pb-20">
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
        <h1 className="m-0 text-[26px] leading-[1.2] font-bold tracking-[-0.02em] md:text-[32px] md:leading-normal">
          {tournament.name}
        </h1>
        <Chip
          tone={status.tone}
          dot
          className="h-6 self-start px-[9px] text-xs md:h-[26px] md:self-auto md:px-2.5 md:text-[12.5px]"
        >
          {status.word}
        </Chip>
        <span className="hidden flex-1 md:block" />
        {ended ? (
          <Link
            href="/admin/tournaments/new"
            className="hidden h-11 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-white no-underline hover:bg-brand-dark hover:text-white md:inline-flex"
          >
            New tournament
          </Link>
        ) : (
          <span
            title="One tournament runs at a time"
            className="hidden h-11 items-center px-3.5 text-sm font-medium text-muted md:inline-flex"
          >
            New tournament · after {after}
          </span>
        )}
        <Link
          href={editHref}
          className="hidden h-11 items-center rounded-[10px] border border-border-strong px-4 text-sm font-semibold text-ink no-underline hover:text-ink md:inline-flex"
        >
          Edit tournament &amp; registrations
        </Link>
        <div className="mt-1 grid grid-cols-2 gap-2 md:hidden">
          <Link
            href={editHref}
            className="flex h-12 items-center justify-center rounded-xl border border-border-strong text-sm font-semibold text-ink no-underline hover:text-ink"
          >
            Edit &amp; registrations
          </Link>
          {ended ? (
            <Link
              href="/admin/tournaments/new"
              className="flex h-12 items-center justify-center rounded-xl bg-brand text-sm font-semibold text-white no-underline hover:text-white"
            >
              New tournament
            </Link>
          ) : (
            <span
              title="One tournament runs at a time"
              className="flex h-12 items-center justify-center rounded-xl bg-surface text-center text-[13px] font-medium text-muted"
            >
              New tournament
              <br />
              after {after}
            </span>
          )}
        </div>
      </div>

      {/* Only before the first day: from then on everyone who signs in sees it (23 Dec). */}
      {early && (
        <div className="-mt-2 flex flex-col gap-2 md:-mt-5 md:flex-row md:items-center md:gap-3.5">
          <VisibilityPicker
            tournamentId={tournament.id}
            isPublic={early.isPublic}
            noteId="visibility-note"
          />
          <p id="visibility-note" className="m-0 text-[13px] leading-[1.45] text-muted md:text-sm">
            {early.isPublic
              ? "Everyone who signs in sees it on the site."
              : `Only admins see it on the site. It goes public by itself on ${formatCalendarDate(tournament.startsOn)}.`}
            {!early.isPublic &&
              early.shareCode &&
              " The share link is on, so anyone with that link still sees the fixtures."}
            {!early.isPublic &&
              signupOpen &&
              " Sign-ups are open, so everyone who signs in still sees its name, dates and games."}
          </p>
        </div>
      )}

      {signup?.signupCode && (
        <Link
          href={`/admin/tournaments/${tournament.id}/signups`}
          className="-mb-2 flex items-center gap-3 rounded-[14px] border border-border p-4 text-ink no-underline hover:text-ink md:-mb-4 md:gap-3.5 md:rounded-card md:px-5 md:py-[18px]"
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-[9px] flex-none rounded-full md:size-2.5",
              signupOpen ? "bg-ok-dot" : "bg-placeholder",
            )}
          />
          <span className="flex-1">
            <b className="text-[15px] font-semibold md:text-base">
              {signupOpen ? "Sign-ups open" : "Sign-ups closed"} · {signup._count.registrations}{" "}
              {signup._count.registrations === 1 ? "person" : "people"}
            </b>
            <span className="mt-0.5 block text-[13px] text-muted md:text-sm">
              {signupOpen
                ? `Closes ${closingLabel(signup.signupClosesAt!)}`
                : "Only admins can change who plays now"}
            </span>
          </span>
          <span className="text-sm font-semibold text-brand">Sign-ups</span>
        </Link>
      )}

      {attention.length > 0 && (
        <section
          aria-labelledby="todo"
          className="flex flex-col gap-2 md:grid md:grid-cols-[repeat(auto-fit,minmax(320px,1fr))] md:gap-3"
        >
          <h2 id="todo" className="sr-only">
            Needs attention
          </h2>
          {attention.map((a, i) => (
            <AttentionCard key={i} item={a} />
          ))}
        </section>
      )}

      <section aria-labelledby="games" className="flex flex-col gap-2.5 md:block">
        <h2 id="games" className="m-0 text-lg font-bold md:mb-3 md:text-xl">
          Games
        </h2>
        <GamesTable rows={rows} />
        <GameCards rows={rows} />
        {add.length > 0 && (
          <div className="flex flex-wrap gap-x-5 md:mt-2">
            {add.map((a) => (
              <Link
                key={a.href}
                href={a.href}
                className="inline-flex h-11 items-center text-sm font-semibold no-underline"
              >
                <span aria-hidden="true">+&nbsp;</span>
                {a.label}
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
