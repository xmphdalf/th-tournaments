import Link from "next/link";
import { AppHeader } from "@/components/shell/app-header";

/** Header and title shared by New tournament and Edit tournament. */
export async function TournamentPageShell({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <AppHeader mode="admin" active="tournament" back={{ label: "Tournament", href: "/admin" }} />
      <main className="mx-auto flex max-w-[924px] flex-col gap-[30px] px-5 pt-5 pb-6 leading-[normal] text-ink md:gap-10 md:px-8 md:pt-10 md:pb-20">
        <div>
          <Link
            href="/admin"
            className="hidden h-11 items-center text-[14px] font-medium text-muted no-underline hover:text-muted md:inline-flex"
          >
            &lt; Tournament
          </Link>
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:mt-1.5 md:text-[32px]">
            {title}
          </h1>
          <p className="mt-1.5 mb-0 text-[14px] leading-[1.5] text-muted md:mt-2 md:text-[15px] md:leading-[normal]">
            {intro}
          </p>
        </div>
        {children}
      </main>
    </>
  );
}
