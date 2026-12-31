import { describe, expect, it } from "vitest";
import {
  DECK,
  HALL_OF_WINNERS,
  TOP_TEN,
  TOP_TH_SCORE,
  markSeen,
  nextSeason,
  pickCard,
  slideOrder,
  withYear,
} from "./cards";
import { importProblems, linkPeople, type HistoryPlayer } from "./history";
import { thScoreCard, type ThPlayer } from "./th-score";
import { istYear } from "../format";

const ids = ["ts", ...DECK.map((c) => c.id)];
const stars = Object.fromEntries(DECK.map((c) => [c.id, c.star]));

describe("pickCard", () => {
  it("shows the viewer's own card on the first visit", () => {
    expect(pickCard(ids, stars, null, () => 0.5)).toEqual({ id: "ts", memory: { seen: ["ts"] } });
  });

  it("shows every card once before any comes back, never two star cards in a row", () => {
    let memory = pickCard(ids, stars, null, Math.random).memory;
    const shown = ["ts"];
    for (let i = 1; i < ids.length; i++) {
      const pick = pickCard(ids, stars, memory, Math.random);
      const last = shown.at(-1)!;
      if (stars[last]) {
        const other = ids.some((id) => !shown.includes(id) && stars[id] !== stars[last]);
        if (other) expect(stars[pick.id]).not.toBe(stars[last]);
      }
      shown.push(pick.id);
      memory = pick.memory;
    }
    expect(new Set(shown).size).toBe(ids.length);
    const next = pickCard(ids, stars, memory, () => 0);
    expect(next.id).not.toBe(shown.at(-1));
    expect(next.memory.seen).toEqual([next.id]);
  });

  it("ignores cards it no longer has", () => {
    const pick = pickCard(["a", "b"], {}, { seen: ["gone", "a"] }, () => 0);
    expect(pick).toEqual({ id: "b", memory: { seen: ["a", "b"] } });
  });
});

/** True when two cards about the same star player sit back to back in `order`. */
function starsTouch(order: string[]) {
  return order.some((id, i) => i > 0 && !!stars[id] && stars[id] === stars[order[i - 1]!]);
}

describe("slideOrder", () => {
  it("opens on the viewer's own card on a first visit, then every card once", () => {
    for (let run = 0; run < 50; run++) {
      const { order, memory } = slideOrder(ids, stars, null, Math.random);
      expect(order[0]).toBe("ts");
      expect([...order].sort()).toEqual([...ids].sort());
      expect(memory).toEqual({ seen: ["ts"] });
    }
  });

  it("opens on an unseen card later, and shows unseen cards before seen ones", () => {
    const seen = ["ts", "m2", "m3", "d3"];
    for (let run = 0; run < 50; run++) {
      const { order } = slideOrder(ids, stars, { seen }, Math.random);
      expect(seen).not.toContain(order[0]);
      expect([...order].sort()).toEqual([...ids].sort());
      expect(order.slice(-seen.length).sort()).toEqual([...seen].sort());
    }
  });

  it("keeps two cards about the same player apart while another card is left", () => {
    for (let run = 0; run < 2000; run++) {
      const k = run % (ids.length + 1);
      const memory = k === 0 ? null : { seen: ids.slice(0, k) };
      expect(starsTouch(slideOrder(ids, stars, memory, Math.random).order)).toBe(false);
      const shuffled = [...ids].sort(() => Math.random() - 0.5).slice(0, k);
      expect(starsTouch(slideOrder(ids, stars, { seen: shuffled }, Math.random).order)).toBe(false);
    }
  });

  it("starts a new round once every card has been seen, not with the last one", () => {
    const seen = [...ids];
    const { order, memory } = slideOrder(ids, stars, { seen }, () => 0);
    expect(order[0]).not.toBe(seen.at(-1));
    expect(memory).toEqual({ seen: [order[0]] });
  });
});

describe("markSeen", () => {
  it("adds a card once and keeps the last card shown at the end", () => {
    expect(markSeen({ seen: ["a"] }, "b")).toEqual({ seen: ["a", "b"] });
    expect(markSeen({ seen: ["a", "b"] }, "a")).toEqual({ seen: ["b", "a"] });
    const same = { seen: ["a", "b"] };
    expect(markSeen(same, "b")).toBe(same);
  });
});

const player = (p: Partial<HistoryPlayer>): HistoryPlayer => ({
  id: 1,
  name: "Mihir Lathiya",
  alsoCalled: [],
  email: "mihir.lathiya@techholding.co",
  emailConfirmed: true,
  thScore: 79,
  matches: 16,
  seasons: 3,
  runs: 318,
  innings: 15,
  ballsFaced: 190,
  highest: 61,
  highestNotOut: true,
  fours: 20,
  sixes: 36,
  wickets: 8,
  ballsBowled: 120,
  runsConceded: 160,
  catches: 4,
  runOuts: 1,
  stumpings: 0,
  titles: 0,
  playerOfMatch: 2,
  battingHand: "RHB",
  bowlingStyle: null,
  ...p,
});

describe("top 10", () => {
  it("is ten people, highest first, tied ranks shared, starting at the top score", () => {
    const scores = TOP_TEN.map((t) => Number(t.v));
    expect(TOP_TEN).toHaveLength(10);
    expect(scores[0]).toBe(TOP_TH_SCORE);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(TOP_TEN.map((t) => Number(t.r))).toEqual(scores.map((s) => scores.indexOf(s) + 1));
  });

  it("doesn't tell someone on it that only they see their score", () => {
    expect(thScoreCard(player({})).meta).toBe("You're in the top 10");
    expect(thScoreCard(player({ name: "Someone Else" })).meta).toBe("Only you see this");
    expect(thScoreCard(null).meta).toBe("Only you see this");
  });
});

describe("importProblems", () => {
  it("passes a clean import", () => {
    expect(importProblems([player({}), player({ id: 2, name: "B", email: null })])).toEqual([]);
  });

  it("catches scores out of range, shared emails, bad emails and no players", () => {
    expect(importProblems([])).toHaveLength(1);
    const problems = importProblems([
      player({ thScore: 101 }),
      player({ id: 2, name: "B" }),
      player({ id: 3, name: "C", email: "C@techholding.co" }),
    ]);
    expect(problems).toEqual([
      "Mihir Lathiya: TH Score 101 isn't a whole number from 0 to 100.",
      "B and Mihir Lathiya have the same email.",
      'C: "C@techholding.co" isn\'t a lower-case email.',
    ]);
  });
});

describe("linkPeople", () => {
  it("links by email or an earlier email, one history per person", () => {
    const links = linkPeople(
      [
        { id: 1, email: "a@techholding.co" },
        { id: 2, email: "old.b@techholding.co" },
        { id: 3, email: null },
        { id: 4, email: "nobody@techholding.co" },
      ],
      [
        { id: "pa", email: "A@techholding.co", emailAliases: [] },
        { id: "pb", email: "b@techholding.co", emailAliases: ["old.b@techholding.co"] },
      ],
    );
    expect([...links]).toEqual([
      [1, "pa"],
      [2, "pb"],
    ]);
  });
});

describe("thScoreCard", () => {
  const base: ThPlayer = player({});

  it("says how a new player gets a score", () => {
    const card = thScoreCard(null);
    expect(card).toMatchObject({ id: "ts", mine: true, head: "No TH Score yet." });
    expect(card.big).toBeUndefined();
  });

  it("leads with batting when the runs outweigh the wickets", () => {
    expect(thScoreCard(base)).toMatchObject({
      big: "79",
      unit: "Mostly your batting: 318 runs at a strike rate of 167.",
      stats: [
        { v: "16", l: "matches" },
        { v: "61*", l: "best knock" },
        { v: "36", l: "sixes" },
      ],
    });
  });

  it("leads with bowling when the wickets outweigh the runs", () => {
    expect(thScoreCard({ ...base, runs: 20, wickets: 9 }).unit).toBe(
      "Mostly your bowling: 9 wickets at an economy of 8.00.",
    );
  });

  it("says bat and ball when both count", () => {
    expect(thScoreCard({ ...base, runs: 150, wickets: 6 }).unit).toBe(
      "Bat and ball: 150 runs and 6 wickets.",
    );
  });

  it("counts matches when there are no runs or wickets", () => {
    expect(thScoreCard({ ...base, runs: 0, wickets: 0, matches: 1, seasons: 1 }).unit).toBe(
      "1 match over 1 season.",
    );
  });
});

describe("the next tournament's year on the cricket cards", () => {
  it("is the current year until that year's tournament has its winner", () => {
    const last = Number(HALL_OF_WINNERS.at(-1)!.year);
    expect(nextSeason(last)).toBe(last + 1);
    expect(nextSeason(last + 1)).toBe(last + 1);
    expect(nextSeason(last + 2)).toBe(last + 2);
  });

  it("lists every winner once, oldest first", () => {
    const years = HALL_OF_WINNERS.map((h) => Number(h.year));
    expect(years).toEqual(years.map((_, i) => years[0]! + i));
  });

  it("takes the year from the IST calendar day", () => {
    expect(istYear(new Date("2026-12-31T18:29:00Z"))).toBe(2026);
    expect(istYear(new Date("2026-12-31T18:31:00Z"))).toBe(2027);
  });

  it("fills the year into the race card and the TH Score card", () => {
    const race = withYear(
      DECK.find((c) => c.id === "race")!,
      2026,
    );
    expect(race).toMatchObject({ meta: "2026", next: "2026?" });
    expect(withYear(thScoreCard(player({})), 2026).foot).toBe("Play in 2026 and it moves.");
  });

  it("leaves no fixed 2027 or unfilled year on any card", () => {
    for (const card of [...DECK, thScoreCard(player({})), thScoreCard(null)]) {
      const text = JSON.stringify(withYear(card, 2026));
      expect(text).not.toContain("2027");
      expect(text).not.toContain("{year}");
    }
  });
});
