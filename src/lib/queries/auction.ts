import { db } from "@/lib/db";
import { shortNames } from "@/components/admin/names";
import {
  AUCTION_BASE_PRICE,
  AUCTION_BID_SECONDS,
  AUCTION_BUDGET,
  AUCTION_OPEN_SECONDS,
  auctionOf,
  suggestCaptains,
  tick,
  type Auction,
} from "@/lib/cricket/auction";
import { setupRulesOf } from "@/lib/scoring/rules";
import { isParkedCricket } from "@/lib/games";
import { cricketScore } from "@/lib/cricket/view";
import { bestKnock, playerStats, strikeRate } from "@/lib/cricket/stats";
import { canSeeTournament, visibilitySelect } from "@/lib/visibility";

/**
 * Everything the auction pages read (25 Dec): the cricket game, its sign-ups (short names, in
 * sign-up order, those who'd run a team marked) and the auction, if one was started.
 */
export async function getAuctionPage(
  gameId: string,
  viewer: { personId: string | null; isAdmin: boolean } | null = null,
) {
  const game = await db.game.findUnique({
    where: { id: gameId },
    include: { tournament: true, auction: true },
  });
  if (!game || game.sport !== "CRICKET" || isParkedCricket(game)) return null;
  const regs = await db.registrationGame.findMany({
    where: { gameId },
    select: {
      registration: {
        select: { cricketOwner: true, person: { select: { id: true, name: true } } },
      },
    },
    orderBy: { registration: { submittedAt: "asc" } },
  });
  const short = shortNames(regs.map((r) => r.registration.person.name));
  const people = regs.map((r) => ({
    id: r.registration.person.id,
    name: short(r.registration.person.name),
    owner: r.registration.cricketOwner === true,
  }));
  // The list before and during the auction: each player's cricket scored in this app, from
  // tournaments the viewer can see (scorecards are public; past-season ratings stay private).
  const ids = people.map((p) => p.id);
  const done = await db.match.findMany({
    where: {
      status: "DONE",
      game: { sport: "CRICKET" },
      OR: [
        { entryA: { members: { some: { personId: { in: ids } } } } },
        { entryB: { members: { some: { personId: { in: ids } } } } },
      ],
    },
    select: { score: true, game: { select: { tournament: { select: visibilitySelect } } } },
  });
  const stats = playerStats(
    done
      .filter((m) => canSeeTournament(viewer, m.game.tournament))
      .map((m) => cricketScore(m.score)),
  );
  const mine = viewer?.personId
    ? await db.auctionShortlist.findMany({
        where: { gameId, ownerId: viewer.personId },
        select: { playerId: true },
      })
    : [];
  const rules = setupRulesOf("CRICKET", game);
  const squad = rules.players ?? 8;
  const teams = Math.max(2, Math.round(people.length / squad));
  // Shown as it stands now: a captains' clock that ran out is applied (the next tick saves it).
  const stored = auctionOf(game.auction?.state);
  let auction: Auction | null = stored;
  try {
    if (stored) auction = tick(stored, Date.now());
  } catch {
    // Shown as stored; the next step reports the problem.
  }
  return {
    game: { id: game.id, status: game.status, tournament: game.tournament },
    people: people.map(({ id, name }) => ({ id, name })),
    /** The list to look through: sign-up order, each with what they've done here. */
    players: people.map((p) => {
      const st = stats.get(p.id);
      return {
        id: p.id,
        name: p.name,
        owner: p.owner,
        matches: st?.matches ?? 0,
        runs: st?.runs ?? 0,
        wickets: st?.wickets ?? 0,
        best: st ? bestKnock(st) : "–",
        sr: st ? strikeRate(st.runs, st.ballsFaced) : "–",
      };
    }),
    /** The viewer's own shortlist (nobody else's). */
    shortlist: mine.map((x) => x.playerId),
    /** Can keep a shortlist: in the auction, or an admin. */
    canShortlist: !!viewer?.personId && (viewer.isAdmin || ids.includes(viewer.personId)),
    /** The viewer's team when they're a captain in this auction. */
    myTeam:
      auction && viewer?.personId
        ? auction.teams.findIndex((t) => t.captain === viewer.personId)
        : -1,
    auction,
    version: game.auction?.version ?? 0,
    defaults: {
      mode: "CAPTAINS" as const,
      openSeconds: AUCTION_OPEN_SECONDS,
      bidSeconds: AUCTION_BID_SECONDS,
      budget: AUCTION_BUDGET,
      basePrice: AUCTION_BASE_PRICE,
      squad,
      teams,
      captains: suggestCaptains(people, teams),
    },
  };
}
