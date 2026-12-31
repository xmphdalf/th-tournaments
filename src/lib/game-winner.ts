// Who won a game, for Home's Winners row (31 Dec). Pure: no database code.
import { computeStandings, type StandingsEntry, type StandingsMatch } from "@/lib/standings";

export type WinnerGame = {
  format: string | null;
  entries: readonly StandingsEntry[];
  matches: readonly (StandingsMatch & { label: string | null })[];
};

const finished = (s: StandingsMatch["status"]) => s === "DONE" || s === "WALKOVER";

/**
 * The entry that won the game, or null while it's still open. A game with a final is won by the
 * final's winner. Everyone plays everyone without a final is won by the top of the table once every
 * match that counts is finished, unless the top is still level (a play-off decides, §6). Groups on
 * their own have a winner per group, so the game has none.
 */
export function gameWinner(game: WinnerGame): string | null {
  const final = game.matches.find((m) => m.stage === "KNOCKOUT" && m.label === "Final");
  if (final) return finished(final.status) ? final.winnerEntryId : null;
  if (game.format !== "ROUND_ROBIN") return null;
  const table = game.matches.filter((m) => m.stage === "GROUP" && m.counts !== false);
  if (!table.length || table.some((m) => !finished(m.status))) return null;
  // Someone who withdrew keeps their results in the table, but can't win it (as for a final's place).
  const top = computeStandings([...game.entries], table).find((r) => !r.withdrawn);
  return top && top.tieWithNext !== "UNDECIDED" ? top.entryId : null;
}
