import Link from "next/link";
import type { getHomeSignup } from "@/lib/signup/queries";
import { closingLabel } from "@/lib/signup/rules";

export type HomeSignup = NonNullable<Awaited<ReturnType<typeof getHomeSignup>>>;

/**
 * The home page's sign-up cards while a tournament's sign-ups are open (M-Signup-Home mock):
 * a partner's request to answer, then "Sign up to play" or "You're signed up".
 * `named` adds the tournament's name to the cards, for when the page's heading is another one.
 */
export function HomeSignupCards({ signup, named }: { signup: HomeSignup; named: boolean }) {
  const { code, incoming, mine } = signup;
  return (
    <div className="flex flex-col gap-3 md:grid md:grid-cols-[repeat(auto-fit,minmax(320px,1fr))] md:gap-4">
      {incoming.map((r) => (
        <section
          key={r.id}
          aria-label={`${r.from.name}’s request`}
          className="flex flex-col gap-3 rounded-[18px] bg-surface p-[18px] md:p-5"
        >
          <h2 className="m-0 text-[16px] leading-[1.35] font-bold">
            {r.from.name} asked you to play {r.eventName}
          </h2>
          <Link
            href={`/join/request/${r.id}`}
            className="flex h-12 items-center justify-center rounded-xl bg-brand text-[15px] font-bold text-white no-underline hover:text-white md:self-start md:px-8"
          >
            Answer
          </Link>
        </section>
      ))}

      {mine ? (
        <Link
          href={`/join/${code}/done`}
          className="flex flex-col gap-3 rounded-[18px] bg-surface p-5 text-ink no-underline hover:text-ink"
        >
          <span className="text-[13px] font-semibold text-muted">
            You’re signed up{named ? ` · ${signup.name}` : ""}
          </span>
          <span className="text-[24px] font-bold tracking-[-0.02em]">
            {mine.games} {mine.games === 1 ? "game" : "games"}
          </span>
          <span className="flex justify-between gap-3 text-[14px] text-muted">
            <span>
              {mine.waiting === 0
                ? "You can change it until sign-ups close"
                : mine.waiting === 1
                  ? "1 partner hasn’t confirmed"
                  : `${mine.waiting} partners haven’t confirmed`}
            </span>
            <b className="font-bold text-brand">Change</b>
          </span>
        </Link>
      ) : (
        <Link
          href={`/join/${code}`}
          className="flex flex-col gap-3 rounded-[18px] bg-brand p-5 text-white no-underline hover:text-white"
        >
          <span className="text-[13px] font-semibold text-white/85">
            Closes {closingLabel(signup.closesAt)}
          </span>
          <span className="text-[24px] font-bold tracking-[-0.02em]">
            Sign up to play{named ? ` · ${signup.name}` : ""}
          </span>
          <span className="text-[14px] text-white/90">
            Pick your games and doubles partners. About a minute.
          </span>
        </Link>
      )}
    </div>
  );
}
