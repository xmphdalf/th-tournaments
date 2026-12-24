import "./setup-env";
// Run against an empty, migrated test database with npm run test:backend.
// Any scorer can pick up any match (21 Dec): starting it makes it theirs, a live match is held
// by its scorer until another scorer takes it over, and players still never score.
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { createTournament } from "../src/lib/backend/tournaments";
import { appendEvent, takeOverMatch } from "../src/lib/backend/events";
import { getScorerHome } from "../src/lib/queries/scorer";

async function run() {
  if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  if ((await db.person.count()) || (await db.tournament.count()))
    throw Error("Use an empty test database.");
  const today = new Date().toISOString().slice(0, 10);
  const t = await createTournament({
    name: "Any scorer test",
    startsOn: today,
    endsOn: "2099-12-31",
    events: ["TT_SINGLES"],
  });
  const person = (name: string, data: object = {}) =>
    db.person.create({ data: { name, email: `${name.toLowerCase()}@example.test`, ...data } });
  const harsh = await person("Harsh Patel", { isScorer: true });
  const tejas = await person("Tejas Rao", { isScorer: true });
  const ritu = await person("Ritu Kapoor", { isScorer: true });
  const ada = await person("Ada Shah", { isScorer: true }); // a scorer who plays in the match
  const bea = await person("Bea Mehta"); // a player, not a scorer
  const boss = await person("Kaushik Shah", { isAdmin: true });
  const as = (p: { id: string }, isScorer = true) => ({ personId: p.id, isAdmin: false, isScorer });
  try {
    const game = t.games.find((g) => g.sport === "TABLE_TENNIS")!;
    await db.game.update({ where: { id: game.id }, data: { status: "RUNNING" } });
    const entry = (personId: string) =>
      db.entry.create({ data: { gameId: game.id, members: { create: { personId } } } });
    const [ea, eb] = [await entry(ada.id), await entry(bea.id)];
    const soon = new Date();
    const make = (slot: number) =>
      db.match.create({
        data: {
          gameId: game.id,
          stage: "GROUP",
          round: 1,
          slot,
          label: "Group A",
          bestOf: 1,
          entryAId: ea.id,
          entryBId: eb.id,
          status: "UPCOMING",
          scheduledAt: soon,
          scorerId: harsh.id,
        },
      });
    const m = await make(1);

    // Tejas sees Harsh's match today and may start it; it becomes his.
    const home = await getScorerHome({ personId: tejas.id, isAdmin: false });
    assert.equal(home.others.length, 1);
    assert.equal(home.others[0]?.scorer, "Harsh");
    assert.equal(home.others[0]?.startable, true);
    // Players in the match never score it, scorer or not; a player outside the pool can't either.
    await assert.rejects(appendEvent(m.id, as(ada), { type: "START", mode: "SIMPLE" }), {
      status: 403,
    });
    await assert.rejects(appendEvent(m.id, as(bea, false), { type: "START", mode: "SIMPLE" }), {
      status: 403,
    });
    assert.equal((await getScorerHome({ personId: ada.id, isAdmin: false })).others.length, 0);

    // Two scorers press Start together: one wins, the other is told who started it.
    const starts = await Promise.allSettled([
      appendEvent(m.id, as(tejas), { type: "START", mode: "SIMPLE" }),
      appendEvent(m.id, as(ritu), { type: "START", mode: "SIMPLE" }),
    ]);
    assert.equal(starts.filter((r) => r.status === "fulfilled").length, 1);
    const loser = starts.find((r) => r.status === "rejected") as PromiseRejectedResult;
    assert.equal(loser.reason.status, 409);
    const started = await db.match.findUniqueOrThrow({ where: { id: m.id } });
    const winner = starts[0]!.status === "fulfilled" ? tejas : ritu;
    const other = winner === tejas ? ritu : tejas;
    assert.equal(started.scorerId, winner.id);
    assert.equal(started.status, "LIVE");
    assert.match(loser.reason.message, new RegExp(`^${winner.name.split(" ")[0]} already started`));

    // The live match is held: the old assignee and the other scorer can't tap points.
    await appendEvent(m.id, as(winner), { type: "POINT", side: "A" });
    for (const p of [harsh, other])
      await assert.rejects(appendEvent(m.id, as(p), { type: "POINT", side: "A" }), {
        status: 409,
        message: new RegExp(`^${winner.name.split(" ")[0]} is scoring this match now`),
      });
    // Harsh sees it under Other matches as live, no longer in his own list.
    const harshHome = await getScorerHome({ personId: harsh.id, isAdmin: false });
    assert.equal(harshHome.live.length + harshHome.upNext.length, 0);
    assert.equal(harshHome.others[0]?.live, true);
    assert.equal(harshHome.others[0]?.scorer, winner.name.split(" ")[0]);

    // Harsh takes over; the score so far stays and the old scorer's taps are refused.
    await assert.rejects(takeOverMatch(m.id, as(ada)), { status: 403 });
    await assert.rejects(takeOverMatch(m.id, as(bea, false)), { status: 403 });
    await takeOverMatch(m.id, as(harsh));
    await assert.rejects(appendEvent(m.id, as(winner), { type: "POINT", side: "A" }), {
      status: 409,
    });
    await appendEvent(m.id, as(harsh), { type: "POINT", side: "A" });
    const events = await db.matchEvent.findMany({
      where: { matchId: m.id },
      orderBy: { seq: "asc" },
    });
    // Every tap records who made it.
    assert.deepEqual(
      events.map((e) => [e.type, e.byId]),
      [
        ["START", winner.id],
        ["POINT", winner.id],
        ["POINT", harsh.id],
      ],
    );
    // Admins may still score any match without taking it over.
    await appendEvent(m.id, { personId: boss.id, isAdmin: true }, { type: "POINT", side: "B" });
    assert.equal((await db.match.findUniqueOrThrow({ where: { id: m.id } })).scorerId, harsh.id);

    // Only a live match can be taken over; one not started is simply started.
    const m2 = await make(2);
    await assert.rejects(takeOverMatch(m2.id, as(tejas)), { status: 409 });
    console.log("any-scorer integration: ok");
  } finally {
    await db.tournament.delete({ where: { id: t.id } });
    await db.person.deleteMany({
      where: { id: { in: [harsh.id, tejas.id, ritu.id, ada.id, bea.id, boss.id] } },
    });
  }
}
run().finally(() => db.$disconnect());
