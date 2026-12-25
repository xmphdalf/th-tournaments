import { describe, expect, it } from "vitest";
import {
  computeStandings,
  type StandingsEntry,
  type StandingsMatch,
  type StandingsRow,
} from "./standings";

const entry = (id: string, extra: Partial<StandingsEntry> = {}): StandingsEntry => ({
  id,
  group: null,
  withdrawnAt: null,
  replacesId: null,
  ...extra,
});

/** A finished group match. `games` are [a, b] per game; the winner is whoever took more games. */
function done(a: string, b: string, games: [number, number][], bestOf = 1): StandingsMatch {
  const aGames = games.filter(([x, y]) => x > y).length;
  return {
    stage: "GROUP",
    status: "DONE",
    bestOf,
    entryAId: a,
    entryBId: b,
    winnerEntryId: aGames > games.length - aGames ? a : b,
    score: { mode: "simple", games: games.map(([x, y]) => ({ a: x, b: y })) },
  };
}

/** Best of 3 with fixed 11–5 games: "2-0", "2-1", "0-2" or "1-2" from A's side. */
function bo3(a: string, b: string, result: "2-0" | "2-1" | "0-2" | "1-2"): StandingsMatch {
  const win: [number, number] = [11, 5];
  const lose: [number, number] = [5, 11];
  const games = {
    "2-0": [win, win],
    "2-1": [win, lose, win],
    "0-2": [lose, lose],
    "1-2": [win, lose, lose],
  }[result];
  return done(a, b, games, 3);
}

const walkover = (a: string, b: string, winner: string, bestOf = 1): StandingsMatch => ({
  stage: "GROUP",
  status: "WALKOVER",
  bestOf,
  entryAId: a,
  entryBId: b,
  winnerEntryId: winner,
  score: null,
});

const notDone = (
  a: string,
  b: string,
  status: "UPCOMING" | "LIVE" = "UPCOMING",
): StandingsMatch => ({
  stage: "GROUP",
  status,
  bestOf: 1,
  entryAId: a,
  entryBId: b,
  winnerEntryId: null,
  score: status === "LIVE" ? { games: [], current: { a: 3, b: 2 } } : null,
});

const ids = (rows: StandingsRow[]) => rows.map((r) => r.entryId);
const row = (rows: StandingsRow[], id: string) => rows.find((r) => r.entryId === id)!;
const abc = [entry("a"), entry("b"), entry("c")];

describe("computeStandings", () => {
  it("gives 2 points per win and fills the table columns", () => {
    const rows = computeStandings(
      [entry("isha"), entry("vikram"), entry("pooja")],
      [
        done("isha", "vikram", [[25, 10]]),
        done("isha", "pooja", [[25, 20]]),
        done("vikram", "pooja", [[25, 15]]),
      ],
    );
    expect(ids(rows)).toEqual(["isha", "vikram", "pooja"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(rows[0]).toEqual({
      rank: 1,
      entryId: "isha",
      entryIds: ["isha"],
      group: null,
      played: 2,
      won: 2,
      lost: 0,
      gamesWon: 2,
      gamesLost: 0,
      gamesDiff: 2,
      pointDiff: 20,
      points: 4,
      tieBreak: null,
      tieWithNext: null,
      live: false,
      withdrawn: false,
      nrr: null,
    });
    expect(row(rows, "pooja")).toMatchObject({ played: 2, won: 0, lost: 2, gamesDiff: -2 });
  });

  it("counts finished matches only; a live match just sets the live flag", () => {
    const rows = computeStandings(abc, [
      done("a", "b", [[11, 5]]),
      notDone("a", "c", "LIVE"),
      notDone("b", "c"),
    ]);
    expect(row(rows, "a")).toMatchObject({ played: 1, live: true });
    expect(row(rows, "c")).toMatchObject({ played: 0, live: true });
    expect(row(rows, "b")).toMatchObject({ played: 1, live: false });
  });

  it("ignores knockout matches", () => {
    const rows = computeStandings(abc.slice(0, 2), [
      { ...done("a", "b", [[11, 3]]), stage: "KNOCKOUT" },
    ]);
    expect(rows.map((r) => r.played)).toEqual([0, 0]);
  });

  it("breaks a tie by head-to-head even when the loser has better games +/−", () => {
    // a and b finish on 4 points; b is +3 on games but lost to a. c and d finish on 2.
    const rows = computeStandings(
      [entry("a"), entry("b"), entry("c"), entry("d")],
      [
        bo3("a", "b", "2-1"),
        bo3("a", "c", "2-1"),
        bo3("d", "a", "2-0"),
        bo3("b", "c", "2-0"),
        bo3("b", "d", "2-0"),
        bo3("c", "d", "2-0"),
      ],
    );
    expect(ids(rows)).toEqual(["a", "b", "c", "d"]);
    expect(row(rows, "a")).toMatchObject({ points: 4, gamesDiff: 0 });
    expect(row(rows, "b")).toMatchObject({ points: 4, gamesDiff: 3 });
    expect(rows.map((r) => r.tieBreak)).toEqual([
      "HEAD_TO_HEAD",
      "HEAD_TO_HEAD",
      "HEAD_TO_HEAD",
      "HEAD_TO_HEAD",
    ]);
  });

  it("uses games +/− when head-to-head is level", () => {
    // a beat b, b beat c, c beat a: every row has 2 points and 1 head-to-head win.
    const rows = computeStandings(abc, [
      bo3("a", "b", "2-0"),
      bo3("b", "c", "2-1"),
      bo3("c", "a", "2-1"),
    ]);
    expect(ids(rows)).toEqual(["a", "c", "b"]);
    expect(rows.map((r) => r.gamesDiff)).toEqual([1, 0, -1]);
    // All three played only each other, so the countback decides it on their games.
    expect(rows.map((r) => r.tieBreak)).toEqual(["HEAD_TO_HEAD", "HEAD_TO_HEAD", "HEAD_TO_HEAD"]);
  });

  it("uses point difference when head-to-head and games +/− are level", () => {
    const rows = computeStandings(abc, [
      done("a", "b", [[11, 9]]),
      done("b", "c", [[11, 5]]),
      done("c", "a", [[11, 6]]),
    ]);
    expect(ids(rows)).toEqual(["b", "c", "a"]);
    expect(rows.map((r) => r.pointDiff)).toEqual([4, -1, -3]);
    expect(rows.map((r) => r.tieBreak)).toEqual(["HEAD_TO_HEAD", "HEAD_TO_HEAD", "HEAD_TO_HEAD"]);
  });

  it("flags rows still level after every rule", () => {
    const rows = computeStandings(abc.slice(0, 2), []);
    expect(ids(rows)).toEqual(["a", "b"]);
    expect(rows.map((r) => r.tieBreak)).toEqual(["UNDECIDED", "UNDECIDED"]);
  });

  it("counts a walkover as a win with games won, and leaves point difference alone", () => {
    const rows = computeStandings(abc, [
      walkover("a", "b", "a", 3),
      bo3("a", "c", "2-0"),
      bo3("b", "c", "2-0"),
    ]);
    expect(row(rows, "a")).toMatchObject({
      played: 2,
      won: 2,
      points: 4,
      gamesWon: 4,
      pointDiff: 12,
    });
    expect(row(rows, "b")).toMatchObject({
      played: 2,
      won: 1,
      lost: 1,
      gamesLost: 2,
      pointDiff: 12,
    });
  });

  it("merges a replacement into the row of the entry it replaced", () => {
    const rows = computeStandings(
      [entry("x1"), entry("x2", { replacesId: "x1" }), entry("y"), entry("z")],
      [done("x1", "y", [[11, 5]]), done("x2", "z", [[11, 5]]), notDone("y", "z")],
    );
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      entryId: "x2",
      entryIds: ["x1", "x2"],
      played: 2,
      won: 2,
      points: 4,
    });
  });

  it("ranks each group on its own", () => {
    const rows = computeStandings(
      [
        entry("a", { group: "A" }),
        entry("b", { group: "A" }),
        entry("c", { group: "B" }),
        entry("d", { group: "B" }),
      ],
      [done("b", "a", [[11, 5]]), done("c", "d", [[11, 5]])],
    );
    expect(rows.map((r) => `${r.group}${r.rank}:${r.entryId}`)).toEqual([
      "A1:b",
      "A2:a",
      "B1:c",
      "B2:d",
    ]);
  });

  describe("withdrawn from the event", () => {
    const four = (withdrawn: string) => [
      entry("a"),
      entry("b"),
      entry("c"),
      entry("d", { withdrawnAt: withdrawn ? new Date("2026-12-03T05:00:00Z") : null }),
    ];

    it("removes all their results when they played under half their matches", () => {
      const rows = computeStandings(four("d"), [
        done("a", "b", [[11, 5]]),
        done("a", "c", [[11, 5]]),
        done("d", "a", [[11, 5]]),
        done("b", "c", [[11, 5]]),
        notDone("b", "d"),
        notDone("c", "d"),
      ]);
      expect(ids(rows)).toEqual(["a", "b", "c", "d"]);
      expect(row(rows, "a")).toMatchObject({ played: 2, won: 2, lost: 0 });
      expect(row(rows, "d")).toMatchObject({ rank: 4, played: 0, points: 0, withdrawn: true });
    });

    it("keeps played results and gives the rest to opponents as walkovers", () => {
      const rows = computeStandings(four("d"), [
        done("a", "b", [[11, 5]]),
        done("a", "c", [[11, 5]]),
        done("b", "c", [[11, 5]]),
        done("d", "a", [[11, 5]]),
        done("d", "b", [[11, 5]]),
        notDone("c", "d"),
      ]);
      expect(row(rows, "d")).toMatchObject({ played: 3, won: 2, lost: 1, gamesLost: 1, points: 4 });
      expect(row(rows, "c")).toMatchObject({ played: 3, won: 1, lost: 2, gamesWon: 1, points: 2 });
      // The walkover added no round points.
      expect(row(rows, "c").pointDiff).toBe(-12);
    });
  });
});

describe("a match a player couldn't finish", () => {
  it("counts like a walkover: a win, games won without playing, no point difference", () => {
    const retired: StandingsMatch = {
      stage: "GROUP",
      status: "DONE",
      bestOf: 1,
      entryAId: "a",
      entryBId: "b",
      winnerEntryId: "a",
      score: { mode: "simple", games: [], current: { a: 4, b: 3 }, retired: "B" },
    };
    const rows = computeStandings([entry("a"), entry("b")], [retired]);
    expect(row(rows, "a")).toMatchObject({ won: 1, points: 2, gamesWon: 1, pointDiff: 0 });
    expect(row(rows, "b")).toMatchObject({ lost: 1, gamesLost: 1, pointDiff: 0 });
  });
});

describe("matches added by hand (§13)", () => {
  it("a friendly never touches the table; a play-off counts", () => {
    const friendly = { ...done("c", "a", [[11, 2]]), counts: false };
    const rows = computeStandings(abc, [done("a", "b", [[11, 5]]), friendly]);
    expect(row(rows, "c").played).toBe(0);
    expect(row(rows, "a").won).toBe(1);
    const playoff = { ...done("c", "a", [[11, 2]]), counts: true };
    const after = computeStandings(abc, [done("a", "b", [[11, 5]]), playoff]);
    expect(row(after, "c").won).toBe(1);
  });
});

describe("countback (ITTF, decided 9 Dec)", () => {
  const abcd = [entry("a"), entry("b"), entry("c"), entry("d")];
  // Best of 5, every game 11–5: "3-2" etc. from A's side.
  const bo5 = (a: string, b: string, aGames: number, bGames: number): StandingsMatch => {
    const games: [number, number][] = [
      ...Array.from({ length: aGames }, (): [number, number] => [11, 5]),
      ...Array.from({ length: bGames }, (): [number, number] => [5, 11]),
    ];
    return done(a, b, games, 5);
  };

  it("ranks a three-way tie on games between the tied only, as ratios", () => {
    // Table Tennis Scotland's countback example: A, B and D on 2 wins, C on none.
    const rows = computeStandings(abcd, [
      bo5("a", "b", 3, 2),
      bo5("a", "c", 3, 0),
      bo5("d", "a", 3, 1),
      bo5("b", "c", 3, 2),
      bo5("b", "d", 3, 0),
      bo5("d", "c", 3, 1),
    ]);
    // Between A, B, D: B 5–3 (1.67), A 4–5 (0.80), D 3–4 (0.75).
    expect(ids(rows)).toEqual(["b", "a", "d", "c"]);
  });

  it("settles each smaller tie by the results between its own rows", () => {
    // a, b, c each 4 points. a beat b and c, so a is first; b and c then go by their own match.
    const rows = computeStandings(abcd, [
      done("a", "b", [[11, 9]]),
      done("a", "c", [[11, 9]]),
      done("b", "c", [[11, 1]]),
      done("c", "d", [[11, 1]]),
      done("b", "d", [[11, 1]]),
      done("d", "a", [[11, 1]]),
    ]);
    expect(ids(rows).slice(0, 3)).toEqual(["a", "b", "c"]);
    expect(rows.map((r) => r.tieBreak).slice(0, 3)).toEqual([
      "HEAD_TO_HEAD",
      "HEAD_TO_HEAD",
      "HEAD_TO_HEAD",
    ]);
  });

  it("a play-off settles a tie that was level on everything, and only that tie", () => {
    const before = computeStandings(abc.slice(0, 2), []);
    expect(before.map((r) => r.tieBreak)).toEqual(["UNDECIDED", "UNDECIDED"]);
    const playoff = { ...done("b", "a", [[11, 7]]), counts: true, added: true };
    const after = computeStandings(abc.slice(0, 2), [playoff]);
    expect(ids(after)).toEqual(["b", "a"]);
    // It adds no points or matches played: nobody else's place can move.
    expect(row(after, "b")).toMatchObject({ points: 0, played: 0 });
    expect(after.map((r) => r.tieWithNext)).toEqual(["HEAD_TO_HEAD", null]);
  });
});

describe("double walkover (§9, decided 9 Dec)", () => {
  it("is a loss for both, with the games lost and no points", () => {
    const both: StandingsMatch = { ...walkover("a", "b", "a"), winnerEntryId: null };
    const rows = computeStandings(abc, [both, done("a", "c", [[11, 3]])]);
    expect(row(rows, "a")).toMatchObject({ played: 2, won: 1, lost: 1, points: 2, gamesDiff: 0 });
    expect(row(rows, "b")).toMatchObject({ played: 1, won: 0, lost: 1, points: 0, gamesDiff: -1 });
  });

  it("never ranks a no-show above someone who played and lost", () => {
    // a beat b 11–9; a–c and b–c were both out. c didn't play at all.
    const out = (x: string, y: string): StandingsMatch => ({
      ...walkover(x, y, x),
      winnerEntryId: null,
    });
    const rows = computeStandings(abc, [done("a", "b", [[11, 9]]), out("a", "c"), out("b", "c")]);
    expect(ids(rows)).toEqual(["a", "b", "c"]);
  });
});

describe("cricket: net run rate breaks a tie on points", () => {
  /** A cricket result: A batted first. Each side is [runs, wickets, balls]; 7 wickets is all out. */
  function cricket(
    a: string,
    b: string,
    first: [number, number, number],
    second: [number, number, number],
    winner: string,
  ): StandingsMatch {
    const inn = (batting: "A" | "B", [runs, wickets, balls]: [number, number, number]) => ({
      batting,
      runs,
      wickets,
      balls,
      maxBalls: 60,
      allOut: 7,
      closed: true,
      superOver: false,
    });
    return {
      stage: "GROUP",
      status: "DONE",
      bestOf: 1,
      entryAId: a,
      entryBId: b,
      winnerEntryId: winner,
      score: { games: [], cricket: { innings: [inn("A", first), inn("B", second)] } },
    };
  }

  it("ranks teams level on points by net run rate, all out counting full overs", () => {
    // a beat b big, b beat c, c beat a narrowly: everyone has 2 points.
    const rows = computeStandings(abc, [
      cricket("a", "b", [100, 2, 60], [50, 7, 30], "a"), // b all out: 30 balls count as 60
      cricket("b", "c", [80, 3, 60], [70, 5, 60], "b"),
      cricket("c", "a", [90, 4, 60], [89, 6, 60], "c"),
    ]);
    expect(rows.map((r) => r.points)).toEqual([2, 2, 2]);
    // b: 130 for, 170 against (−2.00); c: 160 for, 169 against (−0.45).
    expect(ids(rows)).toEqual(["a", "c", "b"]);
    // a: 189 off 120 balls, 140 against off 120: (9.45 − 7.00) = +2.45
    expect(row(rows, "a").nrr).toBeCloseTo(2.45, 3);
    expect(row(rows, "a").tieBreak).toBe("NET_RUN_RATE");
  });

  it("leaves walkovers out of the run rate, and is null before a match is played", () => {
    const rows = computeStandings(abc.slice(0, 2), [walkover("a", "b", "a")], { cricket: true });
    expect(rows.map((r) => r.nrr)).toEqual([null, null]);
    expect(computeStandings(abc, []).every((r) => r.nrr === null)).toBe(true);
  });

  it("formats the run rate as tables do", async () => {
    const { nrrText } = await import("./standings");
    expect(nrrText(2.45)).toBe("+2.450");
    expect(nrrText(-0.3333)).toBe("−0.333");
    expect(nrrText(0.0001)).toBe("0.000");
    expect(nrrText(null)).toBe("–");
  });
});
