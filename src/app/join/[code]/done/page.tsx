import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/shell/app-header";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { requireSession } from "@/lib/guards";
import { getSignupDone, getSignupTournament, type SignupRow } from "@/lib/signup/queries";
import { closingLabel, firstName } from "@/lib/signup/rules";
import { CancelAsk, Withdraw } from "./done-actions";

export const dynamic = "force-dynamic";

// Mocks: Signup-Done / M-Signup-Done ("You're in"), open and closed.
export default async function SignupDonePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await getSignupTournament(code);
  if (!t) notFound();
  const viewer = await requireSession();
  const done = await getSignupDone(t, viewer);
  if (!done.signedUp) redirect(`/join/${code}`);
  const open = t.state === "OPEN";
  const closes = t.signupClosesAt;

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-[560px] flex-col gap-6 px-5 pt-7 pb-8 leading-[normal] text-ink md:px-8 md:pt-12 md:pb-20">
        <div className="flex flex-col gap-3">
          <span className="flex size-12 items-center justify-center rounded-full bg-done-bg text-done">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <div>
            <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:text-[30px]">
              You’re in
            </h1>
            <p className="mt-1.5 mb-0 text-[14px] leading-normal text-muted md:text-[15px]">
              {t.name} ·{" "}
              {open
                ? `change it until ${closingLabel(closes!)}`
                : `sign-ups closed ${closes ? formatDate(closes) : ""}`}
            </p>
          </div>
        </div>

        {done.incoming.map((i) => (
          <Link
            key={i.id}
            href={`/join/request/${i.id}`}
            className="flex items-center gap-3 rounded-[14px] border border-select-border bg-select-bg px-4 py-3 text-ink no-underline hover:text-ink"
          >
            <span className="flex-1 text-[14px] leading-normal">
              <b className="font-semibold">{i.from.name}</b> asked you to play {i.eventName}
            </span>
            <span className="inline-flex h-11 items-center text-[14px] font-semibold text-brand">
              Answer
            </span>
          </Link>
        ))}

        <div>
          {done.games.map((g) => {
            const s = status(g, open);
            return (
              <div
                key={g.event}
                className="flex items-center justify-between gap-3 border-t border-divider py-3"
              >
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold">{g.name}</span>
                  <span className="mt-0.5 block text-[12.5px] text-muted md:text-[13px]">
                    {s.sub}
                  </span>
                  {open && g.status.kind === "WAITING" && (
                    <span className="-mb-3 flex flex-wrap items-center gap-x-2">
                      <CancelAsk requestId={g.status.requestId} />
                    </span>
                  )}
                </span>
                <span className="flex flex-none items-center gap-1">
                  <span
                    className={cn(
                      "inline-flex h-6 items-center rounded-full px-[9px] text-[12px] font-bold whitespace-nowrap",
                      s.tone === "in" && "bg-done-bg text-done",
                      s.tone === "wait" && "bg-warn-bg text-warn",
                      s.tone === "grey" && "bg-surface text-muted-2",
                    )}
                  >
                    {s.status}
                  </span>
                </span>
              </div>
            );
          })}
        </div>

        <div className="rounded-[14px] bg-surface px-4 py-3.5 text-[13.5px] leading-[1.6] text-muted-2">
          {open
            ? `Matches are made after sign-ups close on ${formatDate(closes!)}. Yours will show on the home page.`
            : "Only an organiser can change your games now. Your matches show on the home page once each game is set up."}
        </div>

        <div className="flex flex-col gap-2.5">
          <ButtonLink href="/" size="xl" className="md:h-[52px] md:rounded-xl md:text-[15px]">
            Go to the home page
          </ButtonLink>
          {open && (
            <>
              <ButtonLink
                href={`/join/${code}`}
                variant="secondary"
                size="lg"
                className="rounded-[14px] md:rounded-xl"
              >
                Change my sign-up
              </ButtonLink>
              <Withdraw code={code} games={done.games.length} />
            </>
          )}
        </div>
      </main>
    </>
  );
}

function status(
  g: SignupRow,
  open: boolean,
): { sub: string; status: string; tone: "in" | "wait" | "grey" } {
  switch (g.status.kind) {
    case "SINGLES":
      return { sub: "On your own", status: "In", tone: "in" };
    case "PAIRED":
      return { sub: `With ${g.status.partner.name}`, status: "In", tone: "in" };
    case "WAITING": {
      const first = firstName(g.status.partner.name);
      return open
        ? { sub: `With ${g.status.partner.name}`, status: `Waiting for ${first}`, tone: "wait" }
        : { sub: `${first} didn’t confirm`, status: "Organiser pairs you", tone: "grey" };
    }
    case "LOOKING":
      return open
        ? { sub: "No partner yet", status: "Looking for a partner", tone: "wait" }
        : { sub: "No partner", status: "Organiser pairs you", tone: "grey" };
  }
}
