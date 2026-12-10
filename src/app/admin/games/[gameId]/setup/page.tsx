import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { pairUp, registrationsFor } from "@/components/admin/data";
import { tournamentShort } from "@/components/admin/names";
import { SetupForm } from "@/components/admin/setup-form";
import { suggestFormat, venueLabel } from "@/components/admin/setup-rules";
import { AppHeader } from "@/components/shell/app-header";
import { db } from "@/lib/db";
import { firstMatchTimes, MATCH_LENGTHS } from "@/lib/fixtures";
import { gameName } from "@/lib/games";
import { rulesOf, rulesText } from "@/lib/scoring/rules";

// Mock: design/mock/Admin-NewGame.dc.html and M-Admin-NewGame.dc.html.
export default async function GameSetupPage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const game = await db.game.findUnique({ where: { id: gameId }, include: { tournament: true } });
  if (!game || game.sport === "CRICKET") notFound();
  if (game.status !== "NOT_SET_UP") redirect(`/admin/games/${game.id}`);

  const regs = await registrationsFor(game.id);
  const doubles = game.entryType === "DOUBLES";
  const { pairs, single, signedUp } = doubles
    ? pairUp(regs)
    : {
        pairs: [],
        single: regs.map((r) => ({ id: r.personId, name: r.name })),
        signedUp: regs.length,
      };
  const back = tournamentShort(game.tournament.name);
  const name = gameName(game.sport, game.entryType);
  const rules = rulesOf(game.sport, game.rules);
  // Inside the tournament's hours (10 Dec): a first set-up starts with the tournament's start,
  // a Redo keeps the game's own time while it still fits.
  const t = game.tournament;
  const fits = (m: number) => firstMatchTimes(t.dayStart, t.dayEnd, m).length > 0;
  const matchMinutes = fits(game.matchMinutes)
    ? game.matchMinutes
    : ([...MATCH_LENGTHS].reverse().find(fits) ?? 15);
  const times = firstMatchTimes(t.dayStart, t.dayEnd, matchMinutes);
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
            ← {back}
          </Link>
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:mt-1.5 md:text-[32px]">
            Set up {name}
          </h1>
          <p className="mt-1.5 mb-0 text-sm leading-[1.5] text-muted md:mt-2 md:text-[15px] md:leading-[normal]">
            Players come from the registrations.
            <span className="hidden md:inline">
              {" "}
              Check the {doubles ? "pairs" : "players"}, pick a format, then generate the fixtures.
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
          format={suggestFormat(doubles ? pairs.length : single.length)}
          starts={(game.startsOn ?? game.tournament.startsOn).toISOString().slice(0, 10)}
          ends={(game.endsOn ?? game.tournament.endsOn).toISOString().slice(0, 10)}
          venueCount={game.venueCount}
          firstMatch={firstMatch}
          matchMinutes={matchMinutes}
          dayStart={t.dayStart}
          dayEnd={t.dayEnd}
          daysOff={t.daysOff.map((d) => d.toISOString().slice(0, 10))}
          weekends={game.weekends}
          venueLabel={venueLabel(game.sport)}
          rules={rulesText(game.sport, rules)}
          gameRules={rules}
          mode={game.defaultScoringMode}
        />
      </main>
    </>
  );
}
