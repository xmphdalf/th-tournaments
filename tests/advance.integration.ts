// Run against an empty, migrated test database with npm run test:backend.
// Changing a match's time or table is not playing it (31 Dec 2026): Khel Mahakumbh's foosball
// final was moved while it waited, and the second semi-final's winner never reached it.
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { createTournament } from "../src/lib/backend/tournaments";
import { appendMatchEvent, type AdminEventInput, type EventInput } from "../src/lib/match-events";
import { writeMatchEdit } from "../src/components/admin/writes";
import { getHome } from "../src/lib/queries/site";

const DAY = 86_400_000;

async function run() {
  if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  if ((await db.person.count()) || (await db.tournament.count()))
    throw Error("Use an empty test database.");
  const today = new Date();
  const t = await createTournament({
    name: "Advance test",
    startsOn: today.toISOString().slice(0, 10),
    endsOn: "2099-12-31",
    events: ["TT_SINGLES"],
  });
  const game = t.games.find((g) => g.sport === "TABLE_TENNIS")!;
  const boss = await db.person.create({
    data: { name: "Boss Test", email: "boss@example.test", isAdmin: true },
  });
  const players = await Promise.all(
    Array.from({ length: 8 }, (_, i) =>
      db.person.create({ data: { name: `P${i} Test`, email: `p${i}@example.test` } }),
    ),
  );

  type Row = { id: string };
  const send = (m: Row, e: EventInput | AdminEventInput) =>
    db.$transaction((tx) => appendMatchEvent(tx, m.id, boss.id, e));
  /** One round to 11, won by `side`, then published: what a scorer's phone sends. */
  const play = async (m: Row, side: "A" | "B") => {
    await send(m, { type: "START", mode: "SIMPLE" });
    for (let i = 0; i < 11; i++) await send(m, { type: "POINT", side });
    await send(m, { type: "PUBLISH" });
  };
  const get = (m: Row) => db.match.findUniqueOrThrow({ where: { id: m.id } });
  /** Edit match › a new time and table, exactly as the admin's sheet saves it. */
  const move = async (m: Row) => {
    const at = new Date(Date.now() + 3 * DAY);
    const day = at.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      timeZone: "Asia/Kolkata",
    });
    await db.$transaction((tx) =>
      writeMatchEdit(tx, boss.id, {
        matchId: m.id,
        when: `${day}, 7:50 pm`,
        venue: "Table 2",
        scorerId: "",
        games: null,
        withdrew: null,
      }),
    );
    const moved = await get(m);
    assert.equal(moved.venue, "Table 2");
    return moved.scheduledAt!.getTime();
  };
  const edit = (m: Row, games: { a: number; b: number }[]) =>
    db.$transaction((tx) =>
      writeMatchEdit(tx, boss.id, {
        matchId: m.id,
        when: "",
        venue: "",
        scorerId: "",
        games,
        withdrew: null,
      }),
    );

  /** Quarterfinals 1 to 4, two semis and the final, with eight fresh entries. */
  const bracket = async () => {
    await db.match.deleteMany({ where: { gameId: game.id } });
    await db.entry.deleteMany({ where: { gameId: game.id } });
    const e: string[] = [];
    for (const p of players)
      e.push(
        (
          await db.entry.create({
            data: { gameId: game.id, members: { create: { personId: p.id } } },
          })
        ).id,
      );
    const make = (label: string, round: number, slot: number, data: object) =>
      db.match.create({
        data: { gameId: game.id, stage: "KNOCKOUT", round, slot, label, bestOf: 1, ...data },
      });
    const final = await make("Final", 3, 1, {});
    const sf = [
      await make("SF 1", 2, 1, { nextMatchId: final.id, nextSide: "A" }),
      await make("SF 2", 2, 2, { nextMatchId: final.id, nextSide: "B" }),
    ] as const;
    const qf = [];
    for (let i = 0; i < 4; i++)
      qf.push(
        await make(`QF ${i + 1}`, 1, i + 1, {
          entryAId: e[i * 2],
          entryBId: e[i * 2 + 1],
          status: "UPCOMING",
          nextMatchId: sf[i < 2 ? 0 : 1].id,
          nextSide: i % 2 ? "B" : "A",
        }),
      );
    return { e, qf, sf, final };
  };

  const cases: Record<string, () => Promise<void>> = {
    "a final moved between the semis still gets both winners": async () => {
      const { e, qf, sf, final } = await bracket();
      for (const q of qf) await play(q, "A");
      await play(sf[0], "A");
      const at = await move(final);
      await play(sf[1], "B");
      const f = await get(final);
      assert.deepEqual([f.entryAId, f.entryBId, f.status], [e[0], e[6], "UPCOMING"]);
      // It keeps the time and table it was moved to, and can be played.
      assert.deepEqual([f.scheduledAt?.getTime(), f.venue], [at, "Table 2"]);
      // Home's Winners row (31 Dec): nobody until the final is published, then its winner.
      const winners = async () =>
        (await getHome({ isAdmin: false, personId: null })).winners.map((w) => [w.game, w.name]);
      assert.deepEqual(await winners(), []);
      await play(final, "B");
      assert.equal((await get(final)).winnerEntryId, e[6]);
      assert.deepEqual(await winners(), [["Table Tennis singles", "P6"]]);
    },
    "a match moved before anyone is known, more than once, fills from both sides": async () => {
      const { e, qf, sf } = await bracket();
      await move(sf[0]);
      await db.match.update({ where: { id: sf[0].id }, data: { venue: "Table 1" } });
      await move(sf[0]);
      await play(qf[0]!, "B");
      assert.deepEqual([(await get(sf[0])).entryAId, (await get(sf[0])).status], [e[1], "WAITING"]);
      await play(qf[1]!, "A");
      const s = await get(sf[0]);
      assert.deepEqual([s.entryAId, s.entryBId, s.status], [e[1], e[2], "UPCOMING"]);
    },
    "a walkover's winner reaches a moved match": async () => {
      const { e, qf, sf } = await bracket();
      await move(sf[0]);
      await send(qf[0]!, { type: "WALKOVER", withdrew: "A" });
      assert.equal((await get(sf[0])).entryAId, e[1]);
    },
    "a moved match still gets its bye when both players of a feeder are out": async () => {
      const { e, qf, sf, final } = await bracket();
      await move(sf[0]);
      await send(qf[0]!, { type: "WALKOVER", withdrew: "BOTH" });
      await play(qf[1]!, "A");
      const s = await get(sf[0]);
      assert.deepEqual([s.status, s.winnerEntryId], ["WALKOVER", e[2]]);
      assert.equal((await get(final)).entryAId, e[2]);
    },
    "undoing a result takes its winner out of a moved match": async () => {
      const { e, qf, sf } = await bracket();
      await play(qf[0]!, "A");
      await move(sf[0]);
      assert.equal((await get(sf[0])).entryAId, e[0]);
      await send(qf[0]!, { type: "RESET" });
      const s = await get(sf[0]);
      assert.deepEqual([s.entryAId, s.status], [null, "WAITING"]);
    },
    "an edited result swaps the winner in a moved match and keeps its time": async () => {
      const { e, qf, sf } = await bracket();
      await play(qf[0]!, "A");
      await play(qf[1]!, "A");
      const at = await move(sf[0]);
      await edit(qf[0]!, [{ a: 3, b: 11 }]);
      const s = await get(sf[0]);
      assert.deepEqual([s.entryAId, s.entryBId, s.status], [e[1], e[2], "UPCOMING"]);
      assert.equal(s.scheduledAt?.getTime(), at);
      // Nothing was played there, so nothing in it needed clearing.
      assert.equal(await db.matchEvent.count({ where: { matchId: s.id, type: "RESET" } }), 0);
    },
    "group places fill a moved knockout match": async () => {
      await bracket();
      await db.match.deleteMany({ where: { gameId: game.id } });
      const entries = await db.entry.findMany({ where: { gameId: game.id }, take: 4 });
      for (const [i, x] of entries.entries())
        await db.entry.update({ where: { id: x.id }, data: { group: i < 2 ? "A" : "B" } });
      await db.entry.deleteMany({
        where: { gameId: game.id, id: { notIn: entries.map((x) => x.id) } },
      });
      const groupMatch = (slot: number, a: string, b: string) =>
        db.match.create({
          data: {
            gameId: game.id,
            stage: "GROUP",
            round: 1,
            slot,
            label: `Group ${slot === 1 ? "A" : "B"}`,
            bestOf: 1,
            entryAId: a,
            entryBId: b,
            status: "UPCOMING",
          },
        });
      const ga = await groupMatch(1, entries[0]!.id, entries[1]!.id);
      const gb = await groupMatch(2, entries[2]!.id, entries[3]!.id);
      const final = await db.match.create({
        data: {
          gameId: game.id,
          stage: "KNOCKOUT",
          round: 1,
          slot: 1,
          label: "Final",
          bestOf: 1,
          seedA: "A1",
          seedB: "B1",
        },
      });
      await move(final);
      await play(ga, "A");
      await play(gb, "B");
      const f = await get(final);
      assert.deepEqual(
        [f.entryAId, f.entryBId, f.status],
        [entries[0]!.id, entries[3]!.id, "UPCOMING"],
      );
    },
    "two feeders published at the same moment both send their winner on": async () => {
      for (let round = 0; round < 8; round++) {
        const { e, qf, sf } = await bracket();
        for (const q of qf.slice(0, 2)) {
          await send(q, { type: "START", mode: "SIMPLE" });
          for (let i = 0; i < 11; i++) await send(q, { type: "POINT", side: "A" });
        }
        await Promise.all(qf.slice(0, 2).map((q) => send(q, { type: "PUBLISH" })));
        const s = await get(sf[0]);
        assert.deepEqual([s.entryAId, s.entryBId, s.status], [e[0], e[2], "UPCOMING"]);
      }
    },
    "a double walkover and a win at the same moment still give the bye": async () => {
      for (let round = 0; round < 8; round++) {
        const { e, qf, sf } = await bracket();
        await send(qf[1]!, { type: "START", mode: "SIMPLE" });
        for (let i = 0; i < 11; i++) await send(qf[1]!, { type: "POINT", side: "A" });
        await Promise.all([
          send(qf[0]!, { type: "WALKOVER", withdrew: "BOTH" }),
          send(qf[1]!, { type: "PUBLISH" }),
        ]);
        const s = await get(sf[0]);
        assert.deepEqual([s.status, s.winnerEntryId], ["WALKOVER", e[2]]);
      }
    },
    "a match that has started is still never touched": async () => {
      const { e, qf, sf } = await bracket();
      await play(qf[0]!, "A");
      await play(qf[1]!, "A");
      await move(sf[0]);
      await send(sf[0], { type: "START", mode: "SIMPLE" });
      await send(sf[0], { type: "POINT", side: "A" });
      await send(qf[0]!, { type: "RESET" });
      const s = await get(sf[0]);
      assert.deepEqual([s.entryAId, s.entryBId, s.status], [e[0], e[2], "LIVE"]);
    },
  };

  let failed = 0;
  try {
    for (const [name, check] of Object.entries(cases)) {
      try {
        await check();
      } catch (error) {
        failed++;
        console.error(`FAIL ${name}\n  ${error instanceof Error ? error.message : error}`);
      }
    }
  } finally {
    await db.tournament.delete({ where: { id: t.id } });
    await db.person.deleteMany();
    await db.$disconnect();
  }
  if (failed) throw Error(`${failed} of ${Object.keys(cases).length} failed`);
  console.log("advance integration: ok");
}
void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
