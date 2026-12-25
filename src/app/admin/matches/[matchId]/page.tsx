import { notFound } from "next/navigation";
import { gameDetail } from "@/components/admin/data";
import { EditMatchForm } from "@/components/admin/edit-match-form";
import { EditSheet } from "@/components/admin/edit-sheet";
import { GameManage, readFilter } from "@/components/admin/game-manage";
import {
  entryName,
  firstName,
  shortNames,
  matchLabel,
  matchPlayers,
  tournamentShort,
} from "@/components/admin/names";
import { venueNoun } from "@/components/admin/setup-rules";
import { matchRulesOf } from "@/lib/scoring/rules";
import { AppHeader } from "@/components/shell/app-header";
import { db } from "@/lib/db";
import { whyNotDelete } from "@/lib/draw-edits";
import { formatWhen } from "@/lib/format";
import { gameName } from "@/lib/games";
import { requireAdminSession } from "@/lib/guards";

// Mock: Admin-EditMatch.dc.html and M-Admin-EditMatch.dc.html (sheet over Admin-Game).
export default async function EditMatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireAdminSession();
  const { matchId } = await params;
  const row = await db.match.findUnique({
    where: { id: matchId },
    select: { gameId: true, rules: true },
  });
  if (!row) notFound();
  const game = await gameDetail(row.gameId);
  const match = game?.matches.find((m) => m.id === matchId);
  if (!game || !match) notFound();

  const pool = await db.person.findMany({
    where: { OR: [{ isScorer: true }, ...(match.scorerId ? [{ id: match.scorerId }] : [])] },
    select: { id: true, name: true },
    orderBy: { createdAt: "asc" },
  });
  const players = [...(match.entryA?.members ?? []), ...(match.entryB?.members ?? [])];
  const playerIds = new Set(players.map((p) => p.personId));
  const short = shortNames([...pool.map((p) => p.name), ...players.map((p) => p.person.name)]);
  const scorers = [
    ...pool
      .filter((p) => !playerIds.has(p.id))
      .map((p) => ({ id: p.id, name: short(p.name), playing: false })),
    ...players.map((p) => ({ id: p.personId, name: short(p.person.name), playing: true })),
  ];
  const noun = venueNoun(game.sport);
  const venues = Array.from({ length: game.venueCount }, (_, i) => `${noun} ${i + 1}`);
  if (match.venue && !venues.includes(match.venue)) venues.unshift(match.venue);
  const both = !!match.entryA && !!match.entryB;
  const score = match.score as {
    games?: { a: number; b: number }[];
    cricket?: { innings: { batting: "A" | "B"; runs: number; wickets: number; balls: number }[] };
  } | null;
  const cricketInnings =
    game.sport === "CRICKET"
      ? (score?.cricket?.innings ?? []).map(({ batting, runs, wickets, balls }) => ({
          batting,
          runs,
          wickets,
          balls,
        }))
      : null;
  const closeHref = `/admin/games/${game.id}`;
  const notStarted = match.status === "UPCOMING" || match.status === "WAITING";
  const { filter, showGroups } = readFilter(await searchParams);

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
      <EditSheet
        eyebrow={`${gameName(game.sport, game.entryType)} · ${matchLabel(match)}`}
        title={matchPlayers(match, game.matches)}
        closeHref={closeHref}
      >
        <EditMatchForm
          matchId={match.id}
          closeHref={closeHref}
          names={both ? { a: entryName(match.entryA), b: entryName(match.entryB) } : null}
          bestOf={match.bestOf}
          pickWinner={
            game.sport === "CARROM" && Boolean(matchRulesOf("CARROM", row.rules).pickWinner)
          }
          games={score?.games ?? []}
          cricket={cricketInnings ? { innings: cricketInnings } : null}
          when={match.scheduledAt ? formatWhen(match.scheduledAt) : ""}
          at={match.scheduledAt?.toISOString() ?? null}
          venue={match.venue ?? venues[0] ?? ""}
          venues={venues}
          scorerId={match.scorerId ?? ""}
          scorers={scorers}
          canWalkover={both && match.status !== "WALKOVER"}
          adminName={firstName(viewer.name)}
          swapHref={
            notStarted &&
            !match.added &&
            (match.entryA || match.entryB) &&
            // Everyone plays everyone: a swap would change nobody's matches.
            !(
              match.stage === "GROUP" &&
              (game.format === "ROUND_ROBIN" || game.format === "ROUND_ROBIN_THEN_FINAL")
            )
              ? `/admin/matches/${match.id}/swap`
              : null
          }
          deleteHref={
            whyNotDelete({ ...match, fed: match._count.feeders > 0 }) === null
              ? `/admin/matches/${match.id}/delete`
              : null
          }
        />
      </EditSheet>
    </>
  );
}
