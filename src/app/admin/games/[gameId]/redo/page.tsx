import { notFound, redirect } from "next/navigation";
import { gameDetail } from "@/components/admin/data";
import { ConfirmForm } from "@/components/admin/draw-forms";
import { OverGame } from "@/components/admin/over-game";
import { whyNotRedo } from "@/lib/draw-edits";
import { gameName, isParkedCricket } from "@/lib/games";
import { requireAdminSession } from "@/lib/guards";

// "Redo the draw" (requirements §13, 8 Dec): only while nothing has been played.
export default async function RedoDrawPage({
  params,
  searchParams,
}: {
  params: Promise<{ gameId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminSession();
  const { gameId } = await params;
  const game = await gameDetail(gameId);
  if (!game || isParkedCricket(game)) notFound();
  if (game.status === "NOT_SET_UP") redirect(`/admin/games/${game.id}/setup`);
  const n = game.matches.length;
  const pairs = game.entryType === "DOUBLES";
  const noShow = game.matches.some((m) => m.noShowAt);
  const changes = `All ${n} ${n === 1 ? "match" : "matches"} and the draw are removed, with their times and scorers.${
    noShow ? " The open no-show report goes with them." : ""
  } Everyone stays signed up and the rules stay.${
    pairs ? " Pairs go back to how the form paired them," : ""
  } ${pairs ? "and any" : "Any"} replacement or withdrawal has to be done again. You then set the game up and generate new fixtures.`;

  return (
    <OverGame
      game={game}
      query={await searchParams}
      eyebrow={gameName(game.sport, game.entryType)}
      title="Redo the draw"
      bar="Redo the draw"
    >
      <ConfirmForm
        kind="redo"
        id={game.id}
        closeHref={`/admin/games/${game.id}`}
        changes={changes}
        label="Redo the draw"
        blocked={whyNotRedo(game.matches)}
      />
    </OverGame>
  );
}
