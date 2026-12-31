// The cricket "Coming soon" page (mocks: Cricket-Soon-2027, M-Cricket-Soon-2027,
// CricketCard, Cricket-Cards). Card words and numbers are copied from the CricketCard mock;
// they come from TH Box Tournament data on CricHeroes, 2022 to 2026 (2026 added on 31 Dec).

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
  /** A ranked list, e.g. the top 10 TH Scores: rank, name, value. */
  top?: readonly { r: string; n: string; v: string }[];
  points?: string[];
  /** Names a player who is on many cards, so two of their cards don't come back to back. */
  star?: string;
};

/**
 * Stands for the next tournament's year in card words (nextSeason): the current year, until that
 * year's tournament has been played. withYear fills it in.
 */
export const THIS_YEAR = "{year}";

/** The highest TH Score, on the "What is TH Score?" card and its scale. */
export const TOP_TH_SCORE = 96;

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

/**
 * The ten highest TH Scores among the people who signed up in 2026. These ten are the only scores
 * anyone but their owner sees (Mihir, 31 Dec). Copied from the same run as the imported scores.
 */
export const TOP_TEN: readonly { r: string; n: string; v: string }[] = [
  { r: "1", n: "Thakkar Harsh", v: "96" },
  { r: "2", n: "Harshvardhansinh Jadeja", v: "92" },
  { r: "3", n: "Tejas Chavda", v: "87" },
  { r: "4", n: "Ankush Sharma", v: "86" },
  { r: "5", n: "Mihir Lathiya", v: "78" },
  { r: "6", n: "Parthsingh Kshatriya", v: "77" },
  { r: "7", n: "Akshay Kher", v: "76" },
  { r: "8", n: "Karanveer Muqand Krishna", v: "70" },
  { r: "8", n: "Siddharth Shah", v: "70" },
  { r: "10", n: "Raj Lakhani", v: "67" },
];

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
    big: "78",
    unit: "runs off 24 balls. Never out.",
    who: "Thakkar Harsh batting to Harshvardhansinh Jadeja · 11 sixes",
    foot: "The other way round, Jadeja has 44 off 17 against Harsh, out once.",
    star: HARSH,
  },
  {
    id: "m10",
    chip: "Moment",
    meta: "2026 final",
    big: "61 : 59",
    unit: "The closest final yet",
    who: "Royal Strikers vs Regal Raptors",
    balls: [{ label: "Over 10", b: ["0", "0", "W", "2", "W"] }],
    foot: "Regal Raptors needed 5 off the last over. Anuj Patel gave 2 and took the last two wickets.",
  },
  {
    id: "m11",
    chip: "Moment",
    meta: "2026",
    big: "79",
    unit: "runs off 32 balls, the most in 2026",
    who: "Akshay Kher · 9 sixes · Regal Raptors",
    foot: "Player of the match twice on the way to the final.",
  },
  {
    id: "m12",
    chip: "Moment",
    meta: "2026 final",
    big: "3",
    unit: "wickets for 3 runs, in the final",
    who: "Anuj Patel · Royal Strikers",
    foot: "The best bowling in any final.",
  },
  {
    id: "m13",
    chip: "Moment",
    meta: "2026 semi-final",
    big: "27*",
    unit: "and 3 wickets in one semi-final",
    who: "Mihir Lathiya · Royal Strikers",
    list: [
      { l: "With the bat", r: "27* off 13 balls" },
      { l: "With the ball", r: "3 wickets for 12 runs" },
    ],
    foot: "Nobody else has made 25 and taken 3 wickets in a semi-final.",
  },
  {
    id: "m14",
    chip: "Moment",
    meta: "2026 league",
    big: "4",
    unit: "dismissals in his first match",
    who: "Samarth Shrivastava · Ruthless Empire",
    foot: "2 catches and 2 run outs. Nobody has more in one match.",
  },
  {
    id: "m15",
    chip: "Moment",
    meta: "2026 league",
    big: "3",
    unit: "wickets in the last over",
    who: "Nirav Khetani · Ruthless Empire",
    balls: [{ label: "Over 7", b: ["W", "1", "0", "wd", "W", "0", "RO"] }],
    foot: "Two caught, then a run out off the last ball. 2026 was his first tournament.",
  },
  {
    id: "d1",
    chip: "Did you know?",
    meta: "2022 to 2026",
    big: "787",
    unit: "sixes, and only 571 fours",
    bars: [
      { l: "Sixes", v: "787", p: 100 },
      { l: "Fours", v: "571", p: 73 },
    ],
  },
  {
    id: "d2",
    chip: "Did you know?",
    meta: "2022 to 2026",
    big: "45%",
    unit: "of all runs came from sixes",
    who: "787 sixes made 4,722 of the 10,433 runs.",
    bars: [
      { l: "Sixes", v: "4,722", p: 45 },
      { l: "Fours", v: "2,284", p: 22 },
      { l: "Everything else", v: "3,427", p: 33 },
    ],
    foot: "Everything else counts singles, extras and bonus runs.",
  },
  {
    id: "d3",
    chip: "Did you know?",
    meta: "2022 to 2026",
    big: "1 in 5",
    unit: "wickets is a run out",
    foot: "84 of the 422 wickets.",
  },
  {
    id: "d4",
    chip: "Did you know?",
    meta: "2022 to 2026",
    big: "1,369",
    unit: "bonus runs from the box rules",
    foot: "Penalty and bonus runs, on top of runs off the bat.",
  },
  {
    id: "d5",
    chip: "Did you know?",
    meta: "Sixes by year",
    big: "2023",
    unit: "was the biggest year, with 10 teams",
    bars: [
      { l: "2022", v: "165", p: 59 },
      { l: "2023", v: "278", p: 100 },
      { l: "2024", v: "195", p: 70 },
      { l: "2025", v: "93", p: 33 },
      { l: "2026", v: "56", p: 20 },
    ],
  },
  {
    id: "d6",
    chip: "Did you know?",
    meta: "2023 league",
    big: "1",
    unit: "hat-trick in five years",
    who: "Thakkar Harsh. Then he took a fourth in the same over.",
    balls: [{ label: "Over 3", b: ["wd", "W", "W", "W", "0", "0", "W"] }],
    star: HARSH,
  },
  {
    id: "d7",
    chip: "Did you know?",
    meta: "All years",
    big: "109",
    unit: "sixes, the most ever",
    bars: [
      { l: "Thakkar Harsh", v: "109", p: 100 },
      { l: "Ankush Sharma", v: "62", p: 57 },
      { l: "Harshvardhansinh Jadeja", v: "45", p: 41 },
    ],
    star: HARSH,
  },
  {
    id: "d8",
    chip: "Did you know?",
    meta: "All years",
    big: "12",
    unit: "player of the match awards",
    who: "Thakkar Harsh. Nobody else has more than 7.",
    bars: [
      { l: "Thakkar Harsh", v: "12", p: 100 },
      { l: "Ankush Sharma", v: "7", p: 58 },
    ],
    star: HARSH,
  },
  {
    id: "d9",
    chip: "Did you know?",
    meta: "Dot balls by year",
    big: "2 in 3",
    unit: "balls were dots in 2026. It goes up every year.",
    bars: [
      { l: "2022", v: "44%", p: 44 },
      { l: "2023", v: "51%", p: 51 },
      { l: "2024", v: "58%", p: 58 },
      { l: "2025", v: "59%", p: 59 },
      { l: "2026", v: "66%", p: 66 },
    ],
  },
  {
    id: "runs",
    chip: "Most runs",
    meta: "All years",
    big: "938",
    unit: "runs, the most ever",
    bars: [
      { l: "Thakkar Harsh", v: "938", p: 100 },
      { l: "Ankush Sharma", v: "635", p: 68 },
      { l: "Harshvardhansinh Jadeja", v: "390", p: 42 },
      { l: "Mihir Lathiya", v: "370", p: 39 },
      { l: "Tejas Chavda", v: "368", p: 39 },
    ],
    star: HARSH,
  },
  {
    id: "wickets",
    chip: "Most wickets",
    meta: "All years · signed up in 2026",
    big: "14",
    unit: "wickets, the most ever",
    bars: [
      { l: "Ankit Thakkar", v: "14", p: 100 },
      { l: "Mihir Lathiya", v: "13", p: 93 },
      { l: "Thakkar Harsh", v: "12", p: 86 },
      { l: "Tejas Chavda", v: "11", p: 79 },
      { l: "Anuj Patel", v: "10", p: 71 },
    ],
  },
  {
    id: "top10",
    chip: "Top 10",
    meta: "Signed up in 2026",
    head: "The top 10 TH Scores.",
    top: TOP_TEN,
    foot: "Your own score is on your TH Score card.",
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
    foot: `The top score is ${TOP_TH_SCORE}. Can anyone beat it?`,
  },
  {
    id: "race",
    chip: "Race for four",
    meta: THIS_YEAR,
    head: "Harsh has three titles.",
    race: [
      { n: "Thakkar Harsh", t: ["2022", "2024", "2026"] },
      { n: "Raj Navadiya", t: ["2025", "2026"] },
      { n: "Priyank Kotak", t: ["2023", "2024"] },
      { n: "Tejas Chavda", t: ["2022", "2023"] },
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
  {
    year: "2026",
    team: "Royal Strikers",
    result: "Beat Regal Raptors by 2 runs",
    potm: "Thakkar Harsh, player of the final",
  },
];

/**
 * The next tournament to play for: the current year (Mihir, 17 Dec), but the year after the last
 * winner once this year's has been played, so 2026 isn't "could be yours" next to its champions.
 */
export function nextSeason(currentYear: number): number {
  return Math.max(currentYear, Number(HALL_OF_WINNERS.at(-1)!.year) + 1);
}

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
