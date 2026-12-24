/**
 * An installation's own cricket content for the Coming soon page: the line under the heading, the
 * "Did you know" cards and the Hall of winners. Set CRICKET_CARDS to a JSON file's path, or to the
 * JSON itself:
 *   { "intro"?, "cards": [CricketCard, ...], "winners": [{ "year", "team", "result", "potm"? }, ...] }
 * Without it the page shows a plain line, only the viewer's own card and no Hall of winners.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { CricketCard, Winner } from "./cards";

const card = z.looseObject({ id: z.string().min(1), chip: z.string(), meta: z.string() });
const winner = z.object({
  year: z.string(),
  team: z.string(),
  result: z.string(),
  potm: z.string().optional(),
});
const content = z.object({
  intro: z.string().trim().min(1).optional(),
  cards: z.array(card).default([]),
  winners: z.array(winner).default([]),
});

export type CricketContent = { intro: string; cards: CricketCard[]; winners: Winner[] };

/** The line under "Cricket" when the installation sets none. */
export const DEFAULT_INTRO =
  "We’re still building this. While you wait, here’s something to hype you up.";
const EMPTY: CricketContent = { intro: DEFAULT_INTRO, cards: [], winners: [] };
let cached: { key: string; value: CricketContent } | null = null;

export function cricketContent(): CricketContent {
  const raw = process.env.CRICKET_CARDS?.trim() ?? "";
  if (cached?.key === raw) return cached.value;
  let value = EMPTY;
  if (raw) {
    try {
      // The file is the installation's, named at run time: nothing for the build to trace.
      const text = raw.startsWith("{")
        ? raw
        : readFileSync(
            /* turbopackIgnore: true */ path.resolve(/* turbopackIgnore: true */ raw),
            "utf8",
          );
      const parsed = content.parse(JSON.parse(text));
      value = {
        intro: parsed.intro ?? DEFAULT_INTRO,
        cards: parsed.cards as CricketCard[],
        winners: parsed.winners,
      };
      if (value.cards.some((c) => c.id === "mine")) {
        throw new Error('the card id "mine" is the viewer\'s own card');
      }
    } catch (e) {
      console.error(`CRICKET_CARDS ignored: ${e instanceof Error ? e.message : e}`);
      value = EMPTY;
    }
  }
  cached = { key: raw, value };
  return value;
}

const WORDS = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];

/** "Four years, four champions" for the Hall of winners. */
export function hallLine(winners: number): string {
  const n = WORDS[winners] ?? String(winners);
  const lower = WORDS[winners]?.toLowerCase() ?? String(winners);
  return `${n} ${winners === 1 ? "year" : "years"}, ${lower} ${winners === 1 ? "champion" : "champions"}`;
}
