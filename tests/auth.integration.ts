import "./setup-env";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { auth } from "../src/lib/auth";
import { db } from "../src/lib/db";
import { GET as me } from "../src/app/api/me/route";
import { GET as people, POST as addScorer } from "../src/app/api/people/route";
import { POST as importCsv } from "../src/app/api/tournaments/[id]/registrations/route";
import { GET as tournaments } from "../src/app/api/tournaments/route";
import { GET as assigned } from "../src/app/api/scorer/matches/route";
import { appendEvent } from "../src/lib/backend/events";

async function run() {
  if (
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.endsWith("_test") ||
    (await db.user.count()) ||
    (await db.person.count())
  )
    throw Error("Use an empty migrated *_test database.");
  const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  const password = randomBytes(24).toString("hex");
  const request = (path: string, method = "GET", cookie = "", body?: object) =>
    new Request(base + path, {
      method,
      headers: { cookie, origin: base, "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const signIn = async (email: string, pw = password) =>
    auth.handler(request("/api/auth/sign-in/email", "POST", "", { email, password: pw }));
  const signup = await auth.handler(
    request("/api/auth/sign-up/email", "POST", "", {
      email: "unknown@pilot.test",
      name: "Unknown",
      password,
    }),
  );
  assert.ok(signup.status >= 400);
  assert.equal(await db.user.count(), 0);
  // Any allowed email can sign up (a Viewer until registered); an admin's email can't.
  const member = await auth.handler(
    request("/api/auth/sign-up/email", "POST", "", {
      email: "new.member@example.com",
      name: "New Member",
      password,
    }),
  );
  assert.equal(member.status, 200);
  await db.person.create({
    data: { email: "boss@example.com", name: "Boss", isAdmin: true },
  });
  const boss = await auth.handler(
    request("/api/auth/sign-up/email", "POST", "", {
      email: "boss@example.com",
      name: "Not the boss",
      password,
    }),
  );
  assert.equal(boss.status, 403);
  await db.user.deleteMany({ where: { email: "new.member@example.com" } });
  await db.person.deleteMany({ where: { email: "boss@example.com" } });
  const identities: Record<string, { cookie: string; id: string }> = {};
  for (const role of ["admin", "scorer", "viewer"]) {
    const email = role + "@pilot.test";
    execFileSync(process.execPath, ["--import", "tsx", "scripts/provision-account.ts"], {
      env: { ...process.env, ACCOUNT_EMAIL: email, ACCOUNT_PASSWORD: password, ACCOUNT_ROLE: role },
    });
    const response = await signIn(email);
    assert.equal(response.status, 200);
    const cookie = response.headers
      .getSetCookie()
      .map((s) => s.split(";")[0])
      .join("; ");
    const current = await me(request("/api/me", "GET", cookie));
    assert.equal(current.status, 200);
    const viewer = await current.json();
    assert.equal(viewer.email, email);
    assert.equal(viewer.isAdmin, role === "admin");
    identities[role] = { cookie, id: viewer.personId };
  }
  const admin = identities.admin!,
    viewer = identities.viewer!,
    scorer = identities.scorer!;
  assert.equal((await signIn("viewer@pilot.test", password + "x")).status, 401);
  assert.equal((await me(request("/api/me"))).status, 401);
  assert.equal((await tournaments(request("/api/tournaments", "GET", viewer.cookie))).status, 200);
  assert.equal((await people(request("/api/people", "GET", viewer.cookie))).status, 403);
  assert.equal((await people(request("/api/people", "GET", admin.cookie))).status, 200);
  assert.equal((await assigned(request("/api/scorer/matches", "GET", viewer.cookie))).status, 403);
  assert.equal((await assigned(request("/api/scorer/matches", "GET", scorer.cookie))).status, 200);
  assert.equal(
    (
      await importCsv(request("/api/test", "POST", viewer.cookie, { preview: true }), {
        params: Promise.resolve({ id: "missing" }),
      })
    ).status,
    403,
  );
  const foreign = request("/api/people", "POST", admin.cookie, {
    name: "Unexpected",
    email: "extra@example.com",
  });
  foreign.headers.set("origin", "https://elsewhere.example");
  assert.equal((await addScorer(foreign)).status, 403);
  const t = await db.tournament.create({
    data: { name: "RBAC test", startsOn: new Date(), endsOn: new Date("2099-12-31") },
  });
  const game = await db.game.create({
    data: { tournamentId: t.id, sport: "TABLE_TENNIS", entryType: "SINGLES" },
  });
  const sides = await Promise.all(
    [admin, viewer].map((p) =>
      db.entry.create({ data: { gameId: game.id, members: { create: { personId: p.id } } } }),
    ),
  );
  const m = await db.match.create({
    data: {
      gameId: game.id,
      stage: "KNOCKOUT",
      round: 1,
      slot: 1,
      bestOf: 1,
      entryAId: sides[0]!.id,
      entryBId: sides[1]!.id,
      status: "UPCOMING",
      scorerId: scorer.id,
    },
  });
  const start = { requestId: "start", expectedSeq: 0, event: { type: "START", mode: "SIMPLE" } };
  await assert.rejects(appendEvent(m.id, { personId: admin.id, isAdmin: true }, start), {
    status: 403,
  });
  await assert.rejects(appendEvent(m.id, { personId: viewer.id, isAdmin: false }, start), {
    status: 403,
  });
  const asScorer = { personId: scorer.id, isAdmin: false };
  assert.equal((await appendEvent(m.id, asScorer, start)).status, "LIVE");
  await db.match.update({ where: { id: m.id }, data: { scorerId: null } });
  await assert.rejects(appendEvent(m.id, asScorer, start), { status: 403 });
  assert.equal(await db.matchEvent.count({ where: { matchId: m.id } }), 1);
  assert.equal(
    (await auth.handler(request("/api/auth/sign-out", "POST", viewer.cookie, {}))).status,
    200,
  );
  assert.equal((await me(request("/api/me", "GET", viewer.cookie))).status, 401);
  await db.tournament.delete({ where: { id: t.id } });
  await db.user.deleteMany({
    where: { email: { in: Object.keys(identities).map((r) => r + "@pilot.test") } },
  });
  await db.person.deleteMany({ where: { id: { in: Object.values(identities).map((p) => p.id) } } });
  console.log("Manual sign-in, session revocation and role/assignment checks passed.");
}
run().finally(() => db.$disconnect());
