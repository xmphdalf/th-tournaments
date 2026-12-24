import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/shell/app-header";
import { ButtonLink } from "@/components/ui/button";
import { LogoMark } from "@/components/ui/logo";
import { googleEnabled } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, localDayKey } from "@/lib/format";
import { currentViewer } from "@/lib/guards";
import { getSignupForm, getSignupTournament } from "@/lib/signup/queries";
import { closingLabel, sportList } from "@/lib/signup/rules";
import { signIn } from "../../signin/actions";
import { SignupForm } from "./signup-form";
import { allowedDomain } from "@/lib/config";

export const dynamic = "force-dynamic";

// Mocks: design Sign-up link · parked (15 Dec): Signup-Join / M-Signup-Join (signed out),
// Signup-Form / M-Signup-Form (the one page). Outside (site) so it opens signed out.
export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await getSignupTournament(code);
  if (!t) notFound();
  const viewer = await currentViewer();
  const here = `/join/${code}`;
  // Closed, but they're signed up: show where their games stand.
  if (viewer && t.state === "CLOSED") {
    const reg = await db.registration.findFirst({
      where: { tournamentId: t.id, person: { email: viewer.email } },
      select: { id: true },
    });
    if (reg) redirect(`${here}/done`);
  }

  if (!viewer || t.state !== "OPEN") {
    const open = t.state === "OPEN";
    const google = googleEnabled();
    return (
      <div className="flex min-h-dvh flex-col bg-brand-tint px-6 pb-10 leading-[normal] text-ink md:items-center md:justify-center md:py-12">
        <main className="flex flex-1 flex-col items-center justify-center gap-[22px] text-center md:w-full md:max-w-[460px] md:flex-none md:gap-7 md:rounded-[24px] md:bg-white md:px-10 md:py-12 md:shadow-[0_1px_3px_rgba(31,34,51,0.06)]">
          <LogoMark className="h-[62px] w-14" />
          <div>
            <p className="m-0 text-[13px] font-semibold text-muted">
              {open ? "You’re invited to play" : "Sign-ups"}
            </p>
            <h1 className="mt-2 mb-0 text-[26px] leading-[1.2] font-bold tracking-[-0.02em]">
              {t.name}
            </h1>
            <p className="mt-2.5 mb-0 text-[15px] leading-normal text-muted">
              {t.dates} · {sportList(t.sports)}
            </p>
          </div>
          <span
            className={
              "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold " +
              (open ? "bg-done-bg text-done" : "bg-white text-muted-2 md:bg-surface")
            }
          >
            <span
              aria-hidden="true"
              className={"size-1.5 rounded-full " + (open ? "bg-ok-dot" : "bg-placeholder")}
            />
            {open
              ? `Sign-ups close ${closingLabel(t.signupClosesAt!)}`
              : t.signupClosesAt
                ? `Sign-ups closed on ${formatDate(t.signupClosesAt)}`
                : "Sign-ups are closed"}
          </span>
          <div className="hidden w-full flex-col gap-3.5 md:flex">
            <Action open={open} viewer={!!viewer} google={google} next={here} />
          </div>
        </main>
        <div className="flex flex-col gap-3.5 md:hidden">
          <Action open={open} viewer={!!viewer} google={google} next={here} />
        </div>
      </div>
    );
  }

  const form = await getSignupForm(t, viewer);
  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-[720px] flex-col gap-[26px] px-5 pt-4 pb-6 leading-[normal] text-ink md:gap-8 md:px-8 md:pt-8 md:pb-20">
        <SignupForm
          tournament={{
            code,
            name: t.name,
            dates: t.dates,
            sports: sportList(t.sports),
            closes: closingLabel(t.signupClosesAt!),
            askPhone: t.signupAskPhone,
            askGender: t.signupAskGender,
            cricketSoon: t.cricketSoon,
            startsOn: t.startsOn.toISOString().slice(0, 10),
            endsOn: t.endsOn.toISOString().slice(0, 10),
            daysOff: t.daysOff.map((d) => d.toISOString().slice(0, 10)),
            today: localDayKey(new Date()),
          }}
          form={form}
        />
      </main>
    </>
  );
}

function Action({
  open,
  viewer,
  google,
  next,
}: {
  open: boolean;
  viewer: boolean;
  google: boolean;
  next: string;
}) {
  const domain = allowedDomain();
  if (!open)
    return (
      <>
        <ButtonLink
          href={viewer ? "/" : "/signin"}
          size="xl"
          className="w-full md:h-[52px] md:rounded-xl"
        >
          Follow the tournament
        </ButtonLink>
        <p className="m-0 text-center text-[13px] text-muted-2">
          Missed it? Ask an organiser to add you.
        </p>
      </>
    );
  return (
    <>
      {google ? (
        <form action={signIn} className="w-full">
          <input type="hidden" name="next" value={next} />
          <button
            type="submit"
            className="flex h-14 w-full items-center justify-center rounded-[14px] bg-brand text-[16px] font-semibold text-white hover:bg-brand-dark md:h-[52px] md:rounded-xl md:text-[15px]"
          >
            Continue with Google
          </button>
        </form>
      ) : (
        // Without Google keys: today's sign-in, then straight back here (17 Dec).
        <>
          <ButtonLink
            href={`/signin?next=${encodeURIComponent(next)}`}
            size="xl"
            className="w-full md:h-[52px] md:rounded-xl"
          >
            Sign in to sign up
          </ButtonLink>
          <ButtonLink
            href={`/signup?next=${encodeURIComponent(next)}`}
            variant="secondary"
            size="lg"
            className="w-full rounded-[14px] md:rounded-xl"
          >
            Create an account
          </ButtonLink>
        </>
      )}
      <p className="m-0 text-center text-[13px] text-muted-2">
        {domain ? `Use your ${domain} account. ` : ""}You come straight back to the sign-up page.
      </p>
    </>
  );
}
