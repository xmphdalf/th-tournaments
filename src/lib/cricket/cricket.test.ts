import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { markSeen, pickCard, slideOrder, withYear, type CricketCard } from "./cards";
import { DEFAULT_INTRO, cricketContent, hallLine } from "./content";
import { importProblems, linkPeople, type HistoryPlayer } from "./history";
import { scoreCard, type ScorePlayer } from "./score";
import { localYear } from "../format";

// A sample deck shaped like a real one: 19 cards, 6 of them about one star player.
const STAR = "Sam Rivera";
const DECK: CricketCard[] = [
  ...Array.from({ length: 13 }, (_, i) => ({ id: `c${i + 1}`, chip: "Moment", meta: "2024" })),
  ...Array.from({ length: 5 }, (_, i) => ({
    id: `s${i + 1}`,
    chip: "Moment",
    meta: "2025",
    star: STAR,
  })),
  {
    id: "race",
    chip: "Race for three",
    meta: "{year}",
    head: "Nobody has won three titles.",
    race: [{ n: STAR, t: ["2022 Blue", "2024 Red"] }],
    next: "{year}?",
    star: STAR,
  },
];

const ids = ["mine", ...DECK.map((c) => c.id)];
const stars = Object.fromEntries(DECK.map((c) => [c.id, c.star]));

describe("pickCard", () => {
  it("shows the viewer's own card on the first visit", () => {
    expect(pickCard(ids, stars, null, () => 0.5)).toEqual({
      id: "mine",
      memory: { seen: ["mine"] },
    });
  });

  it("shows every card once before any comes back, never two star cards in a row", () => {
    let memory = pickCard(ids, stars, null, Math.random).memory;
    const shown = ["mine"];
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
      expect(order[0]).toBe("mine");
      expect([...order].sort()).toEqual([...ids].sort());
      expect(memory).toEqual({ seen: ["mine"] });
    }
  });

  it("opens on an unseen card later, and shows unseen cards before seen ones", () => {
    const seen = ["mine", "c2", "c3", "s3"];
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
  name: "Alex Morgan",
  alsoCalled: [],
  email: "alex.morgan@example.com",
  emailConfirmed: true,
  rating: 79,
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

describe("importProblems", () => {
  it("passes a clean import", () => {
    expect(importProblems([player({}), player({ id: 2, name: "B", email: null })])).toEqual([]);
  });

  it("catches scores out of range, shared emails, bad emails and no players", () => {
    expect(importProblems([])).toHaveLength(1);
    const problems = importProblems([
      player({ rating: 101 }),
      player({ id: 2, name: "B" }),
      player({ id: 3, name: "C", email: "C@example.com" }),
    ]);
    expect(problems).toEqual([
      "Alex Morgan: rating 101 isn't a whole number from 0 to 100.",
      "B and Alex Morgan have the same email.",
      'C: "C@example.com" isn\'t a lower-case email.',
    ]);
  });
});

describe("linkPeople", () => {
  it("links by email or an earlier email, one history per person", () => {
    const links = linkPeople(
      [
        { id: 1, email: "a@example.com" },
        { id: 2, email: "old.b@example.com" },
        { id: 3, email: null },
        { id: 4, email: "nobody@example.com" },
      ],
      [
        { id: "pa", email: "A@example.com", emailAliases: [] },
        { id: "pb", email: "b@example.com", emailAliases: ["old.b@example.com"] },
      ],
    );
    expect([...links]).toEqual([
      [1, "pa"],
      [2, "pb"],
    ]);
  });
});

describe("scoreCard", () => {
  const base: ScorePlayer = player({});

  it("says how a new player gets a score", () => {
    const card = scoreCard(null);
    expect(card).toMatchObject({
      id: "mine",
      mine: true,
      chip: "Your Score",
      head: "No Score yet.",
      unit: "Your Score starts with your first match.",
    });
    expect(card.big).toBeUndefined();
  });

  it("uses the installation's name for the rating", () => {
    expect(scoreCard(null, "Club Rating")).toMatchObject({
      chip: "Your Club Rating",
      head: "No Club Rating yet.",
    });
    expect(scoreCard(base, "Club Rating").chip).toBe("Your Club Rating");
  });

  it("leads with batting when the runs outweigh the wickets", () => {
    expect(scoreCard(base)).toMatchObject({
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
    expect(scoreCard({ ...base, runs: 20, wickets: 9 }).unit).toBe(
      "Mostly your bowling: 9 wickets at an economy of 8.00.",
    );
  });

  it("says bat and ball when both count", () => {
    expect(scoreCard({ ...base, runs: 150, wickets: 6 }).unit).toBe(
      "Bat and ball: 150 runs and 6 wickets.",
    );
  });

  it("counts matches when there are no runs or wickets", () => {
    expect(scoreCard({ ...base, runs: 0, wickets: 0, matches: 1, seasons: 1 }).unit).toBe(
      "1 match over 1 season.",
    );
  });
});

describe("the current year on the cricket cards", () => {
  it("takes the year from the calendar day in the app time zone", () => {
    expect(localYear(new Date("2026-12-31T18:29:00Z"))).toBe(2026);
    expect(localYear(new Date("2026-12-31T18:31:00Z"))).toBe(2027);
  });

  it("fills the year into the race card and the score card", () => {
    const race = withYear(
      DECK.find((c) => c.id === "race")!,
      2026,
    );
    expect(race).toMatchObject({ meta: "2026", next: "2026?" });
    // The score card's last line names no year, so it never goes out of date (24 Dec).
    expect(withYear(scoreCard(player({})), 2026).foot).toBe("Play again and it moves.");
    expect(scoreCard(player({})).foot).not.toMatch(/\d{4}|\{year\}/);
  });

  it("leaves no fixed 2027 or unfilled year on any card", () => {
    for (const card of [...DECK, scoreCard(player({})), scoreCard(null)]) {
      const text = JSON.stringify(withYear(card, 2026));
      expect(text).not.toContain("2027");
      expect(text).not.toContain("{year}");
    }
  });
});

describe("an installation's cricket content (CRICKET_CARDS)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("is empty when nothing is set", () => {
    vi.stubEnv("CRICKET_CARDS", "");
    expect(cricketContent()).toEqual({ intro: DEFAULT_INTRO, cards: [], winners: [] });
    expect(DEFAULT_INTRO).not.toMatch(/\d{4}/); // names no year or event of its own
  });

  it("reads inline JSON or a file", () => {
    const json = JSON.stringify({
      cards: [{ id: "c1", chip: "Moment", meta: "2024", head: "A big hit." }],
      winners: [{ year: "2024", team: "Blue", result: "Beat Red by 4 runs" }],
    });
    vi.stubEnv("CRICKET_CARDS", json);
    expect(cricketContent().cards[0]).toMatchObject({ id: "c1", head: "A big hit." });
    expect(cricketContent().winners).toHaveLength(1);
    const file = path.join(mkdtempSync(path.join(tmpdir(), "cards-")), "cards.json");
    writeFileSync(file, json);
    vi.stubEnv("CRICKET_CARDS", file);
    expect(cricketContent().winners[0]!.team).toBe("Blue");
    expect(cricketContent().intro).toBe(DEFAULT_INTRO);
  });

  it("takes the installation's own line under the heading", () => {
    vi.stubEnv("CRICKET_CARDS", JSON.stringify({ intro: "  Coming for next season.  " }));
    expect(cricketContent()).toEqual({ intro: "Coming for next season.", cards: [], winners: [] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("CRICKET_CARDS", JSON.stringify({ intro: "  " }));
    expect(cricketContent().intro).toBe(DEFAULT_INTRO);
  });

  it("ignores content it can't read, and a card that takes the viewer's own id", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("CRICKET_CARDS", "{ not json");
    expect(cricketContent()).toEqual({ intro: DEFAULT_INTRO, cards: [], winners: [] });
    vi.stubEnv("CRICKET_CARDS", JSON.stringify({ cards: [{ id: "mine", chip: "x", meta: "y" }] }));
    expect(cricketContent().cards).toEqual([]);
    vi.stubEnv("CRICKET_CARDS", "/no/such/file.json");
    expect(cricketContent().cards).toEqual([]);
  });

  it("words the Hall of winners line from the count", () => {
    expect(hallLine(4)).toBe("Four years, four champions");
    expect(hallLine(1)).toBe("One year, one champion");
    expect(hallLine(12)).toBe("12 years, 12 champions");
  });
});

describe("score card with matches scored here (25 Dec)", () => {
  const history: ScorePlayer = {
    rating: 71,
    matches: 10,
    seasons: 2,
    runs: 200,
    ballsFaced: 150,
    highest: 40,
    highestNotOut: false,
    sixes: 12,
    wickets: 3,
    ballsBowled: 60,
    runsConceded: 70,
    catches: 4,
  };
  const here = {
    id: "p",
    matches: 2,
    innings: 2,
    runs: 55,
    ballsFaced: 30,
    notOuts: 1,
    highest: 45,
    highestNotOut: true,
    fours: 3,
    sixes: 4,
    wickets: 1,
    ballsBowled: 12,
    runsConceded: 20,
    best: { wickets: 1, runs: 10 },
    catches: 1,
    runOuts: 0,
    stumpings: 0,
    maidens: 0,
    thirties: 1,
    fifties: 0,
    ducks: 0,
    threeFors: 0,
  };

  it("adds them to the history's totals and keeps the rating", () => {
    const card = scoreCard(history, "Score", here);
    expect(card.big).toBe("71");
    expect(card.unit).toBe("Mostly your batting: 255 runs at a strike rate of 142.");
    expect(card.stats).toEqual([
      { v: "12", l: "matches" },
      { v: "45*", l: "best knock" },
      { v: "16", l: "sixes" },
    ]);
  });

  it("without history, shows what they've done here, not No Score yet", () => {
    const card = scoreCard(null, "Score", here);
    expect(card).toMatchObject({
      chip: "Your cricket",
      big: "55",
      unit: "runs and 1 wicket in 2 matches so far.",
    });
    expect(card.head).toBeUndefined();
    expect(card.stats?.[0]).toEqual({ v: "2", l: "matches" });
    expect(scoreCard(null, "Score", { ...here, matches: 0 }).unit).toBe(
      "Your Score starts with your first match.",
    );
  });
});
