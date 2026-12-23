// The view-only link in a real browser: the page and its PDFs against the approved mocks, then
// every state it can be in. Starts its own server with the clock on the mock's evening.
//   DATABASE_URL=…/something_test npm run test:share-page      (an empty, migrated database)
// CHROMIUM_PATH picks a browser; without it, the one from `npx playwright-core install chromium`.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright-core";
import { db } from "../src/lib/db";
import { newGameRules } from "../src/lib/scoring/rules";
import { addMatch, BOARD_NOW, CODE, makeBoard } from "./share-page/board";
import { differences, drawMock, texts } from "./share-page/mock";

const PORT = Number(process.env.SHARE_TEST_PORT ?? 3117);
const ORIGIN = `http://localhost:${PORT}`;
const url = (code = CODE, query = "") => `${ORIGIN}/share/${code}${query}`;
// One font on both sides, so only the layout is compared. Not Inter: the app downloads its own copy
// under that name, but the mock would only have it where it's installed (not on CI).
const FONT = "*{font-family:Arial,sans-serif!important} nextjs-portal{display:none}";
const TABS = {
  today: "today",
  tts: "table-tennis-singles",
  ttd: "table-tennis-doubles",
  cs: "carrom-singles",
  cd: "carrom-doubles",
  fd: "foosball-doubles",
};
const DESKTOP = { width: 1440, height: 1000 };
const PHONE = { width: 390, height: 844 };
const A4 = { width: 794, height: 1123 };

let browser: Browser;
let passed = 0;
const failed: string[] = [];
async function test(name: string, run: (page: Page) => Promise<void>, size = DESKTOP) {
  const context = await browser.newContext({ viewport: size, acceptDownloads: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  try {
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

async function open(page: Page, query = "", code = CODE) {
  const res = await page.goto(url(code, query), { waitUntil: "networkidle" });
  await page.addStyleTag({ content: FONT });
  return res!;
}
const tab = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Games" }).getByRole("button", { name, exact: true });
const day = (page: Page, name: string) =>
  page.getByRole("group", { name: "Day" }).getByRole("button", { name, exact: true });
const headings = (page: Page) =>
  page.locator("main section h3").evaluateAll((els) => els.map((e) => e.textContent!.trim()));
const list = (page: Page) => page.locator("main > section").nth(1);
const save = async (page: Page, name: string | RegExp) => {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name }).locator("visible=true").click(),
  ]);
  return { name: file.suggestedFilename(), csv: readFileSync((await file.path())!, "utf8") };
};
const rowsOf = (csv: string) => csv.trimEnd().split("\r\n").slice(1);

/** The PDF a person saves from the print dialog: page count and size in points. */
async function pdf(page: Page) {
  const bytes = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  const box = bytes.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/)!;
  return {
    pages: bytes.match(/\/Type\s*\/Page\b(?!s)/g)!.length,
    width: Number(box[1]),
    height: Number(box[2]),
  };
}
/** What goes on paper, laid out on screen at A4 so it can be measured. */
async function onPaper(page: Page) {
  await page.setViewportSize(A4);
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
}

/** A second tournament with only what a state needs. */
async function small(
  code: string,
  over: { startsOn?: string; endsOn?: string; endedAt?: Date; name?: string } = {},
) {
  const { startsOn = "2026-12-28", endsOn = "2026-12-31", name = "Small cup", ...rest } = over;
  const t = await db.tournament.create({
    data: {
      name,
      startsOn: new Date(startsOn),
      endsOn: new Date(endsOn),
      sports: ["TABLE_TENNIS"],
      shareCode: code,
      ...rest,
    },
  });
  const game = (data: object = {}) =>
    db.game.create({
      data: {
        tournamentId: t.id,
        sport: "TABLE_TENNIS",
        entryType: "SINGLES",
        status: "RUNNING",
        format: "KNOCKOUT",
        startsOn: t.startsOn,
        rules: newGameRules("TABLE_TENNIS"),
        ...data,
      },
    });
  return { t, game };
}

async function suite() {
  console.log("Same as the design");
  for (const [mock, size] of [
    ["Share-Fixtures", { width: 1440, height: 1700 }],
    ["M-Share-Fixtures", { width: 390, height: 2420 }],
  ] as const)
    for (const [key, game] of Object.entries(TABS))
      await test(
        `${mock}, ${game}`,
        async (page) => {
          await drawMock(page, mock, "", { tab: key });
          await page.addStyleTag({ content: FONT });
          const want = await texts(page);
          await open(page, `?game=${game}`);
          // The phone's tab row scrolls to the open tab; the mock's is drawn from its start.
          await page.locator("nav[aria-label=Games]").evaluate((n) => (n.scrollLeft = 0));
          assert.deepEqual(differences(want, await texts(page)), []);
        },
        size,
      );

  await test("Share-Print: Print this game is the A4 on the mock", async (page) => {
    await page.setViewportSize(A4);
    await drawMock(page, "Share-Print", `localhost:${PORT}/share/${CODE}`);
    await page.addStyleTag({ content: FONT });
    const want = await texts(page);
    await page.clock.install({ time: new Date(BOARD_NOW) });
    await open(page, `?game=${TABS.ttd}`);
    await onPaper(page);
    assert.deepEqual(differences(want, await texts(page)), []);
  });

  console.log("PDF");
  for (const [where, size] of [
    ["laptop", DESKTOP],
    ["phone", PHONE],
  ] as const)
    for (const game of Object.values(TABS))
      await test(
        `${game} from a ${where}: one A4 page`,
        async (page) => {
          await open(page, `?game=${game}`);
          const f = await pdf(page);
          assert.equal(f.pages, 1);
          assert.ok(Math.abs(f.width - 595) < 2 && Math.abs(f.height - 842) < 2, "A4");
        },
        size,
      );

  await test("the button prints, and the PDF is named after the game", async (page) => {
    await open(page, `?game=${TABS.cd}`);
    const title = await page.title();
    await page.evaluate(() => {
      window.print = () => {
        window.dispatchEvent(new Event("beforeprint"));
        document.body.dataset.printed = document.title;
        window.dispatchEvent(new Event("afterprint"));
      };
    });
    await page.getByRole("button", { name: "Print this game" }).locator("visible=true").click();
    assert.equal(
      await page.locator("body").getAttribute("data-printed"),
      "th-khel-mahakumbh-dec-2026-carrom-doubles-fixtures",
    );
    assert.equal(await page.title(), title, "the page gets its own title back");
  });

  await test("prints every day, whatever day is picked, and only this game", async (page) => {
    await open(page, `?game=${TABS.ttd}`);
    await day(page, "Wed 30").click();
    await onPaper(page);
    const sheet = await page.locator("[data-print-sheet]").innerText();
    for (const d of ["Mon 28 Dec", "Tue 29 Dec", "Wed 30 Dec", "Thu 31 Dec"])
      assert.match(sheet, new RegExp(d, "i"));
    assert.doesNotMatch(sheet, /Carrom|Foosball/);
    // Nothing of the screen goes on paper.
    assert.equal(await page.getByText("All days").isVisible(), false);
    assert.equal(await page.getByText("Sign in", { exact: true }).isVisible(), false);
  });

  await test("two tables: the place is printed; Today names the game too", async (page) => {
    await open(page, `?game=${TABS.cd}`);
    await onPaper(page);
    const sheet = page.locator("[data-print-sheet]");
    assert.match(await sheet.innerText(), /R16 2 · Carrom 2/);
    await page.emulateMedia({ media: "screen" });
    await tab(page, "Today").click();
    await onPaper(page);
    assert.match(await sheet.innerText(), /TT doubles · R16 1 · Table 1/);
    assert.match(await sheet.innerText(), /Carrom singles · R16 1 · Carrom 3/);
    const place = sheet.getByText("Carrom doubles · R16 1 · Carrom 1");
    assert.ok((await place.boundingBox())!.height < 20, "on one line");
  });

  console.log("Tabs and days");
  await test("opens on Today when something plays today", async (page) => {
    await open(page);
    assert.equal(await tab(page, "Today").getAttribute("aria-current"), "page");
    assert.equal(await page.getByRole("group", { name: "Day" }).count(), 0, "no days on Today");
    assert.deepEqual(await headings(page), ["Live now", "Today · Mon 28 Dec"]);
  });

  await test("a tab shows its game alone, and the address follows it", async (page) => {
    await open(page);
    await tab(page, "Foosball doubles").click();
    assert.equal(new URL(page.url()).search, "?game=foosball-doubles");
    const text = await list(page).innerText();
    assert.match(text, /Mihir & Priyank/);
    assert.doesNotMatch(text, /Kandarp & Dhrimil\n|Carrom|Table 1/);
    await page.reload();
    assert.equal(await tab(page, "Foosball doubles").getAttribute("aria-current"), "page");
  });

  await test("a day filters the list, and another tab starts from All days", async (page) => {
    await open(page, `?game=${TABS.ttd}`);
    await day(page, "Tue 29").click();
    assert.equal(await day(page, "Tue 29").getAttribute("aria-pressed"), "true");
    assert.deepEqual(await headings(page), ["Live now", "Tue 29 Dec"]);
    await tab(page, "Carrom doubles").click();
    assert.equal(await day(page, "All days").getAttribute("aria-pressed"), "true");
    await tab(page, "Foosball doubles").click();
    assert.equal(await day(page, "Today").count(), 0, "only days the game plays on");
  });

  for (const q of ["?game=nope", "?game=", "?game=today&game=x", "?game=%3Cscript%3E"])
    await test(`an address with ${q} still opens`, async (page) => {
      assert.equal((await open(page, q)).status(), 200);
      assert.equal(await tab(page, "Today").getAttribute("aria-current"), "page");
    });

  await test("works from the keyboard", async (page) => {
    await open(page);
    await tab(page, "Table Tennis singles").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    assert.equal(await tab(page, "Table Tennis doubles").getAttribute("aria-current"), "page");
  });

  console.log("CSV");
  await test("a game's CSV has that game only", async (page) => {
    await open(page, `?game=${TABS.ttd}`);
    const f = await save(page, "Download CSV · this game");
    assert.equal(f.name, "th-khel-mahakumbh-dec-2026-table-tennis-doubles-fixtures.csv");
    const rows = rowsOf(f.csv);
    assert.equal(rows.length, 10);
    assert.ok(rows.every((r) => r.startsWith("Table Tennis doubles,")));
    assert.match(rows[0]!, /Mon,28 Dec 2026|Mon.*6:00 pm.*Kandarp & Dhrimil,Piyush & Chirag,Done/);
  });
  await test("today's CSV has every game's matches today", async (page) => {
    await open(page);
    const f = await save(page, "Download CSV · today");
    assert.equal(f.name, "th-khel-mahakumbh-dec-2026-today-fixtures.csv");
    assert.equal(rowsOf(f.csv).length, 15);
  });
  await test("the footer still gives every game", async (page) => {
    await open(page);
    const f = await save(page, "Download all games (CSV)");
    assert.equal(f.name, "th-khel-mahakumbh-dec-2026-fixtures.csv");
    assert.equal(rowsOf(f.csv).length, 40);
  });
  await test(
    "both CSVs download on a phone",
    async (page) => {
      await open(page, `?game=${TABS.fd}`);
      assert.equal(rowsOf((await save(page, "CSV · this game")).csv).length, 7);
      assert.equal(rowsOf((await save(page, "All games (CSV)")).csv).length, 40);
    },
    PHONE,
  );
  await test("a game that isn't there is a 404", async (page) => {
    const get = (p: string) => page.request.get(`${ORIGIN}/share/${p}`).then((r) => r.status());
    assert.equal(await get(`${CODE}/fixtures.csv?game=chess`), 404);
    assert.equal(await get(`NoSuchCode000000000000/fixtures.csv?game=today`), 404);
  });

  console.log("Phone and tablet");
  for (const width of [320, 390, 768, 1024])
    await test(
      `nothing sticks out at ${width}px, and everything is 44px to tap`,
      async (page) => {
        for (const game of [TABS.today, TABS.cd]) {
          await open(page, `?game=${game}`);
          const wide = await page.evaluate(() => document.documentElement.scrollWidth);
          assert.ok(wide <= width, `${game} is ${wide}px wide`);
          const low = await page.locator("main button:visible, main a:visible").evaluateAll((els) =>
            els
              .filter((e) => {
                const r = e.getBoundingClientRect();
                const more = parseFloat(getComputedStyle(e, "::before").top) || 0;
                return r.height - 2 * Math.min(more, 0) < 44 || r.width < 44;
              })
              .map((e) => e.textContent),
          );
          assert.deepEqual(low, []);
        }
      },
      { width, height: 844 },
    );
  await test(
    "names aren't cut on a tablet",
    async (page) => {
      await open(page);
      const cut = await page
        .locator("main > section .truncate:visible")
        .evaluateAll((els) =>
          els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent),
        );
      assert.deepEqual(cut, []);
      assert.ok(await page.getByText("Vikas & Priyank").locator("visible=true").count());
    },
    { width: 768, height: 1024 },
  );
  await test(
    "the open tab is in view on a phone",
    async (page) => {
      await open(page, `?game=${TABS.fd}`);
      const box = (await tab(page, "Foosball doubles").boundingBox())!;
      assert.ok(box.x >= 0 && box.x + box.width <= 390, `at ${box.x}`);
      assert.equal(await page.evaluate(() => scrollY), 0, "the page itself didn't move");
    },
    PHONE,
  );

  console.log("Live");
  await test("a new score arrives by itself; the tab and day stay", async (page) => {
    await open(page, `?game=${TABS.ttd}`);
    await day(page, "Tue 29").click();
    const live = await db.match.findFirstOrThrow({
      where: { label: "R16 2", game: { sport: "TABLE_TENNIS", entryType: "DOUBLES" } },
    });
    const score = { games: [{ a: 11, b: 9 }], current: { a: 9, b: 8 } };
    await db.match.update({ where: { id: live.id }, data: { score } });
    await page.getByText("Round 2 · 9–8").waitFor({ timeout: 9000 });
    assert.equal(await day(page, "Tue 29").getAttribute("aria-pressed"), "true");
    assert.equal(await tab(page, "Table Tennis doubles").getAttribute("aria-current"), "page");
    // It ends: the live card goes, the result and the next match fill in.
    await db.match.update({
      where: { id: live.id },
      data: {
        status: "DONE",
        winnerEntryId: live.entryAId,
        score: { games: [...score.games, { a: 11, b: 8 }] },
      },
    });
    await page.getByText("Live now").waitFor({ state: "detached", timeout: 9000 });
    await day(page, "Today").click();
    assert.match(await list(page).innerText(), /2–0\s+Done/);
  });

  console.log("Private");
  await test("no surnames, emails, phones or links into the site", async (page) => {
    await open(page);
    const html = await (await page.request.get(url())).text();
    for (const secret of ["Surnamesen", "@techholding.co", "9876543210"])
      assert.ok(!html.includes(secret), secret);
    const links = await page
      .locator("a")
      .evaluateAll((els) => els.map((e) => e.getAttribute("href")!));
    assert.ok(
      links.every((l) => l === "/signin" || l.startsWith(`/share/${CODE}/fixtures.csv`)),
      links.join(" "),
    );
    assert.match(html, /name="robots" content="noindex/);
  });
  await test("an unknown or turned-off link says so", async (page) => {
    const off = "TurnedOffCode000000001";
    const { t } = await small(off);
    assert.equal((await open(page, "", off)).status(), 200);
    await db.tournament.update({ where: { id: t.id }, data: { shareCode: null } });
    for (const code of [off, "NoSuchCode000000000000", "short"]) {
      assert.equal((await open(page, "", code)).status(), 404);
      await page.getByText("This link doesn't work any more").waitFor();
    }
  });

  console.log("Other states");
  await test("two people with one first name are told apart, here and in the CSV", async (page) => {
    const code = "TwoRajsShareCode000001";
    const { game } = await small(code);
    const g = await game();
    await addMatch(g.id, "TABLE_TENNIS", "28|6:00|Zed Nava|Zed Lakha|Final|Table 1|DONE|4-11 6-11");
    await open(page, "?game=table-tennis-singles", code);
    assert.match(await list(page).innerText(), /Zed N\. vs Zed L\./);
    const bold = (n: string) =>
      page.locator("b:visible", { hasText: n }).evaluate((e) => getComputedStyle(e).fontWeight);
    assert.deepEqual([await bold("Zed N."), await bold("Zed L.")], ["500", "700"]);
    assert.match((await save(page, "Download CSV · this game")).csv, /Zed N\.,Zed L\.,Done/);
  });
  await test("no games yet", async (page) => {
    await small("NoGamesYetCode00000001");
    await open(page, "", "NoGamesYetCode00000001");
    await page.getByText("No games are set up yet.").waitFor();
    assert.equal(await page.getByRole("navigation", { name: "Games" }).count(), 0);
  });
  await test("fixtures not out: says when it starts, with nothing to export", async (page) => {
    const code = "FixturesNotOutCode0001";
    const { game } = await small(code);
    await game({ status: "NOT_SET_UP", format: null });
    await open(page, "?game=table-tennis-singles", code);
    assert.match(await list(page).innerText(), /Fixtures aren't out yet\. It starts Mon 28 Dec\./);
    assert.equal(await page.getByText(/this game/).count(), 0);
  });
  await test("before it starts: opens on the first game; Today says what's next", async (page) => {
    const code = "BeforeItStartsCode0001";
    const { game } = await small(code, { startsOn: "2027-01-04", endsOn: "2027-01-08" });
    const g = await game();
    const m = await addMatch(g.id, "TABLE_TENNIS", "28|6:00|Ada|Bea|Final|Table 1|UPCOMING");
    await db.match.update({
      where: { id: m.id },
      data: { scheduledAt: new Date("2027-01-04T12:30:00Z") },
    });
    await open(page, "", code);
    await page.getByText("Upcoming", { exact: true }).locator("visible=true").first().waitFor();
    assert.equal(await tab(page, "Table Tennis singles").getAttribute("aria-current"), "page");
    assert.deepEqual(await headings(page), ["Mon 4 Jan"]);
    await tab(page, "Today").click();
    await page
      .getByText("No matches today. The next is Mon 4 Jan, 6:00 pm.")
      .locator("visible=true")
      .waitFor();
  });
  await test("ended: no Today tab, results stay", async (page) => {
    const code = "EndedCupShareCode00001";
    const { game } = await small(code, { endedAt: new Date("2026-12-28T13:00:00Z") });
    const g = await game();
    await addMatch(g.id, "TABLE_TENNIS", "28|6:00|Ada|Bea|Final|Table 1|DONE|11-4 11-6");
    await open(page, "", code);
    await page.getByText("Ended", { exact: true }).waitFor();
    assert.equal(await tab(page, "Today").count(), 0);
    assert.match(await list(page).innerText(), /2–0\s+Done/);
  });
  await test("walkovers, retirements, no-shows, byes and no time yet", async (page) => {
    const code = "EveryStatusShareCode01";
    const { game } = await small(code);
    const g = await game();
    const add = (row: string, over?: object) => addMatch(g.id, "TABLE_TENNIS", row, over);
    const wo = await add("28|6:00|Ada|Bea|R16 1|Table 1|WALKOVER", {
      score: { games: [], walkover: { withdrew: "B" } },
    });
    await db.match.update({ where: { id: wo.id }, data: { winnerEntryId: wo.entryAId } });
    await add("28|6:30|Cid|Dee|R16 2|Table 1|WALKOVER", {
      score: { games: [], walkover: { withdrew: "BOTH" } },
    });
    await add("28|7:00|Eli|Fay|R16 3|Table 1|DONE|11-5 0-0", {
      score: { games: [{ a: 11, b: 5 }], retired: "B" },
    });
    await add("28|7:30|Gus|Hal|R16 4|Table 1|UPCOMING", {
      noShowAt: new Date("2026-12-28T14:10:00Z"),
    });
    await add("|||Ivy|R16 5||UPCOMING".replace("|||", "||Jon|"));
    const long = "Venkatanarasimharajuvaripeta";
    await add(`29|6:00|${long} & Bartholomew|Christopherson & Maximiliana|R16 6|Table 1|UPCOMING`);
    await open(page, "?game=table-tennis-singles", code);
    const text = await list(page).innerText();
    for (const words of [
      "Bea withdrew",
      "Neither turned up",
      "Fay couldn't continue",
      "Waiting for the organiser",
      "Time to be set",
    ])
      assert.ok(text.includes(words), words);
    assert.equal(await day(page, "No time yet").count(), 1);
    await page.setViewportSize({ width: 320, height: 800 });
    // A name longer than its column wraps instead of sliding under the status.
    const name = (await page.locator("b:visible", { hasText: long }).last().boundingBox())!;
    const chip = (await page.getByText("Upcoming").locator("visible=true").last().boundingBox())!;
    assert.ok(name.x + name.width <= chip.x, "the name stops before the status");
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 320);
    await onPaper(page);
    const sheet = await page.locator("[data-print-sheet]").innerText();
    assert.match(sheet, /Walkover/);
    assert.match(sheet, /Neither turned up/);
    const over = await page
      .locator("[data-print-sheet] span, [data-print-sheet] b")
      .evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().right > 735).length);
    assert.equal(over, 0, "long names stay inside the paper's margin");
    assert.equal((await pdf(page)).pages, 1);
  });
  await test("groups and everyone-plays-everyone name their format", async (page) => {
    const code = "GroupsLeagueShareCode1";
    const { game } = await small(code);
    const g = await game({ format: "GROUPS_THEN_KNOCKOUT" });
    await addMatch(g.id, "TABLE_TENNIS", "28|6:00|Ada|Bea|Group A|Table 1|UPCOMING", {
      stage: "GROUP",
      slot: 0,
    });
    const c = await game({
      sport: "CARROM",
      format: "ROUND_ROBIN_THEN_FINAL",
      rules: newGameRules("CARROM"),
    });
    await addMatch(c.id, "CARROM", "28|6:00|Cid|Dee||Carrom 1|UPCOMING", { stage: "GROUP" });
    await open(page, "?game=table-tennis-singles", code);
    const line = page.locator("h2:visible + p");
    assert.match(await line.innerText(), /^Groups, then knockout · groups 1 round, knockout best/);
    await tab(page, "Carrom singles").click();
    assert.match(await line.innerText(), /^Everyone plays everyone, top 2 in a final · pick the/);
  });
  await test("a long game prints on more pages, with margins and no cut rows", async (page) => {
    const code = "LongGameShareCode00001";
    const { game } = await small(code, { name: "TH Khel Mahakumbh 2026" });
    const g = await game();
    for (let i = 0; i < 48; i++)
      await addMatch(
        g.id,
        "TABLE_TENNIS",
        `${28 + Math.floor(i / 16)}|${6 + Math.floor((i % 16) / 4)}:${(i % 4) * 15 || "00"}|P${i}a|P${i}b|R64 ${i + 1}|Table 1|UPCOMING`,
      );
    await open(page, "?game=table-tennis-singles", code);
    assert.equal((await pdf(page)).pages, 2);
  });
}

async function main() {
  const at = process.env.DATABASE_URL ?? "";
  if (!at || !new URL(at).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  if ((await db.person.count()) || (await db.tournament.count()))
    throw Error("Use an empty test database.");
  await makeBoard();
  const server = spawn("node", ["node_modules/next/dist/bin/next", "dev", "-p", String(PORT)], {
    env: {
      ...process.env,
      NODE_ENV: "development",
      TEST_NOW: BOARD_NOW,
      NODE_OPTIONS: `--import ${new URL("./share-page/clock.mjs", import.meta.url).href}`,
      BETTER_AUTH_URL: ORIGIN,
      BETTER_AUTH_SECRET: "test-only-signing-key-for-disposable-database",
    },
    stdio: "ignore",
  });
  try {
    for (let i = 0; ; i++) {
      if (
        await fetch(url()).then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
      if (i > 90) throw Error("The test server didn't start.");
      await new Promise((r) => setTimeout(r, 1000));
    }
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    await suite();
    await browser.close();
  } finally {
    server.kill();
    await db.tournament.deleteMany();
    await db.person.deleteMany();
    await db.$disconnect();
  }
  console.log(`\nshare page: ${passed} passed, ${failed.length} failed`);
  if (failed.length) process.exitCode = 1;
}
main();
