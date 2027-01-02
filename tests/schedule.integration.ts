// Run against an empty, migrated test database with npm run test:backend.
// Schedule choice in game set-up (2 Jan): Spread over the dates (default) or Fill each evening,
// and Play the final on the last day. Saved on the game, kept by Redo the draw, and a second
// game of the same sport fits around the first without double-booking a person or a table.
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { createTournament, importRegistrations } from "../src/lib/backend/tournaments";
import { writeFixtures, type GenerateInput } from "../src/components/admin/writes";
import { writeRedo } from "../src/components/admin/draw-writes";

// 6:00 to 9:00 pm IST with 20-minute matches: 9 slots an evening (6:00 … 8:40).
const EVENING = { dayStart: 18 * 60, dayEnd: 21 * 60 };
const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const istTime = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(11, 16);

async function run() {
  if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  if ((await db.person.count()) || (await db.tournament.count()))
    throw Error("Use an empty test database.");
  const t = await createTournament({
    name: "Schedule test · Jan 2027",
    startsOn: new Date().toISOString().slice(0, 10),
    endsOn: "2099-12-31",
    events: ["TT_SINGLES", "TT_DOUBLES"],
  });
  await db.tournament.update({ where: { id: t.id }, data: EVENING });
  const names = ["Ada", "Bea", "Cid", "Dee", "Eve", "Fay"];
  const emails = names.map((n) => `${n.toLowerCase()}@techholding.co`);
  try {
    const partner = ["Bea", "Ada", "Dee", "Cid", "Fay", "Eve"];
    const csv = [
      "Timestamp,Full Name,Work email,Games,Table Tennis doubles partner",
      ...names.map(
        (n, i) => `2027-01-01T10:00:00Z,${n},${emails[i]},"TT singles,TT doubles",${partner[i]}`,
      ),
    ].join("\n");
    const actor = await db.person.create({
      data: { name: "Test organiser", isAdmin: true, email: t.id + "@example.test" },
    });
    emails.push(actor.email!);
    await importRegistrations(t.id, actor.id, { fileName: "form.csv", csv, preview: false });
    const people = await db.person.findMany({
      where: { email: { endsWith: "@techholding.co" } },
      orderBy: { email: "asc" },
    });
    const ids = people.map((p) => p.id);
    assert.equal(ids.length, 6);
    const singles = t.games.find((g) => g.entryType === "SINGLES")!;
    const doubles = t.games.find((g) => g.entryType === "DOUBLES")!;

    // Mon 11 to Wed 13 Jan 2027, 1 table, weekdays only.
    const setup = (gameId: string, entries: string[][], over: Partial<GenerateInput> = {}) =>
      db.$transaction((tx) =>
        writeFixtures(tx, {
          gameId,
          format: "ROUND_ROBIN",
          entries,
          startsOn: new Date("2027-01-11"),
          endsOn: new Date("2027-01-13"),
          venueCount: 1,
          firstMatch: 18 * 60,
          matchMinutes: 20,
          scorerIds: [],
          weekends: false,
          mode: "SIMPLE",
          ...over,
        }),
      );
    const matchesOf = (gameId: string) =>
      db.match.findMany({
        where: { gameId },
        orderBy: { scheduledAt: "asc" },
        include: {
          entryA: { include: { members: true } },
          entryB: { include: { members: true } },
        },
      });
    const perDay = (ms: { scheduledAt: Date | null }[]) => {
      const out: Record<string, number> = {};
      for (const m of ms) out[istDay(m.scheduledAt!)] = (out[istDay(m.scheduledAt!)] ?? 0) + 1;
      return out;
    };

    // 1. No choice sent (an older client, the API's callers): spread, as before, saved as such.
    await setup(
      singles.id,
      ids.map((id) => [id]),
    );
    let game = await db.game.findUniqueOrThrow({ where: { id: singles.id } });
    assert.equal(game.scheduleStyle, "SPREAD");
    assert.equal(game.finalOnLastDay, false);
    assert.deepEqual(perDay(await matchesOf(singles.id)), {
      "2027-01-11": 5,
      "2027-01-12": 5,
      "2027-01-13": 5,
    });

    // 2. Redo, then Fill each evening: 9 matches up to 8:40 pm, then the next day.
    await db.$transaction((tx) => writeRedo(tx, singles.id));
    game = await db.game.findUniqueOrThrow({ where: { id: singles.id } });
    assert.equal(game.status, "NOT_SET_UP");
    await setup(
      singles.id,
      ids.map((id) => [id]),
      { scheduleStyle: "FILL" },
    );
    let ms = await matchesOf(singles.id);
    assert.deepEqual(perDay(ms), { "2027-01-11": 9, "2027-01-12": 6 });
    assert.equal(istTime(ms[0]!.scheduledAt!), "18:00");
    assert.equal(istTime(ms[8]!.scheduledAt!), "20:40");
    game = await db.game.findUniqueOrThrow({ where: { id: singles.id } });
    assert.equal(game.scheduleStyle, "FILL");

    // 3. Redo keeps the choice for set-up; a knockout with the final on the last day.
    await db.$transaction((tx) => writeRedo(tx, singles.id));
    game = await db.game.findUniqueOrThrow({ where: { id: singles.id } });
    assert.equal(game.scheduleStyle, "FILL");
    await setup(
      singles.id,
      ids.map((id) => [id]),
      { format: "KNOCKOUT", scheduleStyle: "FILL", finalOnLastDay: true },
    );
    game = await db.game.findUniqueOrThrow({ where: { id: singles.id } });
    assert.equal(game.finalOnLastDay, true);
    ms = await matchesOf(singles.id);
    const final = ms.find((m) => m.label === "Final")!;
    assert.equal(istDay(final.scheduledAt!), "2027-01-13");
    assert.equal(istTime(final.scheduledAt!), "18:00");
    for (const m of ms.filter((x) => x.id !== final.id))
      assert.equal(istDay(m.scheduledAt!), "2027-01-11");

    // 4. A second game of the same sport, with the same people, fills around the first:
    // nobody plays twice at once and Table 1 never holds two matches.
    await setup(
      doubles.id,
      [
        [ids[0]!, ids[1]!],
        [ids[2]!, ids[3]!],
        [ids[4]!, ids[5]!],
      ],
      { scheduleStyle: "FILL" },
    );
    const all = [...(await matchesOf(singles.id)), ...(await matchesOf(doubles.id))];
    const slot = (m: (typeof all)[number]) => m.scheduledAt!.getTime();
    for (const a of all)
      for (const b of all) {
        if (a.id >= b.id || slot(a) !== slot(b)) continue;
        assert.notEqual(a.venue, b.venue, `${a.label} and ${b.label} share a table`);
        const who = (m: typeof a) =>
          [...(m.entryA?.members ?? []), ...(m.entryB?.members ?? [])].map((x) => x.personId);
        const shared = who(a).filter((p) => who(b).includes(p));
        assert.deepEqual(shared, [], `${a.label} and ${b.label} share a player`);
      }
    const doublesDays = Object.keys(perDay(await matchesOf(doubles.id)));
    assert.deepEqual(doublesDays, ["2027-01-11"]);
    console.log("schedule integration: ok");
  } finally {
    await db.tournament.delete({ where: { id: t.id } });
    await db.person.deleteMany({ where: { email: { in: emails } } });
  }
}
run().finally(() => db.$disconnect());
