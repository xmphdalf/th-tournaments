/**
 * The cricket player auction (25 Dec). Pure: the admin's board and the server apply the same
 * steps. Each team has a captain (free, not bought) and a purse of points; the admin calls up
 * one player at a time, takes bids for the teams in the room, and sells or passes. Players nobody
 * bought can come up once more at the base price. The result is a set of teams for set-up.
 */
import { TEAM_MIN, TEAM_NAME_MAX, type Team } from "./teams";

export type AuctionSettings = {
  /** Points each team can spend. */
  budget: number;
  /** The opening bid for every player. */
  basePrice: number;
  /** Most players in a team, the captain included. */
  squad: number;
};

export const AUCTION_BUDGET = 1000;
export const AUCTION_BASE_PRICE = 50;
export const AUCTION_LIMITS = {
  budget: [100, 100_000],
  basePrice: [1, 10_000],
  squad: [TEAM_MIN, 15],
} as const;

/** Bids go up 10 at a time below 200, then 25 at a time. */
export function bidStep(amount: number): number {
  return amount < 200 ? 10 : 25;
}

export type AuctionTeam = { name: string; captain: string };
export type Lot = {
  id: string;
  status: "WAITING" | "SOLD" | "UNSOLD";
  /** Sold: the team's index and the price. */
  team?: number;
  price?: number;
};
export type Bid = { team: number; amount: number };

export type Auction = {
  settings: AuctionSettings;
  teams: AuctionTeam[];
  /** Everyone who isn't a captain, in the order they come up (sign-up order). */
  lots: Lot[];
  /** The player up for bids now. */
  current: { id: string; bids: Bid[] } | null;
  /** 2 once the unsold players have been brought back. */
  round: 1 | 2;
  status: "LIVE" | "DONE";
};

export class AuctionError extends Error {}

export type AuctionAction =
  | { type: "CALL"; id: string }
  | { type: "BID"; team: number }
  | { type: "UNDO_BID" }
  | { type: "SELL" }
  | { type: "PASS" }
  | { type: "BRING_BACK" }
  | { type: "FINISH" }
  | { type: "REOPEN" };

/** Why this auction can't start, or null. `pool` is everyone who signed up, in order. */
export function setupProblem(
  settings: AuctionSettings,
  teams: AuctionTeam[],
  pool: string[],
): string | null {
  const within = (v: number, [lo, hi]: readonly [number, number]) =>
    Number.isInteger(v) && v >= lo && v <= hi;
  if (!within(settings.budget, AUCTION_LIMITS.budget))
    return `The purse is ${AUCTION_LIMITS.budget[0]} to ${AUCTION_LIMITS.budget[1]} points.`;
  if (!within(settings.basePrice, AUCTION_LIMITS.basePrice))
    return "Pick a base price of 1 point or more.";
  if (settings.basePrice > settings.budget) return "The base price is more than a team's purse.";
  if (!within(settings.squad, AUCTION_LIMITS.squad))
    return `A team has ${AUCTION_LIMITS.squad[0]} to ${AUCTION_LIMITS.squad[1]} players.`;
  if (teams.length < 2) return "Make at least 2 teams.";
  const names = teams.map((t) => t.name.trim());
  if (names.some((n) => !n)) return "Give every team a name.";
  if (names.some((n) => n.length > TEAM_NAME_MAX))
    return `Keep team names to ${TEAM_NAME_MAX} letters.`;
  const lower = names.map((n) => n.toLowerCase());
  const twice = names.find((n, i) => lower.indexOf(n.toLowerCase()) !== i);
  if (twice) return `Two teams are called ${twice}.`;
  const inPool = new Set(pool);
  const without = teams.find((t) => !t.captain);
  if (without) return `Pick a captain for ${without.name.trim()}.`;
  if (teams.some((t) => !inPool.has(t.captain))) return "Captains come from the sign-ups.";
  if (new Set(teams.map((t) => t.captain)).size !== teams.length)
    return "Someone is captain of two teams.";
  if (pool.length <= teams.length) return "There's nobody left to bid for.";
  return null;
}

/** A new auction: the captains in their teams, everyone else waiting in sign-up order. */
export function startAuction(
  settings: AuctionSettings,
  teams: AuctionTeam[],
  pool: string[],
): Auction {
  const problem = setupProblem(settings, teams, pool);
  if (problem) throw new AuctionError(problem);
  const captains = new Set(teams.map((t) => t.captain));
  return {
    settings,
    teams: teams.map((t) => ({ name: t.name.trim(), captain: t.captain })),
    lots: pool.filter((id) => !captains.has(id)).map((id) => ({ id, status: "WAITING" })),
    current: null,
    round: 1,
    status: "LIVE",
  };
}

/** Points a team has spent. */
export const spent = (a: Auction, team: number) =>
  a.lots.reduce((n, l) => n + (l.status === "SOLD" && l.team === team ? (l.price ?? 0) : 0), 0);

/** Points a team has left. */
export const purse = (a: Auction, team: number) => a.settings.budget - spent(a, team);

/** Players in a team, the captain included. */
export const squadSize = (a: Auction, team: number) =>
  1 + a.lots.filter((l) => l.status === "SOLD" && l.team === team).length;

/**
 * The players each team should end up with: the squad, or fewer when there aren't enough
 * players to go round. A team keeps enough points to buy that many at the base price.
 */
export function fairShare(a: Auction): number {
  const players = a.teams.length + a.lots.length;
  return Math.min(a.settings.squad, Math.floor(players / a.teams.length));
}

/** The most a team can bid now: its purse, less the base price for each place it must still fill. */
export function maxBid(a: Auction, team: number): number {
  const still = Math.max(0, fairShare(a) - squadSize(a, team) - 1);
  return purse(a, team) - still * a.settings.basePrice;
}

/** The highest bid on the player up now. */
export const topBid = (a: Auction): Bid | null => a.current?.bids.at(-1) ?? null;

/** What the next bid is: the base price first, then a step up. */
export function nextBid(a: Auction): number {
  const top = topBid(a);
  return top ? top.amount + bidStep(top.amount) : a.settings.basePrice;
}

/** Whether a team can make the next bid, and why not. */
export function canBid(a: Auction, team: number): { ok: true } | { ok: false; why: string } {
  if (a.status !== "LIVE" || !a.current) return { ok: false, why: "Nobody is up" };
  if (topBid(a)?.team === team) return { ok: false, why: "Highest bid" };
  if (squadSize(a, team) >= a.settings.squad) return { ok: false, why: "Team full" };
  if (nextBid(a) > maxBid(a, team)) return { ok: false, why: "Not enough points" };
  return { ok: true };
}

/** The next waiting player in order, or null. */
export const nextUp = (a: Auction) => a.lots.find((l) => l.status === "WAITING")?.id ?? null;

const setLot = (a: Auction, id: string, lot: Partial<Lot>): Lot[] =>
  a.lots.map((l) => (l.id === id ? { ...l, ...lot } : l));

/** One step of the auction. Throws AuctionError when it isn't allowed. */
export function act(a: Auction, x: AuctionAction): Auction {
  if (x.type === "REOPEN") {
    if (a.status !== "DONE") throw new AuctionError("The auction is still on.");
    return { ...a, status: "LIVE" };
  }
  if (a.status !== "LIVE") throw new AuctionError("The auction is over.");
  switch (x.type) {
    case "CALL": {
      if (a.current) throw new AuctionError("Sell or pass the player up now first.");
      const lot = a.lots.find((l) => l.id === x.id);
      if (!lot || lot.status !== "WAITING") throw new AuctionError("That player isn't waiting.");
      return { ...a, current: { id: x.id, bids: [] } };
    }
    case "BID": {
      if (!a.teams[x.team]) throw new AuctionError("Pick a team.");
      const can = canBid(a, x.team);
      if (!can.ok) throw new AuctionError(`${a.teams[x.team]!.name}: ${can.why.toLowerCase()}.`);
      return {
        ...a,
        current: {
          ...a.current!,
          bids: [...a.current!.bids, { team: x.team, amount: nextBid(a) }],
        },
      };
    }
    case "UNDO_BID": {
      if (!a.current?.bids.length) throw new AuctionError("There's no bid to take back.");
      return { ...a, current: { ...a.current, bids: a.current.bids.slice(0, -1) } };
    }
    case "SELL": {
      const top = topBid(a);
      if (!a.current || !top) throw new AuctionError("Nobody has bid yet.");
      return {
        ...a,
        lots: setLot(a, a.current.id, { status: "SOLD", team: top.team, price: top.amount }),
        current: null,
      };
    }
    case "PASS": {
      if (!a.current) throw new AuctionError("Nobody is up.");
      if (a.current.bids.length)
        throw new AuctionError("Someone has bid: sell, or take the bids back.");
      return { ...a, lots: setLot(a, a.current.id, { status: "UNSOLD" }), current: null };
    }
    case "BRING_BACK": {
      if (a.current) throw new AuctionError("Sell or pass the player up now first.");
      if (a.round === 2) throw new AuctionError("The unsold players have had their second go.");
      if (nextUp(a)) throw new AuctionError("Everyone comes up once before the unsold come back.");
      if (!a.lots.some((l) => l.status === "UNSOLD")) throw new AuctionError("Nobody is unsold.");
      return {
        ...a,
        round: 2,
        lots: a.lots.map((l) => (l.status === "UNSOLD" ? { id: l.id, status: "WAITING" } : l)),
      };
    }
    case "FINISH": {
      if (a.current) throw new AuctionError("Sell or pass the player up now first.");
      return { ...a, status: "DONE" };
    }
  }
}

/** The teams the auction made: captain first, then players in the order they were bought. */
export function auctionTeams(a: Auction): Team[] {
  return a.teams.map((t, i) => ({
    name: t.name,
    members: [
      t.captain,
      ...a.lots.filter((l) => l.status === "SOLD" && l.team === i).map((l) => l.id),
    ],
  }));
}

/** Reads a stored auction, or null when it isn't one (never trusts it blindly). */
export function auctionOf(value: unknown): Auction | null {
  if (!value || typeof value !== "object") return null;
  const a = value as Partial<Auction>;
  if (!a.settings || !Array.isArray(a.teams) || !Array.isArray(a.lots)) return null;
  if (a.status !== "LIVE" && a.status !== "DONE") return null;
  return value as Auction;
}

/** Suggested captains: those who said they'd lead a team, then the first to sign up. */
export function suggestCaptains(pool: { id: string; owner: boolean }[], count: number): string[] {
  const owners = pool.filter((p) => p.owner).map((p) => p.id);
  const rest = pool.filter((p) => !p.owner).map((p) => p.id);
  return [...owners, ...rest].slice(0, count);
}
