import type { Sport } from "@/generated/prisma/client";
import { z } from "zod";
import * as tt from "./table-tennis";
import * as pb from "./pickleball";
import * as fb from "./foosball";
import * as carrom from "./carrom";
import type { GameScore } from "./types";

export const overrides = z.object({
  target: z.number().int().min(2).max(100).optional(),
  deciderCap: z.number().int().min(2).max(150).optional(),
});
export type Overrides = z.infer<typeof overrides>;
export function gameWinner(sport: Sport, score: GameScore, decider: boolean, rules: Overrides) {
  switch (sport) {
    case "TABLE_TENNIS":
      return tt.isGameWon(score, rules.target);
    case "PICKLEBALL":
      return pb.isGameWon(score, rules.target);
    case "CARROM":
      return carrom.isGameWon(score, rules.target);
    case "FOOSBALL":
      return fb.isGameWon(score, decider, rules.target, rules.deciderCap);
    default:
      return null;
  }
}
// A submitted final score must be reachable in one legal last rally (or board).
export function finishedWinner(sport: Sport, score: GameScore, decider: boolean, rules: Overrides) {
  const winner = gameWinner(sport, score, decider, rules);
  if (!winner) return null;
  const key = winner === "A" ? "a" : "b";
  const before = { ...score, [key]: Math.max(0, score[key] - (sport === "CARROM" ? 12 : 1)) };
  return gameWinner(sport, before, decider, rules) ? null : winner;
}
