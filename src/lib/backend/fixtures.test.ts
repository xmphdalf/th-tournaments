import { expect, it } from "vitest";
import { makeFixtures } from "./fixtures";
const entries = Array.from({ length: 5 }, (_, i) => ({
  id: String(i),
  members: [{ personId: String(i) }],
}));
const base = {
  startsAt: "2027-01-01T03:00:00Z",
  endsAt: "2027-01-02T03:00:00Z",
  defaultScoringMode: "SIMPLE" as const,
  venueCount: 2,
  slotMinutes: 30,
  knockoutBestOf: 3 as const,
  preview: false,
};
it("schedules five entries into ten league games and a later final", () => {
  const { games } = makeFixtures(
    entries,
    { ...base, format: "ROUND_ROBIN_THEN_FINAL" },
    "CARROM",
    [],
  );
  expect(games).toHaveLength(11);
  expect(games.at(-1)?.a).toEqual({ seed: "1" });
  for (const g of games)
    for (const other of games.filter((x) => x !== g && +x.scheduledAt === +g.scheduledAt)) {
      expect(g.venue).not.toBe(other.venue);
      expect([other.a, other.b]).not.toContainEqual(g.a);
      expect([other.a, other.b]).not.toContainEqual(g.b);
    }
});
it("places byes first and produces a connected knockout", () => {
  const { games } = makeFixtures(entries, { ...base, format: "KNOCKOUT" }, "TABLE_TENNIS", []);
  expect(games).toHaveLength(4);
  expect(games[0]?.a).toEqual({ entry: "3" });
  expect(games.at(-1)?.a).toEqual({ feeder: 1 });
});
