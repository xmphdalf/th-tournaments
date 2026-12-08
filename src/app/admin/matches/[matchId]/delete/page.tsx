import { notFound } from "next/navigation";
import { gameDetail } from "@/components/admin/data";
import { ConfirmForm } from "@/components/admin/draw-forms";
import { matchLabel, matchPlayers } from "@/components/admin/names";
import { OverGame } from "@/components/admin/over-game";
import { db } from "@/lib/db";
import { whyNotDelete } from "@/lib/draw-edits";
import { formatWhen } from "@/lib/format";
import { gameName } from "@/lib/games";
import { requireAdminSession } from "@/lib/guards";

// "Delete match" (requirements §13, 8 Dec): only one not started, outside a bracket.
export default async function DeleteMatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminSession();
  const { matchId } = await params;
  const row = await db.match.findUnique({
    where: { id: matchId },
    select: { gameId: true, added: true, counts: true, _count: { select: { feeders: true } } },
  });
  if (!row) notFound();
  const game = await gameDetail(row.gameId);
  const match = game?.matches.find((m) => m.id === matchId);
  if (!game || !match) notFound();
  const players = matchPlayers(match, game.matches);
  const blocked = whyNotDelete({
    ...match,
    added: row.added,
    fed: row._count.feeders > 0,
  });
  const when = match.scheduledAt ? `, ${formatWhen(match.scheduledAt)}` : "";
  const changes = `${players} (${matchLabel(match)}${when}) is deleted. It hasn't started, so no result is lost.${
    match.stage === "GROUP" && row.counts ? " The table no longer waits for it." : ""
  }${match.noShowAt ? " Its no-show report goes with it." : ""}`;

  return (
    <OverGame
      game={game}
      query={await searchParams}
      eyebrow={`${gameName(game.sport, game.entryType)} · ${matchLabel(match)}`}
      title={players}
      bar="Delete match"
    >
      <ConfirmForm
        kind="delete"
        id={match.id}
        closeHref={`/admin/matches/${match.id}`}
        changes={changes}
        label={`Delete ${players}`}
        blocked={blocked}
      />
    </OverGame>
  );
}
