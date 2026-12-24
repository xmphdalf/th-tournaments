import "./setup-env";
// Run against an empty, migrated test database with npm run test:backend.
// Sign-up link (17 Dec): sign up, partner requests (accept, decline, switch, cancel by the
// person who asked), withdraw, organiser tools, a CSV upload over a link sign-up, and closing.
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { createTournament, importRegistrations } from "../src/lib/backend/tournaments";
import { pairsByEvent } from "../src/lib/signup/rules";
import {
  getAdminSignups,
  getHomeSignup,
  getSignupForm,
  getSignupTournament,
} from "../src/lib/signup/queries";
import {
  addByOrganiser,
  answerRequest,
  cancelRequest,
  ensurePerson,
  pairByOrganiser,
  saveSignup,
  setSignupLink,
  withdrawSignup,
  type SignupInput,
} from "../src/lib/signup/writes";
import type { EventKey } from "../src/lib/import/registrations";
import type { Prisma } from "../src/generated/prisma/client";

const EMAILS = ["ada", "bea", "cid", "dee", "eve", "fay", "gus", "hal", "ivy"].map(
  (n) => `${n}@example.com`,
);

async function run() {
  if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test"))
    throw Error("Use a dedicated *_test database.");
  if ((await db.person.count()) || (await db.tournament.count()))
    throw Error("Use an empty test database.");

  const t = await createTournament({
    name: "Sign-up test · Dec 2099",
    startsOn: "2099-12-28",
    endsOn: "2099-12-31",
    events: ["TT_SINGLES", "TT_DOUBLES", "CARROM_DOUBLES"],
  });
  const tx = <T>(fn: (x: Prisma.TransactionClient) => Promise<T>) => db.$transaction(fn);
  try {
    const link = await tx((x) =>
      setSignupLink(x, {
        tournamentId: t.id,
        closesAt: new Date(Date.now() + 86_400_000),
        askPhone: true,
      }),
    );
    assert.match(link.signupCode!, /^[a-z0-9]{6}$/);
    const page = await getSignupTournament(link.signupCode!);
    assert.equal(page?.state, "OPEN");
    // Cricket is Coming soon in every new tournament, though it's never a ticked sport: the form
    // shows its greyed-out row, as the home page and Manage count it (24 Dec).
    assert.equal(page?.cricketSoon, true, "the form shows cricket, coming soon");
    assert.ok(!("games" in page!), "the form's tournament keeps its shape");
    assert.deepEqual(page?.events, [
      "TT_SINGLES",
      "TT_DOUBLES",
      "CARROM_SINGLES",
      "CARROM_DOUBLES",
    ]);

    // Only allowed emails sign up; a first sign-up makes the person row.
    await assert.rejects(
      tx((x) => ensurePerson(x, { email: "someone@gmail.com", name: "Someone" })),
      /example\.com/,
    );
    const person = (email: string, name: string) => tx((x) => ensurePerson(x, { email, name }));
    const ada = await person("ADA@example.com", "Ada Shah");
    assert.equal(ada.email, "ada@example.com");

    const form = (games: SignupInput["games"], extra: Partial<SignupInput> = {}): SignupInput => ({
      name: extra.name ?? "x",
      phone: null,
      gender: null,
      games,
      awayDays: [],
      note: null,
      ...extra,
    });
    const save = (personId: string, f: SignupInput) =>
      tx((x) => saveSignup(x, { tournamentId: t.id, personId, form: f }));
    const pending = (fromId: string) =>
      db.partnerRequest.findMany({ where: { tournamentId: t.id, fromId, status: "PENDING" } });
    const pairs = async (event: EventKey) => {
      const regs = await db.registration.findMany({
        where: { tournamentId: t.id },
        include: { person: true },
      });
      return pairsByEvent(
        regs.map((r) => ({
          id: r.personId,
          name: r.person.name,
          email: r.person.email,
          aliases: r.person.emailAliases,
          events: r.events as SignupPerson["events"],
        })),
      ).get(event)!;
    };
    type SignupPerson = Parameters<typeof pairsByEvent>[0][number];

    // Ada invites Bea by email before Bea has signed up; days away outside the dates are dropped.
    await save(
      ada.id,
      form(
        [
          { event: "TT_SINGLES", partner: null },
          { event: "TT_DOUBLES", partner: { email: "bea@example.com" } },
        ],
        { name: "Ada Shah", phone: "98765 43210", awayDays: ["2099-12-29", "2100-01-05"] },
      ),
    );
    const adaReg = await db.registration.findUniqueOrThrow({
      where: { tournamentId_personId: { tournamentId: t.id, personId: ada.id } },
      include: { games: true },
    });
    assert.equal(adaReg.source, "LINK");
    assert.deepEqual(
      adaReg.awayDays.map((d) => d.toISOString().slice(0, 10)),
      ["2099-12-29"],
    );
    assert.equal(adaReg.games.length, 2, "a game row for each ticked game");
    assert.equal(
      (await db.person.findUniqueOrThrow({ where: { id: ada.id } })).phone,
      "98765 43210",
    );
    const [invite] = await pending(ada.id);
    assert.equal(invite?.toId, null);
    assert.equal(invite?.toEmail, "bea@example.com");

    // Bea signs up: the invite is now hers, and accepting pairs them by the form's rule.
    const bea = await person("bea@example.com", "Bea Rao");
    assert.equal(
      (await db.partnerRequest.findUniqueOrThrow({ where: { id: invite!.id } })).toId,
      bea.id,
    );
    const beaForm = await getSignupForm(page!, {
      personId: bea.id,
      name: "Bea Rao",
      email: bea.email,
    });
    assert.equal(beaForm.incoming.length, 1);
    assert.equal((await getHomeSignup(bea.id, bea.email))?.incoming[0]?.from.name, "Ada Shah");
    await tx((x) => answerRequest(x, { requestId: invite!.id, personId: bea.id, accept: true }));
    assert.equal((await pairs("TT_DOUBLES")).get(ada.id)?.id, bea.id);
    const beaGames = await db.registrationGame.findMany({
      where: { registration: { personId: bea.id } },
    });
    assert.deepEqual(
      beaGames.map((g) => g.partnerText),
      ["ada@example.com"],
      "game set-up sees the partner too",
    );

    // Cid asks Bea, who keeps Ada: Cid's request is declined and Cid has no partner.
    const cid = await person("cid@example.com", "Cid Jain");
    await save(cid.id, form([{ event: "TT_DOUBLES", partner: { personId: bea.id } }]));
    const [cidAsk] = await pending(cid.id);
    await tx((x) => answerRequest(x, { requestId: cidAsk!.id, personId: bea.id, accept: false }));
    assert.equal(
      (await db.partnerRequest.findUniqueOrThrow({ where: { id: cidAsk!.id } })).status,
      "DECLINED",
    );
    assert.equal((await pairs("TT_DOUBLES")).get(bea.id)?.id, ada.id);

    // Cid asks Dee, then withdraws the request (17 Dec). Only Cid may withdraw it.
    const dee = await person("dee@example.com", "Dee Iyer");
    await save(dee.id, form([{ event: "TT_DOUBLES", partner: null }]));
    await save(cid.id, form([{ event: "TT_DOUBLES", partner: { personId: dee.id } }]));
    const [cidToDee] = await pending(cid.id);
    assert.equal(cidToDee?.toId, dee.id);
    await assert.rejects(
      tx((x) => cancelRequest(x, { requestId: cidToDee!.id, personId: dee.id })),
    );
    await tx((x) => cancelRequest(x, { requestId: cidToDee!.id, personId: cid.id }));
    assert.equal(
      (await db.partnerRequest.findUniqueOrThrow({ where: { id: cidToDee!.id } })).status,
      "CANCELLED",
    );
    await assert.rejects(
      tx((x) => answerRequest(x, { requestId: cidToDee!.id, personId: dee.id, accept: true })),
    );

    // Dee asks Ada, who switches: Ada and Dee pair, Bea goes back to looking, the old ask ends.
    await save(dee.id, form([{ event: "TT_DOUBLES", partner: { personId: ada.id } }]));
    const [deeAsk] = await pending(dee.id);
    await tx((x) => answerRequest(x, { requestId: deeAsk!.id, personId: ada.id, accept: true }));
    const tt = await pairs("TT_DOUBLES");
    assert.equal(tt.get(ada.id)?.id, dee.id);
    assert.equal(tt.has(bea.id), false);
    assert.equal(
      (await db.partnerRequest.findUniqueOrThrow({ where: { id: invite!.id } })).status,
      "ENDED",
    );

    // Two people who pick each other are paired on the second save, with no request left open.
    const eve = await person("eve@example.com", "Eve Das");
    const fay = await person("fay@example.com", "Fay Nair");
    await save(eve.id, form([{ event: "CARROM_DOUBLES", partner: { personId: fay.id } }]));
    await save(fay.id, form([{ event: "CARROM_DOUBLES", partner: { personId: eve.id } }]));
    assert.equal((await pairs("CARROM_DOUBLES")).get(eve.id)?.id, fay.id);
    assert.equal((await pending(eve.id)).length + (await pending(fay.id)).length, 0);

    // Organiser tools: add someone (no partners), then pair two people who are waiting.
    const gus = await person("gus@example.com", "Gus Pal");
    await tx((x) =>
      addByOrganiser(x, { tournamentId: t.id, personId: gus.id, events: ["TT_DOUBLES"] }),
    );
    assert.equal(
      (await db.registration.findFirstOrThrow({ where: { personId: gus.id } })).source,
      "ADMIN",
    );
    await assert.rejects(
      tx((x) =>
        addByOrganiser(x, { tournamentId: t.id, personId: gus.id, events: ["TT_DOUBLES"] }),
      ),
      /already/,
    );
    await tx((x) =>
      pairByOrganiser(x, { tournamentId: t.id, event: "TT_DOUBLES", a: bea.id, b: gus.id }),
    );
    assert.equal((await pairs("TT_DOUBLES")).get(gus.id)?.id, bea.id);
    const admin = await getAdminSignups(t.id);
    const ttRow = admin?.byGame.find((g) => g.event === "TT_DOUBLES");
    assert.equal(ttRow?.waiting, 1, "only Cid is still waiting in TT doubles");

    // Withdraw: Hal signs up and leaves; nothing of theirs stays.
    const hal = await person("hal@example.com", "Hal Roy");
    await save(hal.id, form([{ event: "TT_DOUBLES", partner: { personId: cid.id } }]));
    await tx((x) => withdrawSignup(x, { tournamentId: t.id, personId: hal.id }));
    assert.equal(await db.registration.count({ where: { personId: hal.id } }), 0);
    assert.equal((await pending(hal.id)).length, 0);

    // A newer form answer replaces a link sign-up (latest wins) and marks it CSV.
    const csv = [
      "Timestamp,Full Name,Email,Games,Table Tennis doubles partner",
      `2099-12-01T10:00:00Z,Cid Jain,cid@example.com,"TT singles,TT doubles",`,
    ].join("\n");
    await importRegistrations(t.id, ada.id, { fileName: "late.csv", csv, preview: false });
    const cidReg = await db.registration.findFirstOrThrow({
      where: { personId: cid.id },
      include: { games: true },
    });
    assert.equal(cidReg.source, "CSV");
    assert.equal(cidReg.games.length, 2);

    // A game that's set up can't be added or dropped from the link.
    await db.game.updateMany({
      where: { tournamentId: t.id, sport: "TABLE_TENNIS", entryType: "SINGLES" },
      data: { status: "RUNNING" },
    });
    await assert.rejects(save(dee.id, form([{ event: "TT_SINGLES", partner: null }])), /set up/i);
    await assert.rejects(
      tx((x) => withdrawSignup(x, { tournamentId: t.id, personId: ada.id })),
      /set up/i,
    );

    // Older registrations (before 8 Dec, the seed, people added on a game's page) have game rows
    // but no saved form answers. The link reads the rows, and never touches a set-up game's row.
    const ivy = await person("ivy@example.com", "Ivy Sen");
    const ttSingles = await db.game.findFirstOrThrow({
      where: { tournamentId: t.id, sport: "TABLE_TENNIS", entryType: "SINGLES" },
    });
    const ivyReg = await db.registration.create({
      data: {
        tournamentId: t.id,
        personId: ivy.id,
        submittedAt: new Date("2099-11-01"),
        events: [],
        games: { create: { gameId: ttSingles.id, partnerText: "kept" } },
      },
    });
    // Cricket isn't on the form, and its game is running: it stays, and the form still saves.
    const cricket = await db.game.update({
      where: {
        tournamentId_sport_entryType: { tournamentId: t.id, sport: "CRICKET", entryType: "TEAM" },
      },
      data: { status: "RUNNING" },
    });
    await db.registrationGame.create({ data: { registrationId: ivyReg.id, gameId: cricket.id } });
    assert.equal(
      (await getSignupTournament(link.signupCode!))?.cricketSoon,
      false,
      "no Coming soon row once cricket is running",
    );
    const ivyForm = await getSignupForm(page!, {
      personId: ivy.id,
      name: "Ivy Sen",
      email: ivy.email,
    });
    assert.deepEqual(ivyForm.ticked, ["TT_SINGLES"]);
    assert.equal(ivyForm.rows.find((r) => r.event === "TT_SINGLES")?.locked, true);
    await assert.rejects(
      save(ivy.id, form([{ event: "CARROM_DOUBLES", partner: null }])),
      /set up/i,
    );
    await save(
      ivy.id,
      form([
        { event: "TT_SINGLES", partner: null },
        { event: "CARROM_DOUBLES", partner: null },
      ]),
    );
    const ivyRows = await db.registrationGame.findMany({ where: { registrationId: ivyReg.id } });
    assert.equal(
      ivyRows.find((r) => r.gameId === ttSingles.id)?.partnerText,
      "kept",
      "the running game's row stays as it was",
    );
    assert.equal(ivyRows.length, 3);
    assert.ok(
      ivyRows.some((r) => r.gameId === cricket.id),
      "cricket stays",
    );

    // Closed: no more changes from the link.
    await db.tournament.update({
      where: { id: t.id },
      data: { signupClosesAt: new Date(Date.now() - 60_000) },
    });
    await assert.rejects(save(dee.id, form([{ event: "TT_DOUBLES", partner: null }])), /closed/);
    assert.equal(await getHomeSignup(ada.id, ada.email), null);
    console.log("signup integration: ok");
  } finally {
    await db.tournament.delete({ where: { id: t.id } });
    await db.person.deleteMany({ where: { email: { in: EMAILS } } });
  }
}
run().finally(() => db.$disconnect());
