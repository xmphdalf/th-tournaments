import { notFound } from "next/navigation";
import { gameDetail } from "@/components/admin/data";
import { drawEntries } from "@/components/admin/draw-data";
import { SwapForm } from "@/components/admin/draw-forms";
import { entryName, matchLabel, matchPlayers } from "@/components/admin/names";
import { OverGame } from "@/components/admin/over-game";
import { db } from "@/lib/db";
import { gameName } from "@/lib/games";
import { requireAdminSession } from "@/lib/guards";

// "Change who plays" (requirements §13, 8 Dec): swap one side of a match not started with
// another player or pair of the game. No mock; Admin-EditMatch's sheet and fields.
export default async function SwapPage({
  params,
  searchParams,
}: {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminSession();
  const { matchId } = await params;
  const row = await db.match.findUnique({ where: { id: matchId }, select: { gameId: true } });
  if (!row) notFound();
  const game = await gameDetail(row.gameId);
  const match = game?.matches.find((m) => m.id === matchId);
  if (!game || !match) notFound();
  const { options, entries } = await drawEntries(game.id);
  const sides = (
    [
      { side: "A" as const, e: match.entryA },
      { side: "B" as const, e: match.entryB },
    ] as const
  )
    .filter((s) => s.e)
    .map((s) => ({ side: s.side, name: entryName(s.e) }));
  const inMatch = new Set([match.entryA?.id, match.entryB?.id]);

  return (
    <OverGame
      game={game}
      query={await searchParams}
      eyebrow={`${gameName(game.sport, game.entryType)} · ${matchLabel(match)}`}
      title={matchPlayers(match, game.matches)}
      bar="Change who plays"
    >
      {sides.length === 0 ? (
        <p className="m-0 rounded-xl bg-surface px-4 py-3 text-sm">
          Neither side is known yet, so there&apos;s nobody to swap.
        </p>
      ) : (
        <SwapForm
          matchId={match.id}
          closeHref={`/admin/matches/${match.id}`}
          sides={sides}
          others={options.filter(
            (o) =>
              !inMatch.has(o.id) &&
              // In a group match, someone from the same group already plays the same people.
              !(
                match.stage === "GROUP" &&
                entries.find((e) => e.id === o.id)?.group === (match.entryA ?? match.entryB)?.group
              ),
          )}
          word={game.entryType === "DOUBLES" ? "pair" : "player"}
        />
      )}
    </OverGame>
  );
}
