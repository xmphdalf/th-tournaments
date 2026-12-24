import Link from "next/link";
import { publicOrigin, withoutScheme } from "@/lib/site-origin";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { AppHeader } from "@/components/shell/app-header";
import { ButtonLink } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { db } from "@/lib/db";
import { formatDate, formatWhen, localDayKey } from "@/lib/format";
import { requireAdminSession } from "@/lib/guards";
import type { EventKey } from "@/lib/import/registrations";
import { getAdminSignups } from "@/lib/signup/queries";
import {
  closingLabel,
  defaultClosesAt,
  eventName,
  eventsFor,
  sixPmLocal,
  announcement,
} from "@/lib/signup/rules";
import { AddSomeoneForm, CloseNow, CopyButton, LinkForm, PairWith } from "./signup-forms";
import { minutesOfDay } from "@/lib/zone";
import { allowedDomain } from "@/lib/config";

export const dynamic = "force-dynamic";

const PEOPLE_SHOWN = 10;

// Mocks: Signup-Admin-List / M-Signup-Admin-List (open and closed), page "Sign-up link · parked".
export default async function AdminSignupsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tournamentId: string }>;
  searchParams: Promise<{
    closing?: string;
    pick?: string;
    add?: string;
    all?: string;
    q?: string;
  }>;
}) {
  await requireAdminSession();
  const { tournamentId } = await params;
  const sp = await searchParams;
  const data = await getAdminSignups(tournamentId);
  if (!data) notFound();
  const { tournament: t } = data;
  const here = `/admin/tournaments/${t.id}/signups`;
  // The configured site address, not the request's Host header: behind a proxy that can read
  // localhost:3000 (17 Dec).
  const domain = allowedDomain();
  const joinUrl = t.signupCode
    ? `${publicOrigin(process.env.BETTER_AUTH_URL, await headers())}/join/${t.signupCode}`
    : "";
  const link = withoutScheme(joinUrl);
  const open = t.state === "OPEN";
  const closesAt = t.signupClosesAt;
  // Default closing time for the forms: the current one, or the day before at 6:00 pm.
  // Late sign-ups on a tournament that has started: the day before has passed, so offer the
  // next 6 pm instead.
  const now = new Date();
  const dayBefore = defaultClosesAt(localDayKey(t.startsOn));
  const nextSixPm = [0, 1].map((d) =>
    sixPmLocal(localDayKey(new Date(now.getTime() + d * 86_400_000))),
  );
  const base =
    closesAt && closesAt > now
      ? closesAt
      : dayBefore > now
        ? dayBefore
        : nextSixPm.find((d) => d > now)!;
  const baseDay = localDayKey(base);
  const baseMin = minutesOfDay(base);

  const q = (sp.q ?? "").trim().toLowerCase();
  const filtered = q ? data.people.filter((p) => p.name.toLowerCase().includes(q)) : data.people;
  const shown = sp.all || q ? filtered : filtered.slice(0, PEOPLE_SHOWN);

  return (
    <>
      <AppHeader mode="admin" active="tournament" back={{ label: "Tournament", href: "/admin" }} />
      <main className="mx-auto flex max-w-[960px] flex-col gap-7 px-5 pt-5 pb-8 leading-[normal] text-ink md:gap-9 md:px-8 md:pt-10 md:pb-20">
        <div>
          <Link
            href="/admin"
            className="hidden h-11 items-center text-[14px] font-medium text-muted no-underline hover:text-muted md:inline-flex"
          >
            &lt; Tournament
          </Link>
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:mt-1.5 md:text-[32px]">
            Sign-ups
          </h1>
          {t.signupCode ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
              <span
                className={cn(
                  "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-bold",
                  open ? "bg-done-bg text-done" : "bg-surface text-muted-2",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn("size-1.5 rounded-full", open ? "bg-ok-dot" : "bg-placeholder")}
                />
                {open ? "Open" : "Closed"}
              </span>
              <span className="text-[13.5px] text-muted md:text-[14px]">
                {open
                  ? `Closes ${closingLabel(closesAt!)}`
                  : `Closed ${closesAt ? closingLabel(closesAt) : ""}`}{" "}
                · {data.people.length} {data.people.length === 1 ? "person" : "people"}
                {open ? " so far" : ""}
              </span>
            </div>
          ) : (
            <p className="mt-2 mb-0 text-[14px] leading-normal text-muted md:text-[15px]">
              {t.name} · {data.people.length} {data.people.length === 1 ? "person" : "people"} from
              the CSV
            </p>
          )}
        </div>

        {!t.signupCode ? (
          <section
            aria-labelledby="open-link"
            className="flex flex-col gap-4 rounded-2xl border border-border p-4 md:p-5"
          >
            <div>
              <h2 id="open-link" className="m-0 text-[17px] font-bold md:text-[18px]">
                Open a sign-up link
              </h2>
              <p className="mt-1.5 mb-0 text-[14px] leading-normal text-muted">
                For late sign-ups. People sign up here with their work account, and doubles partners
                pick each other. Everyone from the CSV keeps their games.
              </p>
            </div>
            <LinkForm
              tournamentId={t.id}
              closesOn={baseDay}
              closesAt={baseMin}
              asks={{ phone: t.signupAskPhone, gender: t.signupAskGender }}
              button="Open sign-ups"
            />
          </section>
        ) : (
          <section
            aria-label="Sign-up link"
            className="flex flex-col gap-3 rounded-2xl border border-border p-4 md:p-5"
          >
            <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-3.5">
              <span className="min-w-0 md:min-w-[280px] md:flex-1">
                <span className="block text-[13px] font-semibold text-muted">Sign-up link</span>
                <span
                  className={cn(
                    "mt-1 block text-[16px] font-semibold break-all md:text-[18px]",
                    open ? "text-ink" : "text-muted",
                  )}
                >
                  {link}
                </span>
              </span>
              {open ? (
                <CopyButton text={joinUrl} label="Copy link" primary />
              ) : (
                <ButtonLink href="/admin" size="lg">
                  Set up games
                </ButtonLink>
              )}
            </div>
            <p className="m-0 text-[14px] leading-normal text-muted">
              {open
                ? `Post it in your group chat. ${domain ? `Anyone with a ${domain} account` : "Anyone"} can sign up until it closes.`
                : "The link now says sign-ups are closed. People who missed it can ask you to add them."}
            </p>
            {open && (
              <div className="flex flex-col gap-2.5 rounded-xl bg-surface px-4 py-3.5">
                <span className="text-[13px] font-semibold text-muted">
                  Message for your group chat
                </span>
                <p className="m-0 text-[15px] leading-[1.6] text-ink">
                  {announcement({
                    name: t.name,
                    dates: t.dates,
                    sports: t.sports,
                    link,
                    closesAt,
                  })}
                </p>
                <CopyButton
                  text={announcement({
                    name: t.name,
                    dates: t.dates,
                    sports: t.sports,
                    link: joinUrl,
                    closesAt,
                  })}
                  label="Copy message"
                />
              </div>
            )}
            <div className="-mx-3 -mb-2 flex flex-wrap gap-1">
              <Link
                href={`${here}?closing=1`}
                className="inline-flex h-11 items-center px-3 text-[14px] font-semibold no-underline"
              >
                {open ? "Change closing time" : "Reopen sign-ups"}
              </Link>
              {open ? (
                <CloseNow tournamentId={t.id} />
              ) : (
                <Link
                  href={`/admin/tournaments/${t.id}/edit`}
                  className="inline-flex h-11 items-center px-3 text-[14px] font-semibold no-underline"
                >
                  Upload a CSV too
                </Link>
              )}
            </div>
          </section>
        )}

        <section aria-labelledby="games" className="flex flex-col gap-1.5">
          <h2 id="games" className="mt-0 mb-2 text-[17px] font-bold md:text-[18px]">
            By game
          </h2>
          <table className="w-full border-collapse text-[14px] tabular-nums md:text-[15px]">
            <thead>
              <tr className="text-left text-[12.5px] text-muted md:text-[13px]">
                <th scope="col" className="pb-2.5 font-semibold">
                  Game
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  Signed up
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  Ready
                </th>
              </tr>
            </thead>
            <tbody>
              {data.byGame.map((g) => (
                <tr key={g.event} className="border-t border-divider align-top">
                  <td className="py-3 pr-3 font-semibold">{g.name}</td>
                  <td className="py-3 pr-3 text-muted-2">{g.signedUp}</td>
                  <td className={cn("py-3 font-semibold", g.waiting ? "text-warn" : "text-done")}>
                    {g.ready}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {data.waiting.length > 0 && (
          <section
            aria-labelledby="look"
            className="rounded-[14px] border border-warn-border bg-warn-soft px-4 pt-1.5 pb-2.5 md:px-5"
          >
            <h2 id="look" className="m-0 pt-3 pb-1.5 text-[14px] font-bold text-warn">
              {data.waiting.length}{" "}
              {open
                ? data.waiting.length === 1
                  ? "person is waiting for a partner"
                  : "people are waiting for a partner"
                : data.waiting.length === 1
                  ? "person still has no partner"
                  : "people still have no partner"}
            </h2>
            {data.waiting.map((w) => (
              <div
                key={`${w.personId}-${w.event}`}
                className="flex items-center gap-3.5 border-t border-warn-divider py-2.5"
              >
                <span className="flex-1 text-[14px] leading-[1.45] md:text-[14.5px]">
                  <b className="font-semibold">{w.name}</b>{" "}
                  <span className="text-muted-2">
                    · {w.eventName}:{" "}
                    {w.asked
                      ? !w.asked.signedIn
                        ? `invited ${w.asked.name}, who hasn’t signed in yet`
                        : open
                          ? `asked ${w.asked.name} on ${formatDate(w.asked.at)}, no answer yet`
                          : `${w.asked.name} didn’t answer`
                      : "no partner yet"}
                  </span>
                </span>
                <Link
                  href={`${here}?pick=${w.personId}.${w.event}`}
                  className="inline-flex h-11 items-center px-3 text-[14px] font-semibold whitespace-nowrap no-underline"
                >
                  Pick partner
                </Link>
              </div>
            ))}
            <p className="mt-1 mb-0 text-[13px] text-warn">
              You can also pair people when you set up the game.
            </p>
          </section>
        )}

        <section aria-labelledby="people" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="people" className="m-0 flex-1 text-[17px] font-bold md:text-[18px]">
              People <span className="font-medium text-muted">· {data.people.length}</span>
            </h2>
            <form className="order-last w-full md:order-none md:w-60" role="search">
              <label className="flex h-11 items-center gap-2 rounded-[10px] border border-border-strong px-3">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                  className="text-muted"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" />
                </svg>
                <input
                  type="search"
                  name="q"
                  defaultValue={sp.q ?? ""}
                  aria-label="Search people"
                  placeholder="Search by name"
                  className="min-w-0 flex-1 border-0 bg-transparent text-[14px] font-medium text-ink outline-0"
                />
              </label>
            </form>
            <Link
              href={`${here}?add=1`}
              className="inline-flex h-11 items-center rounded-[10px] border border-border-strong bg-white px-3.5 text-[14px] font-semibold text-ink no-underline hover:text-ink"
            >
              Add someone
            </Link>
          </div>
          {/* Desktop: table. Phone: rows. */}
          <table className="hidden w-full border-collapse text-[14.5px] md:table">
            <thead>
              <tr className="text-left text-[13px] text-muted">
                <th scope="col" className="w-[22%] pb-2.5 font-semibold">
                  Name
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  Games
                </th>
                <th scope="col" className="w-[18%] pb-2.5 font-semibold">
                  Signed up
                </th>
                <th scope="col" className="w-[14%] pb-2.5 font-semibold">
                  From
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className="border-t border-divider align-top">
                  <td className="py-3 pr-3 font-semibold">{p.name}</td>
                  <td className="py-3 pr-3 leading-normal text-muted-2">
                    {p.games.join(", ") || "Box cricket only"}
                  </td>
                  <td className="py-3 pr-3 text-muted-2">{formatWhen(p.submittedAt)}</td>
                  <td className="py-3">
                    <From source={p.source} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="md:hidden">
            {shown.map((p) => (
              <div key={p.id} className="flex items-start gap-3 border-t border-divider py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">{p.name}</span>
                  <span className="mt-0.5 block text-[13px] leading-normal text-muted-2">
                    {p.games.join(", ") || "Box cricket only"}
                  </span>
                </span>
                <From source={p.source} />
              </div>
            ))}
          </div>
          {!sp.all && !q && filtered.length > PEOPLE_SHOWN && (
            <Link
              href={`${here}?all=1`}
              className="inline-flex h-11 items-center self-start text-[14px] font-semibold no-underline"
            >
              Show all {filtered.length}
            </Link>
          )}
          {q && !filtered.length && (
            <p className="m-0 text-[14px] text-muted">Nobody called that has signed up.</p>
          )}
        </section>
      </main>

      {sp.closing && t.signupCode && (
        <Sheet
          eyebrow="Sign-ups"
          title={open ? "Change closing time" : "Reopen sign-ups"}
          closeHref={here}
        >
          <LinkForm
            tournamentId={t.id}
            closesOn={baseDay}
            closesAt={baseMin}
            asks={null}
            button={open ? "Save closing time" : "Reopen sign-ups"}
          />
        </Sheet>
      )}
      {sp.pick && (await PickSheet({ tournamentId: t.id, pick: sp.pick, here, data }))}
      {sp.add &&
        (await AddSheet({
          tournamentId: t.id,
          here,
          sports: t.sports,
          signedUp: data.people.map((p) => p.id),
        }))}
    </>
  );
}

function From({ source }: { source: string }) {
  const word = source === "LINK" ? "Link" : source === "ADMIN" ? "Admin" : "CSV";
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full px-[9px] text-[12px] font-bold whitespace-nowrap",
        source === "LINK" ? "bg-brand-tint text-brand-dark" : "bg-surface text-muted-2",
      )}
    >
      {word}
    </span>
  );
}

async function PickSheet({
  tournamentId,
  pick,
  here,
  data,
}: {
  tournamentId: string;
  pick: string;
  here: string;
  data: NonNullable<Awaited<ReturnType<typeof getAdminSignups>>>;
}) {
  const [personId, event] = pick.split(".") as [string, EventKey];
  const who = data.waiting.find((w) => w.personId === personId && w.event === event);
  if (!who) return null;
  const others = data.waiting.filter((w) => w.event === event && w.personId !== personId);
  return (
    <Sheet eyebrow={eventName(event)} title={`Pick a partner for ${who.name}`} closeHref={here}>
      <p className="m-0 text-[14px] leading-normal text-muted">
        People in {eventName(event)} without a partner. Pairing them withdraws their open requests
        in this game.
      </p>
      <div>
        {others.map((o) => (
          <PairWith
            key={o.personId}
            tournamentId={tournamentId}
            event={event}
            a={personId}
            b={o.personId}
            name={o.name}
            note={o.asked ? `Asked ${o.asked.name}` : ""}
          />
        ))}
        {!others.length && (
          <p className="m-0 border-t border-divider pt-3 text-[14px] text-muted">
            Nobody else in {eventName(event)} is waiting. You can pair {who.name} when you set up
            the game.
          </p>
        )}
      </div>
    </Sheet>
  );
}

async function AddSheet({
  tournamentId,
  here,
  sports,
  signedUp,
}: {
  tournamentId: string;
  here: string;
  sports: string[];
  signedUp: string[];
}) {
  const people = await db.person.findMany({
    where: { id: { notIn: signedUp } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  return (
    <Sheet eyebrow="Sign-ups" title="Add someone" closeHref={here}>
      <AddSomeoneForm
        tournamentId={tournamentId}
        people={people}
        events={eventsFor(sports).map((e) => ({ event: e, name: eventName(e) }))}
      />
    </Sheet>
  );
}
