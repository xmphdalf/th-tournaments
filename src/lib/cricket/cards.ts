// The cricket "Coming soon" page (mocks: Cricket-Soon-2027, M-Cricket-Soon-2027,
// CricketCard, Cricket-Cards). Card words and numbers are copied from the CricketCard mock;
// they come from four years of TH Box Tournament data on CricHeroes (2022 to 2025).

/** A ball in an over: a run count, "6", "W" (wicket), "RO" (run out) or "wd" (wide). */
export type Ball = string;

export type CricketCard = {
  id: string;
  chip: string;
  meta: string;
  /** The blue personal card. */
  mine?: boolean;
  big?: string;
  head?: string;
  unit?: string;
  who?: string;
  foot?: string;
  duel?: { n: string; s: string; sub: string }[];
  stats?: { v: string; l: string }[];
  balls?: { label: string; b: Ball[] }[];
  bars?: { l: string; v: string; p: number }[];
  list?: { l: string; r: string }[];
  race?: { n: string; t: string[] }[];
  /** The dashed chip after each race row, e.g. "2026?". */
  next?: string;
  scale?: boolean;
  points?: string[];
  /** Names a player who is on many cards, so two of their cards don't come back to back. */
  star?: string;
};

/**
 * Stands for the current year (app time zone) in card words. The mocks said 2027; Mihir asked on 17 Dec
 * for the current year everywhere, so it moves on by itself each January. withYear fills it in.
 */
export const THIS_YEAR = "{year}";

/** A card with THIS_YEAR filled in as `year`. */
export function withYear(card: CricketCard, year: number): CricketCard {
  const fill = (s: string) => s.replaceAll(THIS_YEAR, String(year));
  return {
    ...card,
    meta: fill(card.meta),
    ...(card.foot !== undefined && { foot: fill(card.foot) }),
    ...(card.next !== undefined && { next: fill(card.next) }),
  };
}

const HARSH = "Thakkar Harsh";

export const DECK: readonly CricketCard[] = [
  {
    id: "m1",
    chip: "Moment",
    meta: "2024 final",
    head: "Two hundreds in one final.",
    duel: [
      { n: "Harshvardhansinh Jadeja", s: "134*", sub: "40 balls · 17 sixes · Sword Swingers" },
      { n: "Thakkar Harsh", s: "120*", sub: "41 balls · 15 sixes · Invincible" },
    ],
    foot: "Sword Swingers made 178/3. Invincible chased it with no wicket lost and 9 balls to spare.",
    star: HARSH,
  },
  {
    id: "m2",
    chip: "Moment",
    meta: "Done twice",
    big: "5",
    unit: "sixes in a row",
    balls: [{ label: "", b: ["6", "6", "6", "6", "6"] }],
    list: [
      { l: "Harshvardhansinh Jadeja", r: "2024 final" },
      { l: "Ankush Sharma", r: "2023 league" },
    ],
  },
  {
    id: "m3",
    chip: "Moment",
    meta: "2023 league",
    big: "113*",
    unit: "off 33 balls",
    who: "Ankush Sharma · 14 sixes · Royal Challengers",
    foot: "The highest strike rate of any TH hundred: 342.",
  },
  {
    id: "m4",
    chip: "Moment",
    meta: "2023 league",
    big: "0",
    unit: "runs, 3 wickets, one over",
    who: "Ankit Thakkar · Jet Jaguars",
    balls: [{ label: "Over 3", b: ["W", "0", "W", "W", "0", "0"] }],
    foot: "Three wickets in four balls.",
  },
  {
    id: "m5",
    chip: "Moment",
    meta: "2024 league",
    big: "1",
    unit: "run in 12 balls, with 3 wickets",
    who: "Tejas Chavda · Super Kings",
    balls: [
      { label: "Over 1", b: ["0", "0", "W", "0", "0", "W"] },
      { label: "Over 6", b: ["0", "0", "0", "RO", "0", "wd", "W"] },
    ],
    foot: "The one run was a wide. RO is a run out.",
  },
  {
    id: "m6",
    chip: "Moment",
    meta: "2025 final",
    big: "4",
    unit: "wickets in the last over of the final",
    who: "Raj Navadiya bowled 3 of them · Ruthless Strikers",
    balls: [{ label: "Over 10", b: ["W", "1", "0", "W", "RO", "W"] }],
    foot: "Garuda Warriors ended on 94/7. Ruthless Strikers chased it and won the title.",
  },
  {
    id: "m7",
    chip: "Moment",
    meta: "2025 league",
    big: "57 : 56",
    unit: "Won by 1 run",
    who: "Ruthless Strikers vs Tech Titans",
    foot: "Player of the match: Shubham Singh.",
  },
  {
    id: "m8",
    chip: "Moment",
    meta: "2025",
    head: "Lost by 72. Then won the title.",
    who: "Ruthless Strikers vs Garuda Warriors",
    list: [
      { l: "League", r: "Garuda Warriors won by 72 runs" },
      { l: "Final", r: "Ruthless Strikers won by 5 wickets" },
    ],
  },
  {
    id: "m9",
    chip: "Moment",
    meta: "All years",
    big: "62",
    unit: "runs off 20 balls. Never out.",
    who: "Thakkar Harsh batting to Harshvardhansinh Jadeja · 9 sixes",
    foot: "The other way round, Jadeja has 44 off 17 against Harsh, out once.",
    star: HARSH,
  },
  {
    id: "d1",
    chip: "Did you know?",
    meta: "2022 to 2025",
    big: "731",
    unit: "sixes, and only 521 fours",
    bars: [
      { l: "Sixes", v: "731", p: 100 },
      { l: "Fours", v: "521", p: 71 },
    ],
  },
  {
    id: "d2",
    chip: "Did you know?",
    meta: "2022 to 2025",
    big: "46%",
    unit: "of all runs came from sixes",
    who: "731 sixes made 4,386 of the 9,560 runs.",
    bars: [
      { l: "Sixes", v: "4,386", p: 46 },
      { l: "Fours", v: "2,084", p: 22 },
      { l: "Everything else", v: "3,090", p: 32 },
    ],
    foot: "Everything else counts singles, extras and bonus runs.",
  },
  {
    id: "d3",
    chip: "Did you know?",
    meta: "2022 to 2025",
    big: "1 in 5",
    unit: "wickets is a run out",
    foot: "71 of the 355 wickets.",
  },
  {
    id: "d4",
    chip: "Did you know?",
    meta: "2022 to 2025",
    big: "1,217",
    unit: "bonus runs from the box rules",
    foot: "Penalty and bonus runs, on top of runs off the bat.",
  },
  {
    id: "d5",
    chip: "Did you know?",
    meta: "Sixes by year",
    big: "2023",
    unit: "was the biggest year",
    who: "10 teams, 278 sixes",
    bars: [
      { l: "2022", v: "165", p: 59 },
      { l: "2023", v: "278", p: 100 },
      { l: "2024", v: "195", p: 70 },
      { l: "2025", v: "93", p: 33 },
    ],
  },
  {
    id: "d6",
    chip: "Did you know?",
    meta: "2023 league",
    big: "1",
    unit: "hat-trick in four years",
    who: "Thakkar Harsh. Then he took a fourth in the same over.",
    balls: [{ label: "Over 3", b: ["wd", "W", "W", "W", "0", "0", "W"] }],
    star: HARSH,
  },
  {
    id: "d7",
    chip: "Did you know?",
    meta: "All years",
    big: "101",
    unit: "sixes, the most ever",
    bars: [
      { l: "Thakkar Harsh", v: "101", p: 100 },
      { l: "Ankush Sharma", v: "58", p: 57 },
      { l: "Harshvardhansinh Jadeja", v: "45", p: 45 },
    ],
    star: HARSH,
  },
  {
    id: "d8",
    chip: "Did you know?",
    meta: "All years",
    big: "11",
    unit: "player of the match awards",
    who: "Thakkar Harsh. Nobody else has more than 6.",
    bars: [
      { l: "Thakkar Harsh", v: "11", p: 100 },
      { l: "Ankush Sharma", v: "6", p: 55 },
    ],
    star: HARSH,
  },
  {
    id: "what",
    chip: "What is TH Score?",
    meta: "Coming to the auction",
    head: "One number, 0 to 100, built from every ball since 2022.",
    scale: true,
    points: [
      "It counts runs, wickets and catches, and who you did them against.",
      "Recent years and finals count more.",
      "Owners will see it at the auction.",
    ],
    foot: "The top score is 97. Can anyone beat it?",
  },
  {
    id: "race",
    chip: "Race for three",
    meta: THIS_YEAR,
    head: "Nobody has won three titles.",
    race: [
      { n: "Thakkar Harsh", t: ["2022 Power Hitters", "2024 Invincible"] },
      { n: "Tejas Chavda", t: ["2022 Power Hitters", "2023 Invincible Titans"] },
      { n: "Priyank Kotak", t: ["2023 Invincible Titans", "2024 Invincible"] },
    ],
    next: `${THIS_YEAR}?`,
    foot: "The auction decides who gets the chance.",
    star: HARSH,
  },
];

export const HALL_OF_WINNERS: readonly {
  year: string;
  team: string;
  result: string;
  potm?: string;
}[] = [
  {
    year: "2022",
    team: "Power Hitters",
    result: "Beat Spark Plugs by 30 runs",
    potm: "Thakkar Harsh, player of the final",
  },
  { year: "2023", team: "Invincible Titans", result: "Beat Jet Jaguars by 9 runs" },
  {
    year: "2024",
    team: "Invincible",
    result: "Beat Sword Swingers by 6 wickets",
    potm: "Thakkar Harsh, player of the final",
  },
  {
    year: "2025",
    team: "Ruthless Strikers",
    result: "Beat Garuda Warriors by 5 wickets",
    potm: "Harshvardhansinh Jadeja, player of the final",
  },
];

/** What a browser remembers between visits: the cards it has shown, newest last. */
export type CardMemory = { seen: string[] };

/**
 * Picks the card for this visit. The first visit shows the viewer's own TH Score card. After that:
 * no card comes back until every card has been shown, never the same card twice in a row, and
 * two cards about the same star player not back to back when another card is left.
 * `random` returns a number in [0, 1).
 */
export function pickCard(
  ids: readonly string[],
  stars: Readonly<Record<string, string | undefined>>,
  memory: CardMemory | null,
  random: () => number,
  first = "ts",
): { id: string; memory: CardMemory } {
  const seen = (memory?.seen ?? []).filter((id) => ids.includes(id));
  if (!memory) return { id: first, memory: { seen: [first] } };
  const last = memory.seen.at(-1);
  let left = ids.filter((id) => !seen.includes(id));
  let history = seen;
  if (left.length === 0) {
    // Every card has been shown: start a new round, but not with the card just shown.
    left = ids.filter((id) => id !== last);
    history = [];
  }
  const lastStar = last ? stars[last] : undefined;
  const fresh = lastStar ? left.filter((id) => stars[id] !== lastStar) : left;
  const choices = fresh.length > 0 ? fresh : left;
  const id = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))] ?? first;
  return { id, memory: { seen: [...history, id] } };
}

/**
 * The order of the cards for one visit of the slider (Mihir, 17 Dec). It opens on the card
 * pickCard chooses (the viewer's own card on a first visit, otherwise one not seen yet), then
 * every other card once: two cards about the same star player never back to back when another
 * card is left, and otherwise unseen cards before seen ones. `random` returns a number in [0, 1).
 */
export function slideOrder(
  ids: readonly string[],
  stars: Readonly<Record<string, string | undefined>>,
  memory: CardMemory | null,
  random: () => number,
  first = "ts",
): { order: string[]; memory: CardMemory } {
  const pick = pickCard(ids, stars, memory, random, first);
  const seen = new Set(pick.memory.seen);
  const order = [pick.id];
  let unseen = ids.filter((id) => id !== pick.id && !seen.has(id));
  let shown = ids.filter((id) => id !== pick.id && seen.has(id));
  while (unseen.length + shown.length > 0) {
    const lastStar = stars[order[order.length - 1]!];
    const notLast = (pool: string[]) => pool.filter((id) => !lastStar || stars[id] !== lastStar);
    // A player with more cards left than all the others goes next, so their cards can still be
    // kept apart to the end: first among the unseen cards, then among all that are left.
    const crowded = (pool: string[]) => {
      const counts = new Map<string, number>();
      for (const id of pool) {
        const star = stars[id];
        if (star) counts.set(star, (counts.get(star) ?? 0) + 1);
      }
      const hit = [...counts].find(([star, n]) => star !== lastStar && n > pool.length - n);
      return hit ? pool.filter((id) => stars[id] === hit[0]) : [];
    };
    const busy = crowded(unseen);
    const busyAll = busy.length > 0 ? busy : crowded([...unseen, ...shown]);
    const choices = [
      busyAll.filter((id) => unseen.includes(id)),
      busyAll,
      notLast(unseen),
      // A seen card goes between two cards about the same player rather than letting them touch.
      notLast(shown),
      unseen,
      shown,
    ].find((c) => c.length > 0)!;
    const id = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))]!;
    order.push(id);
    unseen = unseen.filter((x) => x !== id);
    shown = shown.filter((x) => x !== id);
  }
  return { order, memory: pick.memory };
}

/** The memory after `id` has been on screen: it counts as seen and is the last card shown. */
export function markSeen(memory: CardMemory, id: string): CardMemory {
  if (memory.seen.at(-1) === id) return memory;
  return { seen: [...memory.seen.filter((x) => x !== id), id] };
}
