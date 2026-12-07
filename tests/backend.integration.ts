// Run against an empty, migrated test database with npm run test:backend.
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { createTournament, importRegistrations } from "../src/lib/backend/tournaments";
import { decide, withdraw } from "../src/lib/backend/decisions";
import { getStandings } from "../src/lib/backend/results";
import { appendEvent } from "../src/lib/backend/live";
import { generateFixtures } from "../src/lib/backend/fixtures";
import { GET as listTournaments, POST as postTournament } from "../src/app/api/tournaments/route";
import { GET as readGame } from "../src/app/api/games/[id]/route";
async function run() {
  if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  if ((await db.person.count()) || (await db.tournament.count()))
    throw Error("Use an empty test database.");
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
    delete process.env.LOCAL_API_ACTOR_EMAIL;
    assert.equal((await listTournaments()).status, 403);
    process.env.LOCAL_API_ACTOR_EMAIL = actor.email;
    assert.equal((await listTournaments()).status, 200);
    assert.equal(
      (
        await readGame(new Request("http://localhost"), {
          params: Promise.resolve({ id: "missing" }),
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await postTournament(
          new Request("http://localhost", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
          }),
        )
      ).status,
      400,
    );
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
    const ordered = await db.match.findUniqueOrThrow({
      where: { id: final.id },
      include: { events: { orderBy: { seq: "desc" } } },
    });
    const late = new Date(Date.now() - 11 * 60000);
    await db.match.update({ where: { id: final.id }, data: { scheduledAt: late } });
    const report = await appendEvent(final.id, actor.id, {
      requestId: "report",
      expectedSeq: ordered.events[0]?.seq ?? 0,
      event: { type: "NO_SHOW", missing: ["A", "B"] },
    });
    await assert.rejects(
      decide(final.id, actor.id, {
        expectedSeq: report.seq,
        preview: false,
        decision: { type: "WALKOVER", missing: "A" },
      }),
    );
    await decide(final.id, actor.id, {
      expectedSeq: report.seq,
      preview: false,
      decision: { type: "RESCHEDULE", scheduledAt: today + "T11:00:00Z" },
    });
    assert.equal((await db.match.findUniqueOrThrow({ where: { id: final.id } })).noShowAt, null);
    const out = (await db.entryMember.findFirstOrThrow({ where: { entryId: m.entryAId! } }))
      .personId;
    await decide(final.id, actor.id, {
      expectedSeq: report.seq + 1,
      preview: false,
      decision: { type: "REPLACE", side: "A", outPersonId: out, inPersonId: actor.id },
    });
    assert.notEqual(
      (await db.match.findUniqueOrThrow({ where: { id: final.id } })).entryAId,
      m.entryAId,
    );
    const historical = await db.match.findUniqueOrThrow({ where: { id: m.id } });
    assert.equal(historical.entryAId, m.entryAId);
    // Standalone league withdrawal after one of two matches has been played.
    const league = await db.game.create({
      data: {
        tournamentId: t.id,
        sport: "FOOSBALL",
        entryType: "SINGLES",
        format: "ROUND_ROBIN",
        status: "RUNNING",
      },
    });
    const leagueEntries = await Promise.all(
      [0, 1, 2].map(() => db.entry.create({ data: { gameId: league.id } })),
    );
    const [leader, second, third] = leagueEntries;
    const fields = {
      gameId: league.id,
      bestOf: 3,
      stage: "GROUP" as const,
      round: 1,
      entryAId: leader!.id,
    };
    await db.match.create({
      data: {
        ...fields,
        slot: 1,
        status: "DONE",
        entryBId: second!.id,
        winnerEntryId: leader!.id,
        finishedAt: new Date(),
        score: {
          games: [
            { a: 5, b: 2 },
            { a: 5, b: 1 },
          ],
        },
      },
    });
    const pending = await db.match.create({
      data: { ...fields, slot: 2, status: "UPCOMING", entryBId: third!.id },
    });
    assert.equal((await withdraw(league.id, actor.id, { entryId: leader!.id })).keepPlayed, true);
    await withdraw(league.id, actor.id, { entryId: leader!.id, preview: false });
    assert.equal(
      (await db.match.findUniqueOrThrow({ where: { id: pending.id } })).winnerEntryId,
      third!.id,
    );
  } finally {
    await db.tournament.delete({ where: { id: t.id } });
    await db.person.deleteMany({
      where: { email: { in: [actor.email, "ada@techholding.co", "bea@techholding.co"] } },
    });
  }
}
run().finally(() => db.$disconnect());
