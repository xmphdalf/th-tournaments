import { describe, expect, it } from "vitest";
import {
  shareScorers,
  generateFixtures,
  resetsForEdit,
  resetsForGroupResultEdit,
  resetsForResultEdit,
  resolveSeed,
  summarizeFixtures,
  type BracketMatch,
  type FixtureInput,
  type GeneratedMatch,
  type ResetMatch,
  type StandingsEntry,
} from "./fixtures";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `e${i + 1}`);
const bestOf = { group: 1, knockout: 3, final: 5 };

function input(over: Partial<FixtureInput> = {}): FixtureInput {
  return {
    sport: "TABLE_TENNIS",
    entryType: "SINGLES",
    format: "KNOCKOUT",
    entryIds: ids(8),
    bestOf,
    startsOn: new Date("2026-12-07"),
    endsOn: new Date("2026-12-11"),
    venueCount: 2,
    ...over,
  };
}

const byLabel = (ms: GeneratedMatch[], label: string) => {
  const m = ms.find((x) => x.label === label);
  if (!m) throw new Error(`no match ${label}`);
  return m;
};

/** No entry plays twice in one half hour, and no venue is double booked. */
function expectNoClashes(ms: GeneratedMatch[]) {
  const seen = new Set<string>();
  for (const m of ms) {
    const venueKey = `${m.scheduledAt.getTime()}|${m.venue}`;
    expect(seen.has(venueKey)).toBe(false);
    seen.add(venueKey);
  }
  const playing = new Set<string>();
  for (const m of ms) {
    for (const e of [m.entryAId, m.entryBId]) {
      if (!e) continue;
      const k = `${m.scheduledAt.getTime()}|${e}`;
      expect(playing.has(k)).toBe(false);
      playing.add(k);
    }
  }
}

/** Every feeder is played before the match it feeds. */
function expectFeedersFirst(ms: GeneratedMatch[]) {
  for (const m of ms) {
    if (!m.nextKey) continue;
    const next = ms.find((x) => x.key === m.nextKey)!;
    expect(next.scheduledAt.getTime()).toBeGreaterThan(m.scheduledAt.getTime());
  }
}

describe("knockout", () => {
  it("builds QF, SF and Final for 8 entries with A/B wiring", () => {
    const { matches } = generateFixtures(input());
    expect(matches.map((m) => m.label)).toEqual([
      "QF 1",
      "QF 2",
      "QF 3",
      "QF 4",
      "SF 1",
      "SF 2",
      "Final",
    ]);
    const qf = (n: number) => byLabel(matches, `QF ${n}`);
    expect([qf(1).nextKey, qf(1).nextSide]).toEqual([byLabel(matches, "SF 1").key, "A"]);
    expect([qf(2).nextKey, qf(2).nextSide]).toEqual([byLabel(matches, "SF 1").key, "B"]);
    expect([qf(3).nextKey, qf(3).nextSide]).toEqual([byLabel(matches, "SF 2").key, "A"]);
    expect([qf(4).nextKey, qf(4).nextSide]).toEqual([byLabel(matches, "SF 2").key, "B"]);
    expect([byLabel(matches, "SF 1").nextKey, byLabel(matches, "SF 1").nextSide]).toEqual([
      byLabel(matches, "Final").key,
      "A",
    ]);
    expect(byLabel(matches, "SF 2").nextSide).toBe("B");
    expect(byLabel(matches, "Final").nextKey).toBeNull();
    expect(byLabel(matches, "Final").nextSide).toBeNull();
  });

  it("seeds the draw so the best seeds meet the worst first", () => {
    const { matches } = generateFixtures(input());
    const pairs = matches.filter((m) => m.round === 1).map((m) => [m.entryAId, m.entryBId]);
    expect(pairs).toEqual([
      ["e1", "e8"],
      ["e4", "e5"],
      ["e2", "e7"],
      ["e3", "e6"],
    ]);
    expect(matches.every((m) => (m.round === 1 ? m.status === "UPCOMING" : true))).toBe(true);
  });

  it("starts later rounds as Waiting and uses best of 3, with best of 5 for the final", () => {
    const { matches } = generateFixtures(input());
    for (const m of matches.filter((x) => x.round > 1)) expect(m.status).toBe("WAITING");
    expect(byLabel(matches, "QF 1").bestOf).toBe(3);
    expect(byLabel(matches, "SF 1").bestOf).toBe(3);
    expect(byLabel(matches, "Final").bestOf).toBe(5);
  });

  it("gives byes to the top seeds when the count isn't a power of 2 (6 entries)", () => {
    const { matches } = generateFixtures(input({ entryIds: ids(6) }));
    // Seeds 1 and 2 skip round 1, so QF 1 and QF 3 are never played and keep their numbers.
    expect(matches.map((m) => m.label)).toEqual(["QF 1", "QF 2", "SF 1", "SF 2", "Final"]);
    const qf2 = byLabel(matches, "QF 1");
    const qf4 = byLabel(matches, "QF 2");
    expect([qf2.entryAId, qf2.entryBId]).toEqual(["e4", "e5"]);
    expect([qf4.entryAId, qf4.entryBId]).toEqual(["e3", "e6"]);
    const sf1 = byLabel(matches, "SF 1");
    const sf2 = byLabel(matches, "SF 2");
    expect([sf1.entryAId, sf1.entryBId, sf1.status]).toEqual(["e1", null, "WAITING"]);
    expect([sf2.entryAId, sf2.entryBId, sf2.status]).toEqual(["e2", null, "WAITING"]);
    // Wired by bracket position: QF 2 feeds SF 1 side B, QF 4 feeds SF 2 side B.
    expect([qf2.nextKey, qf2.nextSide]).toEqual([sf1.key, "B"]);
    expect([qf4.nextKey, qf4.nextSide]).toEqual([sf2.key, "B"]);
  });

  it("handles 5 entries, where two byes sit in the same semifinal", () => {
    const { matches } = generateFixtures(input({ entryIds: ids(5) }));
    expect(matches.map((m) => m.label)).toEqual(["QF 1", "SF 1", "SF 2", "Final"]);
    const qf2 = byLabel(matches, "QF 1");
    expect([qf2.entryAId, qf2.entryBId]).toEqual(["e4", "e5"]);
    const sf2 = byLabel(matches, "SF 2");
    expect([sf2.entryAId, sf2.entryBId, sf2.status]).toEqual(["e2", "e3", "UPCOMING"]);
    expect(byLabel(matches, "SF 1").entryAId).toBe("e1");
  });

  it("builds just a Final for 2 entries and SF 1 + Final for 3", () => {
    const two = generateFixtures(input({ entryIds: ids(2) })).matches;
    expect(two.map((m) => m.label)).toEqual(["Final"]);
    expect(two[0]!.bestOf).toBe(5);
    expect(two[0]!.status).toBe("UPCOMING");
    const three = generateFixtures(input({ entryIds: ids(3) })).matches;
    expect(three.map((m) => m.label)).toEqual(["SF 1", "Final"]);
    expect(byLabel(three, "Final").entryAId).toBe("e1");
    expect(byLabel(three, "SF 1").nextSide).toBe("B");
  });

  it("names a 16-slot bracket's first round R16", () => {
    const { matches } = generateFixtures(input({ entryIds: ids(16), venueCount: 4 }));
    expect(matches).toHaveLength(15);
    expect(matches[0]!.label).toBe("R16 1");
    expect(matches.filter((m) => m.label?.startsWith("QF"))).toHaveLength(4);
  });

  it("makes N − 1 matches for any N", () => {
    for (let n = 2; n <= 17; n++) {
      const { matches } = generateFixtures(input({ entryIds: ids(n), venueCount: 4 }));
      expect(matches).toHaveLength(n - 1);
      // Every entry is seated exactly once in the bracket.
      const seated = matches.flatMap((m) => [m.entryAId, m.entryBId]).filter(Boolean);
      expect(new Set(seated).size).toBe(n);
    }
  });
});

describe("everyone plays everyone", () => {
  it("plays every pair once and each entry n − 1 times", () => {
    const { matches, groups } = generateFixtures(
      input({ format: "ROUND_ROBIN", entryIds: ids(5), startsOn: new Date("2026-12-07") }),
    );
    expect(groups).toEqual([]);
    expect(matches).toHaveLength(10);
    const pairs = matches.map((m) => [m.entryAId, m.entryBId].sort().join("-"));
    expect(new Set(pairs).size).toBe(10);
    for (const id of ids(5)) {
      expect(matches.filter((m) => m.entryAId === id || m.entryBId === id)).toHaveLength(4);
    }
    expect(matches.every((m) => m.stage === "GROUP" && m.label === null)).toBe(true);
    expect(matches.every((m) => m.nextKey === null && m.status === "UPCOMING")).toBe(true);
    expect(matches.every((m) => m.bestOf === 1)).toBe(true);
  });

  it("adds a Final between 1st and 2nd in the table for the top 2 option", () => {
    const { matches } = generateFixtures(
      input({ format: "ROUND_ROBIN_THEN_FINAL", entryIds: ids(5), sport: "CARROM" }),
    );
    expect(matches).toHaveLength(11);
    const final = byLabel(matches, "Final");
    expect(final).toMatchObject({
      stage: "KNOCKOUT",
      seedA: "1",
      seedB: "2",
      entryAId: null,
      entryBId: null,
      status: "WAITING",
      bestOf: 5,
      nextKey: null,
    });
    expect(matches.filter((m) => m.stage === "GROUP")).toHaveLength(10);
    // The final is after the whole league.
    const lastLeague = Math.max(
      ...matches.filter((m) => m.stage === "GROUP").map((m) => m.scheduledAt.getTime()),
    );
    expect(final.scheduledAt.getTime()).toBeGreaterThan(lastLeague);
    expect(
      matches.filter((m) => m.stage === "GROUP").every((m) => m.venue.startsWith("Carrom")),
    ).toBe(true);
  });

  it("needs 3 entries for a top 2 final", () => {
    expect(() =>
      generateFixtures(input({ format: "ROUND_ROBIN_THEN_FINAL", entryIds: ids(2) })),
    ).toThrow(/at least 3/);
  });
});

describe("groups", () => {
  it("deals entries A, B, C in seed order and labels matches Group A", () => {
    const { matches, groups } = generateFixtures(
      input({ format: "GROUPS", entryIds: ids(7), groupCount: 2, sport: "PICKLEBALL" }),
    );
    expect(groups).toEqual([
      { entryId: "e1", group: "A" },
      { entryId: "e3", group: "A" },
      { entryId: "e5", group: "A" },
      { entryId: "e7", group: "A" },
      { entryId: "e2", group: "B" },
      { entryId: "e4", group: "B" },
      { entryId: "e6", group: "B" },
    ]);
    // Group A has 4 (6 matches), Group B has 3 (3 matches).
    expect(matches.filter((m) => m.label === "Group A")).toHaveLength(6);
    expect(matches.filter((m) => m.label === "Group B")).toHaveLength(3);
    expect(matches.every((m) => m.stage === "GROUP" && m.nextKey === null)).toBe(true);
    // Nobody from different groups meets.
    const group = new Map(groups.map((g) => [g.entryId, g.group]));
    for (const m of matches) expect(group.get(m.entryAId!)).toBe(group.get(m.entryBId!));
    expect(matches.every((m) => m.venue.startsWith("Court"))).toBe(true);
  });

  it("numbers rounds as matchdays with unique slots", () => {
    const { matches } = generateFixtures(
      input({ format: "GROUPS", entryIds: ids(8), groupCount: 2 }),
    );
    expect(Math.max(...matches.map((m) => m.round))).toBe(3);
    expect(new Set(matches.map((m) => `${m.round}-${m.slot}`)).size).toBe(matches.length);
    expect(new Set(matches.map((m) => m.key)).size).toBe(matches.length);
  });

  it("rejects bad group settings", () => {
    const base = input({ format: "GROUPS", entryIds: ids(5) });
    expect(() => generateFixtures({ ...base, groupCount: undefined })).toThrow(/groups/);
    expect(() => generateFixtures({ ...base, groupCount: 3 })).toThrow(/at least 2/);
  });
});

describe("groups, then knockout", () => {
  it("sends the top N of each group to a seeded bracket", () => {
    const { matches } = generateFixtures(
      input({
        format: "GROUPS_THEN_KNOCKOUT",
        entryIds: ids(12),
        groupCount: 4,
        advancePerGroup: 2,
      }),
    );
    const league = matches.filter((m) => m.stage === "GROUP");
    const knockout = matches.filter((m) => m.stage === "KNOCKOUT");
    expect(league).toHaveLength(12); // four groups of 3
    expect(knockout.map((m) => m.label)).toEqual([
      "QF 1",
      "QF 2",
      "QF 3",
      "QF 4",
      "SF 1",
      "SF 2",
      "Final",
    ]);
    expect(knockout.filter((m) => m.round === 1).map((m) => [m.seedA, m.seedB])).toEqual([
      ["A1", "D2"],
      ["D1", "A2"],
      ["B1", "C2"],
      ["C1", "B2"],
    ]);
    expect(knockout.every((m) => m.entryAId === null && m.entryBId === null)).toBe(true);
    expect(knockout.every((m) => m.status === "WAITING")).toBe(true);
    expect(byLabel(matches, "QF 3").nextSide).toBe("A");
    expect(byLabel(matches, "Final").bestOf).toBe(5);
    expect(byLabel(matches, "QF 1").bestOf).toBe(3);
    expect(league.every((m) => m.bestOf === 1)).toBe(true);
  });

  it("gives group winners the byes when the qualifiers aren't a power of 2", () => {
    // 2 groups, top 3 → 6 qualifiers: A1 and B1 skip round 1.
    const { matches } = generateFixtures(
      input({
        format: "GROUPS_THEN_KNOCKOUT",
        entryIds: ids(10),
        groupCount: 2,
        advancePerGroup: 3,
      }),
    );
    const ko = matches.filter((m) => m.stage === "KNOCKOUT");
    expect(ko.map((m) => m.label)).toEqual(["QF 1", "QF 2", "SF 1", "SF 2", "Final"]);
    expect([byLabel(ko, "QF 1").seedA, byLabel(ko, "QF 1").seedB]).toEqual(["B2", "A3"]);
    expect([byLabel(ko, "QF 2").seedA, byLabel(ko, "QF 2").seedB]).toEqual(["A2", "B3"]);
    expect(byLabel(ko, "SF 1").seedA).toBe("A1");
    expect(byLabel(ko, "SF 2").seedA).toBe("B1");
  });

  it("plays the whole knockout after the last group match", () => {
    const { matches } = generateFixtures(
      input({
        format: "GROUPS_THEN_KNOCKOUT",
        entryIds: ids(8),
        groupCount: 2,
        advancePerGroup: 2,
      }),
    );
    const lastGroup = Math.max(
      ...matches.filter((m) => m.stage === "GROUP").map((m) => m.scheduledAt.getTime()),
    );
    for (const m of matches.filter((x) => x.stage === "KNOCKOUT")) {
      expect(m.scheduledAt.getTime()).toBeGreaterThan(lastGroup);
    }
  });

  it("rejects a top N that is too big or too small", () => {
    const base = input({ format: "GROUPS_THEN_KNOCKOUT", entryIds: ids(8), groupCount: 2 });
    expect(() => generateFixtures({ ...base, advancePerGroup: 5 })).toThrow(/Top N/);
    expect(() => generateFixtures({ ...base, advancePerGroup: 0 })).toThrow(/Top N/);
    expect(() =>
      generateFixtures({ ...base, entryIds: ids(4), groupCount: 1, advancePerGroup: 1 }),
    ).toThrow(/At least 2 entries must go through/);
  });
});

describe("times and venues", () => {
  it("never double books a venue or plays an entry twice at once, in every format", () => {
    const cases: Partial<FixtureInput>[] = [
      { format: "KNOCKOUT", entryIds: ids(13) },
      { format: "ROUND_ROBIN", entryIds: ids(7) },
      { format: "ROUND_ROBIN_THEN_FINAL", entryIds: ids(5) },
      { format: "GROUPS", entryIds: ids(9), groupCount: 3 },
      { format: "GROUPS_THEN_KNOCKOUT", entryIds: ids(13), groupCount: 4, advancePerGroup: 2 },
    ];
    for (const c of cases) {
      const { matches } = generateFixtures(
        input({ ...c, startsOn: new Date("2026-12-07"), endsOn: new Date("2026-12-18") }),
      );
      expectNoClashes(matches);
      expectFeedersFirst(matches);
    }
  });

  it("uses venues 1 to venueCount, named for the sport", () => {
    const { matches } = generateFixtures(input({ sport: "FOOSBALL", venueCount: 2 }));
    expect(new Set(matches.map((m) => m.venue))).toEqual(new Set(["Table 1", "Table 2"]));
  });

  it("starts matches on the half hour after work by default, in IST, within the dates", () => {
    const { matches } = generateFixtures(
      input({
        format: "ROUND_ROBIN",
        entryIds: ids(5),
        startsOn: new Date("2026-12-07"),
        endsOn: new Date("2026-12-11"),
      }),
    );
    for (const m of matches) {
      const ist = new Date(m.scheduledAt.getTime() + 330 * 60_000);
      const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
      expect(minutes).toBeGreaterThanOrEqual(18 * 60);
      expect(minutes).toBeLessThanOrEqual(21 * 60 + 30);
      expect(minutes % 30).toBe(0);
      const day = ist.toISOString().slice(0, 10);
      expect(day >= "2026-12-07" && day <= "2026-12-11").toBe(true);
    }
  });

  it("spreads the matches over the days", () => {
    const { matches } = generateFixtures(
      input({
        format: "ROUND_ROBIN",
        entryIds: ids(5),
        venueCount: 1,
        startsOn: new Date("2026-12-07"),
        endsOn: new Date("2026-12-11"),
      }),
    );
    // 10 matches on 1 board over 5 days: 2 a day.
    const perDay = new Map<string, number>();
    for (const m of matches) {
      const d = new Date(m.scheduledAt.getTime() + 330 * 60_000).toISOString().slice(0, 10);
      perDay.set(d, (perDay.get(d) ?? 0) + 1);
    }
    expect([...perDay.values()]).toEqual([2, 2, 2, 2, 2]);
  });

  it("puts a single day's matches on that day starting at 6:00 pm IST", () => {
    const { matches } = generateFixtures(
      input({ entryIds: ids(4), startsOn: new Date("2026-12-07"), endsOn: new Date("2026-12-07") }),
    );
    expect(matches[0]!.scheduledAt.toISOString()).toBe("2026-12-07T12:30:00.000Z");
  });

  it("starts at the game's first-match time and keeps the day to 7 hours", () => {
    const { matches } = generateFixtures(
      input({
        format: "ROUND_ROBIN",
        entryIds: ids(6),
        startsOn: new Date("2026-12-07"),
        endsOn: new Date("2026-12-07"),
        firstMatch: 11 * 60,
      }),
    );
    const minutes = matches.map((m) => {
      const ist = new Date(m.scheduledAt.getTime() + 330 * 60_000);
      return ist.getUTCHours() * 60 + ist.getUTCMinutes();
    });
    expect(Math.min(...minutes)).toBe(11 * 60);
    expect(Math.max(...minutes)).toBeLessThan(18 * 60);
  });

  it("never starts a match after 9:30 pm", () => {
    expect(() =>
      generateFixtures(
        input({
          format: "ROUND_ROBIN",
          entryIds: ids(4),
          venueCount: 1,
          startsOn: new Date("2026-12-07"),
          endsOn: new Date("2026-12-07"),
          firstMatch: 21 * 60,
        }),
      ),
    ).toThrow(/don't fit/);
  });

  it("only uses weekdays unless weekends are included", () => {
    // Fri 11 Dec to Mon 14 Dec 2026.
    const days = (weekends: boolean) =>
      new Set(
        generateFixtures(
          input({
            format: "ROUND_ROBIN",
            entryIds: ids(6),
            startsOn: new Date("2026-12-11"),
            endsOn: new Date("2026-12-14"),
            weekends,
          }),
        ).matches.map((m) =>
          new Date(m.scheduledAt.getTime() + 330 * 60_000).toISOString().slice(0, 10),
        ),
      );
    expect(days(false)).toEqual(new Set(["2026-12-11", "2026-12-14"]));
    expect([...days(true)].some((d) => d === "2026-12-12" || d === "2026-12-13")).toBe(true);
  });

  it("explains when the dates are all on a weekend", () => {
    expect(() =>
      generateFixtures(
        input({
          entryIds: ids(2),
          startsOn: new Date("2026-12-12"),
          endsOn: new Date("2026-12-13"),
        }),
      ),
    ).toThrow(/Include weekends/);
  });

  it("explains when the matches can't fit", () => {
    expect(() =>
      generateFixtures(
        input({
          format: "ROUND_ROBIN",
          entryIds: ids(10),
          venueCount: 1,
          endsOn: new Date("2026-12-07"),
        }),
      ),
    ).toThrow(/don't fit/);
    expect(() => generateFixtures(input({ endsOn: new Date("2026-12-01") }))).toThrow(/end date/);
    expect(() => generateFixtures(input({ venueCount: 0 }))).toThrow(/at least 1/);
  });
});

describe("input checks", () => {
  it("needs 2 distinct entries", () => {
    expect(() => generateFixtures(input({ entryIds: ["e1"] }))).toThrow(/At least 2/);
    expect(() => generateFixtures(input({ entryIds: ["e1", "e1"] }))).toThrow(/unique/);
  });
});

describe("summarizeFixtures", () => {
  it("reads like the set-up mock for 5 pairs, everyone plays everyone with a final", () => {
    const s = summarizeFixtures({
      sport: "CARROM",
      entryType: "DOUBLES",
      format: "ROUND_ROBIN_THEN_FINAL",
      entryIds: ids(5),
    });
    expect(s.text).toBe(
      "5 pairs · 10 league matches + 1 final · each pair plays 4 · about 4½ hours of board time",
    );
    expect(s).toMatchObject({ leagueMatches: 10, knockoutMatches: 1, total: 11, boardHours: 4.5 });
  });

  it("describes knockout, groups and uneven groups", () => {
    expect(
      summarizeFixtures({
        sport: "FOOSBALL",
        entryType: "SINGLES",
        format: "KNOCKOUT",
        entryIds: ids(8),
      }).text,
    ).toBe("8 players · 7 knockout matches · about 3 hours of table time");
    const g = summarizeFixtures({
      sport: "PICKLEBALL",
      entryType: "DOUBLES",
      format: "GROUPS",
      entryIds: ids(7),
      groupCount: 2,
    });
    expect(g.text).toBe(
      "7 pairs · 9 league matches · each pair plays 2–3 · about 4 hours of court time",
    );
    const k = summarizeFixtures({
      sport: "TABLE_TENNIS",
      entryType: "SINGLES",
      format: "GROUPS_THEN_KNOCKOUT",
      entryIds: ids(12),
      groupCount: 4,
      advancePerGroup: 2,
    });
    expect(k).toMatchObject({ leagueMatches: 12, knockoutMatches: 7, total: 19 });
  });

  it("matches the number of matches generateFixtures makes", () => {
    const base = { sport: "CARROM", entryType: "SINGLES", entryIds: ids(9) } as const;
    for (const format of ["KNOCKOUT", "ROUND_ROBIN", "ROUND_ROBIN_THEN_FINAL"] as const) {
      expect(summarizeFixtures({ ...base, format }).total).toBe(
        generateFixtures(input({ ...base, format, endsOn: new Date("2026-12-18") })).matches.length,
      );
    }
  });
});

describe("resolveSeed", () => {
  const placings = { groups: { A: ["e1", "e2"], B: ["e3"] }, table: ["e9", "e8"] };
  it("reads group and table placings", () => {
    expect(resolveSeed("A1", placings)).toBe("e1");
    expect(resolveSeed("A2", placings)).toBe("e2");
    expect(resolveSeed("B1", placings)).toBe("e3");
    expect(resolveSeed("2", placings)).toBe("e8");
  });
  it("is null until the placing is known", () => {
    expect(resolveSeed("B2", placings)).toBeNull();
    expect(resolveSeed("C1", placings)).toBeNull();
    expect(resolveSeed("3", placings)).toBeNull();
    expect(resolveSeed("1", { groups: {} })).toBeNull();
    expect(resolveSeed("??", placings)).toBeNull();
  });
});

describe("resetsForResultEdit", () => {
  // The mock bracket: QF 1 Ananya–Rohan (done), QF 2 Kaushik–Mihir, SF 1, SF 2, Final.
  const match = (id: string, label: string, over: Partial<BracketMatch> = {}): BracketMatch => ({
    id,
    label,
    stage: "KNOCKOUT",
    status: "UPCOMING",
    entryAId: null,
    entryBId: null,
    seedA: null,
    seedB: null,
    nextMatchId: null,
    nextSide: null,
    winnerEntryId: null,
    ...over,
  });
  const bracket = (over: Record<string, Partial<BracketMatch>> = {}): BracketMatch[] => [
    match("qf1", "QF 1", {
      status: "DONE",
      entryAId: "ananya",
      entryBId: "rohan",
      winnerEntryId: "ananya",
      nextMatchId: "sf1",
      nextSide: "A",
      ...over.qf1,
    }),
    match("qf2", "QF 2", {
      entryAId: "kaushik",
      entryBId: "mihir",
      nextMatchId: "sf1",
      nextSide: "B",
      ...over.qf2,
    }),
    match("qf3", "QF 3", {
      status: "WALKOVER",
      entryAId: "priya",
      entryBId: "kabir",
      winnerEntryId: "priya",
      nextMatchId: "sf2",
      nextSide: "A",
      ...over.qf3,
    }),
    match("qf4", "QF 4", {
      status: "LIVE",
      entryAId: "dev",
      entryBId: "isha",
      nextMatchId: "sf2",
      nextSide: "B",
      ...over.qf4,
    }),
    match("sf1", "SF 1", {
      status: "WAITING",
      entryAId: "ananya",
      nextMatchId: "final",
      nextSide: "A",
      ...over.sf1,
    }),
    match("sf2", "SF 2", {
      status: "WAITING",
      entryAId: "priya",
      nextMatchId: "final",
      nextSide: "B",
      ...over.sf2,
    }),
    match("final", "Final", { status: "WAITING", ...over.final }),
  ];

  it("resets SF 1 to Rohan vs winner of QF 2 when QF 1's winner changes (the mock)", () => {
    expect(resetsForResultEdit(bracket(), "qf1", "rohan")).toEqual([
      {
        matchId: "sf1",
        label: "SF 1",
        wasPlayed: false,
        a: { kind: "entry", entryId: "rohan" },
        b: { kind: "winnerOf", matchId: "qf2", label: "QF 2" },
        status: "WAITING",
      },
    ]);
  });

  it("resets nothing when the winner stays the same or the score only changes", () => {
    expect(resetsForResultEdit(bracket(), "qf1", "ananya")).toEqual([]);
  });

  it("resets nothing for a match that had no winner yet, or an unknown or group match", () => {
    expect(resetsForResultEdit(bracket(), "qf2", "mihir")).toEqual([]);
    expect(resetsForResultEdit(bracket(), "nope", "x")).toEqual([]);
    const group = [match("g1", "Group A", { stage: "GROUP", status: "DONE", winnerEntryId: "a" })];
    expect(resetsForResultEdit(group, "g1", "b")).toEqual([]);
  });

  it("says so when the reset match was already played", () => {
    const ms = bracket({
      sf1: { status: "DONE", entryBId: "kaushik", winnerEntryId: "kaushik" },
      qf2: { status: "DONE", winnerEntryId: "kaushik" },
    });
    const [sf1] = resetsForResultEdit(ms, "qf1", "rohan");
    expect(sf1).toMatchObject({
      matchId: "sf1",
      wasPlayed: true,
      a: { kind: "entry", entryId: "rohan" },
      b: { kind: "entry", entryId: "kaushik" },
      status: "UPCOMING",
    });
  });

  it("follows the old winner on through every match he won", () => {
    // Ananya won QF 1, SF 1 and the Final. Changing QF 1 undoes all three.
    const ms = bracket({
      sf1: {
        status: "DONE",
        entryBId: "kaushik",
        winnerEntryId: "ananya",
      },
      final: { status: "DONE", entryAId: "ananya", entryBId: "priya", winnerEntryId: "ananya" },
    });
    const items = resetsForResultEdit(ms, "qf1", "rohan");
    expect(items.map((i) => [i.matchId, i.wasPlayed])).toEqual([
      ["sf1", true],
      ["final", true],
    ]);
    expect(items[1]).toMatchObject({
      a: { kind: "winnerOf", matchId: "sf1", label: "SF 1" },
      b: { kind: "entry", entryId: "priya" },
      status: "WAITING",
    });
  });

  it("stops at the first match that had no winner", () => {
    const ms = bracket({ sf1: { status: "LIVE" }, final: { status: "WAITING" } });
    const items = resetsForResultEdit(ms, "qf1", "rohan");
    expect(items.map((i) => i.matchId)).toEqual(["sf1"]);
    expect(items[0]!.wasPlayed).toBe(true);
  });

  it("reads an unknown other side from a group seed", () => {
    const ms = [
      match("a", "QF 1", {
        status: "DONE",
        entryAId: "e1",
        entryBId: "e2",
        winnerEntryId: "e1",
        nextMatchId: "b",
        nextSide: "A",
      }),
      match("b", "SF 1", { status: "WAITING", entryAId: "e1", seedB: "B1" }),
    ];
    expect(resetsForResultEdit(ms, "a", "e2")[0]).toMatchObject({
      a: { kind: "entry", entryId: "e2" },
      b: { kind: "seed", seed: "B1" },
    });
  });

  it("works on generated fixtures", () => {
    const { matches } = generateFixtures(input({ entryIds: ids(4) }));
    const stored: BracketMatch[] = matches.map((m) => ({
      id: m.key,
      label: m.label,
      stage: m.stage,
      status: m.status,
      entryAId: m.entryAId,
      entryBId: m.entryBId,
      seedA: m.seedA,
      seedB: m.seedB,
      nextMatchId: m.nextKey,
      nextSide: m.nextSide,
      winnerEntryId: null,
    }));
    const sf1 = stored.find((m) => m.label === "SF 1")!;
    sf1.status = "DONE";
    sf1.winnerEntryId = sf1.entryAId;
    const [reset] = resetsForResultEdit(stored, sf1.id, sf1.entryBId!);
    expect(reset).toMatchObject({ label: "Final", wasPlayed: false, status: "WAITING" });
  });
});

const standingEntry = (id: string, group: string | null = null): StandingsEntry => ({
  id,
  group,
  withdrawnAt: null,
  replacesId: null,
});

const resetMatch = (id: string, over: Partial<ResetMatch> = {}): ResetMatch => ({
  id,
  label: null,
  stage: "GROUP",
  status: "UPCOMING",
  bestOf: 1,
  entryAId: null,
  entryBId: null,
  seedA: null,
  seedB: null,
  nextMatchId: null,
  nextSide: null,
  winnerEntryId: null,
  score: null,
  ...over,
});

const played = (
  id: string,
  a: string,
  b: string,
  winner: string,
  games: [number, number][] = [[11, 5]],
): ResetMatch =>
  resetMatch(id, {
    stage: "GROUP",
    status: "DONE",
    entryAId: a,
    entryBId: b,
    winnerEntryId: winner,
    score: { games: games.map(([x, y]) => ({ a: x, b: y })) },
  });

describe("resetsForGroupResultEdit", () => {
  // Everyone plays everyone, top 2 in a final: A beat B, A beat C, B beat C → A then B, Final A vs B.
  const tableEntries = [standingEntry("A"), standingEntry("B"), standingEntry("C")];
  const table = (): ResetMatch[] => [
    played("ab", "A", "B", "A"),
    played("ac", "A", "C", "A"),
    played("bc", "B", "C", "B"),
    resetMatch("final", {
      stage: "KNOCKOUT",
      label: "Final",
      status: "WAITING",
      bestOf: 5,
      seedA: "1",
      seedB: "2",
      entryAId: "A",
      entryBId: "B",
    }),
  ];

  it("resets the Final when 2nd in the table changes", () => {
    // C beats B instead: A still 1st, C is 2nd.
    const items = resetsForGroupResultEdit(tableEntries, table(), "bc", {
      winnerEntryId: "C",
      score: { games: [{ a: 5, b: 11 }] },
    });
    expect(items).toEqual([
      {
        matchId: "final",
        label: "Final",
        wasPlayed: false,
        a: { kind: "entry", entryId: "A" },
        b: { kind: "entry", entryId: "C" },
        status: "UPCOMING",
      },
    ]);
  });

  it("resets nothing when the same two go through, even if the score changes", () => {
    // A still beat B, just a different score: A then B still.
    expect(
      resetsForGroupResultEdit(tableEntries, table(), "ab", {
        winnerEntryId: "A",
        score: { games: [{ a: 11, b: 8 }] },
      }),
    ).toEqual([]);
  });

  it("says so when the Final was already played", () => {
    const ms = table();
    const final = ms[3]!;
    final.status = "DONE";
    final.winnerEntryId = "A";
    const [item] = resetsForGroupResultEdit(tableEntries, ms, "bc", { winnerEntryId: "C" });
    expect(item).toMatchObject({
      matchId: "final",
      wasPlayed: true,
      b: { kind: "entry", entryId: "C" },
    });
  });

  it("fills a Final that was still waiting on the table", () => {
    const ms = table();
    ms[3] = resetMatch("final", {
      stage: "KNOCKOUT",
      label: "Final",
      status: "WAITING",
      bestOf: 5,
      seedA: "1",
      seedB: "2",
    });
    // Before: B is 2nd (bc is B's win). After editing bc to C, 2nd becomes C. Both seeds change from unresolved?
    // Before seeds resolve to A and B already from standings even if the Final sides aren't filled.
    const items = resetsForGroupResultEdit(tableEntries, ms, "bc", { winnerEntryId: "C" });
    expect(items).toEqual([
      {
        matchId: "final",
        label: "Final",
        wasPlayed: false,
        a: { kind: "entry", entryId: "A" },
        b: { kind: "entry", entryId: "C" },
        status: "UPCOMING",
      },
    ]);
  });

  it("returns nothing for a knockout match, or an unknown one", () => {
    expect(
      resetsForGroupResultEdit(tableEntries, table(), "final", { winnerEntryId: "A" }),
    ).toEqual([]);
    expect(resetsForGroupResultEdit(tableEntries, table(), "nope", { winnerEntryId: "A" })).toEqual(
      [],
    );
  });

  it("resets the QF whose seed changed, and follows the old qualifier through later matches he won", () => {
    // Two groups of 3, top 2: A1 vs B2 and B1 vs A2 in the "finals" as SF (4 qualifiers).
    // Group A: a1 beat a2, a1 beat a3, a2 beat a3 → a1, a2.
    // Group B: b1 beat b2, b1 beat b3, b2 beat b3 → b1, b2.
    const entries = [
      standingEntry("a1", "A"),
      standingEntry("a2", "A"),
      standingEntry("a3", "A"),
      standingEntry("b1", "B"),
      standingEntry("b2", "B"),
      standingEntry("b3", "B"),
    ];
    const sf1 = resetMatch("sf1", {
      stage: "KNOCKOUT",
      label: "SF 1",
      status: "DONE",
      bestOf: 3,
      seedA: "A1",
      seedB: "B2",
      entryAId: "a1",
      entryBId: "b2",
      winnerEntryId: "a1",
      nextMatchId: "final",
      nextSide: "A",
      score: {
        games: [
          { a: 11, b: 5 },
          { a: 11, b: 7 },
        ],
      },
    });
    const sf2 = resetMatch("sf2", {
      stage: "KNOCKOUT",
      label: "SF 2",
      status: "DONE",
      bestOf: 3,
      seedA: "B1",
      seedB: "A2",
      entryAId: "b1",
      entryBId: "a2",
      winnerEntryId: "a2",
      nextMatchId: "final",
      nextSide: "B",
    });
    const final = resetMatch("final", {
      stage: "KNOCKOUT",
      label: "Final",
      status: "UPCOMING",
      bestOf: 5,
      entryAId: "a1",
      entryBId: "a2",
    });
    const ms: ResetMatch[] = [
      played("a12", "a1", "a2", "a1"),
      played("a13", "a1", "a3", "a1"),
      played("a23", "a2", "a3", "a2"),
      played("b12", "b1", "b2", "b1"),
      played("b13", "b1", "b3", "b1"),
      played("b23", "b2", "b3", "b2"),
      sf1,
      sf2,
      final,
    ];
    // a3 beats a2: Group A is a1, a3. Seed A2 changes a2 → a3. SF 2 resets and so does the Final (a2 had won SF 2).
    const items = resetsForGroupResultEdit(entries, ms, "a23", { winnerEntryId: "a3" });
    expect(items.map((i) => i.matchId)).toEqual(["sf2", "final"]);
    expect(items[0]).toMatchObject({
      label: "SF 2",
      wasPlayed: true,
      a: { kind: "entry", entryId: "b1" },
      b: { kind: "entry", entryId: "a3" },
      status: "UPCOMING",
    });
    expect(items[1]).toMatchObject({
      label: "Final",
      wasPlayed: false,
      a: { kind: "entry", entryId: "a1" },
      b: { kind: "winnerOf", matchId: "sf2", label: "SF 2" },
      status: "WAITING",
    });
  });

  it("is what resetsForEdit uses for a group match, and the knockout path still works", () => {
    expect(
      resetsForEdit(tableEntries, table(), "bc", "C", { games: [{ a: 5, b: 11 }] }),
    ).toHaveLength(1);
    const ko: ResetMatch[] = [
      resetMatch("qf1", {
        stage: "KNOCKOUT",
        label: "QF 1",
        status: "DONE",
        entryAId: "ananya",
        entryBId: "rohan",
        winnerEntryId: "ananya",
        nextMatchId: "sf1",
        nextSide: "A",
      }),
      resetMatch("sf1", {
        stage: "KNOCKOUT",
        label: "SF 1",
        status: "WAITING",
        entryAId: "ananya",
      }),
    ];
    expect(resetsForEdit([], ko, "qf1", "rohan")[0]).toMatchObject({
      matchId: "sf1",
      a: { kind: "entry", entryId: "rohan" },
    });
  });
});

describe("generateFixtures · other games of the tournament", () => {
  it("never books a person or a table twice across games", () => {
    const first = generateFixtures(input({ entryIds: ids(4), venueCount: 2 })).matches;
    // Another game whose entries share people with this one, on the same tables.
    const busy = first.map((m) => ({
      at: m.scheduledAt,
      sport: "TABLE_TENNIS" as const,
      venue: m.venue,
      people: [m.entryAId, m.entryBId].filter((e): e is string => !!e).map((e) => `p-${e}`),
    }));
    const entryPeople = Object.fromEntries(ids(4).map((e) => [e, [`p-${e}`]]));
    const second = generateFixtures(
      input({ entryIds: ids(4), venueCount: 2, entryPeople, busy }),
    ).matches;
    for (const m of second) {
      const clash = busy.filter((b) => b.at.getTime() === m.scheduledAt.getTime());
      expect(clash.some((b) => b.venue === m.venue)).toBe(false);
      const mine = [m.entryAId, m.entryBId].filter(Boolean).map((e) => `p-${e}`);
      expect(clash.some((b) => b.people.some((p) => mine.includes(p)))).toBe(false);
    }
  });

  it("other sports don't take this sport's tables", () => {
    const busy = [
      {
        at: new Date("2026-12-07T12:30:00Z"),
        sport: "CARROM" as const,
        venue: "Carrom 1",
        people: [],
      },
    ];
    const m = generateFixtures(input({ entryIds: ids(2), busy })).matches[0]!;
    expect(m.scheduledAt.toISOString()).toBe("2026-12-07T12:30:00.000Z");
  });
});

describe("generateFixtures · not in the past", () => {
  it("starts at the first slot at or after notBefore", () => {
    // 7 Dec 2026, 7:40 pm IST: the 6:00 to 7:30 slots that day are gone.
    const notBefore = new Date("2026-12-07T14:10:00Z");
    const { matches } = generateFixtures(input({ entryIds: ids(8), notBefore }));
    for (const m of matches)
      expect(m.scheduledAt.getTime()).toBeGreaterThanOrEqual(notBefore.getTime());
  });
});

describe("crossGroupSeeds", () => {
  it("keeps group mates apart in the first round with 3 groups, top 2 through", () => {
    const { matches } = generateFixtures(
      input({
        format: "GROUPS_THEN_KNOCKOUT",
        entryIds: ids(12),
        groupCount: 3,
        advancePerGroup: 2,
        endsOn: new Date("2026-12-18"),
      }),
    );
    const ko = matches.filter((m) => m.stage === "KNOCKOUT" && m.round === 1);
    expect(ko.map((m) => m.label)).toEqual(["QF 1", "QF 2"]);
    for (const m of ko) expect(m.seedA!.replace(/\d+$/, "")).not.toBe(m.seedB!.replace(/\d+$/, ""));
  });
});

describe("days off, daily window and match length (10 Dec)", () => {
  const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const istMin = (d: Date) => {
    const x = new Date(d.getTime() + 330 * 60_000);
    return x.getUTCHours() * 60 + x.getUTCMinutes();
  };

  it("never schedules on a day off", () => {
    // Mon 28 – Thu 31 Dec 2026, Tue 29 off.
    const { matches } = generateFixtures(
      input({
        format: "ROUND_ROBIN",
        entryIds: ids(6),
        venueCount: 1,
        startsOn: new Date("2026-12-28"),
        endsOn: new Date("2026-12-31"),
        daysOff: [new Date("2026-12-29")],
      }),
    );
    const days = new Set(matches.map((m) => istDay(m.scheduledAt)));
    expect(days.has("2026-12-29")).toBe(false);
    expect(days.has("2026-12-28") && days.has("2026-12-30")).toBe(true);
  });

  it("explains when every day is off", () => {
    expect(() =>
      generateFixtures(
        input({
          entryIds: ids(2),
          startsOn: new Date("2026-12-28"),
          endsOn: new Date("2026-12-28"),
          daysOff: [new Date("2026-12-28")],
        }),
      ),
    ).toThrow(/day off/);
  });

  it("puts 15-minute matches a quarter hour apart and keeps them inside the window", () => {
    const { matches } = generateFixtures(
      input({
        format: "ROUND_ROBIN",
        entryIds: ids(6),
        venueCount: 1,
        startsOn: new Date("2026-12-07"),
        endsOn: new Date("2026-12-07"),
        firstMatch: 16 * 60,
        dayEnd: 21 * 60,
        matchMinutes: 15,
      }),
    );
    const mins = matches.map((m) => istMin(m.scheduledAt)).sort((a, b) => a - b);
    expect(mins[0]).toBe(16 * 60);
    expect(mins[1]).toBe(16 * 60 + 15);
    expect(Math.max(...mins) + 15).toBeLessThanOrEqual(21 * 60);
  });

  it("ends 60-minute matches by the day's end time", () => {
    const { matches } = generateFixtures(
      input({
        format: "ROUND_ROBIN",
        entryIds: ids(4),
        venueCount: 1,
        startsOn: new Date("2026-12-07"),
        endsOn: new Date("2026-12-09"),
        firstMatch: 18 * 60,
        dayEnd: 21 * 60,
        matchMinutes: 60,
      }),
    );
    for (const m of matches) expect(istMin(m.scheduledAt) + 60).toBeLessThanOrEqual(21 * 60);
  });

  it("sees a longer match in another game as overlapping, not just the same start", () => {
    // Player p1 has a 30-minute match at 4:00 pm; this game's matches are 15 minutes.
    const busy = [
      {
        at: new Date("2026-12-07T10:30:00Z"),
        sport: "CARROM" as const,
        venue: null,
        people: ["p1"],
        minutes: 30,
      },
    ];
    const m = generateFixtures(
      input({
        entryIds: ["p1", "p2"],
        startsOn: new Date("2026-12-07"),
        endsOn: new Date("2026-12-07"),
        firstMatch: 16 * 60,
        matchMinutes: 15,
        busy,
      }),
    ).matches[0]!;
    expect(istMin(m.scheduledAt)).toBe(16 * 60 + 30);
  });

  it("refuses a first match too late for the day's end", () => {
    expect(() =>
      generateFixtures(
        input({ entryIds: ids(2), firstMatch: 21 * 60, dayEnd: 21 * 60 + 30, matchMinutes: 45 }),
      ),
    ).toThrow(/too late/);
  });
});

describe("default scorers (10 Dec)", () => {
  const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 28, h, m));
  it("shares matches out evenly, never to a player of the match", () => {
    const matches = [
      { key: "1", at: at(10), people: ["p1", "p2"] },
      { key: "2", at: at(11), people: ["s1", "p3"] },
      { key: "3", at: at(12), people: ["p4", "p5"] },
      { key: "4", at: at(13), people: ["p6", "p7"] },
    ];
    const got = shareScorers(matches, ["s1", "s2"], 30, []);
    expect(got.get("2")).toBe("s2");
    const counts = [...got.values()].reduce<Record<string, number>>(
      (c, s) => ({ ...c, [s]: (c[s] ?? 0) + 1 }),
      {},
    );
    expect(counts).toEqual({ s1: 2, s2: 2 });
  });

  it("skips a scorer who plays or scores at the same time elsewhere", () => {
    const matches = [{ key: "1", at: at(10), people: ["p1", "p2"] }];
    const busy = [
      { at: at(9, 45), minutes: 30, people: ["s1", "x"] },
      { at: at(10, 15), minutes: 15, people: ["y", "z"], scorerId: "s2" },
    ];
    expect(shareScorers(matches, ["s1", "s2", "s3"], 30, busy).get("1")).toBe("s3");
    expect(shareScorers(matches, ["s1", "s2"], 30, busy).has("1")).toBe(false);
  });

  it("two matches at once need two scorers; a waiting match goes by load", () => {
    const matches = [
      { key: "1", at: at(10), people: ["p1", "p2"] },
      { key: "2", at: at(10), people: ["p3", "p4"] },
      { key: "3", at: null, people: [] },
    ];
    const got = shareScorers(matches, ["s1", "s2"], 30, []);
    expect(new Set([got.get("1"), got.get("2")])).toEqual(new Set(["s1", "s2"]));
    expect(got.get("3")).toBe("s1");
  });
});

describe("semi-finals best of (10 Dec)", () => {
  it("knockout 1, semis and final 3", () => {
    const ids = Array.from({ length: 8 }, (_, i) => `e${i + 1}`);
    const { matches } = generateFixtures({
      sport: "CARROM",
      entryType: "SINGLES",
      format: "KNOCKOUT",
      entryIds: ids,
      bestOf: { group: 3, knockout: 1, semi: 3, final: 3 },
      startsOn: new Date(Date.UTC(2027, 0, 4)),
      endsOn: new Date(Date.UTC(2027, 0, 8)),
      venueCount: 2,
    });
    const by = (p: string) => matches.filter((m) => m.label?.startsWith(p)).map((m) => m.bestOf);
    expect(by("QF")).toEqual([1, 1, 1, 1]);
    expect(by("SF")).toEqual([3, 3]);
    expect(by("Final")).toEqual([3]);
  });
});

describe("schedule style and the final on the last day (2 Jan)", () => {
  // 6:00 to 9:00 pm, 20-minute matches: 9 slots an evening (6:00 … 8:40).
  const evening = { firstMatch: 18 * 60, dayEnd: 21 * 60, matchMinutes: 20 };
  const istDay = (m: GeneratedMatch) =>
    new Date(m.scheduledAt.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const perDay = (ms: GeneratedMatch[]) => {
    const out = new Map<string, number>();
    for (const m of ms) out.set(istDay(m), (out.get(istDay(m)) ?? 0) + 1);
    return [...out.entries()];
  };

  it("spreads over the dates by default, as before", () => {
    const { matches } = generateFixtures(
      input({ format: "ROUND_ROBIN", entryIds: ids(6), venueCount: 1, ...evening }),
    );
    expect(perDay(matches).map(([, n]) => n)).toEqual([3, 3, 3, 3, 3]);
  });

  it("fills each evening up to the end time before the next day", () => {
    const { matches } = generateFixtures(
      input({
        format: "ROUND_ROBIN",
        entryIds: ids(6),
        venueCount: 1,
        ...evening,
        scheduleStyle: "FILL",
      }),
    );
    expect(perDay(matches)).toEqual([
      ["2026-12-07", 9],
      ["2026-12-08", 6],
    ]);
    const last = matches.filter((m) => istDay(m) === "2026-12-07").at(-1)!;
    expect(last.scheduledAt.toISOString()).toBe("2026-12-07T15:10:00.000Z"); // 8:40 pm IST
  });

  it("keeps the final for the last day and fills the first evenings with the rest", () => {
    const { matches } = generateFixtures(
      input({ ...evening, scheduleStyle: "FILL", finalOnLastDay: true }),
    );
    const final = byLabel(matches, "Final");
    expect(final.scheduledAt.toISOString()).toBe("2026-12-11T12:30:00.000Z"); // Fri 6:00 pm
    for (const m of matches.filter((x) => x !== final)) expect(istDay(m)).toBe("2026-12-07");
  });

  it("keeps the final for the last day when spreading too", () => {
    const { matches } = generateFixtures(input({ ...evening, finalOnLastDay: true }));
    const final = byLabel(matches, "Final");
    expect(istDay(final)).toBe("2026-12-11");
    for (const m of matches.filter((x) => x !== final)) expect(istDay(m) < "2026-12-11").toBe(true);
  });

  it("puts the rest on the last day ahead of the final when the days before are full", () => {
    // 15 league matches and a final on 1 table, 9 slots an evening, over two days.
    const { matches } = generateFixtures(
      input({
        format: "ROUND_ROBIN_THEN_FINAL",
        entryIds: ids(6),
        venueCount: 1,
        ...evening,
        startsOn: new Date("2026-12-07"),
        endsOn: new Date("2026-12-08"),
        scheduleStyle: "FILL",
        finalOnLastDay: true,
      }),
    );
    const final = byLabel(matches, "Final");
    expect(istDay(final)).toBe("2026-12-08");
    const league = matches.filter((m) => m.stage === "GROUP");
    expect(league.every((m) => m.scheduledAt < final.scheduledAt)).toBe(true);
    expect(perDay(matches)).toEqual([
      ["2026-12-07", 9],
      ["2026-12-08", 7],
    ]);
  });

  it("changes nothing for a format without a final, or a single day", () => {
    const league = (finalOnLastDay: boolean) =>
      generateFixtures(
        input({ format: "ROUND_ROBIN", entryIds: ids(5), venueCount: 1, finalOnLastDay }),
      ).matches.map((m) => m.scheduledAt.toISOString());
    expect(league(true)).toEqual(league(false));
    const oneDay = generateFixtures(
      input({ endsOn: new Date("2026-12-07"), finalOnLastDay: true }),
    ).matches;
    expect(oneDay.every((m) => istDay(m) === "2026-12-07")).toBe(true);
  });
});
