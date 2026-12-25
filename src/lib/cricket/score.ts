import type { CricketCard } from "./cards";
import type { HistoryPlayer } from "./history";
import type { PlayerStats } from "./stats";

/** The numbers the score card needs, from the CricketPlayer table. */
export type ScorePlayer = Pick<
  HistoryPlayer,
  | "rating"
  | "matches"
  | "seasons"
  | "runs"
  | "ballsFaced"
  | "highest"
  | "highestNotOut"
  | "sixes"
  | "wickets"
  | "ballsBowled"
  | "runsConceded"
  | "catches"
>;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The blue "Your Score" card for a player, or the "No Score yet" card for everyone else. `name` is
 * what the installation calls the rating (CRICKET_SCORE_NAME, default "Score").
 */
export function scoreCard(
  history: ScorePlayer | null,
  name = "Score",
  /** Their matches scored in the app (25 Dec), added to the history's totals. */
  here: PlayerStats | null = null,
): CricketCard {
  const base = { id: "mine", chip: `Your ${name}`, meta: "Only you see this", mine: true } as const;
  const player = history && here?.matches ? withHere(history, here) : history;
  if (!player && here?.matches) {
    // Matches here but no past seasons (25 Dec): their numbers, not "No Score yet".
    const best = here.highest === null ? "–" : `${here.highest}${here.highestNotOut ? "*" : ""}`;
    return {
      ...base,
      chip: "Your cricket",
      big: String(here.runs),
      unit: `${here.runs === 1 ? "run" : "runs"} and ${plural(here.wickets, "wicket")} in ${plural(here.matches, "match", "matches")} so far.`,
      stats: [
        { v: String(here.matches), l: here.matches === 1 ? "match" : "matches" },
        { v: best, l: "best knock" },
        { v: String(here.wickets), l: here.wickets === 1 ? "wicket" : "wickets" },
      ],
      foot: `Your ${name} comes with a full season behind you.`,
    };
  }
  if (!player) {
    return {
      ...base,
      head: `No ${name} yet.`,
      unit: `Your ${name} starts with your first match.`,
      foot: "It’s built from every ball you play: runs, wickets, catches, and who you did it against.",
    };
  }
  const { runs, wickets } = player;
  const sr = player.ballsFaced ? Math.round((runs / player.ballsFaced) * 100) : null;
  const eco = player.ballsBowled
    ? ((player.runsConceded / player.ballsBowled) * 6).toFixed(2)
    : null;
  const best =
    player.highest === null ? null : `${player.highest}${player.highestNotOut ? "*" : ""}`;
  // A wicket is worth about 20 runs in a 10-over box game.
  const bowl = wickets * 20;
  let unit: string;
  let stats: { v: string; l: string }[];
  const matches = { v: String(player.matches), l: player.matches === 1 ? "match" : "matches" };
  if (runs === 0 && wickets === 0) {
    unit = `${plural(player.matches, "match", "matches")} over ${plural(player.seasons, "season")}.`;
    stats = [
      matches,
      { v: String(player.seasons), l: player.seasons === 1 ? "season" : "seasons" },
      { v: String(player.catches), l: player.catches === 1 ? "catch" : "catches" },
    ];
  } else if (runs >= bowl * 1.5 || wickets === 0) {
    unit = `Mostly your batting: ${plural(runs, "run")}${sr ? ` at a strike rate of ${sr}` : ""}.`;
    stats = [
      matches,
      { v: best ?? "0", l: "best knock" },
      { v: String(player.sixes), l: player.sixes === 1 ? "six" : "sixes" },
    ];
  } else if (bowl >= runs * 1.5 || runs === 0) {
    unit = `Mostly your bowling: ${plural(wickets, "wicket")}${eco ? ` at an economy of ${eco}` : ""}.`;
    stats = [
      matches,
      { v: String(wickets), l: wickets === 1 ? "wicket" : "wickets" },
      { v: eco ?? "–", l: "economy" },
    ];
  } else {
    unit = `Bat and ball: ${plural(runs, "run")} and ${plural(wickets, "wicket")}.`;
    stats = [
      matches,
      { v: best ?? "0", l: "best knock" },
      { v: String(wickets), l: wickets === 1 ? "wicket" : "wickets" },
    ];
  }
  return {
    ...base,
    big: String(player.rating),
    unit,
    stats,
    foot: "Play again and it moves.",
  };
}

/** The history's career totals plus the matches scored here. The rating itself is the history's. */
export function withHere(history: ScorePlayer, here: PlayerStats): ScorePlayer {
  const higher =
    here.highest !== null &&
    (history.highest === null ||
      here.highest > history.highest ||
      (here.highest === history.highest && here.highestNotOut && !history.highestNotOut));
  return {
    ...history,
    matches: history.matches + here.matches,
    runs: history.runs + here.runs,
    ballsFaced: history.ballsFaced + here.ballsFaced,
    highest: higher ? here.highest : history.highest,
    highestNotOut: higher ? here.highestNotOut : history.highestNotOut,
    sixes: history.sixes + here.sixes,
    wickets: history.wickets + here.wickets,
    ballsBowled: history.ballsBowled + here.ballsBowled,
    runsConceded: history.runsConceded + here.runsConceded,
    catches: history.catches + here.catches,
  };
}
