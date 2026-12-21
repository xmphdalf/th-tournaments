// Run against an empty, migrated test database with npm run test:backend.
// View-only link (21 Dec): /share/<code> and its CSV show the fixtures and results to anyone with
// the link, and nothing private. New link retires the old code; Turn off retires both.
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { createTournament, importRegistrations } from "../src/lib/backend/tournaments";
import { decide } from "../src/lib/backend/decisions";
import { appendEvent } from "../src/lib/backend/events";
import { writeFixtures } from "../src/components/admin/writes";
import { fixturesCsv } from "../src/lib/fixtures-csv";
import { getTournamentFixtures } from "../src/lib/queries/site";
import { changeShareLink } from "../src/lib/share-link";

async function run() {
  if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  if ((await db.person.count()) || (await db.tournament.count()))
    throw Error("Use an empty test database.");
  const today = new Date().toISOString().slice(0, 10);
  const t = await createTournament({
    name: "Share test · Dec 2026",
    startsOn: today,
    endsOn: "2099-12-31",
    events: ["TT_SINGLES", "TT_DOUBLES"],
  });
  const actor = await db.person.create({
    data: { name: "Test organiser", isAdmin: true, email: t.id + "@example.test" },
  });
  try {
    const csv = [
      "Timestamp,Full Name,Work email,Games",
      "2026-12-01T10:00:00Z,Ada Lovelace,ada@techholding.co,TT singles",
      "2026-12-01T10:00:00Z,Bea Arthur,bea@techholding.co,TT singles",
      "2026-12-01T10:00:00Z,Cid Moreau,cid@techholding.co,TT singles",
      "2026-12-01T10:00:00Z,Dee Snider,dee@techholding.co,TT singles",
    ].join("\n");
    await importRegistrations(t.id, actor.id, { fileName: "form.csv", csv, preview: false });
    const people = await db.person.findMany({
      where: { email: { endsWith: "@techholding.co" } },
      orderBy: { email: "asc" },
    });
    // Phone numbers are admin-only: they must never reach the link or the CSV.
    for (const [i, p] of people.entries())
      await db.person.update({ where: { id: p.id }, data: { phone: `98765${43210 + i}` } });
    const ids = people.map((p) => [p.id]);
    const singles = t.games.find((g) => g.entryType === "SINGLES")!;
    await db.$transaction((tx) =>
      writeFixtures(tx, {
        gameId: singles.id,
        format: "KNOCKOUT",
        entries: ids,
        startsOn: new Date(today),
        endsOn: new Date(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)),
        venueCount: 2,
        firstMatch: 1080,
        matchMinutes: 30,
        scorerIds: [],
        weekends: true,
        mode: "SIMPLE",
      }),
    );
    const semi = await db.match.findFirstOrThrow({
      where: { gameId: singles.id, round: 1 },
      orderBy: { slot: "asc" },
    });
    await decide(semi.id, actor.id, {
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

    // The other semi is live: its round in play shows with the points.
    const live = await db.match.findFirstOrThrow({
      where: { gameId: singles.id, round: 1, id: { not: semi.id } },
    });
    await appendEvent(
      live.id,
      { personId: actor.id, isAdmin: true },
      {
        expectedSeq: 0,
        requestId: "start",
        event: { type: "START", mode: "SIMPLE", first: "A" },
      },
    );

    // Off by default: no code opens it.
    assert.equal((await db.tournament.findUniqueOrThrow({ where: { id: t.id } })).shareCode, null);

    const code = (await changeShareLink(db, t.id, "on"))!;
    assert.equal(await changeShareLink(db, t.id, "on"), code, "turning on again keeps the link");
    const shared = await getTournamentFixtures({ shareCode: code });
    assert.ok(shared);
    assert.equal(shared.name, "Share test · Dec 2026");
    // Cricket waits as Coming soon and isn't listed; doubles isn't set up, so it has no matches.
    assert.deepEqual(
      shared.games.map((g) => [g.name, g.matches.length]),
      [
        ["Table Tennis singles", 3],
        ["Table Tennis doubles", 0],
      ],
    );
    const tt = shared.games[0]!;
    const done = tt.matches.find((m) => m.id === semi.id)!;
    assert.equal(done.status, "DONE");
    assert.equal(done.score, "2–0");
    assert.equal(done.winner, done.a);
    const playing = tt.matches.find((m) => m.id === live.id)!;
    assert.equal(playing.status, "LIVE");
    assert.equal(playing.liveNow, "Round 1 · 0–0");
    assert.equal(done.liveNow, null);
    assert.equal(shared.anyLive, true);
    const final = tt.matches.find((m) => m.round === "Final")!;
    assert.match(final.b, /Winner of SF 2/);

    const file = fixturesCsv(shared);
    assert.equal(file.trimEnd().split("\r\n").length, 4, "a header and three matches");
    const flat = JSON.stringify(shared) + file;
    assert.ok(!flat.includes("@techholding.co"), "no emails");
    assert.ok(!/98765\d{5}/.test(flat), "no phone numbers");
    assert.ok(!flat.includes("Lovelace"), "first names only, as on the site");

    const fresh = (await changeShareLink(db, t.id, "new"))!;
    assert.notEqual(fresh, code);
    assert.equal(await getTournamentFixtures({ shareCode: code }), null, "old link stops working");
    assert.ok(await getTournamentFixtures({ shareCode: fresh }));
    assert.equal(await changeShareLink(db, t.id, "off"), null);
    assert.equal(await getTournamentFixtures({ shareCode: fresh }), null, "off: nothing opens it");
    console.log("share integration: ok");
  } finally {
    await db.tournament.delete({ where: { id: t.id } });
    await db.person.deleteMany({
      where: {
        email: {
          in: [
            actor.email,
            "ada@techholding.co",
            "bea@techholding.co",
            "cid@techholding.co",
            "dee@techholding.co",
          ],
        },
      },
    });
  }
}
run().finally(() => db.$disconnect());
