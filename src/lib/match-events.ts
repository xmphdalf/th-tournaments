import { z } from "zod";

/** Body of POST /api/matches/:matchId/events. One scorer action = one append-only MatchEvent. */
export const EventInput = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("START"),
    mode: z.enum(["SIMPLE", "DETAILED"]),
    first: z.enum(["A", "B"]).optional(),
  }),
  z.object({ type: z.literal("POINT"), side: z.enum(["A", "B"]) }),
  z.object({
    type: z.literal("ROUND"),
    winner: z.enum(["A", "B"]),
    points: z.number().int().min(1).max(12).optional(),
    coinsLeft: z.number().int().min(0).max(9).optional(),
    queenCoveredByWinner: z.boolean().optional(),
    foulsA: z.number().int().min(0).optional(),
    foulsB: z.number().int().min(0).optional(),
  }),
  z.object({ type: z.literal("MODE_CHANGE"), mode: z.enum(["SIMPLE", "DETAILED"]) }),
  z.object({ type: z.literal("UNDO") }),
  z.object({ type: z.literal("RETIRE"), side: z.enum(["A", "B"]) }),
  z.object({
    type: z.literal("NO_SHOW"),
    missing: z
      .array(z.enum(["A", "B"]))
      .min(1)
      .max(2),
  }),
  z.object({ type: z.literal("PUBLISH") }),
]);

export type EventInput = z.infer<typeof EventInput>;
