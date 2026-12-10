import { describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { AdminEventInput, appendMatchEvent, EventInput, toReducerEvent } from "./match-events";
import { ScoringError } from "./scoring/reduce";

type Row = { seq: number; type: string; payload: unknown; byId: string; createdAt: Date };
type M = {
  id: string;
  gameId?: string;
  stage?: "GROUP" | "KNOCKOUT";
  bestOf: number;
  entryAId: string | null;
  entryBId: string | null;
  seedA?: string | null;
  seedB?: string | null;
  label?: string | null;
  nextMatchId: string | null;
  nextSide: "A" | "B" | null;
  status?: string;
  winnerEntryId?: string | null;
  score?: unknown;
  events: Row[];
};

type EntryRow = {
  id: string;
  group: string | null;
  withdrawnAt: Date | null;
  replacesId: string | null;
};

/** In-memory stand-in for the few Prisma calls appendMatchEvent makes. */
function fakeTx(matches: M[], sport = "TABLE_TENNIS", entries: EntryRow[] = []) {
  const byId = (id: string) => matches.find((m) => m.id === id);
  const tx = {
    // Row lock taken at the start of appendMatchEvent; a no-op here.
    $queryRaw: async () => [],
    match: {
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
        const m = byId(where.id);
        if (!m) throw new Error("not found");
        return { ...m, game: { sport, tournament: { endedAt: null } } };
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const m = byId(where.id);
        if (!m) return null;
        // The matches that feed this one, as the bye check reads them.
        const feeders = matches
          .filter((f) => f.nextMatchId === m.id)
          .map((f) => ({ nextSide: f.nextSide, status: f.status, winnerEntryId: f.winnerEntryId }));
        return { ...m, feeders, _count: { events: m.events.length } };
      },
      findMany: async ({ where }: { where: { gameId: string } }) =>
        matches.filter((m) => (m.gameId ?? "g1") === where.gameId),
      update: async ({ where, data }: { where: { id: string }; data: Partial<M> }) => {
        Object.assign(byId(where.id)!, data);
      },
    },
    matchEvent: {
      create: async ({ data }: { data: Row & { matchId: string } }) => {
        byId(data.matchId)!.events.push(data);
      },
      deleteMany: async ({ where }: { where: { matchId: string } }) => {
        byId(where.matchId)!.events = [];
      },
    },
    entry: {
      findMany: async () => entries,
    },
  };
  return tx as unknown as Prisma.TransactionClient;
}

const qf = (): M => ({
  id: "qf1",
  gameId: "g1",
  stage: "KNOCKOUT",
  label: "QF 1",
  bestOf: 1,
  entryAId: "ananya",
  entryBId: "rohan",
  nextMatchId: "sf1",
  nextSide: "A",
  events: [],
});
const sf = (): M => ({
  id: "sf1",
  gameId: "g1",
  stage: "KNOCKOUT",
  label: "SF 1",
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

  it("both out: nobody goes through, and the other side gets a bye (§9, 9 Dec)", async () => {
    const m = { ...qf(), status: "UPCOMING" };
    const next = sf();
    const tx = fakeTx([m, next]);
    await appendMatchEvent(tx, "qf1", "kaushik", { type: "NO_SHOW", missing: ["A", "B"] });
    const r = await appendMatchEvent(tx, "qf1", "kaushik", { type: "WALKOVER", withdrew: "BOTH" });
    expect(r).toMatchObject({ status: "WALKOVER", winnerEntryId: null });
    expect(next).toMatchObject({ status: "WALKOVER", winnerEntryId: "kaushik" });
    expect(next.events.map((e) => e.payload)).toEqual([{ withdrew: "A", bye: true }]);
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

  it("on EDIT, resets later matches and moves the new winner forward", async () => {
    const m = qf();
    const next = sf();
    const tx = fakeTx([m, next]);
    await appendMatchEvent(tx, "qf1", "neha", { type: "START", mode: "SIMPLE" });
    for (let i = 0; i < 11; i++)
      await appendMatchEvent(tx, "qf1", "neha", { type: "POINT", side: "A" });
    await appendMatchEvent(tx, "qf1", "neha", { type: "PUBLISH" });
    expect(next.entryAId).toBe("ananya");
    // SF 1 has already been started, so a RESET is needed before the new winner can go in.
    await appendMatchEvent(tx, "sf1", "neha", { type: "START", mode: "SIMPLE" });
    const r = await appendMatchEvent(tx, "qf1", "kaushik", {
      type: "EDIT",
      games: [
        { a: 8, b: 11 },
        { a: 11, b: 9 },
        { a: 7, b: 11 },
      ],
      winner: "B",
      resetMatchIds: ["sf1"],
    });
    expect(r).toMatchObject({ status: "DONE", winner: "B", winnerEntryId: "rohan" });
    expect(next).toMatchObject({
      entryAId: "rohan",
      entryBId: "kaushik",
      status: "UPCOMING",
      winnerEntryId: null,
    });
    expect(next.events.map((e) => e.type)).toEqual(["START", "RESET"]);
  });

  it("on a group EDIT, resets the Final when 2nd in the table changes", async () => {
    const entries: EntryRow[] = ["A", "B", "C"].map((id) => ({
      id,
      group: null,
      withdrawnAt: null,
      replacesId: null,
    }));
    const league = (
      id: string,
      a: string,
      b: string,
      winner: string,
      games: [number, number],
    ): M => ({
      id,
      gameId: "g1",
      stage: "GROUP",
      bestOf: 1,
      entryAId: a,
      entryBId: b,
      nextMatchId: null,
      nextSide: null,
      status: "DONE",
      winnerEntryId: winner,
      score: { games: [{ a: games[0], b: games[1] }] },
      events: [],
    });
    const ab = league("ab", "A", "B", "A", [11, 5]);
    const ac = league("ac", "A", "C", "A", [11, 5]);
    const bc = league("bc", "B", "C", "B", [11, 5]);
    const final: M = {
      id: "final",
      gameId: "g1",
      stage: "KNOCKOUT",
      label: "Final",
      bestOf: 5,
      entryAId: "A",
      entryBId: "B",
      seedA: "1",
      seedB: "2",
      nextMatchId: null,
      nextSide: null,
      status: "WAITING",
      events: [
        { seq: 1, type: "START", payload: { mode: "SIMPLE" }, byId: "neha", createdAt: new Date() },
      ],
    };
    const tx = fakeTx([ab, ac, bc, final], "TABLE_TENNIS", entries);
    await appendMatchEvent(tx, "bc", "kaushik", {
      type: "EDIT",
      games: [{ a: 5, b: 11 }],
      winner: "B",
      resetMatchIds: ["final"],
    });
    expect(bc).toMatchObject({ status: "DONE", winnerEntryId: "C" });
    expect(final).toMatchObject({
      entryAId: "A",
      entryBId: "C",
      status: "UPCOMING",
      winnerEntryId: null,
    });
    expect(final.events.map((e) => e.type)).toEqual(["START", "RESET"]);
  });

  it("does not reset later matches when the EDIT keeps the same winner", async () => {
    const m = qf();
    m.status = "DONE";
    m.winnerEntryId = "ananya";
    m.score = { games: [{ a: 11, b: 8 }] };
    const next = sf();
    next.entryAId = "ananya";
    next.status = "UPCOMING";
    next.entryBId = "kaushik";
    next.events = [
      { seq: 1, type: "START", payload: { mode: "SIMPLE" }, byId: "neha", createdAt: new Date() },
    ];
    await appendMatchEvent(fakeTx([m, next]), "qf1", "kaushik", {
      type: "EDIT",
      games: [{ a: 11, b: 5 }],
      winner: "A",
      resetMatchIds: [],
    });
    expect(next.entryAId).toBe("ananya");
    expect(next.entryBId).toBe("kaushik");
    expect(next.events).toHaveLength(1);
  });
});
