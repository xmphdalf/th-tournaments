import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { pairUp, registrationsFor } from "@/components/admin/data";
import { shortNames, tournamentShort } from "@/components/admin/names";
import { SetupForm } from "@/components/admin/setup-form";
import { suggestFormat, venueLabel } from "@/components/admin/setup-rules";
import { AppHeader } from "@/components/shell/app-header";
import { db } from "@/lib/db";
import { firstMatchTimes } from "@/lib/fixtures";
import { gameName, isParkedCricket } from "@/lib/games";
import { CRICKET_MATCH_MINUTES, defaultTeams } from "@/lib/cricket/teams";
import { auctionOf, auctionTeams } from "@/lib/cricket/auction";
import { rulesText, setupRulesOf } from "@/lib/scoring/rules";

// Mock: Admin-NewGame.dc.html and M-Admin-NewGame.dc.html.
export default async function GameSetupPage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const game = await db.game.findUnique({ where: { id: gameId }, include: { tournament: true } });
  if (!game || isParkedCricket(game)) notFound();
  if (game.status !== "NOT_SET_UP") redirect(`/admin/games/${game.id}`);

  const regs = await registrationsFor(game.id);
  const doubles = game.entryType === "DOUBLES";
  const team = game.entryType === "TEAM";
  const { pairs, single, signedUp } = doubles
    ? pairUp(regs)
    : {
        pairs: [],
        single: regs.map((r) => ({ id: r.personId, name: r.name })),
        signedUp: regs.length,
      };
  const back = tournamentShort(game.tournament.name);
  const name = gameName(game.sport, game.entryType);
  // Never set up: the new-game defaults (carrom: pick the winner, 10 Dec).
  const rules = setupRulesOf(game.sport, game);
  // Cricket (25 Dec): numbered teams, about one per "players per side" who signed up.
  // A finished auction (25 Dec) fills the teams; the admin can still move people after it.
  const auctionRow = team
    ? await db.cricketAuction.findUnique({ where: { gameId: game.id } })
    : null;
  const auctionState = auctionOf(auctionRow?.state);
  const signed = new Set(regs.map((r) => r.personId));
  const teams = team
    ? auctionState?.status === "DONE"
      ? auctionTeams(auctionState).map((t) => ({
          ...t,
          members: t.members.filter((id) => signed.has(id)),
        }))
      : defaultTeams(Math.max(2, Math.round(signedUp / (rules.players ?? 8))))
    : undefined;
  const auction = team
    ? {
        href: `/admin/games/${game.id}/auction`,
        state: (auctionState?.status ?? "NONE") as "NONE" | "LIVE" | "DONE",
      }
    : undefined;
  // Inside the tournament's hours (10 Dec): a first set-up starts with the tournament's start,
  // a Redo keeps the game's own time while it still fits.
  const t = game.tournament;
  const fits = (m: number) => firstMatchTimes(t.dayStart, t.dayEnd, m).length > 0;
  // Cricket's first set-up: 90 minutes, about two innings of 10 overs.
  const own = team && !game.startsOn ? CRICKET_MATCH_MINUTES : game.matchMinutes;
  const matchMinutes = fits(own)
    ? own
    : fits(game.matchMinutes)
      ? game.matchMinutes
      : Math.max(5, Math.min(30, t.dayEnd - t.dayStart));
  const times = firstMatchTimes(t.dayStart, t.dayEnd, matchMinutes);
  // Default scorers (10 Dec): anyone added as a scorer; players can score others' matches.
  const pool = await db.person.findMany({
    where: { isScorer: true },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const short = shortNames(pool.map((p) => p.name));
  const playing = new Set(regs.map((r) => r.personId));
  const scorerPool = pool.map((p) => ({ id: p.id, name: short(p.name), plays: playing.has(p.id) }));
  const firstMatch =
    game.startsOn && times.includes(game.firstMatch) ? game.firstMatch : (times[0] ?? t.dayStart);

  return (
    <>
      <AppHeader mode="admin" active="tournament" back={{ label: back, href: "/admin" }} />
      <main className="mx-auto flex max-w-[760px] flex-col gap-[30px] px-5 pt-5 pb-6 leading-[normal] text-ink md:gap-9 md:px-8 md:pt-10 md:pb-20">
        <div>
          <Link
            href="/admin"
            className="hidden h-11 items-center text-sm font-medium text-muted no-underline md:inline-flex"
          >
            &lt; {back}
          </Link>
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:mt-1.5 md:text-[32px]">
            Set up {name}
          </h1>
          <p className="mt-1.5 mb-0 text-sm leading-[1.5] text-muted md:mt-2 md:text-[15px] md:leading-[normal]">
            {team
              ? "Teams are made from everyone who signed up for cricket."
              : "Players come from the registrations."}
            <span className="hidden md:inline">
              {" "}
              {team
                ? "Make the teams, pick a format, then generate the fixtures."
                : `Check the ${doubles ? "pairs" : "players"}, pick a format, then generate the fixtures.`}
            </span>
          </p>
        </div>
        <SetupForm
          gameId={game.id}
          sport={game.sport}
          entryType={game.entryType}
          pairs={pairs}
          single={single}
          signedUp={signedUp}
          teams={teams}
          auction={auction}
          format={suggestFormat(team ? teams!.length : doubles ? pairs.length : single.length)}
          starts={(game.startsOn ?? game.tournament.startsOn).toISOString().slice(0, 10)}
          ends={(game.endsOn ?? game.tournament.endsOn).toISOString().slice(0, 10)}
          venueCount={game.venueCount}
          firstMatch={firstMatch}
          matchMinutes={matchMinutes}
          scorerPool={scorerPool}
          scorerIds={game.scorerIds.filter((id) => scorerPool.some((p) => p.id === id))}
          dayStart={t.dayStart}
          dayEnd={t.dayEnd}
          daysOff={t.daysOff.map((d) => d.toISOString().slice(0, 10))}
          weekends={game.weekends}
          venueLabel={venueLabel(game.sport)}
          rules={rulesText(game.sport, rules)}
          gameRules={rules}
          // Cricket's scorecards need Detailed, so a first set-up starts there.
          mode={team && !game.startsOn ? "DETAILED" : game.defaultScoringMode}
        />
      </main>
    </>
  );
}
