import "./setup-env";
// Run against an empty, migrated test database with npm run test:backend.
// Private or Public before the first day (23 Dec): who sees the tournament on the site, over the
// API and in a synced calendar, for an admin, a player in it, its scorer and anyone else.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { GET as gameApi } from "../src/app/api/games/[id]/route";
import { GET as standingsApi } from "../src/app/api/games/[id]/standings/route";
import { GET as icsApi } from "../src/app/api/matches/[matchId]/calendar/route";
import { GET as eventsApi } from "../src/app/api/matches/[matchId]/events/route";
import { GET as matchApi } from "../src/app/api/matches/[matchId]/route";
import { GET as tournamentApi } from "../src/app/api/tournaments/[id]/route";
import { GET as tournamentsApi } from "../src/app/api/tournaments/route";
import { auth } from "../src/lib/auth";
import { appendEvent, takeOverMatch } from "../src/lib/backend/events";
import { createTournament } from "../src/lib/backend/tournaments";
import { feedFor, feedKey } from "../src/lib/calendar-feed";
import { db } from "../src/lib/db";
import { formatCalendarDate, formatDate } from "../src/lib/format";
import { getScorerHome, getScorerMatch } from "../src/lib/queries/scorer";
import { getGamePage, getHome, getMatchPage, getTournamentFixtures } from "../src/lib/queries/site";
import { changeShareLink } from "../src/lib/share-link";
import { getSignupForm, getSignupTournament } from "../src/lib/signup/queries";
import { resetTournament } from "../src/lib/tournament-lifecycle";

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function run() {
  if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  if ((await db.person.count()) || (await db.tournament.count()) || (await db.user.count()))
    throw Error("Use an empty test database.");
  const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  const password = randomBytes(24).toString("hex");
  const join = async (name: string, over: object = {}) => {
    const email = `${name.toLowerCase()}@example.com`;
    const res = await auth.handler(
      new Request(`${base}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { origin: base, "content-type": "application/json" },
        body: JSON.stringify({ email, name: `${name} Test`, password }),
      }),
    );
    assert.equal(res.status, 200);
    const cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const person = await db.person.upsert({
      where: { email },
      update: over,
      create: { email, name: `${name} Test`, ...over },
    });
    return { cookie, id: person.id, personId: person.id, isAdmin: person.isAdmin };
  };

  const boss = await join("Boss", { isAdmin: true });
  const ada = await join("Ada"); // plays
  const ritu = await join("Ritu", { isScorer: true }); // scores
  const sam = await join("Sam", { isScorer: true }); // another scorer, not assigned
  const dev = await join("Dev"); // neither
  const bea = await db.person.create({ data: { name: "Bea Test", email: "bea@example.com" } });

  const start = new Date(Date.now() + 5 * DAY);
  const t = await createTournament({
    name: "Next cup",
    startsOn: iso(start),
    endsOn: iso(new Date(Date.now() + 8 * DAY)),
    events: ["TT_SINGLES", "TT_DOUBLES", "FOOSBALL_SINGLES"],
  });
  const game = t.games.find((g) => g.sport === "TABLE_TENNIS" && g.entryType === "SINGLES")!;
  try {
    await db.game.update({
      where: { id: game.id },
      data: { status: "RUNNING", format: "KNOCKOUT", startsOn: t.startsOn },
    });
    const entry = (personId: string) =>
      db.entry.create({ data: { gameId: game.id, members: { create: { personId } } } });
    const [a, b] = [await entry(ada.id), await entry(bea.id)];
    const at = new Date(t.startsOn.getTime() + 12.5 * 3_600_000); // 6:00 pm IST on the first day
    const match = await db.match.create({
      data: {
        gameId: game.id,
        stage: "KNOCKOUT",
        round: 1,
        slot: 0,
        label: "Final",
        bestOf: 3,
        entryAId: a.id,
        entryBId: b.id,
        status: "UPCOMING",
        scheduledAt: at,
        venue: "Table 1",
        scorerId: ritu.id,
      },
    });

    type Who = typeof boss;
    const get = (who: Who, path: string) =>
      new Request(`${base}${path}`, { headers: { cookie: who.cookie } });
    const byId = { params: Promise.resolve({ id: game.id }) };
    const byMatch = { params: Promise.resolve({ matchId: match.id }) };
    /** Which of the site's and the API's addresses open for this person. */
    const opens = async (who: Who, now = new Date()) => ({
      home: (await getHome(who, now)).tournament?.id === t.id,
      game: (await getGamePage(game.id, who, now)) !== null,
      match: (await getMatchPage(match.id, who, now)) !== null,
    });
    const api = async (who: Who) => ({
      list: ((await (await tournamentsApi(get(who, "/api/tournaments"))).json()) as unknown[])
        .length,
      tournament: (await tournamentApi(get(who, "/"), { params: Promise.resolve({ id: t.id }) }))
        .status,
      game: (await gameApi(get(who, "/"), byId)).status,
      standings: (await standingsApi(get(who, "/"), byId)).status,
      match: (await matchApi(get(who, "/"), byMatch)).status,
      events: (await eventsApi(get(who, "/"), byMatch)).status,
      ics: (await icsApi(get(who, "/"), byMatch)).status,
    });
    const synced = async (who: Who, now = new Date()) =>
      (await feedFor(await feedKey(who.id), base, now))!.events.length;

    const all = { home: true, game: true, match: true };
    const none = { home: false, game: false, match: false };
    const shut = {
      list: 0,
      tournament: 404,
      game: 404,
      standings: 404,
      match: 404,
      events: 404,
      ics: 404,
    };
    const open = {
      list: 1,
      tournament: 200,
      game: 200,
      standings: 200,
      match: 200,
      events: 200,
      ics: 200,
    };

    // ── Private, as every new tournament starts.
    assert.equal(t.isPublic, false);
    assert.deepEqual(await opens(boss), all, "an admin checks the full view");
    assert.equal((await getHome(boss)).tournament?.onSite, false, "with a Private chip");
    assert.deepEqual(await api(boss), open);
    for (const who of [ada, sam, dev]) {
      assert.deepEqual(await opens(who), none);
      assert.deepEqual(await api(who), shut);
      assert.equal((await getHome(who)).mine.length, 0);
    }
    assert.equal(await synced(ada), 0, "a player's calendar waits too");
    // The scorer has their own match, and nothing else of it.
    assert.deepEqual(await opens(ritu), none);
    assert.deepEqual(await api(ritu), { ...shut, match: 200, events: 200 });
    assert.equal(await synced(ritu), 1);
    const link = async () => (await feedFor(await feedKey(ritu.id), base))!.events[0]!.details;
    assert.match(await link(), new RegExp(`/scorer/matches/${match.id}`), "a page that opens");
    assert.ok(await getScorerMatch(match.id, ritu));
    // Any scorer can score any match, but not one of a tournament they can't see yet, even live.
    const pool = { ...sam, isScorer: true };
    const status = (code: number) => (e: unknown) => (e as { status?: number }).status === code;
    await db.match.update({ where: { id: match.id }, data: { status: "LIVE" } });
    assert.equal((await getScorerHome(sam)).others.length, 0);
    assert.equal((await getScorerHome(boss)).others.length, 1);
    assert.equal(await getScorerMatch(match.id, sam), null);
    await assert.rejects(
      appendEvent(match.id, pool, { type: "START", mode: "SIMPLE" }),
      status(404),
    );
    await assert.rejects(takeOverMatch(match.id, pool), status(404));
    await db.tournament.update({ where: { id: t.id }, data: { isPublic: true } });
    assert.equal((await getScorerHome(sam)).others.length, 1);
    assert.ok(await getScorerMatch(match.id, sam));
    assert.doesNotMatch(await link(), /scorer/);
    await db.tournament.update({ where: { id: t.id }, data: { isPublic: false } });
    await db.match.update({ where: { id: match.id }, data: { status: "UPCOMING" } });
    // The share link has its own switch.
    const code = (await changeShareLink(db, t.id, "on"))!;
    assert.equal((await getTournamentFixtures({ shareCode: code }))?.id, t.id);

    // ── Public.
    await db.tournament.update({ where: { id: t.id }, data: { isPublic: true } });
    for (const who of [boss, ada, ritu, dev]) {
      assert.deepEqual(await opens(who), all);
      assert.deepEqual(await api(who), open);
    }
    assert.equal(await synced(ada), 1);
    const home = await getHome(ada);
    assert.equal(home.tournament?.status, "UPCOMING");
    assert.equal(home.tournament?.onSite, true);
    assert.equal(home.mine[0]?.opponent, "Bea");
    // Only the sport with fixtures, saying when it starts, and the tile for your own cricket card
    // (this tournament has no cricket; no Coming soon since 25 Dec).
    assert.deepEqual(
      home.sports.map((s) => [s.name, s.status]),
      [
        ["Table Tennis", `Starts ${formatDate(at)}`],
        ["Cricket", "Your cricket card"],
      ],
    );
    // Nobody signed up for doubles and it isn't set up: the game page doesn't offer it.
    assert.equal((await getGamePage(game.id, ada))!.events.length, 1);
    // The codes behind the two links are for admins only.
    const read = async (who: Who) =>
      (await (await tournamentsApi(get(who, "/api/tournaments"))).json())[0];
    assert.equal((await read(boss)).shareCode, code);
    for (const key of ["shareCode", "signupCode"]) assert.ok(!(key in (await read(dev))), key);
    const one = await tournamentApi(get(dev, "/"), { params: Promise.resolve({ id: t.id }) });
    assert.ok(!(await one.text()).includes(code));

    // ── Back to Private: gone again.
    await db.tournament.update({ where: { id: t.id }, data: { isPublic: false } });
    assert.deepEqual(await opens(dev), none);

    // ── Its first day in India: public by itself, a minute after midnight.
    const midnight = t.startsOn.getTime() - 5.5 * 3_600_000;
    assert.deepEqual(await opens(dev, new Date(midnight - 60_000)), none);
    assert.deepEqual(await opens(dev, new Date(midnight + 60_000)), all);
    assert.equal(await synced(ada, new Date(midnight + 60_000)), 1);
    assert.equal((await getHome(dev, new Date(midnight + 60_000))).tournament?.status, "RUNNING");

    // ── A rehearsal ended before it began stays out of Past tournaments, except for admins.
    await db.tournament.update({ where: { id: t.id }, data: { endedAt: new Date() } });
    const later = new Date(t.endsOn.getTime() + 30 * DAY);
    assert.equal((await getHome(dev, later)).past.length, 0);
    assert.equal((await getHome(dev, later, t.id)).tournament, null, "nor by its address");
    assert.equal((await getHome(boss, later)).past.length, 1);
    // Nor does the next sign-up form fill itself in from it.
    const event = "TT_SINGLES";
    await db.registration.create({
      data: {
        tournamentId: t.id,
        personId: ada.id,
        submittedAt: new Date(),
        events: [{ event, partnerText: null }],
      },
    });
    const next = await db.tournament.create({
      data: {
        name: "Cup after",
        startsOn: later,
        endsOn: later,
        sports: ["TABLE_TENNIS"],
        signupCode: "abcdefghij",
        signupClosesAt: later,
      },
    });
    const form = async () =>
      getSignupForm((await getSignupTournament("abcdefghij"))!, {
        personId: ada.id,
        name: "Ada Test",
        email: "ada@example.com",
      });
    assert.equal((await form()).lastTournament, null);
    await db.tournament.update({ where: { id: t.id }, data: { isPublic: true } });
    assert.equal((await form()).lastTournament, "Next cup");
    await db.tournament.delete({ where: { id: next.id } });
    await db.tournament.update({ where: { id: t.id }, data: { endedAt: null } });

    // ── Reset takes a public one back to Private, so the next draw isn't shown early.
    await db.tournament.update({ where: { id: t.id }, data: { isPublic: true } });
    await db.$transaction((tx) => resetTournament(tx, t.id, "reset next cup"));
    assert.equal((await db.tournament.findUniqueOrThrow({ where: { id: t.id } })).isPublic, false);

    // ── Moved later after that, a game still keeps its old date: never say that one.
    const moved = new Date(t.startsOn.getTime() + 2 * DAY);
    await db.tournament.update({
      where: { id: t.id },
      data: { isPublic: true, startsOn: moved, endsOn: new Date(moved.getTime() + DAY) },
    });
    await db.game.update({ where: { id: game.id }, data: { startsOn: t.startsOn } });
    const tt = (await getHome(dev)).sports.find((s) => s.name === "Table Tennis");
    if (tt) assert.equal(tt.status, `Starts ${formatCalendarDate(moved)}`);
    else assert.fail("Table Tennis has a sign-up, so it shows");
    console.log("visibility integration: ok");
  } finally {
    await db.tournament.deleteMany();
    await db.person.deleteMany();
    await db.user.deleteMany();
    await db.$disconnect();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
