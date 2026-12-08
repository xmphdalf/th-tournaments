// Run against an empty, migrated test database with npm run test:backend.
// Exercises the API layer end to end on the one shared engine: CSV import, fixtures,
// live scoring with retries and undo, group → final seeding, result edits with resets,
// no-show report → reschedule → replace, and a group withdrawal.
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { createTournament, importRegistrations } from "../src/lib/backend/tournaments";
import { decide, withdraw } from "../src/lib/backend/decisions";
import { appendEvent } from "../src/lib/backend/events";
import { generateFixtures } from "../src/lib/backend/fixtures";
import { computeStandings } from "../src/lib/standings";
import { updatePerson } from "../src/lib/people";
import { GET as listTournaments } from "../src/app/api/tournaments/route";

async function standingsOf(gameId: string) {
  const game = await db.game.findUniqueOrThrow({
    where: { id: gameId },
    include: { entries: true, matches: { where: { stage: "GROUP" } } },
  });
  return computeStandings(game.entries, game.matches);
}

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
    data: { name: "Test organiser", isAdmin: true, email: t.id + "@example.test" },
  });
  const admin = { personId: actor.id, isAdmin: true };
  try {
    // One tournament at a time: a later, non-overlapping one is refused until this one ends.
    await assert.rejects(
      createTournament({
        name: "Second",
        startsOn: "2100-01-04",
        endsOn: "2100-01-08",
        events: ["TT_SINGLES"],
      }),
      { status: 409 },
    );
    const anonymous = new Request("http://localhost/api/tournaments");
    assert.equal((await listTournaments(anonymous)).status, 401);

    // ── CSV import: preview saves nothing, saving twice is idempotent, no entries yet.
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
    assert.equal(preview.badRows.length, 1);
    assert.equal(await db.registration.count({ where: { tournamentId: t.id } }), 0);
    for (let i = 0; i < 2; i++)
      await importRegistrations(t.id, actor.id, { ...input, preview: false });
    assert.equal(await db.registration.count({ where: { tournamentId: t.id } }), 2);
    assert.equal(await db.entry.count({ where: { game: { tournamentId: t.id } } }), 0);

    // An admin fixes Ada's email in People; re-uploading the same form still finds her.
    const ada = await db.person.findUniqueOrThrow({ where: { email: "ada@techholding.co" } });
    await db.$transaction((tx) =>
      updatePerson(tx, {
        id: ada.id,
        name: "Ada",
        email: "ada.lovelace@techholding.co",
        phone: null,
        scorer: false,
      }),
    );
    const peopleBefore = await db.person.count();
    await importRegistrations(t.id, actor.id, { ...input, preview: false });
    assert.equal(await db.person.count(), peopleBefore);
    assert.equal(await db.registration.count({ where: { tournamentId: t.id } }), 2);
    assert.equal(
      (await db.person.findUniqueOrThrow({ where: { id: ada.id } })).email,
      "ada.lovelace@techholding.co",
    );

    // ── Fixtures: league + final for the two singles players.
    const game = t.games.find((g) => g.sport === "TABLE_TENNIS" && g.entryType === "SINGLES")!;
    const players = await db.person.findMany({
      where: { email: { in: ["ada.lovelace@techholding.co", "bea@techholding.co"] } },
      orderBy: { email: "asc" },
    });
    for (const p of players)
      await db.entry.create({ data: { gameId: game.id, members: { create: { personId: p.id } } } });
    const setup = {
      format: "ROUND_ROBIN_THEN_FINAL",
      startsAt: today + "T00:00:00Z",
      endsAt: today + "T10:00:00Z",
      venueCount: 1,
      slotMinutes: 30,
    };
    assert.equal((await generateFixtures(game.id, { ...setup, preview: true })).count, 2);
    assert.equal(await db.match.count({ where: { gameId: game.id } }), 0);
    const results = await Promise.allSettled([
      generateFixtures(game.id, setup),
      generateFixtures(game.id, setup),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const league = await db.match.findFirstOrThrow({ where: { gameId: game.id, stage: "GROUP" } });
    const final = await db.match.findFirstOrThrow({
      where: { gameId: game.id, stage: "KNOCKOUT" },
    });
    assert.equal(final.status, "WAITING");
    assert.equal(league.bestOf, 1);

    // ── Live scoring: retries are saved once, undo, publish.
    let seq = 0;
    const play = async (event: object) => {
      const result = await appendEvent(league.id, admin, {
        expectedSeq: seq,
        requestId: "r" + seq,
        event,
      });
      seq = result.seq;
      return result;
    };
    await play({ type: "START", mode: "DETAILED", first: "A" });
    const same = { requestId: "rally", expectedSeq: seq, event: { type: "POINT", side: "A" } };
    const retries = await Promise.allSettled([
      appendEvent(league.id, admin, same),
      appendEvent(league.id, admin, same),
    ]);
    // With the match locked, the second copy waits and is answered as a retry.
    assert.ok(retries.every((r) => r.status === "fulfilled"));
    assert.equal(await db.matchEvent.count({ where: { matchId: league.id, type: "POINT" } }), 1);
    seq = 2;
    await assert.rejects(
      appendEvent(league.id, admin, { ...same, requestId: "stale", expectedSeq: 0 }),
      {
        status: 409,
      },
    );
    for (let i = 0; i < 9; i++) await play({ type: "POINT", side: "A" });
    const undone = await play({ type: "UNDO" });
    assert.deepEqual((undone.score as { current: object }).current, { a: 9, b: 0 });
    for (let i = 0; i < 2; i++) await play({ type: "POINT", side: "A" });
    assert.equal((await play({ type: "PUBLISH" })).status, "DONE");

    // ── The league is over, so the final is seeded 1st vs 2nd.
    const table = await standingsOf(game.id);
    assert.equal(table[0]?.entryId, league.entryAId);
    assert.equal(table[0]?.points, 2);
    let seeded = await db.match.findUniqueOrThrow({ where: { id: final.id } });
    assert.equal(seeded.status, "UPCOMING");
    assert.equal(seeded.entryAId, league.entryAId);

    // ── A corrected result flips the final; the preview shows it and saves nothing.
    const edit = { type: "EDIT", games: [{ a: 7, b: 11 }] };
    const previewEdit = await decide(league.id, actor.id, { expectedSeq: seq, decision: edit });
    assert.ok(previewEdit.resets.some((r) => r.id === final.id));
    assert.equal(
      (await db.match.findUniqueOrThrow({ where: { id: league.id } })).winnerEntryId,
      league.entryAId,
    );
    await assert.rejects(
      decide(league.id, actor.id, {
        expectedSeq: seq,
        decision: { type: "EDIT", games: [{ a: 7, b: 10 }] },
      }),
      { status: 400 },
    );
    await decide(league.id, actor.id, { expectedSeq: seq, decision: edit, preview: false });
    seeded = await db.match.findUniqueOrThrow({ where: { id: final.id } });
    assert.equal(seeded.entryAId, league.entryBId);
    assert.equal(seeded.entryBId, league.entryAId);
    const flipped = await standingsOf(game.id);
    assert.equal(flipped[0]?.entryId, league.entryBId);

    // ── No-show on the final: report both, walkover refused, reschedule, report one, replace.
    const finalSeq = async () =>
      (await db.matchEvent.aggregate({ where: { matchId: final.id }, _max: { seq: true } }))._max
        .seq ?? 0;
    await db.match.update({
      where: { id: final.id },
      data: { scheduledAt: new Date(Date.now() + 60 * 60000) },
    });
    await assert.rejects(appendEvent(final.id, admin, { type: "NO_SHOW", missing: ["A"] }), {
      status: 409,
    });
    await db.match.update({
      where: { id: final.id },
      data: { scheduledAt: new Date(Date.now() - 11 * 60000) },
    });
    await appendEvent(final.id, admin, { type: "NO_SHOW", missing: ["A", "B"] });
    await assert.rejects(
      decide(final.id, actor.id, {
        expectedSeq: await finalSeq(),
        preview: false,
        decision: { type: "WALKOVER", missing: "A" },
      }),
    );
    await decide(final.id, actor.id, {
      expectedSeq: await finalSeq(),
      preview: false,
      decision: {
        type: "RESCHEDULE",
        scheduledAt: new Date(Date.now() - 15 * 60000).toISOString(),
      },
    });
    assert.equal((await db.match.findUniqueOrThrow({ where: { id: final.id } })).noShowAt, null);
    await appendEvent(final.id, admin, { type: "NO_SHOW", missing: ["A"] });
    const out = (await db.entryMember.findFirstOrThrow({ where: { entryId: seeded.entryAId! } }))
      .personId;
    await decide(final.id, actor.id, {
      expectedSeq: await finalSeq(),
      preview: false,
      decision: { type: "REPLACE", side: "A", outPersonId: out, inPersonId: actor.id },
    });
    const replaced = await db.match.findUniqueOrThrow({ where: { id: final.id } });
    assert.notEqual(replaced.entryAId, seeded.entryAId);
    assert.equal(replaced.noShowAt, null);
    assert.equal(
      (await db.match.findUniqueOrThrow({ where: { id: league.id } })).entryBId,
      league.entryBId,
    );

    // ── Withdrawal from a league after one of two matches: played results stay.
    const foos = await db.game.create({
      data: {
        tournamentId: t.id,
        sport: "FOOSBALL",
        entryType: "SINGLES",
        format: "ROUND_ROBIN",
        status: "RUNNING",
      },
    });
    const [leader, second, third] = await Promise.all(
      [0, 1, 2].map(() => db.entry.create({ data: { gameId: foos.id } })),
    );
    const fields = {
      gameId: foos.id,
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
    assert.equal((await withdraw(foos.id, actor.id, { entryId: leader!.id })).keepPlayed, true);
    assert.equal(
      (await db.entry.findUniqueOrThrow({ where: { id: leader!.id } })).withdrawnAt,
      null,
    );
    await withdraw(foos.id, actor.id, { entryId: leader!.id, preview: false });
    const walked = await db.match.findUniqueOrThrow({ where: { id: pending.id } });
    assert.equal(walked.status, "WALKOVER");
    assert.equal(walked.winnerEntryId, third!.id);
    console.log("API integration checks passed.");
  } finally {
    await db.tournament.delete({ where: { id: t.id } });
    await db.person.deleteMany({
      where: {
        email: { in: [actor.email, "ada.lovelace@techholding.co", "bea@techholding.co"] },
      },
    });
  }
}
run().finally(() => db.$disconnect());
