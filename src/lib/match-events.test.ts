import { describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { AdminEventInput, appendMatchEvent, EventInput, toReducerEvent } from "./match-events";
import { ScoringError } from "./scoring/reduce";

type Row = { seq: number; type: string; payload: unknown; byId: string; createdAt: Date };
type M = {
  id: string;
  bestOf: number;
  entryAId: string | null;
  entryBId: string | null;
  nextMatchId: string | null;
  nextSide: "A" | "B" | null;
  status?: string;
  winnerEntryId?: string | null;
  score?: unknown;
  events: Row[];
};

/** In-memory stand-in for the few Prisma calls appendMatchEvent makes. */
function fakeTx(matches: M[], sport = "TABLE_TENNIS") {
  const byId = (id: string) => matches.find((m) => m.id === id);
  const tx = {
    match: {
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
        const m = byId(where.id);
        if (!m) throw new Error("not found");
        return { ...m, game: { sport } };
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const m = byId(where.id);
        return m ? { ...m, _count: { events: m.events.length } } : null;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<M> }) => {
        Object.assign(byId(where.id)!, data);
      },
    },
    matchEvent: {
      create: async ({ data }: { data: Row & { matchId: string } }) => {
        byId(data.matchId)!.events.push(data);
      },
    },
  };
  return tx as unknown as Prisma.TransactionClient;
}

const qf = (): M => ({
  id: "qf1",
  bestOf: 1,
  entryAId: "ananya",
  entryBId: "rohan",
  nextMatchId: "sf1",
  nextSide: "A",
  events: [],
});
const sf = (): M => ({
  id: "sf1",
  bestOf: 3,
  entryAId: null,
  entryBId: "kaushik",
  nextMatchId: null,
  nextSide: null,
  status: "WAITING",
  events: [],
});

describe("EventInput", () => {
  it("accepts the scorer events and rejects admin ones", () => {
    expect(EventInput.parse({ type: "GAME_END" })).toEqual({ type: "GAME_END" });
    expect(EventInput.safeParse({ type: "WALKOVER", withdrew: "A" }).success).toBe(false);
    expect(EventInput.safeParse({ type: "RESET" }).success).toBe(false);
    expect(AdminEventInput.parse({ type: "RESET" })).toEqual({ type: "RESET" });
    expect(EventInput.safeParse({ type: "POINT", side: "C" }).success).toBe(false);
    expect(EventInput.safeParse({ type: "ROUND", winner: "A", points: 13 }).success).toBe(false);
    expect(AdminEventInput.parse({ type: "WALKOVER", withdrew: "B" })).toEqual({
      type: "WALKOVER",
      withdrew: "B",
    });
  });

  it("reads a stored row back for the reducer", () => {
    const at = new Date();
    expect(
      toReducerEvent({ seq: 3, type: "UNDO", payload: { undoesSeq: 2 }, createdAt: at }),
    ).toEqual({
      type: "UNDO",
      undoesSeq: 2,
      seq: 3,
      at,
    });
    expect(toReducerEvent({ seq: 4, type: "PUBLISH", payload: null, createdAt: at })).toEqual({
      type: "PUBLISH",
      seq: 4,
      at,
    });
    expect(toReducerEvent({ seq: 5, type: "RESET", payload: null, createdAt: at })).toEqual({
      type: "RESET",
      seq: 5,
      at,
    });
  });
});

describe("appendMatchEvent", () => {
  it("numbers events, stores UNDO with its target and writes the projection", async () => {
    const m = qf();
    const tx = fakeTx([m, sf()]);
    await appendMatchEvent(tx, "qf1", "neha", { type: "START", mode: "SIMPLE" });
    await appendMatchEvent(tx, "qf1", "neha", { type: "POINT", side: "A" });
    const r = await appendMatchEvent(tx, "qf1", "neha", { type: "UNDO" });
    expect(m.events.map((e) => [e.seq, e.type])).toEqual([
      [1, "START"],
      [2, "POINT"],
      [3, "UNDO"],
    ]);
    expect(m.events[2]!.payload).toEqual({ undoesSeq: 2 });
    expect(r.score?.current).toEqual({ a: 0, b: 0 });
    expect(m).toMatchObject({ status: "LIVE", winnerEntryId: null });
  });

  it("rejects a step that isn't allowed and stores nothing", async () => {
    const m = qf();
    const tx = fakeTx([m]);
    await expect(appendMatchEvent(tx, "qf1", "neha", { type: "PUBLISH" })).rejects.toThrow(
      ScoringError,
    );
    expect(m.events).toHaveLength(0);
  });

  it("on publish sets the winner and fills the next match's side", async () => {
    const m = qf();
    const next = sf();
    const tx = fakeTx([m, next]);
    await appendMatchEvent(tx, "qf1", "neha", { type: "START", mode: "SIMPLE" });
    for (let i = 0; i < 11; i++)
      await appendMatchEvent(tx, "qf1", "neha", { type: "POINT", side: "A" });
    const r = await appendMatchEvent(tx, "qf1", "neha", { type: "PUBLISH" });
    expect(r).toMatchObject({ status: "DONE", winnerEntryId: "ananya" });
    expect(next).toMatchObject({ entryAId: "ananya", entryBId: "kaushik", status: "UPCOMING" });
  });

  it("a walkover advances the player who showed up", async () => {
    const m = qf();
    const next = sf();
    await appendMatchEvent(fakeTx([m, next]), "qf1", "kaushik", {
      type: "WALKOVER",
      withdrew: "A",
    });
    expect(m).toMatchObject({ status: "WALKOVER", winnerEntryId: "rohan" });
    expect(next.entryAId).toBe("rohan");
  });

  it("on RESET restores the match and withdraws its winner from a fresh next match", async () => {
    const m = qf();
    const next = sf();
    const tx = fakeTx([m, next]);
    await appendMatchEvent(tx, "qf1", "neha", { type: "START", mode: "SIMPLE" });
    for (let i = 0; i < 11; i++)
      await appendMatchEvent(tx, "qf1", "neha", { type: "POINT", side: "A" });
    await appendMatchEvent(tx, "qf1", "neha", { type: "PUBLISH" });
    expect(next).toMatchObject({ entryAId: "ananya", status: "UPCOMING" });
    const r = await appendMatchEvent(tx, "qf1", "kaushik", { type: "RESET" });
    expect(r).toMatchObject({ status: "UPCOMING", winner: null, score: null, winnerEntryId: null });
    expect(m.events.at(-1)?.type).toBe("RESET");
    expect(m.events).toHaveLength(14);
    expect(next).toMatchObject({ entryAId: null, entryBId: "kaushik", status: "WAITING" });
  });

  it("can advance a new winner into a next match that has been RESET", async () => {
    const m = qf();
    const next = sf();
    next.entryAId = "old";
    next.events = [
      { seq: 1, type: "RESET", payload: null, byId: "kaushik", createdAt: new Date() },
    ];
    const tx = fakeTx([m, next]);
    await appendMatchEvent(tx, "qf1", "neha", { type: "WALKOVER", withdrew: "B" });
    expect(next).toMatchObject({ entryAId: "ananya", entryBId: "kaushik", status: "UPCOMING" });
  });
});
