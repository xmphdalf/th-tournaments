import { describe, expect, it } from "vitest";
import {
  defaultClosesAt,
  eventsFor,
  firstName,
  gameStatus,
  localInstant,
  newSignupCode,
  pairsByEvent,
  safeNext,
  SIGNUP_CODE,
  signupState,
  sixPmLocal,
  slackMessage,
  type SignupPerson,
} from "./rules";

const person = (id: string, name: string, events: SignupPerson["events"]): SignupPerson => ({
  id,
  name,
  email: `${id}@techholding.co`,
  aliases: [],
  events,
});

describe("closing time", () => {
  it("is 6 pm IST the day before the tournament", () => {
    expect(defaultClosesAt("2026-12-28").toISOString()).toBe("2026-12-27T12:30:00.000Z");
    expect(defaultClosesAt("2027-01-01").toISOString()).toBe("2026-12-31T12:30:00.000Z");
    expect(sixPmLocal("2026-12-27")).toEqual(localInstant("2026-12-27", 18 * 60));
    expect(localInstant("2026-12-27", 0).toISOString()).toBe("2026-12-26T18:30:00.000Z");
  });
});

describe("signupState", () => {
  const t = {
    signupCode: "abc234",
    signupClosesAt: new Date("2026-12-27T12:30:00Z"),
    startsOn: new Date("2026-12-28T00:00:00Z"),
    endsOn: new Date("2026-12-31T00:00:00Z"),
    endedAt: null,
  };
  it("is open until the closing time, then closed", () => {
    expect(signupState(t, new Date("2026-12-27T12:29:00Z"))).toBe("OPEN");
    expect(signupState(t, new Date("2026-12-27T12:30:00Z"))).toBe("CLOSED");
  });
  it("has no link without a code, and closes when the tournament ends", () => {
    expect(signupState({ ...t, signupCode: null }, new Date("2026-12-20"))).toBe("NONE");
    expect(signupState({ ...t, endedAt: new Date("2026-12-20") }, new Date("2026-12-20"))).toBe(
      "CLOSED",
    );
  });
});

describe("codes and links", () => {
  it("makes short codes the link accepts", () => {
    for (let i = 0; i < 50; i++) {
      const c = newSignupCode();
      expect(c).toMatch(SIGNUP_CODE);
      expect(c).not.toMatch(/[01ilo]/);
    }
  });
  it("only sends sign-in back to sign-up pages", () => {
    expect(safeNext("/join/abc234")).toBe("/join/abc234");
    expect(safeNext("/join/abc234/done")).toBe("/join/abc234/done");
    expect(safeNext("/join/request/cmabc1234567890")).toBe("/join/request/cmabc1234567890");
    expect(safeNext("https://evil.example/join/abc234")).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/admin")).toBe("/");
    expect(safeNext("/join/abc234/../../admin")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});

describe("Slack message", () => {
  it("names the tournament, sports, link and closing time", () => {
    expect(
      slackMessage({
        name: "TH Khel Mahakumbh 2026",
        dates: "28 – 31 Dec",
        sports: ["TABLE_TENNIS", "CARROM"],
        link: "https://th.example/join/abc234",
        closesAt: new Date("2026-12-27T12:30:00Z"),
      }),
    ).toBe(
      "TH Khel Mahakumbh 2026 is on, 28 to 31 Dec. Table Tennis and Carrom. Sign up on one page, it takes a minute: https://th.example/join/abc234. Sign-ups close Sun 27 Dec, 6 pm.",
    );
  });
});

describe("events and names", () => {
  it("offers both kinds for Table Tennis and Carrom, and no cricket", () => {
    expect(eventsFor(["TABLE_TENNIS", "PICKLEBALL", "CRICKET"])).toEqual([
      "TT_SINGLES",
      "TT_DOUBLES",
      "PICKLEBALL_DOUBLES",
    ]);
    expect(eventsFor(["FOOSBALL"])).toEqual(["FOOSBALL_SINGLES", "FOOSBALL_DOUBLES"]);
    expect(firstName("Rohan Mehta")).toBe("Rohan");
    expect(firstName("rohan@techholding.co")).toBe("rohan");
  });
});

describe("pairs and game status", () => {
  const ada = person("ada", "Ada Shah", [
    { event: "TT_DOUBLES", partnerText: "bea@techholding.co" },
    { event: "TT_SINGLES", partnerText: null },
  ]);
  const bea = person("bea", "Bea Rao", [
    { event: "TT_DOUBLES", partnerText: "ada@techholding.co" },
  ]);
  const cid = person("cid", "Cid Jain", [
    { event: "TT_DOUBLES", partnerText: "bea@techholding.co" },
  ]);
  const dee = person("dee", "Dee Iyer", [{ event: "TT_DOUBLES", partnerText: null }]);
  const pairs = pairsByEvent([ada, bea, cid, dee]);
  const requests = [
    {
      id: "r1",
      event: "TT_DOUBLES" as const,
      fromId: "cid",
      toId: "bea",
      toEmail: "bea@techholding.co",
    },
  ];
  const nameOf = (id: string | null, email: string) =>
    [ada, bea, cid, dee].find((p) => p.id === id)?.name ?? email;
  const status = (me: string, event: "TT_DOUBLES" | "TT_SINGLES") =>
    gameStatus({ me, event, pairs, requests, nameOf });

  it("pairs two people only when each names the other, by email", () => {
    expect(pairs.get("TT_DOUBLES")?.get("ada")?.id).toBe("bea");
    expect(pairs.get("TT_DOUBLES")?.get("bea")?.id).toBe("ada");
    expect(pairs.get("TT_DOUBLES")?.has("cid")).toBe(false);
  });
  it("shows In, Waiting for X and Looking", () => {
    expect(status("ada", "TT_SINGLES")).toEqual({ kind: "SINGLES" });
    expect(status("ada", "TT_DOUBLES")).toEqual({
      kind: "PAIRED",
      partner: { id: "bea", name: "Bea Rao" },
    });
    expect(status("cid", "TT_DOUBLES")).toEqual({
      kind: "WAITING",
      requestId: "r1",
      partner: { id: "bea", name: "Bea Rao" },
    });
    expect(status("dee", "TT_DOUBLES")).toEqual({ kind: "LOOKING" });
  });
  it("finds a partner by an old email too", () => {
    const old = { ...bea, email: "bea.new@techholding.co", aliases: ["bea@techholding.co"] };
    expect(pairsByEvent([ada, old]).get("TT_DOUBLES")?.get("ada")?.id).toBe("bea");
  });
});
