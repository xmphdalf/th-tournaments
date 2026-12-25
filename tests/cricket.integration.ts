import "./setup-env";
// Run against an empty, migrated test database with npm run test:backend.
// Cricket end to end (25 Dec): ticked like any sport, sign-ups, named teams in set-up, fixtures,
// ball-by-ball scoring in Detailed and Simple (wides, wickets, the chase, a super over), any
// scorer but never a player, standings with net run rate, an admin's result edit, the pages that
// show it, and an older tournament's parked cricket row staying hidden.
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { createTournament } from "../src/lib/backend/tournaments";
import { appendEvent } from "../src/lib/backend/events";
import { writeFixtures, writeMatchEdit, computeResets } from "../src/components/admin/writes";
import { registrationsFor } from "../src/components/admin/data";
import {
  writeAuctionStep,
  writeAuctionTick,
  writeCaptainBid,
  writeDeleteAuction,
  writeStartAuction,
  writeToggleShortlist,
} from "../src/components/admin/auction-writes";
import { getAuctionPage } from "../src/lib/queries/auction";
import { auctionTeams } from "../src/lib/cricket/auction";
import { getCricketPlayerPage } from "../src/lib/queries/cricket-player";
import { ensurePerson, saveSignup, setSignupLink } from "../src/lib/signup/writes";
import { getSignupTournament } from "../src/lib/signup/queries";
import {
  getGamePage,
  getHome,
  getMatchPage,
  getMyCricketHere,
  getTournamentFixtures,
} from "../src/lib/queries/site";
import { getScorerHome } from "../src/lib/queries/scorer";
import { formatWhen } from "../src/lib/format";
import type { Prisma } from "../src/generated/prisma/client";

type Tx = Prisma.TransactionClient;
const tx = <T>(fn: (x: Tx) => Promise<T>) => db.$transaction(fn);

async function run() {
  if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  if ((await db.person.count()) || (await db.tournament.count()))
    throw Error("Use an empty test database.");

  const today = new Date().toISOString().slice(0, 10);
  const old = await createTournament({
    name: "Older tournament",
    startsOn: "2025-01-01",
    endsOn: "2025-01-31",
    events: ["TT_SINGLES"],
  });
  const t = await createTournament({
    name: "Cricket module test",
    startsOn: today,
    endsOn: "2099-12-31",
    events: ["TT_SINGLES", "CRICKET"],
  });
  try {
    // ── Ticked like any sport: one team game, waiting for its set-up.
    const game = t.games.find((g) => g.sport === "CRICKET")!;
    assert.ok(game, "ticking Cricket adds its game");
    assert.equal(game.entryType, "TEAM");
    assert.equal(game.status, "NOT_SET_UP");
    assert.equal(
      old.games.some((g) => g.sport === "CRICKET"),
      false,
      "no cricket game when it isn't ticked",
    );

    // ── Sign-ups: Cricket is one row on the form.
    const link = await tx((x) =>
      setSignupLink(x, { tournamentId: t.id, closesAt: new Date(Date.now() + 86_400_000) }),
    );
    const form = await getSignupTournament(link.signupCode!);
    assert.ok(form?.events.includes("CRICKET"), "the form offers cricket");
    const names = ["Asha", "Bina", "Chet", "Dev", "Esha", "Farhan", "Gita", "Hari", "Ira", "Jay"];
    const people: { id: string; name: string }[] = [];
    for (const n of [...names, "Kiran", "Lata"]) {
      const p = await tx((x) =>
        ensurePerson(x, { email: `${n.toLowerCase()}@example.com`, name: n }),
      );
      await tx((x) =>
        saveSignup(x, {
          tournamentId: t.id,
          personId: p.id,
          form: {
            name: n,
            phone: null,
            gender: null,
            games: [{ event: "CRICKET", partner: null }],
            awayDays: [],
            note: null,
          },
        }),
      );
      people.push({ id: p.id, name: n });
    }
    assert.equal((await registrationsFor(game.id)).length, 12, "12 cricket sign-ups");
    const id = (n: string) => people.find((p) => p.name === n)!.id;
    const scorer = await db.person.create({
      data: { name: "Sam Scorer", email: "sam@example.test", isScorer: true },
    });
    const other = await db.person.create({
      data: { name: "Tara Scorer", email: "tara@example.test", isScorer: true },
    });
    // Asha scores too, but she plays: she never scores her own team's match.
    await db.person.update({ where: { id: id("Asha") }, data: { isScorer: true } });
    const boss = await db.person.create({
      data: { name: "Kunal Admin", email: "kunal@example.test", isAdmin: true },
    });

    // 1 over a side and 3 players a side keep the test short; no bowler limit.
    await db.game.update({
      where: { id: game.id },
      data: { rules: { target: 1, players: 3, bowlerOvers: 0, lastBatter: false } },
    });

    // ── Teams: named, two or more players, nobody twice, everyone signed up.
    const squads = [
      ["Asha", "Bina", "Chet"],
      ["Dev", "Esha", "Farhan"],
      ["Gita", "Hari", "Ira"],
      ["Jay", "Kiran", "Lata"],
    ].map((s) => s.map(id));
    const teamNames = ["Lions", "Tigers", "Hawks", "Wolves"];
    const base = {
      gameId: game.id,
      format: "ROUND_ROBIN_THEN_FINAL" as const,
      startsOn: new Date(today),
      endsOn: new Date("2099-12-31"),
      venueCount: 1,
      firstMatch: 1080,
      matchMinutes: 90,
      scorerIds: [scorer.id],
      weekends: true,
      mode: "DETAILED" as const,
    };
    await assert.rejects(
      tx((x) => writeFixtures(x, { ...base, entries: squads, names: teamNames.slice(0, 3) })),
      /Give every team a name/,
    );
    await assert.rejects(
      tx((x) =>
        writeFixtures(x, {
          ...base,
          entries: [squads[0]!, [id("Dev")], squads[2]!, squads[3]!],
          names: teamNames,
        }),
      ),
      /Tigers needs at least 2 players/,
    );
    await assert.rejects(
      tx((x) =>
        writeFixtures(x, {
          ...base,
          entries: [squads[0]!, [id("Dev"), id("Asha")], squads[2]!, squads[3]!],
          names: teamNames,
        }),
      ),
      /Someone is in two teams/,
    );
    await assert.rejects(
      tx((x) =>
        writeFixtures(x, {
          ...base,
          entries: [squads[0]!, [id("Dev"), scorer.id], squads[2]!, squads[3]!],
          names: teamNames,
        }),
      ),
      /Only people who signed up/,
    );
    await assert.rejects(
      tx((x) =>
        writeFixtures(x, {
          ...base,
          entries: squads,
          names: ["Lions", "lions", "Hawks", "Wolves"],
        }),
      ),
      /Two teams are called lions/,
    );
    // ── The auction: captains, a purse, bids, a version guard, and its teams for set-up.
    const captains = ["Asha", "Dev", "Gita", "Jay"].map(id);
    await assert.rejects(
      tx((x) =>
        writeStartAuction(x, {
          gameId: game.id,
          settings: { budget: 300, basePrice: 20, squad: 3 },
          teams: teamNames.map((name, i) => ({ name, captain: i ? captains[i]! : scorer.id })),
        }),
      ),
      /Captains come from the sign-ups/,
    );
    // ── Before any auction: the players going in, and each person's own shortlist.
    const noAuction = await getAuctionPage(game.id, { personId: id("Asha"), isAdmin: false });
    assert.equal(noAuction?.auction, null);
    assert.equal(noAuction?.players.length, 12, "everyone who signed up is in the list");
    assert.equal(noAuction?.canShortlist, true, "a sign-up keeps a shortlist");
    const star = (ownerId: string, playerId: string, isAdmin = false) =>
      tx((x) => writeToggleShortlist(x, { gameId: game.id, ownerId, playerId, isAdmin }));
    assert.equal(await star(id("Asha"), id("Hari")), true, "Asha stars Hari");
    assert.equal(await star(id("Asha"), id("Ira")), true);
    assert.equal(await star(id("Asha"), id("Ira")), false, "a second tap takes Ira off");
    assert.equal(await star(id("Dev"), id("Esha")), true);
    assert.equal(await star(boss.id, id("Lata"), true), true, "an admin keeps one too");
    await assert.rejects(
      star(scorer.id, id("Hari")),
      /Only people in the auction/,
      "an outsider keeps none",
    );
    await assert.rejects(star(id("Asha"), scorer.id), /isn't in the auction/);
    const ashaView = await getAuctionPage(game.id, { personId: id("Asha"), isAdmin: false });
    assert.deepEqual(ashaView?.shortlist, [id("Hari")], "Asha sees only her own shortlist");
    const devView = await getAuctionPage(game.id, { personId: id("Dev"), isAdmin: false });
    assert.deepEqual(devView?.shortlist, [id("Esha")], "and Dev only his");
    const outsider = await getAuctionPage(game.id, { personId: scorer.id, isAdmin: false });
    assert.deepEqual(outsider?.shortlist, []);
    assert.equal(outsider?.canShortlist, false);

    // ── A captains' auction: the captains bid from their phones, on a clock.
    const T0 = Date.now();
    await tx((x) =>
      writeStartAuction(x, {
        gameId: game.id,
        settings: {
          mode: "CAPTAINS",
          openSeconds: 20,
          bidSeconds: 10,
          budget: 300,
          basePrice: 20,
          squad: 3,
        },
        teams: teamNames.map((name, i) => ({ name, captain: captains[i]! })),
      }),
    );
    const started = await getAuctionPage(game.id, { personId: id("Dev"), isAdmin: false });
    const first = started!.auction!.current!.id;
    assert.equal(first, id("Bina"), "the first player comes up by themselves");
    assert.equal(started?.myTeam, 1, "Dev sees his own team");
    const bid = (who: string, amount: number, playerId = first, now = T0 + 1_000) =>
      tx((x) => writeCaptainBid(x, { gameId: game.id, personId: id(who), playerId, amount }, now));
    assert.equal((await bid("Asha", 20)).refused, undefined, "Asha bids the base price");
    // Dev and Gita both saw 30 and tapped at once: one bid lands, the other is told.
    const [byDev, byGita] = await Promise.all([bid("Dev", 30), bid("Gita", 30)]);
    const landed = [byDev, byGita].filter((r) => !r.refused);
    assert.equal(landed.length, 1, "never the same amount twice");
    assert.match(
      [byDev, byGita].find((r) => r.refused)!.refused!,
      /Someone bid first. The next bid is 40/,
    );
    assert.match((await bid("Asha", 40, id("Chet"))).refused!, /closed/, "the wrong player");
    await assert.rejects(bid("Bina", 40), /Only the captains bid/);
    // The host still runs the clock: a pause stops bids.
    let v = (await db.cricketAuction.findUniqueOrThrow({ where: { gameId: game.id } })).version;
    const paused = await tx((x) =>
      writeAuctionStep(x, { gameId: game.id, version: v, action: { type: "PAUSE" } }, T0 + 2_000),
    );
    assert.equal(paused.refused, undefined);
    assert.match((await bid("Jay", 40, first, T0 + 3_000)).refused!, /paused/);
    const resumed = await tx((x) =>
      writeAuctionStep(
        x,
        { gameId: game.id, version: paused.version, action: { type: "RESUME" } },
        T0 + 4_000,
      ),
    );
    assert.equal((await bid("Jay", 40, first, T0 + 5_000)).refused, undefined);
    // Nobody answers Jay's 40: the clock sells Bina to Wolves and calls Chet.
    const ends = resumed.auction.current!.endsAt!;
    assert.ok(ends > T0 + 5_000);
    const ticked = await tx((x) => writeAuctionTick(x, game.id, T0 + 60_000));
    const bina = ticked!.auction.lots.find((l) => l.id === id("Bina"))!;
    assert.deepEqual([bina.status, bina.team, bina.price], ["SOLD", 3, 40], "sold to Wolves");
    assert.equal(ticked!.auction.current!.id, id("Chet"));
    // A host's step on the version before the clock moved is refused, and the move is kept.
    v = paused.version;
    const stale = await tx((x) =>
      writeAuctionStep(x, { gameId: game.id, version: v, action: { type: "PAUSE" } }, T0 + 61_000),
    );
    assert.match(stale.refused!, /another window/);
    // A captain can't bid in a host's auction (checked below) and a full rerun isn't needed here.
    await tx((x) => writeDeleteAuction(x, game.id));
    assert.equal(await db.cricketAuction.count({ where: { gameId: game.id } }), 0, "start over");

    // ── A host's auction: the admin takes the bids from the room.
    await tx((x) =>
      writeStartAuction(x, {
        gameId: game.id,
        settings: { budget: 300, basePrice: 20, squad: 3 },
        teams: teamNames.map((name, i) => ({ name, captain: captains[i]! })),
      }),
    );
    await assert.rejects(
      tx((x) =>
        writeCaptainBid(x, {
          gameId: game.id,
          personId: id("Asha"),
          playerId: id("Bina"),
          amount: 20,
        }),
      ),
      /A host takes the bids/,
    );
    await assert.rejects(
      tx((x) =>
        writeStartAuction(x, {
          gameId: game.id,
          settings: { budget: 300, basePrice: 20, squad: 3 },
          teams: teamNames.map((name, i) => ({ name, captain: captains[i]! })),
        }),
      ),
      /already has an auction/,
    );
    let version = (await db.cricketAuction.findUniqueOrThrow({ where: { gameId: game.id } }))
      .version;
    const stepA = async (action: Parameters<typeof writeAuctionStep>[1]["action"]) => {
      const r = await tx((x) => writeAuctionStep(x, { gameId: game.id, version, action }));
      assert.equal(r.refused, undefined, r.refused);
      version = r.version;
      return r.auction;
    };
    for (const [i, squad] of squads.entries())
      for (const p of squad.slice(1)) {
        await stepA({ type: "CALL", id: p });
        // Someone else bids first, while there's another team with room.
        if (i < 3) await stepA({ type: "BID", team: i + 1 });
        await stepA({ type: "BID", team: i });
        await stepA({ type: "SELL" });
      }
    // A step made on an old version is refused: another window moved on.
    const old0 = await tx((x) =>
      writeAuctionStep(x, { gameId: game.id, version: 0, action: { type: "FINISH" } }),
    );
    assert.match(old0.refused!, /another window/);
    assert.equal(old0.auction.status, "LIVE", "a refused step changes nothing");
    const auctioned = await stepA({ type: "FINISH" });
    assert.deepEqual(
      auctionTeams(auctioned).map((t) => t.members),
      squads,
      "the auction made the four squads",
    );
    assert.equal(auctioned.lots.find((l) => l.id === id("Bina"))?.price, 30, "20, then 30");
    const made = await tx((x) =>
      writeFixtures(x, {
        ...base,
        entries: auctionTeams(auctioned).map((t) => t.members),
        names: auctionTeams(auctioned).map((t) => t.name),
      }),
    );
    // Once set up, the auction's teams are fixed.
    await assert.rejects(
      tx((x) => writeAuctionStep(x, { gameId: game.id, version, action: { type: "REOPEN" } })),
      /already set up/,
    );
    assert.equal(made.matches, 7, "everyone plays everyone, then a final");
    const entries = await db.entry.findMany({
      where: { gameId: game.id },
      include: { members: true },
    });
    assert.deepEqual(entries.map((e) => e.name).sort(), [...teamNames].sort());
    const team = (n: string) => entries.find((e) => e.name === n)!;
    assert.equal(team("Lions").members.length, 3);
    assert.equal((await db.game.findUniqueOrThrow({ where: { id: game.id } })).status, "RUNNING");

    const matches = await db.match.findMany({
      where: { gameId: game.id },
      orderBy: [{ stage: "asc" }, { round: "asc" }, { slot: "asc" }],
    });
    const group = matches.filter((m) => m.stage === "GROUP");
    const final = matches.find((m) => m.stage !== "GROUP")!;
    assert.equal(group.length, 6);
    assert.ok(final);
    assert.ok(
      group.every((m) => m.bestOf === 1),
      "one match, not best of",
    );
    const find = (a: string, b: string) => {
      const m = group.find(
        (x) =>
          (x.entryAId === team(a).id && x.entryBId === team(b).id) ||
          (x.entryAId === team(b).id && x.entryBId === team(a).id),
      )!;
      // Which side each team is, so the test can score by name.
      return { m, side: (n: string) => (m.entryAId === team(n).id ? "A" : "B") as "A" | "B" };
    };

    const as = (p: { id: string }) => ({ personId: p.id, isAdmin: false, isScorer: true });
    const ev = (matchId: string, who: { id: string }, e: object) =>
      appendEvent(matchId, as(who), e);
    const score = async (matchId: string) =>
      (await db.match.findUniqueOrThrow({ where: { id: matchId } })) as {
        status: string;
        winnerEntryId: string | null;
        score: {
          cricket?: {
            innings: { batting: string; runs: number; wickets: number; balls: number }[];
          };
        };
      };

    // ── Match 1, Lions v Tigers, in Detailed. A player can't score it; another scorer can.
    const m1 = find("Lions", "Tigers");
    const L = m1.side("Lions");
    const T = m1.side("Tigers");
    await assert.rejects(ev(m1.m.id, { id: id("Asha") }, { type: "START", mode: "DETAILED" }), {
      status: 403,
    });
    await assert.rejects(ev(m1.m.id, other, { type: "START", mode: "DETAILED" }), (e: Error) =>
      /bats first/.test(e.message),
    );
    await ev(m1.m.id, other, { type: "START", mode: "DETAILED", first: L, toss: T });
    // No ball without who's in.
    await assert.rejects(ev(m1.m.id, other, { type: "BALL", runs: 1 }));
    // In Detailed every ball says who is in: the batter on strike, the other end, the bowler.
    const crease = { striker: id("Asha"), nonStriker: id("Bina"), bowler: id("Dev") };
    const d = (e: object) => ev(m1.m.id, other, { type: "BALL", ...crease, ...e });
    // Cricket isn't scored by points or rounds.
    await assert.rejects(ev(m1.m.id, other, { type: "POINT", side: "A" }), /ball by ball/);
    await assert.rejects(
      d({ runs: 1, bowler: id("Bina") }),
      /fielding side/,
      "the bowler comes from the other team",
    );
    await d({ runs: 1 }); // a single: Bina on strike
    Object.assign(crease, { striker: id("Bina"), nonStriker: id("Asha") });
    await d({ runs: 4 });
    await d({ runs: 0, extra: "WD" }); // 1 run, bowled again
    await d({ runs: 0, wicket: { kind: "BOWLED" } }); // Bina out
    await assert.rejects(d({ runs: 6 }), /already out/, "a new batter comes in first");
    crease.striker = id("Chet");
    await d({ runs: 6 });
    // Undo takes the last ball back, and it's bowled again.
    await ev(m1.m.id, other, { type: "UNDO" });
    await d({ runs: 6 });
    await d({ runs: 2 });
    await d({ runs: 1 }); // 6 fair balls: the innings is over
    let s = await score(m1.m.id);
    assert.deepEqual(
      s.score.cricket!.innings.map(({ batting, runs, wickets, balls }) => ({
        batting,
        runs,
        wickets,
        balls,
      })),
      [{ batting: L, runs: 15, wickets: 1, balls: 6 }],
    );
    await assert.rejects(d({ runs: 1 }), "the innings is done");
    await ev(m1.m.id, other, { type: "GAME_END" }); // innings 2
    Object.assign(crease, { striker: id("Dev"), nonStriker: id("Esha"), bowler: id("Asha") });
    await d({ runs: 4 });
    await d({ runs: 6 });
    // Live: the match page shows the chase.
    const live = await getMatchPage(m1.m.id, { isAdmin: false });
    assert.equal(live?.cricket?.now?.batters.length, 2, "who's in");
    assert.equal(live?.cricket?.[L === "A" ? "a" : "b"], "15/1");
    assert.equal(live?.cricket?.[T === "A" ? "a" : "b"], "10/0");
    await d({ runs: 6 }); // 16: the chase is done
    await ev(m1.m.id, other, { type: "PUBLISH" });
    s = await score(m1.m.id);
    assert.equal(s.status, "DONE");
    assert.equal(s.winnerEntryId, team("Tigers").id);
    const page1 = await getMatchPage(m1.m.id, { isAdmin: false });
    assert.match(page1!.sub + " " + page1!.foot, /Tigers won by 2 wickets/);
    const lionsCard = page1!.cricket!.cards.find((c) => c.title === "Lions")!;
    assert.equal(lionsCard.total, "15/1");
    assert.deepEqual(
      lionsCard.batting.map((b) => [b.name, b.runs, b.balls, b.how]),
      [
        ["Asha", 1, 1, "not out"],
        ["Bina", 4, 2, "b Dev"],
        ["Chet", 9, 3, "not out"],
      ],
    );
    assert.match(lionsCard.extras, /^1 /, "the wide");
    assert.match(page1!.cricket!.toss ?? "", /Tigers won the toss/);

    // ── The rest of the group in Simple: totals only, no players asked for.
    const quick = async (a: string, b: string, runsFirst: number, runsSecond: number) => {
      const { m, side } = find(a, b);
      await ev(m.id, scorer, { type: "START", mode: "SIMPLE", first: side(a) });
      const over = async (runs: number) => {
        let left = runs;
        for (let i = 0; i < 6; i++) {
          const r = Math.min(6, left);
          left -= r;
          const now = await score(m.id);
          const inn = now.score.cricket!.innings.at(-1)!;
          if (inn.balls >= 6) break;
          // The chase ends once it passes the target.
          if (now.score.cricket!.innings.length === 2 && inn.runs > runsFirst) break;
          await ev(m.id, scorer, { type: "BALL", runs: r });
        }
      };
      await over(runsFirst);
      await ev(m.id, scorer, { type: "GAME_END" });
      await over(runsSecond);
      return m;
    };
    const m2 = await quick("Hawks", "Wolves", 12, 8);
    await ev(m2.id, scorer, { type: "PUBLISH" });
    assert.equal((await score(m2.id)).winnerEntryId, team("Hawks").id);

    // A tie: a super over, the side batting second bats first in it.
    const m3 = await quick("Lions", "Hawks", 10, 10);
    await assert.rejects(ev(m3.id, scorer, { type: "PUBLISH" }), /isn't over/);
    await ev(m3.id, scorer, { type: "GAME_END" }); // super over
    s = await score(m3.id);
    assert.equal(s.score.cricket!.innings[2]!.batting, find("Lions", "Hawks").side("Hawks"));
    await ev(m3.id, scorer, { type: "BALL", runs: 4 });
    await ev(m3.id, scorer, { type: "BALL", runs: 0, wicket: { kind: "CAUGHT" } });
    await ev(m3.id, scorer, { type: "BALL", runs: 0, wicket: { kind: "BOWLED" } }); // 2 down: over
    await ev(m3.id, scorer, { type: "GAME_END" });
    await ev(m3.id, scorer, { type: "BALL", runs: 6 }); // Lions pass 4
    await ev(m3.id, scorer, { type: "PUBLISH" });
    assert.equal((await score(m3.id)).winnerEntryId, team("Lions").id);
    const page3 = await getMatchPage(m3.id, { isAdmin: false });
    assert.match(page3!.sub + " " + page3!.foot, /Lions won the super over/);

    for (const [a, b, x, y] of [
      ["Tigers", "Hawks", 20, 6],
      ["Lions", "Wolves", 9, 14],
      ["Tigers", "Wolves", 7, 18],
    ] as const) {
      const m = await quick(a, b, x, y);
      await ev(m.id, scorer, { type: "PUBLISH" });
    }

    // ── Standings: 2 points a win; level on points, net run rate decides.
    const gp = await getGamePage(game.id, { isAdmin: false });
    assert.ok(gp?.cricket, "the game page has its cricket parts");
    assert.deepEqual(
      gp.cricket!.teams.map((x) => [x.name, x.players.length]),
      [...teamNames].sort().map((n) => [n, 3]),
    );
    const rows = gp.tables[0]!.rows;
    assert.equal(rows.length, 4);
    // Lions 2 wins (incl. the super over), Tigers 2, Wolves 2, Hawks 1... every side has played 3.
    assert.ok(rows.every((r) => r.played === 3));
    assert.equal(
      rows.reduce((n, r) => n + r.won, 0),
      6,
      "six results, no ties left",
    );
    for (let i = 1; i < rows.length; i++)
      assert.ok(rows[i - 1]!.points >= rows[i]!.points, "sorted by points");
    assert.ok(
      rows.every((r) => /^[+−]\d\.\d{3}$|^0\.000$/.test(r.nrrText)),
      `net run rates: ${rows.map((r) => r.nrrText).join(", ")}`,
    );
    // The batting leaderboard comes from the Detailed match.
    assert.equal(gp.cricket!.scored, true);
    assert.equal(gp.cricket!.batting[0]?.name, "Dev", "Dev's 16 is the best knock");

    // ── The final is fed once the group is done; it plays like any match.
    const fed = await db.match.findUniqueOrThrow({ where: { id: final.id } });
    assert.ok(fed.entryAId && fed.entryBId, "the final knows its teams");

    // ── An admin edits a group result: innings totals, the winner follows them.
    const m2Sides = find("Hawks", "Wolves");
    const W = m2Sides.side("Wolves");
    const H = m2Sides.side("Hawks");
    const m2Row = await db.match.findUniqueOrThrow({ where: { id: m2.id } });
    const keep = {
      matchId: m2.id,
      when: m2Row.scheduledAt ? formatWhen(m2Row.scheduledAt) : "",
      venue: m2Row.venue ?? "",
      scorerId: m2Row.scorerId ?? "",
      withdrew: null,
    };
    const bad = await computeResets(
      db,
      m2.id,
      [],
      [
        { batting: H, runs: 12, wickets: 0, balls: 6 },
        { batting: W, runs: 12, wickets: 1, balls: 6 },
      ],
    );
    assert.equal(bad.problem, "The scores are level. Enter the super over.");
    await assert.rejects(
      tx((x) =>
        writeMatchEdit(x, boss.id, {
          ...keep,
          games: null,
          innings: [
            { batting: H, runs: 12, wickets: 0, balls: 7 },
            { batting: W, runs: 8, wickets: 1, balls: 6 },
          ],
        }),
      ),
      /more than 1 over/,
    );
    await assert.rejects(
      tx((x) =>
        writeMatchEdit(x, boss.id, {
          ...keep,
          games: [{ a: 1, b: 0 }],
        }),
      ),
      /runs, wickets and overs/,
      "rounds don't fit cricket",
    );
    await tx((x) =>
      writeMatchEdit(x, boss.id, {
        ...keep,
        games: null,
        innings: [
          { batting: H, runs: 12, wickets: 2, balls: 6 },
          { batting: W, runs: 13, wickets: 1, balls: 5 },
        ],
      }),
    );
    s = await score(m2.id);
    assert.equal(s.winnerEntryId, team("Wolves").id, "the edit changes the winner");
    assert.equal(s.score.cricket!.innings[1]!.runs, 13);
    const page2 = await getMatchPage(m2.id, { isAdmin: false });
    assert.match(page2!.sub + " " + page2!.foot, /Wolves won by 1 wicket/);
    assert.match(JSON.stringify(page2), /Result edited by Kunal/);

    // ── Pages: home, share, scorer, and your own card.
    const home = await getHome({ isAdmin: false, personId: id("Dev") });
    const card = home.sports.find((x) => x.sport === "CRICKET");
    assert.equal(card?.href, `/games/${game.id}`);
    assert.ok(!home.sports.some((x) => x.status === "Coming soon"));
    const share = await getTournamentFixtures({ id: t.id });
    const sharedCricket = share!.games.find((g) => g.name === "Cricket");
    assert.equal(sharedCricket?.matches.length, 7);
    assert.ok(
      sharedCricket!.matches.some((m) => /\d+\/\d/.test(JSON.stringify(m))),
      "scores read like 15/1",
    );
    const scorerHome = await getScorerHome({ personId: scorer.id, isAdmin: false });
    assert.equal(scorerHome.upNext[0]?.label, "Final");
    assert.ok(scorerHome.doneToday.every((d) => /^\d+\/\d+ – \d+\/\d+/.test(d.cricket ?? "")));
    assert.ok(
      scorerHome.doneToday.some((d) => d.cricket?.endsWith(" · super over")),
      "the tie says it went to a super over",
    );
    const mine = await getMyCricketHere(id("Dev"));
    assert.ok(mine, "Dev's app stats");
    assert.equal(mine!.runs, 16);

    // ── Player of the match, the fuller stats and a player's own page.
    assert.equal(page1!.cricket!.pom?.name, "Dev", "Dev's 16 off 3 wins it");
    const gp2 = (await getGamePage(game.id, { isAdmin: false }))!.cricket!;
    assert.equal(gp2.mvp[0]?.name, "Dev");
    assert.equal(gp2.knocks[0]?.value, "16*");
    assert.ok(gp2.knocks[0]?.matchId, "a record links to its match");
    assert.equal(gp2.spells[0]?.value, "1/15", "Dev took Bina, 15 off the over");
    assert.equal(gp2.sixes[0]?.name, "Dev");
    assert.equal(gp2.teamTable.length, 4);
    assert.ok(gp2.teamTable.every((t) => t.matches >= 3));
    const devPage = await getCricketPlayerPage(id("Dev"), { isAdmin: false, personId: id("Asha") });
    assert.equal(devPage?.name, "Dev");
    assert.equal(devPage?.own, false);
    assert.equal(devPage?.career, null, "nobody else sees Dev's history");
    const devT = devPage!.tournaments[0]!;
    assert.equal(devT.team, "Tigers");
    assert.equal(devT.stats.runs, 16);
    assert.equal(devT.pom, 1);
    assert.equal(devT.rank, 1);
    assert.ok(devT.matches.some((m) => m.pom && m.bat === "16* (3)" && m.result === "Won"));
    assert.ok(devT.matches.some((m) => m.bowl === "1-0-15-1"));
    const ownPage = await getCricketPlayerPage(id("Dev"), { isAdmin: false, personId: id("Dev") });
    assert.equal(ownPage?.own, true);
    assert.equal(await getCricketPlayerPage("nobody", { isAdmin: false, personId: null }), null);

    // ── The older tournament's parked cricket row (from before 25 Dec) stays out of sight.
    const parked = await db.game.create({
      data: { tournamentId: old.id, sport: "CRICKET", entryType: "TEAM", status: "COMING_SOON" },
    });
    assert.equal(await getGamePage(parked.id, { isAdmin: true }), null);

    console.log("cricket integration: ok");
  } finally {
    await db.tournament.deleteMany({ where: { id: { in: [t.id, old.id] } } });
    await db.person.deleteMany();
    await db.$disconnect();
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
