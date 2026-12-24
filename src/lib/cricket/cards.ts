// The cricket "Coming soon" page (mocks: Cricket-Soon-2027, M-Cricket-Soon-2027,
// CricketCard, Cricket-Cards): the card shapes and how the slider orders them. The cards and the
// Hall of winners themselves are an installation's own content (src/lib/cricket/content.ts).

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
 * Stands for the current year (app time zone) in card words. The mocks said 2027; since 17 Dec
 * the current year is used everywhere, so it moves on by itself each January. withYear fills it in.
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

/** A past final on the Hall of winners. */
export type Winner = { year: string; team: string; result: string; potm?: string };

/** What a browser remembers between visits: the cards it has shown, newest last. */
export type CardMemory = { seen: string[] };

/**
 * Picks the card for this visit. The first visit shows the viewer's own score card. After that:
 * no card comes back until every card has been shown, never the same card twice in a row, and
 * two cards about the same star player not back to back when another card is left.
 * `random` returns a number in [0, 1).
 */
export function pickCard(
  ids: readonly string[],
  stars: Readonly<Record<string, string | undefined>>,
  memory: CardMemory | null,
  random: () => number,
  first = "mine",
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
 * The order of the cards for one visit of the slider (17 Dec). It opens on the card
 * pickCard chooses (the viewer's own card on a first visit, otherwise one not seen yet), then
 * every other card once: two cards about the same star player never back to back when another
 * card is left, and otherwise unseen cards before seen ones. `random` returns a number in [0, 1).
 */
export function slideOrder(
  ids: readonly string[],
  stars: Readonly<Record<string, string | undefined>>,
  memory: CardMemory | null,
  random: () => number,
  first = "mine",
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
