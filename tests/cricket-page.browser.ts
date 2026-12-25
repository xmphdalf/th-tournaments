// The cricket card page in a real browser (24 Dec): with no cards set and with many, signed in with
// and without a score, signed out, at phone, tablet and desktop widths; and how cricket shows on
// the home page, the sign-up form and in Manage now that it's a sport like the others (25 Dec). Starts its own server twice,
// once per cards setting, with the clock on a fixed day.
//   DATABASE_URL=…/something_test npm run test:cricket-page      (an empty, migrated database)
// CHROMIUM_PATH picks a browser; without it, the one from `npx playwright-core install chromium`.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright-core";
import { db } from "../src/lib/db";
import { createTournament } from "../src/lib/backend/tournaments";
import { DEFAULT_INTRO } from "../src/lib/cricket/content";

const PORT = Number(process.env.CRICKET_TEST_PORT ?? 3127);
const ORIGIN = `http://localhost:${PORT}`;
const NOW = "2026-12-24T13:30:00Z"; // Thu 24 Dec, 7 pm in the tests' time zone
const CODE = "crick1";
const DECK = new URL("./cricket-page/deck.json", import.meta.url).pathname;
const DECK_SIZE = 7;
const WIDTHS = [390, 768, 1280];
const FONT = "nextjs-portal{display:none}";

let browser: Browser;
let passed = 0;
const failed: string[] = [];

type Who = "anon" | "player" | "viewer" | "admin";
async function test(
  name: string,
  run: (page: Page) => Promise<void>,
  { who = "player" as Who, width = 1280, motion = "reduce" as "reduce" | "no-preference" } = {},
) {
  const context = await browser.newContext({
    viewport: { width, height: width < 500 ? 844 : 900 },
    reducedMotion: motion,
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
  } finally {
    await context.close();
  }
}

async function open(page: Page, path: string) {
  await page.goto(ORIGIN + path, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: FONT });
}

type Box = { x: number; y: number; w: number; h: number };
const meets = (a: Box, b: Box) =>
  a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const inside = (a: Box, b: Box) =>
  a.x >= b.x - 0.5 &&
  a.y >= b.y - 0.5 &&
  a.x + a.w <= b.x + b.w + 0.5 &&
  a.y + a.h <= b.y + b.h + 0.5;

/**
 * The card on show, the box around it, and where the words on the card are. A string, so the
 * test runner's helpers never end up in the browser.
 */
const SHOWN = `(() => {
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  const slide = document.querySelector('[aria-roledescription="slide"]:not([aria-hidden="true"])');
  const card = slide.querySelector("article");
  const words = [];
  const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.textContent.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects())
      words.push({ text: n.textContent.trim(), at: { x: r.x, y: r.y, w: r.width, h: r.height } });
  }
  const mark = card.querySelector("[data-watermark]");
  return {
    id: slide.getAttribute("aria-label"),
    card: box(card),
    box: box(document.querySelector("[data-cards-box]")),
    mark: mark ? box(mark) : null,
    words,
    wide: document.documentElement.scrollWidth > innerWidth,
  };
})()`;
type Shown = {
  id: string | null;
  card: Box;
  box: Box;
  mark: Box | null;
  words: { text: string; at: Box }[];
  wide: boolean;
};
const shown = (page: Page) => page.evaluate(SHOWN) as Promise<Shown>;

/** The watermark is whole, inside the card, and behind no words. */
async function markIsClear(page: Page) {
  const s = await shown(page);
  assert.ok(s.mark, "the blue card has the watermark");
  assert.ok(s.mark.w > 40, "big enough to see");
  assert.ok(inside(s.mark, s.card), "the watermark is whole, inside the card");
  const under = s.words.filter((w) => meets(w.at, s.mark!)).map((w) => w.text);
  assert.deepEqual(under, [], "no words sit on the watermark");
}

const controls = (page: Page) => page.locator("[data-controls]");
const count = (page: Page) => controls(page).locator("span.tabular-nums").innerText();

async function noCardsSet() {
  console.log("\nNo cards set");
  for (const width of WIDTHS) {
    await test(
      `a score card alone at ${width}px: no controls, no gap, the watermark clear`,
      async (page) => {
        await open(page, "/cricket");
        assert.equal(await page.getByRole("heading", { level: 1 }).innerText(), "Cricket");
        await page.getByText(DEFAULT_INTRO).waitFor();
        await page.getByText("742", { exact: true }).waitFor();
        await page.getByText("Play again and it moves.").waitFor();
        assert.equal(await controls(page).count(), 0, "no controls with one card");
        for (const name of ["Previous card", "Next card", "Play cards", "Pause cards"])
          assert.equal(await page.getByRole("button", { name }).count(), 0, name);
        assert.equal(await page.locator('[aria-roledescription="carousel"]').count(), 0);
        assert.equal(await page.getByRole("heading", { name: "Hall of winners" }).count(), 0);
        const s = await shown(page);
        assert.ok(Math.abs(s.box.h - s.card.h) <= 1, "the box is the card's height");
        assert.equal(s.wide, false, "nothing wider than the screen");
        await markIsClear(page);
        // It doesn't turn by itself either, with nothing to turn to.
        await page.waitForTimeout(500);
        assert.equal((await shown(page)).id, null);
      },
      { width },
    );
    await test(
      `no score yet at ${width}px: the watermark clear of the words`,
      async (page) => {
        await open(page, "/cricket");
        await page.getByText("No Score yet.").waitFor();
        await markIsClear(page);
        assert.equal(await controls(page).count(), 0);
      },
      { who: "viewer", width },
    );
  }

  await test(
    "signed out, the page asks you to sign in",
    async (page) => {
      await open(page, "/cricket");
      assert.match(new URL(page.url()).pathname, /^\/signin/);
    },
    { who: "anon" },
  );

  for (const width of [390, 1280]) {
    await test(
      `the home page's Cricket tile opens the game, and the game your card (${width}px)`,
      async (page) => {
        await open(page, "/");
        const tile = page.locator(`a[href="/games/${cricketId}"]`).locator("visible=true").first();
        await tile.waitFor();
        assert.match(await tile.innerText(), /Cricket/);
        assert.equal(await page.getByText(/box cricket|coming soon|get hyped/i).count(), 0);
        await tile.click();
        await page.waitForURL(new RegExp(`/games/${cricketId}$`));
        await page.getByRole("link", { name: /Your cricket card/ }).click();
        await page.waitForURL(/\/cricket$/);
      },
      { width },
    );

    await test(
      `the sign-up form offers Cricket like any sport (${width}px)`,
      async (page) => {
        await open(page, `/join/${CODE}`);
        const box = page.getByRole("checkbox", { name: "Cricket", exact: true });
        await box.waitFor();
        assert.equal(await box.isDisabled(), false, "open to sign up");
        assert.equal(await box.isChecked(), false);
        await box.check();
        assert.equal(await box.isChecked(), true);
        assert.equal(await page.getByText(/box cricket|coming soon/i).count(), 0);
      },
      { who: "viewer", width },
    );

    await test(
      `Manage lists Cricket, ready to set up (${width}px)`,
      async (page) => {
        await open(page, "/admin");
        await page.getByText("Cricket", { exact: true }).locator("visible=true").first().waitFor();
        assert.equal(await page.getByText(/box cricket|coming soon/i).count(), 0);
      },
      { who: "admin", width },
    );

    await test(
      `Edit tournament shows Cricket ticked, as chosen (${width}px)`,
      async (page) => {
        await open(page, `/admin/tournaments/${tournamentId}/edit`);
        const box = page.getByRole("checkbox", { name: /^Cricket\b/ });
        await box.waitFor();
        assert.equal(await box.isChecked(), true, "this tournament has cricket");
        assert.equal(await page.getByText(/box cricket|coming soon/i).count(), 0);
      },
      { who: "admin", width },
    );
  }

  await test(
    "Sign-ups lists cricket like any game",
    async (page) => {
      await open(page, `/admin/tournaments/${tournamentId}/signups`);
      await page.getByText("Rohan Kumar").locator("visible=true").first().waitFor();
      assert.equal(await page.getByText("Cricket only").count(), 0);
      assert.equal(await page.getByText(/box cricket|coming soon/i).count(), 0);
    },
    { who: "admin" },
  );
}

async function manyCards() {
  console.log("\nMany cards");
  for (const width of WIDTHS) {
    await test(
      `every card at ${width}px: the box fits it, the controls stay put`,
      async (page) => {
        await open(page, "/cricket");
        await controls(page).waitFor();
        assert.equal(await count(page), `1 / ${DECK_SIZE + 1}`);
        assert.equal(
          await page.locator('[aria-roledescription="carousel"]').count(),
          1,
          "a carousel now",
        );
        const next = page.getByRole("button", { name: "Next card" });
        const at = await next.boundingBox();
        const heights: number[] = [];
        for (let i = 0; i < DECK_SIZE + 1; i++) {
          if (i) {
            await next.click();
            await page.waitForTimeout(350);
          }
          const s = await shown(page);
          assert.equal(s.wide, false, "nothing wider than the screen");
          assert.ok(Math.abs(s.box.h - s.card.h) <= 1, `the box fits card ${i + 1}`);
          const c = (await controls(page).boundingBox())!;
          assert.ok(c.y + c.height <= s.card.y + 1, "the controls sit above the card");
          assert.deepEqual(await next.boundingBox(), at, "Next stays where it was");
          heights.push(s.card.h);
          if (i === 0) await markIsClear(page);
        }
        assert.equal(await count(page), `${DECK_SIZE + 1} / ${DECK_SIZE + 1}`);
        assert.ok(
          Math.max(...heights) - Math.min(...heights) > 60,
          "short cards are shorter than tall ones",
        );
        await page.getByRole("heading", { name: "Hall of winners" }).waitFor();
      },
      { width },
    );

    await test(
      `a whole over stays on one row at ${width}px`,
      async (page) => {
        await open(page, "/cricket");
        const next = page.getByRole("button", { name: "Next card" });
        for (let i = 0; i < DECK_SIZE + 1; i++) {
          if (await page.locator('[aria-hidden="false"] [data-over]').count()) break;
          await next.click();
          await page.waitForTimeout(350);
        }
        const overs = (await page.evaluate(`[...document.querySelectorAll(
          '[aria-hidden="false"] [data-over]')].map((el) => {
            const balls = [...el.children].map((b) => b.getBoundingClientRect());
            const label = el.previousElementSibling && el.previousElementSibling.getBoundingClientRect();
            return {
              balls: balls.length,
              rows: new Set(balls.map((b) => Math.round(b.top))).size,
              labelAbove: label ? label.bottom <= balls[0].top + 0.5 : null,
              labelBeside: label ? label.right <= balls[0].left + 0.5 : null,
            };
          })`)) as { balls: number; rows: number; labelAbove: boolean; labelBeside: boolean }[];
        assert.deepEqual(
          overs.map((o) => o.balls),
          [8, 6],
          "found the card with two overs",
        );
        for (const o of overs) assert.equal(o.rows, 1, `${o.balls} balls on one row`);
        for (const o of overs)
          assert.equal(width < 768 ? o.labelAbove : o.labelBeside, true, "the over's name");
      },
      { width },
    );
  }

  for (const width of [390, 1280])
    await test(
      `nothing below the cards jumps while they load (${width}px)`,
      async (page) => {
        // Where the Hall of winners starts in the page as it arrives, before the browser runs it.
        await page.addInitScript(`document.addEventListener("DOMContentLoaded", () => {
          const hall = document.getElementById("hall");
          window.__hallAt = hall ? hall.getBoundingClientRect().top + scrollY : null;
        })`);
        await open(page, "/cricket");
        await controls(page).waitFor();
        await page.waitForTimeout(400);
        const before = (await page.evaluate("window.__hallAt")) as number | null;
        const after = (await page.evaluate(
          `document.getElementById("hall").getBoundingClientRect().top + scrollY`,
        )) as number;
        assert.ok(before !== null, "the Hall of winners is in the page as it arrives");
        assert.ok(Math.abs(after - before) <= 2, `moved ${after - before}px`);
      },
      { width },
    );

  await test(
    "a card turns by itself after 10 seconds, and the box follows it",
    async (page) => {
      await open(page, "/cricket");
      await page.getByText("A new card every 10 seconds.").waitFor();
      assert.equal(await count(page), `1 / ${DECK_SIZE + 1}`);
      await page.waitForFunction(
        () => document.querySelector("[data-controls]")?.textContent?.includes("2 /"),
        undefined,
        { timeout: 14_000 },
      );
      await page.waitForTimeout(600);
      const s = await shown(page);
      assert.ok(Math.abs(s.box.h - s.card.h) <= 1, "the box fits the new card");
    },
    { motion: "no-preference" },
  );

  await test("with reduced motion it waits for the arrows", async (page) => {
    await open(page, "/cricket");
    await page.getByText("Paused. Use the arrows to see more.").waitFor();
    await page.waitForTimeout(11_000);
    assert.equal(await count(page), `1 / ${DECK_SIZE + 1}`);
  });

  await test(
    "no score yet, with many cards: the watermark is still clear",
    async (page) => {
      await open(page, "/cricket");
      await page.getByText("No Score yet.").waitFor();
      await markIsClear(page);
    },
    { who: "viewer", width: 390 },
  );
}

let tournamentId = "";
let cricketId = "";
async function seed() {
  const t = await createTournament({
    name: "Cricket test · Dec 2026",
    startsOn: "2026-12-23",
    endsOn: "2027-01-10",
    events: ["TT_SINGLES", "CRICKET"],
  });
  tournamentId = t.id;
  await db.tournament.update({
    where: { id: t.id },
    data: { signupCode: CODE, signupClosesAt: new Date("2027-01-05T12:30:00Z") },
  });
  const cricket = t.games.find((g) => g.sport === "CRICKET")!;
  cricketId = cricket.id;
  const tt = t.games.find((g) => g.sport === "TABLE_TENNIS")!;
  // The dev logins (src/lib/dev-login.ts): a player with a score, an admin, and the viewer with
  // no Person row. Rohan only wants cricket.
  const isha = await db.person.create({ data: { name: "Isha Verma", email: "isha@example.com" } });
  await db.person.create({
    data: { name: "Kunal Shah", email: "kunal@example.com", isAdmin: true },
  });
  const rohan = await db.person.create({
    data: { name: "Rohan Kumar", email: "rohan@example.com" },
  });
  for (const [p, games] of [
    [isha, [tt.id]],
    [rohan, [cricket.id]],
  ] as const)
    await db.registration.create({
      data: {
        tournamentId: t.id,
        personId: p.id,
        submittedAt: new Date("2026-12-01"),
        games: { create: games.map((gameId) => ({ gameId })) },
      },
    });
  await db.cricketPlayer.create({
    data: {
      id: 9001,
      name: "Isha Verma",
      email: "isha@example.com",
      personId: isha.id,
      rating: 742,
      matches: 18,
      seasons: 3,
      runs: 312,
      innings: 16,
      ballsFaced: 240,
      highest: 58,
      highestNotOut: true,
      fours: 30,
      sixes: 9,
      wickets: 11,
      ballsBowled: 204,
      runsConceded: 233,
      catches: 7,
      runOuts: 1,
      stumpings: 0,
      titles: 1,
      playerOfMatch: 2,
      sourceVersion: "test",
    },
  });
}

function start(cards: string | undefined): ChildProcess {
  return spawn("node", ["node_modules/next/dist/bin/next", "dev", "-p", String(PORT)], {
    env: {
      ...process.env,
      NODE_ENV: "development",
      DEV_LOGIN: "1",
      TEST_NOW: NOW,
      CRICKET_CARDS: cards ?? "",
      NODE_OPTIONS: `--import ${new URL("./share-page/clock.mjs", import.meta.url).href}`,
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

async function stop(server: ChildProcess) {
  if (server.exitCode !== null) return;
  const gone = new Promise((r) => server.once("exit", r));
  server.kill();
  await gone;
}

async function main() {
  const at = process.env.DATABASE_URL ?? "";
  if (!at || !new URL(at).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  if ((await db.person.count()) || (await db.tournament.count()))
    throw Error("Use an empty test database.");
  await seed();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const [cards, suite] of [
      [undefined, noCardsSet],
      [DECK, manyCards],
    ] as const) {
      const server = start(cards);
      try {
        await ready();
        await suite();
      } finally {
        await stop(server);
      }
    }
  } finally {
    await browser.close();
    await db.cricketPlayer.deleteMany();
    await db.tournament.deleteMany();
    await db.person.deleteMany();
    await db.user.deleteMany();
    await db.$disconnect();
  }
  console.log(`\ncricket page: ${passed} passed, ${failed.length} failed`);
  if (failed.length) process.exitCode = 1;
}
main();
