import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Sheet } from "@/components/ui/sheet";
import { db } from "@/lib/db";
import { formatCalendarDate, formatDate, tournamentStatus } from "@/lib/format";
import { isParkedCricket, PLAYABLE_SPORTS } from "@/lib/games";
import { requireAdminSession } from "@/lib/guards";
import { EVENT_GAMES, EVENT_KEYS } from "@/lib/import/plan";
import { closingLabel, signupState } from "@/lib/signup/rules";
import { publicOrigin, withoutScheme } from "@/lib/site-origin";
import { deleteSummary, resetSummary, whyNoReopen } from "@/lib/tournament-lifecycle";
import { TournamentPageShell } from "../../page-shell";
import { DeleteForm, EndForm, ReopenForm, ResetForm } from "./lifecycle-forms";
import { ShareButton } from "./share-forms";
import { CopyButton } from "../signups/signup-forms";
import { TournamentForm } from "../../tournament-form";

// Mocks: Admin-EditTournament.dc.html (= Admin-NewTournament in edit mode),
// M-Admin-EditTournament.dc.html.
export default async function AdminTournamentEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ tournamentId: string }>;
  searchParams: Promise<{ end?: string; reset?: string; delete?: string }>;
}) {
  await requireAdminSession();
  const { tournamentId } = await params;
  const { end, reset, delete: del } = await searchParams;
  const t = await db.tournament.findUnique({
    where: { id: tournamentId },
    select: {
      id: true,
      name: true,
      startsOn: true,
      endsOn: true,
      endedAt: true,
      dayStart: true,
      dayEnd: true,
      daysOff: true,
      sports: true,
      signupCode: true,
      signupClosesAt: true,
      shareCode: true,
      games: { select: { id: true, sport: true, entryType: true, status: true } },
      imports: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { fileName: true, responses: true, createdAt: true },
      },
    },
  });
  if (!t) notFound();
  // Ticked sports, and any sport that has games from before sports were saved.
  const sports = PLAYABLE_SPORTS.filter(
    (sp) => t.sports.includes(sp) || t.games.some((g) => g.sport === sp && !isParkedCricket(g)),
  );
  // A sport with a game set up can't be unticked; the note shows its status (§11).
  const lockedSports = Object.fromEntries(
    sports.flatMap((sp) => {
      const set = t.games.filter(
        (g) => g.sport === sp && g.status !== "NOT_SET_UP" && !isParkedCricket(g),
      );
      if (!set.length) return [];
      return [[sp, set.every((g) => g.status === "ENDED") ? "Ended" : "Running"] as const];
    }),
  );
  const last = t.imports[0];
  // "Choose pair" / "Pick partner" open the game's set-up while it isn't set up yet.
  const setupIds = Object.fromEntries(
    EVENT_KEYS.flatMap((k) => {
      const g = t.games.find(
        (x) => x.sport === EVENT_GAMES[k].sport && x.entryType === EVENT_GAMES[k].entryType,
      );
      return g && g.status === "NOT_SET_UP" ? [[k, g.id]] : [];
    }),
  );
  // Games already set up: the re-upload keeps their fixtures and pairs (#48).
  const setUpEvents = EVENT_KEYS.filter((k) =>
    t.games.some(
      (x) =>
        x.sport === EVENT_GAMES[k].sport &&
        x.entryType === EVENT_GAMES[k].entryType &&
        x.status !== "NOT_SET_UP" &&
        x.status !== "COMING_SOON",
    ),
  );
  const day = (d: Date) => d.toISOString().slice(0, 10);
  // End, Reopen and Delete (10 Dec), Reset (17 Dec), requirements §13.
  const here = `/admin/tournaments/${t.id}/edit`;
  const ended = tournamentStatus(t) === "ENDED";
  const reopenBlock = t.endedAt ? await whyNoReopen(db, t.id) : null;
  const removing = del ? await deleteSummary(db, t.id) : null;
  const resetting = reset && !ended ? await resetSummary(db, t.id) : null;
  // View-only link (21 Dec): the configured site address, as for the sign-up link.
  const shareUrl = t.shareCode
    ? `${publicOrigin(process.env.BETTER_AUTH_URL, await headers())}/share/${t.shareCode}`
    : "";

  return (
    <TournamentPageShell
      title={`Edit ${t.name}`}
      intro="Change dates or sports, or upload a newer CSV of the registrations."
    >
      <TournamentForm
        mode="edit"
        initial={{
          id: t.id,
          name: t.name,
          startsOn: day(t.startsOn),
          endsOn: day(t.endsOn),
          dayStart: t.dayStart,
          dayEnd: t.dayEnd,
          daysOff: t.daysOff.map(day),
          sports,
          lockedSports,
          setupIds,
          setUpEvents,
          lastImport: last
            ? {
                fileName: last.fileName,
                text: `Uploaded ${formatDate(last.createdAt)} · ${last.responses} responses`,
              }
            : null,
        }}
      />
      {/* Sign-up link (17 Dec): late sign-ups for a CSV tournament, or the link's page. */}
      {!ended && (
        <section
          aria-labelledby="signup-link"
          className="flex flex-col gap-4 border-t border-divider pt-6 md:pt-8"
        >
          <h2 id="signup-link" className="m-0 text-[17px] font-bold md:text-[18px]">
            Sign-up link
          </h2>
          {t.signupCode ? (
            <Row
              title={signupState(t) === "OPEN" ? "Sign-ups are open" : "Sign-ups are closed"}
              text={
                signupState(t) === "OPEN"
                  ? `People can sign up until ${closingLabel(t.signupClosesAt!)}. The CSV above still works too: a newer form answer replaces an earlier sign-up.`
                  : "You can reopen sign-ups, or add people from Sign-ups."
              }
            >
              <Link href={`/admin/tournaments/${t.id}/signups`} className={OUTLINE}>
                Sign-ups
              </Link>
            </Row>
          ) : (
            <Row
              title="Open a sign-up link"
              text="For late sign-ups. People sign up with their own account, and everyone from the CSV keeps their games."
            >
              <Link href={`/admin/tournaments/${t.id}/signups`} className={OUTLINE}>
                Open a sign-up link
              </Link>
            </Row>
          )}
        </section>
      )}
      {/* View-only link and CSV (21 Dec, requirements §13): fixtures for people who don't sign in. */}
      <section
        id="share-link"
        aria-labelledby="share-link-h"
        className="flex scroll-mt-4 flex-col gap-4 border-t border-divider pt-6 md:pt-8"
      >
        <h2 id="share-link-h" className="m-0 text-[17px] font-bold md:text-[18px]">
          Share fixtures
        </h2>
        {t.shareCode ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-border p-4 md:p-5">
            <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-3.5">
              <span className="min-w-0 md:min-w-[280px] md:flex-1">
                <span className="block text-[13px] font-semibold text-muted">View-only link</span>
                <span className="mt-1 block text-[15px] font-semibold break-all text-ink md:text-[16px]">
                  {withoutScheme(shareUrl)}
                </span>
              </span>
              <CopyButton text={shareUrl} label="Copy link" primary />
            </div>
            <p className="m-0 text-[14px] leading-normal text-muted">
              Anyone with this link sees every game&apos;s fixtures and results without signing in:
              first names, times, places and scores. No emails or phone numbers.
            </p>
            <div className="-mx-3 -mb-2 flex flex-wrap gap-1">
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center px-3 text-[14px] font-semibold no-underline"
              >
                Open it
              </a>
              <a
                href={`/admin/tournaments/${t.id}/fixtures.csv`}
                download
                className="inline-flex h-11 items-center px-3 text-[14px] font-semibold no-underline"
              >
                Download CSV
              </a>
              <ShareButton tournamentId={t.id} change="new" label="New link" />
              <ShareButton tournamentId={t.id} change="off" label="Turn off" />
            </div>
            <p className="m-0 text-[13px] text-muted">
              New link: the old one stops working. Turn off: nobody can open it until you turn it on
              again.
            </p>
          </div>
        ) : (
          <>
            <Row
              title="View-only link"
              text="A link anyone can open without signing in, to see every game's fixtures and results. Only first names, times, places and scores. You can turn it off at any time."
            >
              <ShareButton tournamentId={t.id} change="on" label="Turn on link" outline />
            </Row>
            <Row
              title="Download fixtures"
              text="Every match as a CSV file for Excel or Google Sheets: game, round, day, time, place, sides and result."
            >
              <a href={`/admin/tournaments/${t.id}/fixtures.csv`} download className={OUTLINE}>
                Download CSV
              </a>
            </Row>
          </>
        )}
      </section>
      <section
        aria-labelledby="end-delete"
        className="flex flex-col gap-4 border-t border-divider pt-6 md:pt-8"
      >
        <h2 id="end-delete" className="m-0 text-[17px] font-bold md:text-[18px]">
          End, reset or delete
        </h2>
        {!ended && (
          <Row
            title="End tournament"
            text="It moves to past tournaments today, its matches can't be scored or changed, and you can start the next one. You can reopen it."
          >
            <Link href={`${here}?end=1`} className={OUTLINE}>
              End tournament
            </Link>
          </Row>
        )}
        {t.endedAt && (
          <Row
            title="Ended"
            text={`Ended by an admin on ${formatDate(t.endedAt)}. Its dates were ${formatCalendarDate(t.startsOn)} – ${formatCalendarDate(t.endsOn)}.`}
          >
            {reopenBlock ? (
              <p className="m-0 text-[13px] text-muted">{reopenBlock}</p>
            ) : (
              <ReopenForm id={t.id} />
            )}
          </Row>
        )}
        {!ended && (
          <Row
            title="Reset tournament"
            text="Takes it back to just after you made it: every game goes back to Not set up, and all its matches and results are removed. People and registrations stay."
          >
            <Link href={`${here}?reset=1`} className={OUTLINE}>
              Reset tournament
            </Link>
          </Row>
        )}
        {ended && !t.endedAt && (
          <p className="m-0 text-[14px] text-muted">
            It ended on its end date, {formatCalendarDate(t.endsOn)}.
          </p>
        )}
        <Row
          title="Delete tournament"
          text="Removes it for good with its games, matches, results and registrations. People and logins stay."
        >
          <Link href={`${here}?delete=1`} className={OUTLINE}>
            Delete tournament
          </Link>
        </Row>
      </section>
      {end && !ended && (
        <Sheet eyebrow="Tournament" title={`End ${t.name}?`} closeHref={here}>
          <p className="m-0 text-[15px] leading-normal text-ink-2">
            <b className="text-ink">What changes:</b> it shows as Ended under past tournaments from
            today. Results stay, nobody can score or change its matches, and New tournament unlocks.
            Matches not played stay as they are. You can reopen it while no other tournament is
            running.
          </p>
          <EndForm id={t.id} name={t.name} closeHref={here} />
        </Sheet>
      )}
      {resetting && (
        <Sheet eyebrow="Tournament" title={`Reset ${t.name}?`} closeHref={here}>
          {resetting.games || resetting.matches ? (
            <>
              <p className="m-0 text-[15px] leading-normal text-ink-2">
                <b className="text-ink">What changes:</b> {resetWords(resetting)}, with their
                scores, times, scorers and no-show reports. Pairs, replacements and withdrawals have
                to be done again. The tournament, its dates, people and registrations stay, and each
                game keeps its rules. This can&apos;t be undone.
              </p>
              <ResetForm id={t.id} name={t.name} closeHref={here} />
            </>
          ) : (
            <p className="m-0 text-[15px] leading-normal text-ink-2">
              No game is set up yet, so there&apos;s nothing to reset.
            </p>
          )}
        </Sheet>
      )}
      {removing && (
        <Sheet eyebrow="Tournament" title={`Delete ${t.name}?`} closeHref={here}>
          <p className="m-0 text-[15px] leading-normal text-ink-2">
            <b className="text-ink">What changes:</b> {deleteWords(removing)} are removed for good.
            People and their logins stay. This can&apos;t be undone.
          </p>
          <DeleteForm id={t.id} name={t.name} closeHref={here} />
        </Sheet>
      )}
    </TournamentPageShell>
  );
}

const OUTLINE =
  "inline-flex h-12 flex-none items-center justify-center rounded-[10px] border border-border-strong px-4 text-[14px] font-semibold text-ink no-underline hover:text-ink md:h-11";

function Row({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-6">
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold">{title}</div>
        <p className="mt-0.5 mb-0 text-[13.5px] leading-normal text-muted">{text}</p>
      </div>
      {children}
    </div>
  );
}

/** "3 games, 131 matches (12 with results) and 59 registrations". */
function deleteWords(r: { games: number; matches: number; played: number; registrations: number }) {
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const matches =
    n(r.matches, "match", "matches") + (r.played ? ` (${r.played} with results)` : "");
  return `${n(r.games, "game", "games")}, ${matches} and ${n(r.registrations, "registration", "registrations")}`;
}

/** "3 games go back to Not set up and 131 matches (12 with results) are removed for good". */
function resetWords(r: { games: number; matches: number; played: number }) {
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const games = `${n(r.games, "game goes", "games go")} back to Not set up`;
  if (!r.matches) return games;
  const matches =
    n(r.matches, "match", "matches") + (r.played ? ` (${r.played} with results)` : "");
  return `${games} and ${matches} ${r.matches === 1 ? "is" : "are"} removed for good`;
}
