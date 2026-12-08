import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signupsByEvent } from "@/components/admin/data";
import { tournamentShort } from "@/components/admin/names";
import { AppHeader } from "@/components/shell/app-header";
import { db } from "@/lib/db";
import { requireAdminSession } from "@/lib/guards";
import { isPlayableSport, SPORT_ENTRY_TYPES, SPORT_NAME } from "@/lib/games";
import { eventOf } from "@/lib/import/plan";
import { SportForm, type Kind } from "./sport-form";

// A sport's own set-up (#53, decided 8 Dec): pick singles, doubles or both, then each game's
// set-up (Admin-NewGame). No mock of its own; it follows Admin-NewGame's header and the
// New tournament page's tick list.
export default async function SportSetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ tournamentId: string; sport: string }>;
  searchParams: Promise<{ add?: string }>;
}) {
  await requireAdminSession();
  const { tournamentId, sport } = await params;
  const { add } = await searchParams;
  if (!isPlayableSport(sport)) notFound();
  const t = await db.tournament.findUnique({
    where: { id: tournamentId },
    select: {
      id: true,
      name: true,
      games: { where: { sport }, select: { id: true, entryType: true, status: true } },
    },
  });
  if (!t) notFound();

  const kinds = SPORT_ENTRY_TYPES[sport];
  const missing = kinds.filter((k) => !t.games.some((g) => g.entryType === k));
  // Nothing left to choose: go on to the game itself.
  if (!missing.length) {
    const next = t.games.find((g) => g.status === "NOT_SET_UP") ?? t.games[0]!;
    redirect(
      next.status === "NOT_SET_UP" ? `/admin/games/${next.id}/setup` : `/admin/games/${next.id}`,
    );
  }

  const signups = await signupsByEvent(t.id);
  const options: Kind[] = kinds.map((k) => {
    const n = signups[eventOf(sport, k)!];
    const signedUp = n?.signedUp ?? 0;
    return {
      kind: k,
      label: k === "SINGLES" ? "Singles" : "Doubles",
      meta:
        k === "DOUBLES"
          ? `${signedUp} signed up · ${n?.pairs ?? 0} ${n?.pairs === 1 ? "pair" : "pairs"}`
          : `${signedUp} signed up`,
      added: !missing.includes(k),
      signedUp,
    };
  });
  const open = options.filter((o) => !o.added);
  const picked =
    add && open.some((o) => o.kind === add)
      ? [add as Kind["kind"]]
      : open.some((o) => o.signedUp > 0)
        ? open.filter((o) => o.signedUp > 0).map((o) => o.kind)
        : open.map((o) => o.kind);
  const back = tournamentShort(t.name);
  const name = SPORT_NAME[sport];

  return (
    <>
      <AppHeader mode="admin" active="tournament" back={{ label: back, href: "/admin" }} />
      <main className="mx-auto flex max-w-[760px] flex-col gap-[30px] px-5 pt-5 pb-6 leading-[normal] text-ink md:gap-9 md:px-8 md:pt-10 md:pb-20">
        <div>
          <Link
            href="/admin"
            className="hidden h-11 items-center text-sm font-medium text-muted no-underline md:inline-flex"
          >
            ← {back}
          </Link>
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:mt-1.5 md:text-[32px]">
            {open.length < options.length ? `Add ${name}` : `Set up ${name}`}
          </h1>
          <p className="mt-1.5 mb-0 text-sm leading-[1.5] text-muted md:mt-2 md:text-[15px] md:leading-[normal]">
            {open.length < options.length
              ? "Players come from the registrations."
              : "Run singles, doubles or both. Players come from the registrations."}
            <span className="hidden md:inline">
              {" "}
              You pick each one&apos;s format next.
            </span>
          </p>
        </div>
        <SportForm tournamentId={t.id} sport={sport} options={options} picked={picked} />
      </main>
    </>
  );
}
