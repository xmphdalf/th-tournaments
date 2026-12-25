// A fresh installation: every migration runs on an empty database, the result matches
// schema.prisma exactly, no organisation's data comes with it, and the release step makes only the
// first admin it is given. Needs a Postgres user that may create databases (CI's does).
// Run with npm run test:backend.
import "./setup-env";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { Client } from "pg";

async function run() {
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith("_test")) throw Error("Use a *_test database.");
  const name = `fresh_${randomBytes(4).toString("hex")}_test`;
  const fresh = new URL(url);
  fresh.pathname = `/${name}`;
  const admin = new Client({ connectionString: url });
  await admin.connect();
  await admin.query(`create database "${name}"`);
  const env = { ...process.env, DATABASE_URL: fresh.toString() };
  const npx = (...args: string[]) =>
    execFileSync("npx", args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const db = new Client({ connectionString: fresh.toString() });
  try {
    npx("prisma", "migrate", "deploy");
    await db.connect();

    // Every table starts empty: no migration brings any rows of its own.
    const tables = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'public' and table_type = 'BASE TABLE' and table_name <> '_prisma_migrations'`,
    );
    assert.equal(tables.rows.length, 16, "all 16 tables exist");
    for (const { table_name } of tables.rows) {
      const { rows } = await db.query(`select count(*)::int n from "${table_name}"`);
      assert.equal(rows[0].n, 0, `${table_name} starts empty`);
    }
    const applied = await db.query(`select count(*)::int n from _prisma_migrations`);
    assert.equal(applied.rows[0].n, 18, "all 18 migrations applied");

    // The migrated database is exactly what schema.prisma describes.
    const diff = npx(
      "prisma",
      "migrate",
      "diff",
      "--from-config-datasource",
      "--to-schema",
      "prisma/schema.prisma",
      "--script",
    );
    assert.match(diff, /empty migration/i, "no difference from schema.prisma");

    // The release step needs a first admin, makes only that one, and imports no cricket history.
    const noAdmin = spawnSync("npm", ["run", "release"], {
      env: { ...env, PILOT_ADMIN_EMAIL: "", PILOT_ADMIN_PASSWORD: "", CRICKET_HISTORY: "" },
      encoding: "utf8",
    });
    assert.notEqual(noAdmin.status, 0, "release refuses to run without a first admin");
    const withAdmin = spawnSync("npm", ["run", "release"], {
      env: {
        ...env,
        PILOT_ADMIN_EMAIL: "Owner@Example.org",
        PILOT_ADMIN_PASSWORD: randomBytes(16).toString("hex"),
        CRICKET_HISTORY: "",
      },
      encoding: "utf8",
    });
    assert.equal(withAdmin.status, 0, withAdmin.stderr);
    const people = await db.query(`select email, "isAdmin" from "Person"`);
    assert.deepEqual(people.rows, [{ email: "owner@example.org", isAdmin: true }]);
    for (const table of ["Tournament", "CricketPlayer", "Registration", "Match"]) {
      const { rows } = await db.query(`select count(*)::int n from "${table}"`);
      assert.equal(rows[0].n, 0, `${table} still empty after release`);
    }
    console.log("fresh install: all checks pass");
  } finally {
    await db.end().catch(() => {});
    await admin.query(`drop database if exists "${name}"`);
    await admin.end();
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
