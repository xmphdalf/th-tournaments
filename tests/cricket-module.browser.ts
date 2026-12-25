// The cricket module in a real browser (25 Dec): an admin builds teams and fixtures in set-up, a
// scorer scores a match ball by ball on a phone (Detailed: who bats and bowls, a wide, a wicket,
// the chase), then everyone's pages with nothing, one and many results: Home, the game page
// (table, teams, stats), the match page (live and done), the share page, My matches and Edit
// match, at phone, tablet and desktop widths. Every page is checked for errors and for anything
// wider than the screen. Starts its own dev server.
//   DATABASE_URL=…/something_test npm run test:cricket-module      (an empty, migrated database)
// CHROMIUM_PATH picks a browser; SHOTS=<folder> also saves a picture of each page.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { spawn, type ChildProcess } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright-core";
import { db } from "../src/lib/db";
import { createTournament } from "../src/lib/backend/tournaments";
import { appendEvent } from "../src/lib/backend/events";
import { changeShareLink } from "../src/lib/share-link";

const PORT = Number(process.env.CRICKET_MODULE_PORT ?? 3131);
const ORIGIN = `http://localhost:${PORT}`;
const WIDTHS = [390, 768, 1280];
const SHOTS = process.env.SHOTS;
const FONT = "nextjs-portal{display:none}";

let browser: Browser;
let passed = 0;
const failed: string[] = [];
type Who = "anon" | "player" | "viewer" | "admin" | "scorer";

async function test(
  name: string,
  run: (page: Page) => Promise<void>,
  { who = "viewer" as Who, width = 1280 } = {},
) {
  const context = await browser.newContext({
    viewport: { width, height: width < 500 ? 844 : 900 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  try {
    if (who !== "anon") await page.goto(`${ORIGIN}/api/auth/dev-login?as=${who}`);
    await run(page);
    assert.deepEqual(errors, [], "no errors in the browser");
    passed++;
    console.log(`  ok    ${name}`);
  } catch (e) {
    failed.push(name);
    console.log(`  FAIL  ${name}\n${e instanceof Error ? e.message : e}`);
    await shot(page, `FAIL-${name.replace(/\W+/g, "-").slice(0, 60)}`).catch(() => {});
  } finally {
    await context.close();
  }
}

async function open(page: Page, path: string) {
  await page.goto(ORIGIN + path, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: FONT });
}

/** Nothing on the page is wider than the screen. */
async function fits(page: Page) {
  const wide = (await page.evaluate("document.documentElement.scrollWidth - innerWidth")) as number;
  assert.ok(wide <= 1, `the page is ${wide}px wider than the screen`);
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

/** Open a page at every width, check it, and keep a picture of each. */
async function everyWidth(
  name: string,
  path: string | (() => string),
  check: (page: Page, width: number) => Promise<void>,
  who: Who = "viewer",
) {
  for (const width of WIDTHS)
    await test(
      `${name} at ${width}px`,
      async (page) => {
        await open(page, typeof path === "string" ? path : path());
        await check(page, width);
        await fits(page);
        await shot(page, `${name.replace(/\W+/g, "-").toLowerCase()}-${width}`);
      },
      { who, width },
    );
}

// ───────────────────────── data ─────────────────────────

const ids = {
  tournament: "",
  game: "",
  first: "",
  done: "" as string,
  live: "",
  share: "",
};
const SIGNUPS = [
  "Isha Verma",
  "Aarav Mehta",
  "Bhavna Rao",
  "Chirag Shah",
  "Diya Nair",
  "Eshan Gupta",
  "Farah Khan",
  "Gaurav Iyer",
  "Hema Pillai",
  "Ishaan Bose",
  "Jaya Menon",
  "Kabir Sethi",
];

async function seed() {
  const today = new Date();
  const ymd = (d: Date) => d.toISOString().slice(0, 10);
  const t = await createTournament({
    name: "Winter Cup",
    startsOn: ymd(new Date(today.getTime() - 86_400_000)),
    endsOn: ymd(new Date(today.getTime() + 30 * 86_400_000)),
    events: ["TT_SINGLES", "CRICKET"],
  });
  ids.tournament = t.id;
  ids.game = t.games.find((g) => g.sport === "CRICKET")!.id;
  await db.tournament.update({ where: { id: t.id }, data: { isPublic: true } });
  ids.share = (await changeShareLink(db, t.id, "on"))!;
  // 2 overs a side and 4 players a side keep the match short to tap through.
  await db.game.update({
    where: { id: ids.game },
    data: { rules: { target: 2, players: 4, bowlerOvers: 0, lastBatter: false } },
  });
  // The dev logins (src/lib/dev-login.ts): Isha plays, Neha scores, Kunal is the admin, Sneha only
  // looks (no Person row).
  await db.person.create({
    data: { name: "Neha Joshi", email: "neha@example.com", isScorer: true },
  });
  await db.person.create({
    data: { name: "Kunal Shah", email: "kunal@example.com", isAdmin: true },
  });
  for (const [i, name] of SIGNUPS.entries()) {
    const email = i === 0 ? "isha@example.com" : `${name.split(" ")[0]!.toLowerCase()}@example.com`;
    const p = await db.person.create({ data: { name, email } });
    await db.registration.create({
      data: {
        tournamentId: t.id,
        personId: p.id,
        submittedAt: new Date(Date.now() - (20 - i) * 60_000),
        games: { create: [{ gameId: ids.game }] },
      },
    });
  }
}

const scorerViewer = async () => ({
  personId: (await db.person.findUniqueOrThrow({ where: { email: "neha@example.com" } })).id,
  isAdmin: false,
  isScorer: true,
});

/** A whole match through the API, in Simple: the first side's runs, then the chase. */
async function quick(matchId: string, first: "A" | "B", runs: number, chase: number) {
  const neha = await scorerViewer();
  const ev = (e: object) => appendEvent(matchId, neha, e);
  await ev({ type: "START", mode: "SIMPLE", first, toss: first });
  for (const target of [runs, chase]) {
    let left = target;
    for (let ball = 0; ball < 12; ball++) {
      const m = await db.match.findUniqueOrThrow({ where: { id: matchId } });
      const inn = (m.score as { cricket: { innings: { closed: boolean }[] } }).cricket.innings.at(
        -1,
      )!;
      if (inn.closed) break;
      const r = Math.min(6, left);
      left -= r;
      await ev({
        type: "BALL",
        runs: r,
        ...(ball === 5 && r === 0 ? { wicket: { kind: "BOWLED" } } : {}),
      });
    }
    const m = await db.match.findUniqueOrThrow({ where: { id: matchId } });
    if (m.status === "LIVE" && target === runs) await ev({ type: "GAME_END" });
  }
  await ev({ type: "PUBLISH" });
}

// ───────────────────────── the walk-through ─────────────────────────

async function beforeTeams() {
  console.log("\nCricket ticked, no teams yet");
  await everyWidth("home, cricket not set up", "/", async (page) => {
    await page.getByText("Cricket", { exact: true }).locator("visible=true").first().waitFor();
    assert.equal(await page.getByText(/coming soon|get hyped/i).count(), 0);
  });
  await everyWidth(
    "game page, not set up",
    () => `/games/${ids.game}`,
    async (page) => {
      await page.getByRole("heading", { level: 1, name: "Cricket" }).waitFor();
    },
  );
  await everyWidth(
    "set-up, teams to make",
    () => `/admin/games/${ids.game}/setup`,
    async (page) => {
      await page.getByRole("button", { name: "Share out players" }).waitFor();
      await page.getByText("4 a side, so about 3 teams").waitFor();
      const generate = page.getByRole("button", { name: /^Generate/ });
      assert.equal(await generate.isDisabled(), true, "no fixtures before the teams are made");
    },
    "admin",
  );

  await test(
    "the admin makes three teams and generates the fixtures",
    async (page) => {
      await open(page, `/admin/games/${ids.game}/setup`);
      await page.getByLabel("How many teams").fill("3");
      await page.getByRole("button", { name: "Share out players" }).click();
      for (const [i, name] of ["Lions", "Tigers", "Hawks"].entries())
        await page.getByLabel(`Team ${i + 1} name`).fill(name);
      // Move one player to show the picker works: Isha goes to the Tigers and back.
      const move = page.getByLabel("Move Isha Verma", { exact: true });
      await move.selectOption({ label: "Tigers" });
      await move.selectOption({ label: "Lions" });
      await shot(page, "set-up-teams-made-1280");
      await page.getByRole("button", { name: /^Generate \d+ fixtures/ }).click();
      await page.waitForURL(new RegExp(`/admin/games/${ids.game}$`), { timeout: 30_000 });
      await fits(page);
      await shot(page, "admin-game-fixtures-1280");
    },
    { who: "admin" },
  );
  const entries = await db.entry.findMany({
    where: { gameId: ids.game },
    include: { members: { include: { person: true } } },
  });
  assert.deepEqual(entries.map((e) => e.name).sort(), ["Hawks", "Lions", "Tigers"]);
  assert.ok(
    entries.find((e) => e.name === "Lions")!.members.some((m) => m.person.name === "Isha Verma"),
  );
  // The first match is today, a few minutes ago, with Neha scoring.
  const neha = await scorerViewer();
  const matches = await db.match.findMany({
    where: { gameId: ids.game, stage: "GROUP" },
    orderBy: { scheduledAt: "asc" },
  });
  ids.first = matches[0]!.id;
  ids.done = matches[1]!.id;
  ids.live = matches[2]!.id;
  for (const [i, m] of matches.entries())
    await db.match.update({
      where: { id: m.id },
      data: { scheduledAt: new Date(Date.now() - (30 - i * 5) * 60_000), scorerId: neha.personId },
    });
}

/** Pick the first person offered while the pad asks who bats or bowls. */
async function pickWhileAsked(page: Page) {
  for (let i = 0; i < 4; i++) {
    const ask = page.locator('section[aria-labelledby="pick"]');
    if (!(await ask.isVisible())) return;
    await ask.locator(".grid button:not([disabled])").first().click();
    await page.waitForTimeout(150);
  }
}

async function tap(page: Page, what: string) {
  await pickWhileAsked(page);
  if (/^\d$/.test(what)) {
    const n = Number(what);
    await page
      .getByRole("button", {
        name: n === 0 ? "Dot ball, no run" : `${n} ${n === 1 ? "run" : "runs"}`,
      })
      .click();
  } else if (what === "WD") {
    await page.getByRole("button", { name: "Wide", exact: true }).click();
    await page.getByRole("button", { name: "Just wide" }).click();
  } else if (what === "W") {
    await page.getByRole("button", { name: "Wicket", exact: true }).click();
    await page.getByRole("button", { name: "Bowled", exact: true }).click();
    await page.getByRole("button", { name: "Save wicket" }).click();
  }
  await page.waitForTimeout(200);
}

async function scoreOnPhone() {
  console.log("\nA scorer scores a match on a phone");
  await test(
    "My matches lists today's cricket match",
    async (page) => {
      await open(page, "/scorer");
      await page
        .getByText(/Lions|Tigers|Hawks/)
        .locator("visible=true")
        .first()
        .waitFor();
      await fits(page);
      await shot(page, "scorer-home-390");
    },
    { who: "scorer", width: 390 },
  );
  await test(
    "Detailed scoring: toss, who bats and bowls, runs, a wide, a wicket, the chase, publish",
    async (page) => {
      await open(page, `/scorer/matches/${ids.first}`);
      await page.getByRole("heading", { name: "Who won the toss?" }).waitFor();
      await page.getByRole("radio", { name: "Detailed" }).click();
      await fits(page);
      await shot(page, "scorer-start-390");
      await page.getByRole("button", { name: /^Start match/ }).click();
      await page.getByRole("heading", { name: "Who's on strike?" }).waitFor();
      await shot(page, "scorer-pick-striker-390");
      // The first over: a single, a four, a wide, a wicket, then a new batter and a six.
      for (const b of ["1", "4", "WD", "W", "6", "0"]) await tap(page, b);
      await pickWhileAsked(page);
      await page.getByText("This over").waitFor();
      await fits(page);
      await shot(page, "scorer-pad-390");
      // The wide was bowled again, so the over has one more ball; tap until the innings is over.
      const next = page.getByRole("button", { name: "Start innings 2" });
      for (const b of ["2", "1", "0", "4", "1", "3", "1", "2"]) {
        if (await next.isVisible()) break;
        await tap(page, b);
      }
      await next.waitFor();
      await shot(page, "scorer-innings-break-390");
      await page.getByRole("button", { name: "Start innings 2" }).click();
      for (let i = 0; i < 14; i++) {
        if (await page.getByRole("button", { name: /Finish & publish result/ }).isVisible()) break;
        await tap(page, i === 1 ? "W" : "6");
      }
      const finish = page.getByRole("button", { name: /Finish & publish result/ });
      await finish.waitFor();
      await shot(page, "scorer-match-over-390");
      await finish.click();
      await page.getByText(/won the match/).waitFor();
      await shot(page, "scorer-published-390");
      // The pad saves in the background: wait until the server has the result.
      for (let i = 0; i < 40; i++) {
        const m = await db.match.findUniqueOrThrow({ where: { id: ids.first } });
        if (m.status === "DONE") break;
        await page.waitForTimeout(250);
      }
    },
    { who: "scorer", width: 390 },
  );
  const m = await db.match.findUniqueOrThrow({ where: { id: ids.first } });
  assert.equal(m.status, "DONE", "the match is published");
  assert.equal(
    (await db.matchEvent.count({ where: { matchId: ids.first, type: "BALL" } })) > 15,
    true,
  );
}

async function oneResult() {
  console.log("\nOne result");
  await everyWidth(
    "match page, a Detailed result",
    () => `/matches/${ids.first}`,
    async (page) => {
      await page
        .getByText(/won by/)
        .locator("visible=true")
        .first()
        .waitFor();
      await page.getByText("Fall of wickets").locator("visible=true").first().waitFor();
      await page
        .getByRole("columnheader", { name: "SR" })
        .locator("visible=true")
        .first()
        .waitFor();
    },
  );
  await everyWidth(
    "game page table, one result",
    () => `/games/${ids.game}`,
    async (page) => {
      await page
        .getByRole("columnheader", { name: "NRR" })
        .locator("visible=true")
        .first()
        .waitFor();
    },
  );
}

async function manyResults() {
  console.log("\nMany results, and one live");
  await quick(ids.done, "A", 22, 17);
  // A live match: the first innings done, the chase under way.
  const neha = await scorerViewer();
  const ev = (e: object) => appendEvent(ids.live, neha, e);
  await ev({ type: "START", mode: "SIMPLE", first: "B", toss: "A" });
  for (const r of [4, 1, 0, 6, 2, 1, 1, 0, 4, 2, 1, 6]) await ev({ type: "BALL", runs: r });
  await ev({ type: "GAME_END" });
  for (const r of [1, 4, 0]) await ev({ type: "BALL", runs: r });
  await ev({ type: "BALL", runs: 0, extra: "WD" });

  await everyWidth("home with a live cricket match", "/", async (page) => {
    await page
      .getByText(/need \d+ off \d+/)
      .locator("visible=true")
      .first()
      .waitFor();
  });
  await everyWidth(
    "match page, live chase",
    () => `/matches/${ids.live}`,
    async (page) => {
      await page
        .getByText(/need \d+ off \d+/)
        .locator("visible=true")
        .first()
        .waitFor();
    },
  );
  await everyWidth(
    "game page table, many results",
    () => `/games/${ids.game}`,
    async (page) => {
      await page
        .getByRole("columnheader", { name: "NRR" })
        .locator("visible=true")
        .first()
        .waitFor();
      await page
        .getByText(/net run rate/i)
        .locator("visible=true")
        .first()
        .waitFor();
    },
  );
  await everyWidth(
    "game page teams",
    () => `/games/${ids.game}?view=teams`,
    async (page) => {
      await page.getByText("Lions").locator("visible=true").first().waitFor();
      await page.getByText("Isha").locator("visible=true").first().waitFor();
    },
  );
  await everyWidth(
    "game page stats",
    () => `/games/${ids.game}?view=stats`,
    async (page) => {
      await page.getByText(/runs/i).locator("visible=true").first().waitFor();
    },
  );
  await everyWidth(
    "game page rules",
    () => `/games/${ids.game}?view=rules`,
    async (page) => {
      await page
        .getByText(/2 overs a side/)
        .locator("visible=true")
        .first()
        .waitFor();
    },
  );
  await everyWidth(
    "share page",
    () => `/share/${ids.share}?game=cricket`,
    async (page) => {
      await page
        .getByText(/\d+\/\d+ – \d+\/\d+/)
        .locator("visible=true")
        .first()
        .waitFor();
    },
    "anon",
  );
  await everyWidth(
    "your cricket card",
    "/cricket",
    async (page) => {
      await page.getByRole("heading", { level: 1, name: "Cricket" }).waitFor();
    },
    "player",
  );
  await everyWidth(
    "admin game page",
    () => `/admin/games/${ids.game}`,
    async (page) => {
      await page
        .getByText(/Lions|Tigers|Hawks/)
        .locator("visible=true")
        .first()
        .waitFor();
    },
    "admin",
  );
  await everyWidth(
    "edit match, cricket result",
    () => `/admin/matches/${ids.done}`,
    async (page) => {
      await page.getByText("Who batted first?").waitFor();
      // Make the totals level: the super over rows show.
      const runs = page.getByLabel(/^Runs /);
      const first = await runs.nth(0).inputValue();
      await runs.nth(1).fill(first);
      await page.getByRole("heading", { name: "Super over" }).waitFor();
    },
    "admin",
  );
  await test(
    "an admin changes a cricket result in Edit match",
    async (page) => {
      await open(page, `/admin/matches/${ids.done}`);
      const runs = page.getByLabel(/^Runs /);
      const a = Number(await runs.nth(0).inputValue());
      await runs.nth(1).fill(String(a + 1));
      await page
        .getByLabel(/^Overs /)
        .nth(1)
        .fill("1.5");
      await page.getByText(/This changes the winner to/).waitFor();
      await page.getByRole("button", { name: /^Save/ }).click();
      await page.waitForURL(new RegExp(`/admin/games/${ids.game}$`));
    },
    { who: "admin" },
  );
  const edited = await db.match.findUniqueOrThrow({ where: { id: ids.done } });
  assert.equal(
    await db.matchEvent.count({ where: { matchId: ids.done, type: "EDIT" } }),
    1,
    "the edit is saved as an EDIT event",
  );
  assert.ok(edited.winnerEntryId);
}

function start(): ChildProcess {
  return spawn("node", ["node_modules/next/dist/bin/next", "dev", "-p", String(PORT)], {
    env: {
      ...process.env,
      NODE_ENV: "development",
      DEV_LOGIN: "1",
      BETTER_AUTH_URL: ORIGIN,
      BETTER_AUTH_SECRET: "test-only-signing-key-for-disposable-database",
    },
    stdio: "ignore",
  });
}

async function ready() {
  for (let i = 0; ; i++) {
    const up = await fetch(`${ORIGIN}/signin`).then(
      (r) => r.ok,
      () => false,
    );
    if (up) return;
    if (i > 120) throw Error("The test server didn't start.");
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function main() {
  const at = process.env.DATABASE_URL ?? "";
  if (!at || !new URL(at).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  if ((await db.person.count()) || (await db.tournament.count()))
    throw Error("Use an empty test database.");
  await seed();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const server = start();
  try {
    await ready();
    await beforeTeams();
    await scoreOnPhone();
    await oneResult();
    await manyResults();
  } finally {
    await browser.close();
    if (server.exitCode === null) {
      const gone = new Promise((r) => server.once("exit", r));
      server.kill();
      await gone;
    }
    await db.tournament.deleteMany();
    await db.person.deleteMany();
    await db.user.deleteMany();
    await db.$disconnect();
  }
  console.log(`\ncricket module: ${passed} passed, ${failed.length} failed`);
  if (failed.length) process.exitCode = 1;
}
main();
