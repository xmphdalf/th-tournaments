import { describe, expect, it } from "vitest";
import { parseSubmittedAt, planImport } from "./plan";

const HEADER =
  "Timestamp,Full Name (Name Surname),Work email,Gender,Phone Number,Games,Table Tennis doubles partner,Carrom doubles partner,Pickleball partner,Own a box cricket team without playing?";

const csv = [
  HEADER,
  '2026/11/20 10:00:00 AM GMT+5:30,Rohan Kumar,rohan@techholding.co,M,900,"Table Tennis (Doubles), Foosball",Kabir,,,No',
  "2026/11/20 10:05:00 AM GMT+5:30,Kabir Bose,kabir@techholding.co,M,901,Table Tennis (Doubles),Rohan,,,",
  "2026/11/20 10:06:00 AM GMT+5:30,Dev Mehta,dev@techholding.co,M,902,Table Tennis (Doubles),,,,Yes",
  "2026/11/20 11:00:00 AM GMT+5:30,Priya Nair,priya@techholding.co,F,903,Carrom (Singles),,,,",
  "2026/11/20 09:00:00 AM GMT+5:30,Harsh Patel,harsh.p@gmail.com,M,904,Foosball,,,,",
  "not a date,No Time,notime@techholding.co,M,905,Foosball,,,,",
  "2026/11/20 09:00:00 AM GMT+5:30,,noname@techholding.co,M,906,Foosball,,,,",
  "2026/11/22 09:00:00 AM GMT+5:30,Priya Nair,PRIYA@techholding.co,F,903,Carrom (Singles),,,,",
].join("\n");

describe("parseSubmittedAt", () => {
  it("reads Google's format and treats a time with no zone as IST", () => {
    const z = parseSubmittedAt("2026/11/30 10:15:30 AM GMT+5:30");
    expect(z?.toISOString()).toBe("2026-11-30T04:45:30.000Z");
    expect(parseSubmittedAt("2026/11/30 10:15:30")?.toISOString()).toBe(z?.toISOString());
    expect(parseSubmittedAt("2026-11-30T04:45:30Z")?.toISOString()).toBe(z?.toISOString());
    expect(parseSubmittedAt("soon")).toBeNull();
    expect(parseSubmittedAt("")).toBeNull();
  });
});

describe("planImport", () => {
  const plan = planImport(csv, "techholding.co");

  it("keeps one person per email and the latest submission", () => {
    expect(plan.responses).toBe(8);
    expect(plan.people.map((p) => p.email).sort()).toEqual([
      "dev@techholding.co",
      "harsh.p@gmail.com",
      "kabir@techholding.co",
      "priya@techholding.co",
      "rohan@techholding.co",
    ]);
    expect(
      plan.people.find((p) => p.email === "priya@techholding.co")?.submittedAt.toISOString(),
    ).toBe("2026-11-22T03:30:00.000Z");
  });

  it("lists bad rows instead of failing the file", () => {
    expect(plan.badRows).toEqual([
      { email: "notime@techholding.co", name: "No Time (row 7)", reason: "No valid timestamp" },
      { email: "noname@techholding.co", name: "noname@techholding.co (row 8)", reason: "No name" },
    ]);
  });

  it("carries the ticked games with the partner as typed", () => {
    const rohan = plan.people.find((p) => p.email === "rohan@techholding.co");
    expect(rohan?.games).toEqual([
      { event: "TT_DOUBLES", partnerText: "Kabir" },
      { event: "FOOSBALL_SINGLES", partnerText: null },
    ]);
    expect(rohan?.cricketOwner).toBe(false);
    expect(plan.cricketOwners).toBe(1);
  });

  it("summarises each event with pairs and rows that need a look", () => {
    const by = Object.fromEntries(plan.summary.map((s) => [s.event, s]));
    expect(by.TT_DOUBLES).toEqual({ event: "TT_DOUBLES", signedUp: 3, pairs: 1, needLook: 1 });
    expect(by.FOOSBALL_SINGLES).toMatchObject({ signedUp: 2, pairs: 0, needLook: 0 });
    expect(by.CARROM_SINGLES).toMatchObject({ signedUp: 1 });
    expect(plan.issues.map((i) => i.kind)).toContain("NOT_WORK_EMAIL");
  });
});
