// Run against an empty, migrated test database with npm run test:backend.
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { createTournament, importRegistrations } from "../src/lib/backend/tournaments";
import { decide } from "../src/lib/backend/decisions";
import { getStandings } from "../src/lib/backend/results";
import { appendEvent } from "../src/lib/backend/live";
import { generateFixtures } from "../src/lib/backend/fixtures";
async function run() {
  if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  const today = new Date().toISOString().slice(0, 10);
  const t = await createTournament({
    name: "Integration test",
    startsOn: today,
    endsOn: "2099-12-31",
    events: ["TT_SINGLES", "TT_DOUBLES"],
  });
  const actor = await db.person.create({
    data: { name: "Test organiser", email: t.id + "@example.test" },
  });
  try {
    const input = {
      fileName: "form.csv",
      csv: [
        "Timestamp,Full Name,Work email,Games,Table Tennis doubles partner",
        '2026-12-01T10:00:00Z,Ada,ada@techholding.co,"TT singles,TT doubles",Bea',
        '2026-12-01T10:00:00Z,Bea,bea@techholding.co,"TT singles,TT doubles",Ada',
        "2026-12-01T10:00:00Z,Missing,,TT singles,",
      ].join("\n"),
    };
    const preview = await importRegistrations(t.id, actor.id, input);
    assert.equal(preview.invalidRows.length, 1);
    assert.equal(await db.registration.count({ where: { tournamentId: t.id } }), 0);
    for (let i = 0; i < 2; i++)
      await importRegistrations(t.id, actor.id, { ...input, preview: false });
    assert.equal(await db.registration.count({ where: { tournamentId: t.id } }), 2);
    assert.equal(await db.entry.count({ where: { game: { tournamentId: t.id } } }), 3);
    const game = t.games.find((g) => g.entryType === "SINGLES")!;
    const setup = {
      format: "KNOCKOUT",
      startsAt: today + "T08:00:00Z",
      endsAt: today + "T10:00:00Z",
      venueCount: 1,
      slotMinutes: 30,
    };
    assert.equal((await generateFixtures(game.id, { ...setup, preview: true })).count, 1);
    assert.equal(await db.match.count({ where: { gameId: game.id } }), 0);
    const results = await Promise.allSettled([
      generateFixtures(game.id, setup),
      generateFixtures(game.id, setup),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    await importRegistrations(t.id, actor.id, { ...input, preview: false });
    assert.equal(await db.match.count({ where: { gameId: game.id } }), 1);
    const m = await db.match.findFirstOrThrow({ where: { gameId: game.id } });
    let seq = 0;
    const play = async (event: object) => {
      const result = await appendEvent(m.id, actor.id, {
        expectedSeq: seq,
        requestId: String(seq),
        event,
      });
      seq = result.seq;
      return result;
    };
    await play({ type: "START", mode: "DETAILED", first: "A" });
    const same = { requestId: "rally", expectedSeq: seq, event: { type: "POINT", side: "A" } };
    const retries = await Promise.all([
      appendEvent(m.id, actor.id, same),
      appendEvent(m.id, actor.id, same),
    ]);
    assert.equal(retries[0].seq, retries[1].seq);
    seq = retries[0].seq;
    for (let i = 0; i < 10; i++) await play({ type: "POINT", side: "A" });
    const undone = await play({ type: "UNDO" });
    assert.deepEqual((undone.score as { current: object }).current, { a: 10, b: 0 });
    for (let i = 0; i < 12; i++) await play({ type: "POINT", side: "A" });
    assert.equal((await play({ type: "PUBLISH" })).status, "DONE");
    // Completing the group seeds the final. A corrected result must invalidate it.
    await db.match.update({ where: { id: m.id }, data: { stage: "GROUP" } });
    const final = await db.match.create({
      data: {
        gameId: game.id,
        stage: "KNOCKOUT",
        round: 2,
        slot: 1,
        bestOf: 3,
        seedA: "1",
        seedB: "2",
      },
    });
    const change = { type: "WALKOVER", missing: "A" };
    const previewDecision = await decide(m.id, actor.id, { expectedSeq: seq, decision: change });
    assert.ok(previewDecision.resets.some((r) => r.id === final.id));
    assert.equal((await db.match.findUniqueOrThrow({ where: { id: m.id } })).status, "DONE");
    await decide(m.id, actor.id, { expectedSeq: seq, decision: change, preview: false });
    const standings = await getStandings(game.id);
    assert.equal(standings[0]?.entryId, m.entryBId);
    assert.equal(standings[0]?.points, 2);
    assert.equal(standings[0]?.pointDifference, 0);
    const seeded = await db.match.findUniqueOrThrow({ where: { id: final.id } });
    assert.equal(seeded.status, "UPCOMING");
    assert.equal(seeded.entryAId, m.entryBId);
    await decide(m.id, actor.id, {
      expectedSeq: seq + 1,
      preview: false,
      decision: {
        type: "EDIT",
        games: [
          { a: 11, b: 7 },
          { a: 11, b: 9 },
        ],
      },
    });
    assert.equal(
      (await db.match.findUniqueOrThrow({ where: { id: final.id } })).entryAId,
      m.entryAId,
    );
  } finally {
    await db.tournament.delete({ where: { id: t.id } });
    await db.person.deleteMany({
      where: { email: { in: [actor.email, "ada@techholding.co", "bea@techholding.co"] } },
    });
  }
}
run().finally(() => db.$disconnect());
