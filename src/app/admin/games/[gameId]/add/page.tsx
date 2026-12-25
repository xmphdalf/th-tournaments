import { notFound, redirect } from "next/navigation";
import { gameDetail } from "@/components/admin/data";
import { drawEntries, scorerPool } from "@/components/admin/draw-data";
import { AddMatchForm } from "@/components/admin/draw-forms";
import { OverGame } from "@/components/admin/over-game";
import { venueNoun } from "@/components/admin/setup-rules";
import { gameName, isParkedCricket } from "@/lib/games";
import { requireAdminSession } from "@/lib/guards";

// "Add match" (requirements §13, 8 Dec): a play-off that counts in the table, or a friendly.
// No mock; Admin-EditMatch's sheet and fields.
export default async function AddMatchPage({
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
  const [{ entries, options }, scorers] = await Promise.all([drawEntries(game.id), scorerPool()]);
  const noun = venueNoun(game.sport);
  const name = gameName(game.sport, game.entryType);
  const query = await searchParams;
  const pick = (v: unknown) =>
    typeof v === "string" && options.some((o) => o.id === v) ? v : undefined;
  // From the "level on every tie-break" card (§6).
  const playoff = !!(pick(query.a) && pick(query.b)) || query.playoff === "1";

  return (
    <OverGame
      game={game}
      query={query}
      eyebrow={name}
      title={playoff ? "Add play-off" : "Add match"}
      bar={playoff ? "Add play-off" : "Add match"}
    >
      <AddMatchForm
        gameId={game.id}
        closeHref={`/admin/games/${game.id}`}
        entries={options}
        groupOf={Object.fromEntries(entries.map((e) => [e.id, e.group]))}
        playersOf={Object.fromEntries(entries.map((e) => [e.id, e.members.map((m) => m.personId)]))}
        hasTable={game.format !== "KNOCKOUT"}
        venues={Array.from({ length: game.venueCount }, (_, i) => `${noun} ${i + 1}`)}
        scorers={scorers}
        word={game.entryType === "DOUBLES" ? "pair" : "player"}
        initialA={pick(query.a)}
        initialB={pick(query.b)}
      />
    </OverGame>
  );
}
