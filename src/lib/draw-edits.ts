/**
 * Hand edits to a game's draw after its fixtures exist (requirements §13, decided 8 Dec):
 * swap two players or pairs, add a match, delete a match, or redo the draw. Pure planning
 * here (tested); the writes are in src/components/admin/draw-writes.ts.
 */

export type DrawMatch = {
  id: string;
  stage: "GROUP" | "KNOCKOUT";
  status: "WAITING" | "UPCOMING" | "LIVE" | "DONE" | "WALKOVER";
  label: string | null;
  entryAId: string | null;
  entryBId: string | null;
  nextMatchId: string | null;
  /** Another match feeds this one (a later knockout round). */
  fed: boolean;
  /** Added by hand (a play-off or a friendly). */
  added: boolean;
  noShowAt: Date | null;
};

export const NOT_STARTED = new Set<DrawMatch["status"]>(["UPCOMING", "WAITING"]);

export type SwapChange = { id: string; entryAId: string | null; entryBId: string | null };

/**
 * Swap entries X and Y in a stage of the draw: every match of that stage not started yet
 * trades X for Y and Y for X, so each keeps the other's whole path (§13: "swap in the draw").
 * Refused once either has played (or is playing) in that stage, or for a match with an open
 * no-show (the no-show decision handles that one).
 */
export function planSwap(
  matches: DrawMatch[],
  stage: DrawMatch["stage"],
  x: string,
  y: string,
): { changes: SwapChange[] } | { error: string } {
  if (x === y) return { error: "Pick someone else to swap with." };
  const inStage = matches.filter((m) => m.stage === stage && !m.added);
  const involves = (m: DrawMatch, e: string) => m.entryAId === e || m.entryBId === e;
  const played = inStage.find(
    (m) => !NOT_STARTED.has(m.status) && (involves(m, x) || involves(m, y)),
  );
  if (played) {
    return {
      error:
        stage === "GROUP"
          ? "One of them has already played in the group stage, so the groups can't change now."
          : "One of them has already played in the knockout, so the draw can't change now.",
    };
  }
  const changes: SwapChange[] = [];
  const swap = (e: string | null) => (e === x ? y : e === y ? x : e);
  for (const m of inStage) {
    if (!involves(m, x) && !involves(m, y)) continue;
    if (m.noShowAt) return { error: "A no-show is open in one of their matches. Decide it first." };
    const a = swap(m.entryAId);
    const b = swap(m.entryBId);
    if (a !== null && a === b)
      return { error: "They play each other, so swapping changes nothing." };
    changes.push({ id: m.id, entryAId: a, entryBId: b });
  }
  if (!changes.length) return { error: "Neither has a match left to play in this stage." };
  return { changes };
}

/** Why a match can't be deleted, or null if it can (§13: not started, outside a bracket). */
export function whyNotDelete(
  m: Pick<DrawMatch, "status" | "added" | "stage" | "nextMatchId" | "fed">,
): string | null {
  if (!NOT_STARTED.has(m.status)) return "Only a match that hasn't started can be deleted.";
  if (!m.added && m.stage === "KNOCKOUT") {
    return "Knockout matches feed later rounds, so they can't be deleted. Use Redo the draw.";
  }
  if (m.nextMatchId || m.fed) return "This match feeds another one, so it can't be deleted.";
  return null;
}

/** Why the draw can't be redone, or null: only while nothing has been played. */
export function whyNotRedo(matches: Pick<DrawMatch, "status">[]): string | null {
  const started = matches.filter((m) => !NOT_STARTED.has(m.status)).length;
  if (!started) return null;
  return `${started} ${started === 1 ? "match has" : "matches have"} been played or started, so the draw can't be redone.`;
}

export type WithdrawMatch = {
  id: string;
  stage: "GROUP" | "KNOCKOUT";
  status: DrawMatch["status"];
  label: string | null;
  /** This entry's side in the match. */
  side: "A" | "B";
  opponentKnown: boolean;
};

export type WithdrawPlan =
  | { error: string }
  | { kind: "group"; played: number; total: number; keepPlayed: boolean; remaining: string[] }
  | { kind: "knockout"; matchId: string; label: string | null; side: "A" | "B" };

/**
 * Withdrawing from a whole game (requirements §9.4; the admin screen decided 9 Dec).
 * Groups or league: under half played → all their results leave the table; otherwise the
 * played results stay. Either way the matches left go to their opponents as walkovers.
 * Knockout: their next match becomes a walkover, once the opponent is known.
 */
export function planWithdraw(matches: WithdrawMatch[]): WithdrawPlan {
  if (matches.some((m) => m.status === "LIVE")) {
    return { error: "A match of theirs is being played. Finish it first." };
  }
  const open = (m: WithdrawMatch) => NOT_STARTED.has(m.status);
  const ko = matches.find((m) => m.stage === "KNOCKOUT" && open(m));
  if (ko) {
    if (!ko.opponentKnown) {
      return {
        error: `Their opponent in ${ko.label ?? "the next round"} isn't known yet. Withdraw them once it is.`,
      };
    }
    return { kind: "knockout", matchId: ko.id, label: ko.label, side: ko.side };
  }
  const group = matches.filter((m) => m.stage === "GROUP");
  const remaining = group.filter(open);
  if (!remaining.length) return { error: "They have no matches left to play in this game." };
  const played = group.filter((m) => m.status === "DONE").length;
  return {
    kind: "group",
    played,
    total: group.length,
    keepPlayed: played * 2 >= group.length,
    remaining: remaining.map((m) => m.id),
  };
}
