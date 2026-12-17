import Link from "next/link";
import { headers } from "next/headers";
import { AppHeader } from "@/components/shell/app-header";
import { SubscribeCalendar } from "@/components/site/subscribe-calendar";
import { subscribeLinks } from "@/lib/calendar";
import { feedKey } from "@/lib/calendar-feed";
import { getViewer } from "@/lib/permissions";

// "Sync to calendar" (requirements §13, decided 9 Dec). No mock: the site's page header and
// the Match page's buttons.
export default async function CalendarPage() {
  const viewer = await getViewer();
  const h = await headers();
  const origin = new URL(
    process.env.BETTER_AUTH_URL ??
      `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`,
  ).origin;
  const key = viewer?.personId ? await feedKey(viewer.personId) : null;

  return (
    <>
      <AppHeader back={{ label: "Home", href: "/" }} />
      <main className="mx-auto flex max-w-[760px] flex-col gap-7 px-5 pt-5 pb-10 leading-[normal] text-ink md:gap-9 md:px-8 md:pt-10 md:pb-20">
        <div>
          <Link
            href="/"
            className="hidden h-11 items-center text-sm font-medium text-muted no-underline md:inline-flex"
          >
            &lt; Home
          </Link>
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:mt-1.5 md:text-[32px]">
            Your matches in your calendar
          </h1>
          <p className="mt-2 mb-0 text-[15px] leading-[1.5] text-muted">
            Subscribe once: the matches you play or score show up, and new ones and time changes
            follow. Your calendar app checks for changes on its own, every few hours for Google, so
            on the day, the match page is the one to trust.
          </p>
        </div>
        {key ? (
          <SubscribeCalendar links={subscribeLinks(`${origin}/api/calendar/${key}`)} />
        ) : (
          <p className="m-0 rounded-xl bg-surface px-4 py-3 text-sm">
            Your account isn&apos;t on the people list yet, so there are no matches to add.
          </p>
        )}
        <p className="m-0 text-[13px] text-muted">
          Anyone with the link can see your match times and places, so keep it to yourself.
        </p>
      </main>
    </>
  );
}
