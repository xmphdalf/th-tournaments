import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/shell/app-header";
import { ButtonLink } from "@/components/ui/button";
import { formatWhen, initials } from "@/lib/format";
import { currentViewer } from "@/lib/guards";
import { db } from "@/lib/db";
import { getRequestFor } from "@/lib/signup/queries";
import { closingLabel, firstName } from "@/lib/signup/rules";
import { RequestAnswer } from "./request-answer";

export const dynamic = "force-dynamic";

// Mocks: Signup-Partner / M-Signup-Partner (request, and taken: already in a pair).
export default async function PartnerRequestPage({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  const { requestId } = await params;
  // A request link opened signed out comes back here after sign-in.
  const viewer = await currentViewer();
  if (!viewer) redirect(`/signin?next=/join/request/${requestId}`);
  const personId =
    viewer.personId ??
    (
      await db.person.findFirst({
        where: { emailAliases: { has: viewer.email } },
        select: { id: true },
      })
    )?.id ??
    "";
  const r = await getRequestFor(requestId, personId, viewer.email);
  if (!r) notFound();
  const code = r.tournament.signupCode;
  // Answered, withdrawn or closed: nothing to do here any more.
  if (r.status !== "PENDING" || r.tournament.state !== "OPEN") {
    return (
      <>
        <AppHeader />
        <main className="mx-auto flex max-w-[560px] flex-col gap-5 px-5 pt-7 pb-8 leading-[normal] text-ink md:px-8 md:pt-12">
          <p className="m-0 text-[13px] font-semibold text-muted">
            {r.tournament.name} · {r.eventName}
          </p>
          <h1 className="m-0 text-[24px] leading-[1.25] font-bold tracking-[-0.02em]">
            {r.status === "CANCELLED"
              ? `${firstName(r.from.name)} withdrew this request`
              : r.status === "ACCEPTED"
                ? `You play ${r.eventName} with ${firstName(r.from.name)}`
                : r.status === "PENDING"
                  ? "Sign-ups are closed"
                  : "This request is answered"}
          </h1>
          <ButtonLink
            href={code && r.tournament.state === "OPEN" ? `/join/${code}` : "/"}
            size="xl"
          >
            {code && r.tournament.state === "OPEN"
              ? "Go to the sign-up page"
              : "Go to the home page"}
          </ButtonLink>
        </main>
      </>
    );
  }
  if (r.locked) redirect(code ? `/join/${code}` : "/");

  const taken = r.currentPartner;
  const from = firstName(r.from.name);
  const me = viewer.name;
  return (
    <>
      <AppHeader />
      <main className="mx-auto flex min-h-[calc(100dvh-56px)] max-w-[560px] flex-col gap-[22px] px-5 pt-7 pb-8 leading-[normal] text-ink md:min-h-0 md:px-8 md:pt-12 md:pb-20">
        <div>
          <p className="m-0 text-[13px] font-semibold text-muted">
            {r.tournament.name} · {r.eventName}
          </p>
          <h1 className="mt-2 mb-0 text-[26px] leading-[1.25] font-bold tracking-[-0.02em] md:text-[30px]">
            {taken
              ? `You already play ${r.eventName} with ${firstName(taken.name)}`
              : `${r.from.name} wants to play ${r.eventName} with you`}
          </h1>
        </div>
        <div className="flex items-center gap-3.5 rounded-[18px] bg-surface p-4">
          <span className="flex flex-none">
            <span className="flex size-11 items-center justify-center rounded-full border-[3px] border-surface bg-ink text-[13px] font-bold text-white">
              {initials(r.from.name)}
            </span>
            <span className="-ml-3 flex size-11 items-center justify-center rounded-full border-[3px] border-surface bg-muted-2 text-[13px] font-bold text-white">
              {initials(taken ? taken.name : me)}
            </span>
          </span>
          <span>
            <span className="block text-[16px] font-bold">
              {taken ? `${r.from.name} asked too` : `${from} & ${firstName(me)}`}
            </span>
            <span className="mt-0.5 block text-[13px] text-muted">
              Asked {lower(formatWhen(r.createdAt))}
            </span>
          </span>
        </div>
        <p className="m-0 text-[15px] leading-[1.6] text-muted-2">
          {taken
            ? `You can only be in one pair per game. To play with ${from} instead, leave your pair with ${firstName(taken.name)}. ${firstName(taken.name)} goes back to looking for a partner and can pick someone else.`
            : `Accepting signs you up for ${r.eventName} as ${from}’s partner. Your other games stay as they are, and you can add more after.`}
        </p>
        <span className="flex-1 md:hidden" />
        <RequestAnswer
          requestId={r.id}
          code={code}
          taken={taken ? firstName(taken.name) : null}
          from={from}
          foot={
            taken
              ? `${from} sees your answer on the sign-up page.`
              : `You can answer until sign-ups close on ${closingLabel(r.tournament.signupClosesAt!)}.`
          }
        />
      </main>
    </>
  );
}

const lower = (s: string) =>
  s.startsWith("Today") || s.startsWith("Yesterday") ? s[0]!.toLowerCase() + s.slice(1) : s;
