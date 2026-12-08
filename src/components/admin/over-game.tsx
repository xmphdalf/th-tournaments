import { AppHeader } from "@/components/shell/app-header";
import { EditSheet } from "./edit-sheet";
import { GameManage, readFilter } from "./game-manage";
import type { GameDetail } from "./data";
import { tournamentShort } from "./names";

/** A sheet over the game page (desktop) or a page of its own (phone), like Edit match. */
export function OverGame({
  game,
  query,
  eyebrow,
  title,
  bar,
  children,
}: {
  game: GameDetail;
  query: Record<string, string | string[] | undefined>;
  eyebrow: string;
  title: string;
  bar: string;
  children: React.ReactNode;
}) {
  const { filter, showGroups } = readFilter(query);
  return (
    <>
      <div className="hidden md:block">
        <AppHeader
          mode="admin"
          active="tournament"
          back={{ label: tournamentShort(game.tournament.name), href: "/admin" }}
        />
        <GameManage game={game} filter={filter} showGroups={showGroups} />
      </div>
      <EditSheet eyebrow={eyebrow} title={title} bar={bar} closeHref={`/admin/games/${game.id}`}>
        {children}
      </EditSheet>
    </>
  );
}
