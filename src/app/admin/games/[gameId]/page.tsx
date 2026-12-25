import { isParkedCricket } from "@/lib/games";
import { notFound, redirect } from "next/navigation";
import { gameDetail } from "@/components/admin/data";
import { GameManage, readFilter } from "@/components/admin/game-manage";
import { tournamentShort } from "@/components/admin/names";
import { AppHeader } from "@/components/shell/app-header";

// Mock: Admin-Game.dc.html and M-Admin-Game.dc.html.
export default async function AdminGamePage({
  params,
  searchParams,
}: {
  params: Promise<{ gameId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { gameId } = await params;
  const game = await gameDetail(gameId);
  if (!game || isParkedCricket(game)) notFound();
  if (game.status === "NOT_SET_UP") redirect(`/admin/games/${game.id}/setup`);
  const { filter, showGroups } = readFilter(await searchParams);
  return (
    <>
      <AppHeader
        mode="admin"
        active="tournament"
        back={{ label: tournamentShort(game.tournament.name), href: "/admin" }}
      />
      <GameManage game={game} filter={filter} showGroups={showGroups} />
    </>
  );
}
