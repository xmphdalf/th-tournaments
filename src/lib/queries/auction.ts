import { db } from "@/lib/db";
import { shortNames } from "@/components/admin/names";
import {
  AUCTION_BASE_PRICE,
  AUCTION_BUDGET,
  auctionOf,
  suggestCaptains,
  type Auction,
} from "@/lib/cricket/auction";
import { setupRulesOf } from "@/lib/scoring/rules";
import { isParkedCricket } from "@/lib/games";

/**
 * Everything the auction pages read (25 Dec): the cricket game, its sign-ups (short names, in
 * sign-up order, those who'd run a team marked) and the auction, if one was started.
 */
export async function getAuctionPage(gameId: string) {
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
  const rules = setupRulesOf("CRICKET", game);
  const squad = rules.players ?? 8;
  const teams = Math.max(2, Math.round(people.length / squad));
  const auction: Auction | null = auctionOf(game.auction?.state);
  return {
    game: { id: game.id, status: game.status, tournament: game.tournament },
    people: people.map(({ id, name }) => ({ id, name })),
    auction,
    version: game.auction?.version ?? 0,
    defaults: {
      budget: AUCTION_BUDGET,
      basePrice: AUCTION_BASE_PRICE,
      squad,
      teams,
      captains: suggestCaptains(people, teams),
    },
  };
}
