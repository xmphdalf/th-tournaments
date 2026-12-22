import { describe, expect, it } from "vitest";
import { matchGameOption, mutualPairs, parseCsv, parseRegistrations } from "./registrations";

const HEADER =
  "Timestamp,Full Name (Name Surname),Work email,Gender,Phone Number,Games,Table Tennis doubles partner,Carrom doubles partner,Pickleball partner,Own a box cricket team without playing?";

describe("parseCsv", () => {
  it("handles quotes, commas and CRLF", () => {
    expect(parseCsv('a,"b, c","d ""e"""\r\n1,2,3\r\n')).toEqual([
      ["a", "b, c", 'd "e"'],
      ["1", "2", "3"],
    ]);
  });
});

describe("matchGameOption", () => {
  it("maps form options to events", () => {
    expect(matchGameOption("Table Tennis (Doubles)")).toBe("TT_DOUBLES");
    expect(matchGameOption("Table Tennis (Singles)")).toBe("TT_SINGLES");
    expect(matchGameOption("Foosball")).toBe("FOOSBALL_SINGLES");
    expect(matchGameOption("Foosball (Singles)")).toBe("FOOSBALL_SINGLES");
    expect(matchGameOption("Foosball (Doubles)")).toBe("FOOSBALL_DOUBLES");
    expect(matchGameOption("Box Cricket")).toBe("CRICKET");
    expect(matchGameOption("Chess")).toBeNull();
  });
});

describe("parseRegistrations", () => {
  const csv = [
    HEADER,
    '2026/11/20 10:00,Rohan Kumar,rohan@techholding.co,M,900,"Table Tennis (Doubles), Foosball",Kabir,,,No',
    "2026/11/20 10:05,Kabir B,kabir@techholding.co,M,901,Table Tennis (Doubles),Dev,,,",
    "2026/11/20 10:06,Dev Mehta,dev@techholding.co,M,902,Table Tennis (Doubles),Kabir,,,",
    "2026/11/20 11:00,Priya Nair,priya@techholding.co,F,903,Carrom (Doubles),,,,",
    "2026/11/20 09:00,Harsh Patel,harsh.p@gmail.com,M,904,Foosball,,,,",
    '2026/11/21 09:00,Rohan Kumar,ROHAN@techholding.co,M,900,"Table Tennis (Doubles), Foosball, Carrom (Singles)",Kabir,,,No',
  ].join("\n");
  const r = parseRegistrations(csv, "techholding.co");

  it("keeps the latest submission per email", () => {
    expect(r.responses).toBe(6);
    expect(r.people).toHaveLength(5);
    expect(r.people.find((p) => p.email === "rohan@techholding.co")?.events).toContain(
      "CARROM_SINGLES",
    );
  });

  it("pairs people who name each other and flags the rest", () => {
    expect(r.pairs.TT_DOUBLES).toEqual([["kabir@techholding.co", "dev@techholding.co"]]);
    expect(r.issues.map((i) => `${i.name}:${i.kind}`)).toEqual(
      expect.arrayContaining([
        "Rohan Kumar:PAIR_CONFLICT",
        "Priya Nair:NO_PARTNER",
        "Harsh Patel:NOT_WORK_EMAIL",
      ]),
    );
  });

  it("matches every form question", () => {
    expect(r.columnMap.every((c) => c.field !== null)).toBe(true);
  });
});

describe("mutualPairs (import preview and set-up share it)", () => {
  const p = (id: string, name: string, partner: string | null) => ({
    id,
    name,
    email: `${name.toLowerCase().replace(" ", ".")}@techholding.co`,
    partner,
  });

  it("pairs people who name each other by name (any case, extra spaces) or by email", () => {
    const pairs = mutualPairs([
      p("r", "Rohan Gupta", "kabir  singh"),
      p("k", "Kabir Singh", "Rohan Gupta"),
      p("a", "Arjun Mehta", "dev.patel@techholding.co"),
      p("d", "Dev Patel", "Arjun Mehta"),
    ]);
    expect(pairs.map(([x, y]) => x.id + y.id)).toEqual(["rk", "ad"]);
  });

  it("doesn't pair one-sided picks, cycles or ambiguous first names", () => {
    expect(
      mutualPairs([
        p("z", "Zoya Sheikh", "Mihir Desai"),
        p("m", "Mihir Desai", null),
        p("n", "Nikhil Jain", "Tanvi Joshi"),
        p("t", "Tanvi Joshi", "Harsh Vora"),
        p("h", "Harsh Vora", "Nikhil Jain"),
      ]),
    ).toEqual([]);
    expect(
      mutualPairs([
        p("x", "Neha Joshi", "Isha"),
        p("i", "Isha Verma", "Neha"),
        p("j", "Isha Rao", null),
      ]),
    ).toEqual([]);
  });
});

describe("partner who didn't tick the game", () => {
  it("says they didn't sign up for it, not that they aren't on the form", () => {
    const csv = [
      HEADER,
      "2026/11/20 10:00,Kaushik R,kaushik@techholding.co,M,900,Table Tennis (Doubles),Harsh Vora,,,",
      "2026/11/20 10:05,Harsh Vora,harsh@techholding.co,M,901,Foosball,,,,",
    ].join("\n");
    const r = parseRegistrations(csv, "techholding.co");
    const issue = r.issues.find((i) => i.kind === "PARTNER_NOT_FOUND");
    expect(issue?.detail).toBe("Harsh Vora didn't sign up for Table Tennis doubles");
  });
});

describe("Foosball doubles", () => {
  it("reads the Foosball partner question and pairs people who name each other", () => {
    const csv = [
      "Timestamp,Full Name (Name Surname),Work email,Games,Foosball doubles partner",
      "2026/11/20 10:00,Riya Shah,riya@techholding.co,Foosball (Doubles),Kabir Mehta",
      "2026/11/20 10:05,Kabir Mehta,kabir@techholding.co,Foosball (Doubles),Riya Shah",
    ].join("\n");
    const r = parseRegistrations(csv, "techholding.co");
    expect(r.columnMap.map((c) => c.field)).toContain("partner_FOOSBALL_DOUBLES");
    expect(r.pairs.FOOSBALL_DOUBLES).toEqual([["riya@techholding.co", "kabir@techholding.co"]]);
  });
});
