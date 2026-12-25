import Link from "next/link";
import { notFound } from "next/navigation";
import { AuctionBoard, AuctionPlayers, AuctionSetup } from "@/components/admin/auction-board";
import { tournamentShort } from "@/components/admin/names";
import { AppHeader } from "@/components/shell/app-header";
import { requireAdminSession } from "@/lib/guards";
import { getAuctionPage } from "@/lib/queries/auction";

// Admin-Auction (25 Dec): set up the cricket player auction, then run it live. Its teams fill
// set-up's team builder once it's done.
export default async function AuctionPage({ params }: { params: Promise<{ gameId: string }> }) {
  const viewer = await requireAdminSession();
  const { gameId } = await params;
  const page = await getAuctionPage(gameId, viewer);
  if (!page) notFound();
  const back = tournamentShort(page.game.tournament.name);
  const setUp = page.game.status !== "NOT_SET_UP";
  return (
    <>
      <AppHeader mode="admin" active="tournament" back={{ label: back, href: "/admin" }} />
      <main className="mx-auto flex max-w-[1040px] flex-col gap-6 px-5 pt-5 pb-8 leading-[normal] text-ink md:gap-8 md:px-8 md:pt-10 md:pb-20">
        <div>
          <Link
            href={setUp ? `/admin/games/${page.game.id}` : `/admin/games/${page.game.id}/setup`}
            className="hidden h-11 items-center text-sm font-medium text-muted no-underline md:inline-flex"
          >
            &lt; {setUp ? "Cricket" : "Set up Cricket"}
          </Link>
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:mt-1.5 md:text-[32px]">
            Cricket auction
          </h1>
          <p className="mt-1.5 mb-0 text-sm leading-[1.5] text-muted md:text-[15px]">
            Captains bid points for players, one player at a time: from their own phones, or through
            you as the host. Everyone can follow it on the{" "}
            <Link href={`/games/${page.game.id}/auction`} className="font-semibold no-underline">
              live board
            </Link>
            .
          </p>
        </div>
        {setUp ? (
          <p className="m-0 rounded-xl bg-surface p-4 text-[15px] text-muted">
            This game is already set up, so its teams are fixed.
          </p>
        ) : page.auction ? (
          <AuctionBoard
            gameId={page.game.id}
            auction={page.auction}
            version={page.version}
            people={page.people}
            shortlist={page.shortlist}
            setupHref={`/admin/games/${page.game.id}/setup`}
          />
        ) : page.people.length < 3 ? (
          <p className="m-0 rounded-xl bg-surface p-4 text-[15px] text-muted">
            An auction needs at least 3 cricket sign-ups: 2 captains and someone to bid for.
          </p>
        ) : (
          <AuctionSetup gameId={page.game.id} people={page.people} defaults={page.defaults} />
        )}
        {!setUp && page.people.length > 0 && (
          <AuctionPlayers
            gameId={page.game.id}
            players={page.players}
            shortlist={page.shortlist}
            canShortlist={page.canShortlist}
            auction={page.auction}
            version={page.version}
            host
          />
        )}
      </main>
    </>
  );
}
