import "./setup-env";
// Run against an empty, migrated test database with npm run test:backend.
// Reset tournament (17 Dec): every game goes back to Not set up, with its matches, results,
// draw, replacements and withdrawals removed, while the tournament, people, registrations,
// each game's rules and set-up choices, and the cricket history stay.
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { createTournament, importRegistrations } from "../src/lib/backend/tournaments";
import { decide } from "../src/lib/backend/decisions";
import { appendEvent } from "../src/lib/backend/events";
import { writeFixtures, type GenerateInput } from "../src/components/admin/writes";
import { resetSummary, resetTournament } from "../src/lib/tournament-lifecycle";

async function run() {
  if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  if ((await db.person.count()) || (await db.tournament.count()))
    throw Error("Use an empty test database.");
  const today = new Date().toISOString().slice(0, 10);
  const name = "Reset test · Dec 2026";
  const t = await createTournament({
    name,
    startsOn: today,
    endsOn: "2099-12-31",
    events: ["TT_SINGLES", "TT_DOUBLES"],
  });
  const actor = await db.person.create({
    data: { name: "Test organiser", isAdmin: true, email: t.id + "@example.test" },
  });
  const admin = { personId: actor.id, isAdmin: true };
  try {
    // An older tournament's parked cricket row (from before cricket was a sport, 25 Dec) and the
    // cricket history table: Reset leaves both alone.
    const cricket = await db.game.create({
      data: { tournamentId: t.id, sport: "CRICKET", entryType: "TEAM", status: "COMING_SOON" },
    });
    await db.cricketPlayer.create({
      data: {
        id: 990001,
        name: "Test batter",
        rating: 50,
        matches: 1,
        seasons: 1,
        runs: 10,
        innings: 1,
        ballsFaced: 8,
        fours: 1,
        sixes: 0,
        wickets: 0,
        ballsBowled: 0,
        runsConceded: 0,
        catches: 0,
        runOuts: 0,
        stumpings: 0,
        titles: 0,
        playerOfMatch: 0,
        sourceVersion: "test",
      },
    });

    const csv = [
      "Timestamp,Full Name,Email,Games,Table Tennis doubles partner",
      '2026-12-01T10:00:00Z,Ada,ada@example.com,"TT singles,TT doubles",Bea',
      '2026-12-01T10:00:00Z,Bea,bea@example.com,"TT singles,TT doubles",Ada',
      '2026-12-01T10:00:00Z,Cid,cid@example.com,"TT singles,TT doubles",Dee',
      '2026-12-01T10:00:00Z,Dee,dee@example.com,"TT singles,TT doubles",Cid',
    ].join("\n");
    await importRegistrations(t.id, actor.id, { fileName: "form.csv", csv, preview: false });
    const people = await db.person.findMany({
      where: { email: { endsWith: "@example.com" } },
      orderBy: { email: "asc" },
    });
    const [ada, bea, cid, dee] = people.map((p) => p.id) as [string, string, string, string];
    const singles = t.games.find((g) => g.entryType === "SINGLES")!;
    const doubles = t.games.find((g) => g.entryType === "DOUBLES")!;

    // Nothing set up yet: nothing to reset.
    assert.deepEqual(await resetSummary(db, t.id), { games: 0, matches: 0, played: 0 });
    await assert.rejects(
      db.$transaction((tx) => resetTournament(tx, t.id, `reset ${name}`)),
      /nothing to reset/,
    );

    const ends = new Date(Date.now() + 30 * 86400000);
    const setup = (gameId: string, entries: string[][]): GenerateInput => ({
      gameId,
      format: "KNOCKOUT",
      entries,
      startsOn: new Date(today),
      endsOn: new Date(ends.toISOString().slice(0, 10)),
      venueCount: 2,
      firstMatch: 1080,
      matchMinutes: 30,
      scorerIds: [],
      weekends: true,
      mode: "SIMPLE",
    });
    await db.$transaction((tx) =>
      writeFixtures(tx, setup(singles.id, [[ada], [bea], [cid], [dee]])),
    );
    await db.$transaction((tx) =>
      writeFixtures(
        tx,
        setup(doubles.id, [
          [ada, bea],
          [cid, dee],
        ]),
      ),
    );
    await db.game.update({ where: { id: singles.id }, data: { rules: { bestOf: 3, target: 11 } } });
    const rulesBefore = (await db.game.findUniqueOrThrow({ where: { id: singles.id } })).rules;

    // Play: one semi decided, the other live, a replacement in the doubles.
    const semis = await db.match.findMany({
      where: { gameId: singles.id, round: 1 },
      orderBy: { slot: "asc" },
    });
    assert.equal(semis.length, 2);
    await decide(semis[0]!.id, actor.id, {
      expectedSeq: 0,
      decision: {
        type: "EDIT",
        games: [
          { a: 11, b: 5 },
          { a: 11, b: 6 },
        ],
      },
      preview: false,
    });
    await appendEvent(semis[1]!.id, admin, {
      expectedSeq: 0,
      requestId: "start",
      event: { type: "START", mode: "SIMPLE", first: "A" },
    });
    const pair = await db.entry.findFirstOrThrow({ where: { gameId: doubles.id } });
    await db.entry.update({ where: { id: pair.id }, data: { withdrawnAt: new Date() } });
    await db.entry.create({
      data: { gameId: doubles.id, replacesId: pair.id, members: { create: [{ personId: ada }] } },
    });

    const summary = await resetSummary(db, t.id);
    assert.equal(summary.games, 2);
    assert.equal(summary.matches, 4);
    assert.equal(summary.played, 2);

    const before = {
      people: await db.person.count(),
      registrations: await db.registration.count({ where: { tournamentId: t.id } }),
      registrationGames: await db.registrationGame.count({
        where: { registration: { tournamentId: t.id } },
      }),
      imports: await db.registrationImport.count({ where: { tournamentId: t.id } }),
      tournament: await db.tournament.findUniqueOrThrow({ where: { id: t.id } }),
    };

    // The typed phrase is checked on the server too.
    await assert.rejects(
      db.$transaction((tx) => resetTournament(tx, t.id, `delete ${name}`)),
      /Type "reset Reset test · Dec 2026"/,
    );
    assert.equal(await db.match.count({ where: { game: { tournamentId: t.id } } }), 4);

    const n = await db.$transaction((tx) => resetTournament(tx, t.id, "RESET reset test dec 2026"));
    assert.equal(n, 2);

    // Games are back to Not set up, with nothing left of the draw.
    for (const id of [singles.id, doubles.id]) {
      const g = await db.game.findUniqueOrThrow({ where: { id } });
      assert.equal(g.status, "NOT_SET_UP");
      assert.equal(g.format, null);
    }
    assert.equal(await db.match.count({ where: { game: { tournamentId: t.id } } }), 0);
    assert.equal(await db.matchEvent.count(), 0);
    assert.equal(await db.entry.count({ where: { game: { tournamentId: t.id } } }), 0);
    assert.equal(await db.entryMember.count(), 0);
    // Rules and set-up choices stay as the starting point.
    const kept = await db.game.findUniqueOrThrow({ where: { id: singles.id } });
    assert.deepEqual(kept.rules, rulesBefore);
    assert.equal(kept.venueCount, 2);
    assert.equal(kept.weekends, true);
    // Everything else stays.
    assert.equal(
      (await db.game.findUniqueOrThrow({ where: { id: cricket.id } })).status,
      "COMING_SOON",
    );
    assert.equal(await db.cricketPlayer.count(), 1);
    assert.equal(await db.person.count(), before.people);
    assert.equal(
      await db.registration.count({ where: { tournamentId: t.id } }),
      before.registrations,
    );
    assert.equal(
      await db.registrationGame.count({ where: { registration: { tournamentId: t.id } } }),
      before.registrationGames,
    );
    assert.equal(
      await db.registrationImport.count({ where: { tournamentId: t.id } }),
      before.imports,
    );
    const after = await db.tournament.findUniqueOrThrow({ where: { id: t.id } });
    assert.deepEqual({ ...after, updatedAt: null }, { ...before.tournament, updatedAt: null });

    // The games can be set up again straight away.
    await db.$transaction((tx) =>
      writeFixtures(tx, setup(singles.id, [[ada], [bea], [cid], [dee]])),
    );
    assert.equal(await db.match.count({ where: { gameId: singles.id } }), 3);

    // An ended tournament can't be reset.
    await db.tournament.update({ where: { id: t.id }, data: { endedAt: new Date() } });
    await assert.rejects(
      db.$transaction((tx) => resetTournament(tx, t.id, `reset ${name}`)),
      /has ended/,
    );
    assert.equal(await db.match.count({ where: { gameId: singles.id } }), 3);
    console.log("reset integration: ok");
  } finally {
    await db.tournament.delete({ where: { id: t.id } });
    await db.cricketPlayer.deleteMany({ where: { id: 990001 } });
    await db.person.deleteMany({
      where: {
        email: {
          in: [
            actor.email,
            "ada@example.com",
            "bea@example.com",
            "cid@example.com",
            "dee@example.com",
          ],
        },
      },
    });
  }
}
run().finally(() => db.$disconnect());
