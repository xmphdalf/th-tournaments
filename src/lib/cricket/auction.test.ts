import { describe, expect, it } from "vitest";
import {
  act,
  auctionOf,
  auctionTeams,
  AuctionError,
  bidStep,
  canBid,
  fairShare,
  maxBid,
  nextBid,
  nextUp,
  purse,
  setupProblem,
  squadSize,
  startAuction,
  suggestCaptains,
  type Auction,
  type AuctionAction,
} from "./auction";

const pool = ["c1", "c2", "p1", "p2", "p3", "p4", "p5", "p6"];
const teams = [
  { name: "Lions", captain: "c1" },
  { name: "Tigers", captain: "c2" },
];
const settings = { budget: 200, basePrice: 50, squad: 4 };
const run = (a: Auction, ...xs: AuctionAction[]) => xs.reduce(act, a);

describe("cricket auction", () => {
  it("checks the set-up", () => {
    expect(setupProblem(settings, teams, pool)).toBeNull();
    expect(setupProblem({ ...settings, budget: 50 }, teams, pool)).toMatch(/purse/);
    expect(setupProblem({ ...settings, basePrice: 0 }, teams, pool)).toMatch(/base price/);
    expect(setupProblem({ ...settings, basePrice: 300 }, teams, pool)).toMatch(/more than/);
    expect(setupProblem(settings, [teams[0]!], pool)).toBe("Make at least 2 teams.");
    expect(setupProblem(settings, [teams[0]!, { name: "lions", captain: "c2" }], pool)).toBe(
      "Two teams are called lions.",
    );
    expect(setupProblem(settings, [teams[0]!, { name: "T", captain: "" }], pool)).toBe(
      "Pick a captain for T.",
    );
    expect(setupProblem(settings, [teams[0]!, { name: "T", captain: "c1" }], pool)).toBe(
      "Someone is captain of two teams.",
    );
    expect(setupProblem(settings, [teams[0]!, { name: "T", captain: "x" }], pool)).toBe(
      "Captains come from the sign-ups.",
    );
    expect(setupProblem(settings, teams, ["c1", "c2"])).toBe("There's nobody left to bid for.");
    expect(() => startAuction(settings, [], pool)).toThrow(AuctionError);
  });

  it("puts captains in their teams and everyone else up in sign-up order", () => {
    const a = startAuction(settings, teams, pool);
    expect(a.lots.map((l) => l.id)).toEqual(["p1", "p2", "p3", "p4", "p5", "p6"]);
    expect(nextUp(a)).toBe("p1");
    expect(squadSize(a, 0)).toBe(1);
    expect(purse(a, 0)).toBe(200);
    expect(fairShare(a)).toBe(4);
  });

  it("takes bids from the base price up, then sells to the highest", () => {
    let a = startAuction(settings, teams, pool);
    expect(() => act(a, { type: "BID", team: 0 })).toThrow(/nobody is up/i);
    a = act(a, { type: "CALL", id: "p1" });
    expect(nextBid(a)).toBe(50);
    a = run(a, { type: "BID", team: 0 }, { type: "BID", team: 1 });
    expect(a.current!.bids).toEqual([
      { team: 0, amount: 50 },
      { team: 1, amount: 60 },
    ]);
    // The highest bidder can't bid against themselves.
    expect(canBid(a, 1)).toEqual({ ok: false, why: "Highest bid" });
    a = act(a, { type: "UNDO_BID" });
    expect(a.current!.bids.length).toBe(1);
    a = run(a, { type: "BID", team: 1 }, { type: "SELL" });
    expect(a.lots[0]).toEqual({ id: "p1", status: "SOLD", team: 1, price: 60 });
    expect(purse(a, 1)).toBe(140);
    expect(squadSize(a, 1)).toBe(2);
    expect(a.current).toBeNull();
  });

  it("keeps enough points to fill the squad at the base price", () => {
    // 200 points, base 50, 3 places to buy: the first can cost at most 100.
    let a = startAuction(settings, teams, pool);
    expect(maxBid(a, 0)).toBe(100);
    a = act(a, { type: "CALL", id: "p1" });
    for (let i = 0; i < 4; i++) a = act(a, { type: "BID", team: i % 2 });
    // 50, 60, 70, 80; next is 90 for Lions, then 100, then 110 is too much.
    a = run(a, { type: "BID", team: 0 }, { type: "BID", team: 1 });
    expect(nextBid(a)).toBe(110);
    expect(canBid(a, 0)).toEqual({ ok: false, why: "Not enough points" });
    expect(() => act(a, { type: "BID", team: 0 })).toThrow("Lions: not enough points.");
  });

  it("stops a full team bidding", () => {
    let a = startAuction({ budget: 1000, basePrice: 10, squad: 2 }, teams, pool);
    a = run(a, { type: "CALL", id: "p1" }, { type: "BID", team: 0 }, { type: "SELL" });
    a = act(a, { type: "CALL", id: "p2" });
    expect(canBid(a, 0)).toEqual({ ok: false, why: "Team full" });
  });

  it("passes on a player nobody wants, and brings the unsold back once", () => {
    let a = startAuction(settings, teams, pool.slice(0, 4));
    a = run(a, { type: "CALL", id: "p1" });
    expect(() => act(a, { type: "CALL", id: "p2" })).toThrow(/first/);
    a = act(a, { type: "PASS" });
    expect(a.lots[0]!.status).toBe("UNSOLD");
    a = run(a, { type: "CALL", id: "p2" }, { type: "BID", team: 0 });
    expect(() => act(a, { type: "PASS" })).toThrow(/Someone has bid/);
    a = act(a, { type: "SELL" });
    expect(() => act(a, { type: "SELL" })).toThrow(/Nobody has bid/);
    a = act(a, { type: "BRING_BACK" });
    expect(a.round).toBe(2);
    expect(nextUp(a)).toBe("p1");
    a = run(a, { type: "CALL", id: "p1" }, { type: "PASS" });
    expect(() => act(a, { type: "BRING_BACK" })).toThrow(/second go/);
  });

  it("won't bring the unsold back while others wait", () => {
    let a = startAuction(settings, teams, pool);
    a = run(a, { type: "CALL", id: "p1" }, { type: "PASS" });
    expect(() => act(a, { type: "BRING_BACK" })).toThrow(/Everyone comes up once/);
  });

  it("finishes with teams for set-up, and can reopen", () => {
    let a = startAuction(settings, teams, pool);
    a = run(
      a,
      { type: "CALL", id: "p3" },
      { type: "BID", team: 0 },
      { type: "SELL" },
      { type: "CALL", id: "p1" },
      { type: "BID", team: 1 },
      { type: "SELL" },
    );
    expect(() => run(a, { type: "CALL", id: "p2" }, { type: "FINISH" })).toThrow(/first/);
    a = act(a, { type: "FINISH" });
    expect(a.status).toBe("DONE");
    expect(() => act(a, { type: "CALL", id: "p2" })).toThrow(/over/);
    expect(auctionTeams(a)).toEqual([
      { name: "Lions", members: ["c1", "p3"] },
      { name: "Tigers", members: ["c2", "p1"] },
    ]);
    expect(act(a, { type: "REOPEN" }).status).toBe("LIVE");
    expect(() => act(startAuction(settings, teams, pool), { type: "REOPEN" })).toThrow();
  });

  it("steps, captains and stored values", () => {
    expect([bidStep(50), bidStep(190), bidStep(200), bidStep(900)]).toEqual([10, 10, 25, 25]);
    expect(
      suggestCaptains(
        [
          { id: "a", owner: false },
          { id: "b", owner: true },
          { id: "c", owner: false },
        ],
        2,
      ),
    ).toEqual(["b", "a"]);
    const a = startAuction(settings, teams, pool);
    expect(auctionOf(JSON.parse(JSON.stringify(a)))).toEqual(a);
    expect(auctionOf(null)).toBeNull();
    expect(auctionOf({ teams: [] })).toBeNull();
  });
});
