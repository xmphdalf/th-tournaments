import Link from "next/link";
import { AppHeader } from "@/components/shell/app-header";
import { SportIcon } from "@/components/ui/sport";
import { getCurrentTournament } from "@/lib/queries/site";

// Mocks: design/mock/Cricket-Soon.dc.html, M-Cricket-Soon.dc.html.
export default async function CricketPage() {
  const tournament = await getCurrentTournament();
  const back = tournament?.shortName ?? "Home";
  return (
    <>
      <AppHeader back={{ label: back, href: "/" }} />
      <main className="mx-auto flex max-w-[1104px] leading-[normal] flex-col gap-8 p-5 md:px-8 md:pt-10 md:pb-20">
        <Link
          href="/"
          className="hidden text-[14px] font-medium text-muted no-underline hover:text-muted md:block"
        >
          ← {back}
        </Link>
        <section className="flex flex-col items-center gap-4 rounded-[24px] bg-surface px-6 py-14 text-center md:gap-[18px] md:rounded-[28px] md:px-10 md:py-[72px]">
          <span className="flex size-16 items-center justify-center rounded-[18px] bg-brand-tint md:size-[72px] md:rounded-[20px]">
            <SportIcon sport="CRICKET" size={30} className="md:hidden" />
            <SportIcon sport="CRICKET" size={34} className="hidden md:block" />
          </span>
          <span className="inline-flex h-6 items-center rounded-full bg-white px-[9px] text-[12px] font-bold text-brand-dark md:h-[26px] md:px-2.5 md:text-[12.5px]">
            Coming soon
          </span>
          <h1 className="m-0 text-[28px] font-bold tracking-[-0.02em] text-ink md:text-[36px]">
            Cricket is on its way
          </h1>
          <p className="m-0 text-[15px] leading-[1.6] text-muted md:max-w-[480px] md:text-[16px]">
            A player auction and an office league are coming. We&apos;ll post here and on Slack when
            sign-ups open.
          </p>
          <Link
            href="/"
            className="mt-2 flex h-[52px] w-full items-center justify-center rounded-[14px] border border-border-strong bg-white text-[15px] font-semibold text-ink no-underline hover:text-ink md:inline-flex md:h-12 md:w-auto md:rounded-xl md:px-[22px]"
          >
            Back to {back}
          </Link>
        </section>
      </main>
    </>
  );
}
