// An installation with no ALLOWED_EMAIL_DOMAIN: anyone can make an account and sign up, nothing is
// flagged as outside the domain, and admin addresses are still protected.
// Run against an empty, migrated test database with npm run test:backend.
process.env.ALLOWED_EMAIL_DOMAIN = "";
import "./setup-env";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { auth } from "../src/lib/auth";
import { db } from "../src/lib/db";
import { allowedDomain } from "../src/lib/config";
import { planImport } from "../src/lib/import/plan";
import { AddScorerInput, isAllowedAddress } from "../src/lib/people";
import { ensurePerson } from "../src/lib/signup/writes";

async function run() {
  if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test"))
    throw Error("Use a *_test database.");
  if ((await db.user.count()) || (await db.person.count()))
    throw Error("Use an empty migrated *_test database.");
  assert.equal(allowedDomain(), "");

  const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  const password = randomBytes(24).toString("hex");
  const signUp = (email: string, name: string) =>
    auth.handler(
      new Request(base + "/api/auth/sign-up/email", {
        method: "POST",
        headers: { origin: base, "content-type": "application/json" },
        body: JSON.stringify({ email, name, password }),
      }),
    );

  try {
    // Any address makes an account, stored lower-cased.
    for (const email of ["Ana.Ruiz@Gmail.com", "raj@club.org"]) {
      const res = await signUp(email, "Someone");
      assert.equal(res.status, 200, `${email} can sign up`);
    }
    assert.deepEqual(
      (await db.user.findMany({ select: { email: true }, orderBy: { email: "asc" } })).map(
        (u) => u.email,
      ),
      ["ana.ruiz@gmail.com", "raj@club.org"],
    );

    // An admin's address still can't be taken by signing up.
    await db.person.create({ data: { email: "boss@club.org", name: "Boss", isAdmin: true } });
    assert.equal((await signUp("boss@club.org", "Not the boss")).status, 403);

    // The sign-up link makes the person row for any address.
    const lee = await db.$transaction((tx) =>
      ensurePerson(tx, { email: "Lee@School.edu", name: "Lee Park" }),
    );
    assert.equal(lee.email, "lee@school.edu");

    // People: a scorer can be added with any address, and nobody is flagged.
    assert.ok(AddScorerInput.safeParse({ name: "Ritu", email: "ritu@outlook.com" }).success);
    assert.equal(isAllowedAddress("ritu@outlook.com"), true);

    // A form import flags no address as outside the domain.
    const plan = planImport(
      "Timestamp,Full Name,Email,Games\n2026/11/30 10:15:30 AM GMT+5:30,Ana Ruiz,ana@gmail.com,TT singles\n",
      allowedDomain(),
    );
    assert.equal(plan.issues.filter((i) => i.kind === "OUTSIDE_DOMAIN").length, 0);

    console.log("open sign-up (no email domain): all checks pass");
  } finally {
    await db.session.deleteMany();
    await db.account.deleteMany();
    await db.user.deleteMany();
    await db.person.deleteMany();
  }
}

run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
