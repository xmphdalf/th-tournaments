import Link from "next/link";
import { notFound } from "next/navigation";
import { AuctionBoard } from "@/components/admin/auction-board";
import { AutoRefresh } from "@/components/site/auto-refresh";
import { AppHeader } from "@/components/shell/app-header";
import { EmptyState } from "@/components/ui/empty-state";
import { requireSession } from "@/lib/guards";
import { getAuctionPage } from "@/lib/queries/auction";
import { canSeeTournament } from "@/lib/visibility";

// The auction's live board (25 Dec): what the room sees while an admin runs it. Read only, and
// it refreshes by itself while the auction is on.
export default async function AuctionBoardPage({
  params,
}: {
  params: Promise<{ gameId: string }>;
}) {
  const viewer = await requireSession();
  const { gameId } = await params;
  const page = await getAuctionPage(gameId);
  if (!page || !canSeeTournament(viewer, page.game.tournament)) notFound();
  return (
    <>
      <AppHeader back={{ label: "Cricket", href: `/games/${page.game.id}` }} />
      {page.auction?.status === "LIVE" && <AutoRefresh />}
      <main className="mx-auto flex max-w-[1104px] flex-col gap-6 px-5 pt-5 pb-8 leading-[normal] text-ink md:gap-8 md:px-8 md:pt-10 md:pb-20">
        <div>
          <Link
            href={`/games/${page.game.id}`}
            className="hidden h-11 items-center text-sm font-medium text-muted no-underline md:inline-flex"
          >
            &lt; Cricket
          </Link>
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:mt-1.5 md:text-[32px]">
            Cricket auction
          </h1>
        </div>
        {page.auction ? (
          <AuctionBoard
            gameId={page.game.id}
            auction={page.auction}
            version={page.version}
            people={page.people}
            readOnly
          />
        ) : (
          <EmptyState>The auction hasn&apos;t started yet.</EmptyState>
        )}
      </main>
    </>
  );
}
