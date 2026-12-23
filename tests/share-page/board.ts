// The tournament drawn on the Share-Fixtures, M-Share-Fixtures and Share-Print(-Player) mocks, row for row,
// so the page and its PDFs can be compared with them. Only the round names follow the app
// ("R16 1", where the mock says "Round 1").
import { db } from "../../src/lib/db";
import type { EntryType, Prisma, Sport } from "../../src/generated/prisma/client";
import { newGameRules } from "../../src/lib/scoring/rules";

export const BOARD_NOW = "2026-12-28T13:35:00Z"; // Mon 28 Dec, 7:05 pm IST
export const CODE = "BoardShareCode00000001";

type Raw = { sport: Sport; type: EntryType; rows: string[]; more?: string[] };

// day | time | side A | side B | round | place | status | rounds or note
const GAMES: Raw[] = [
  {
    sport: "TABLE_TENNIS",
    type: "SINGLES",
    rows: [
      "28|6:00|Pruthvi|Devang|R16 1|Table 2|DONE|11-7 8-11 11-9",
      "28|6:30|Kapil|Tushar|R16 2|Table 2|LIVE|11-8 / 6-4",
      "28|7:00|Kaushik|Bharat|R16 3|Table 2|UPCOMING",
      "28|7:30|Harsh|Sheel|R16 4|Table 2|UPCOMING",
      "29|6:00|Vikas|Niraj|R16 5|Table 2|UPCOMING",
      "29|6:30|Amit|Manoj|R16 6|Table 2|UPCOMING",
      "30|6:00|>R16 1|>R16 2|QF 1|Table 2|WAITING",
      "31|7:30|>SF 1|>SF 2|Final|Table 2|WAITING",
    ],
  },
  {
    sport: "TABLE_TENNIS",
    type: "DOUBLES",
    rows: [
      "28|6:00|Kandarp & Dhrimil|Piyush & Chirag|R16 1|Table 1|DONE|11-6 11-8",
      "28|6:30|Rahul & Satyam|Dhruman & Tilak|R16 2|Table 1|LIVE|11-9 / 7-5",
      "28|7:00|Jay & Samarth|Raj & Akshay|R16 3|Table 1|UPCOMING",
      "29|6:00|Jainil & Prince|Kandarp & Dhrimil|QF 1|Table 1|UPCOMING",
      "29|6:30|Pranjal & Siddharth|>R16 2|QF 2|Table 1|WAITING",
      "29|7:00|Priyank & Ankush|Kishan & Kaif|QF 3|Table 1|UPCOMING",
      "29|7:30|Dipali & Rutvi|>R16 3|QF 4|Table 1|WAITING",
      "30|6:00|>QF 1|>QF 2|SF 1|Table 1|WAITING",
      "30|6:30|>QF 3|>QF 4|SF 2|Table 1|WAITING",
      "31|7:00|>SF 1|>SF 2|Final|Table 1|WAITING",
    ],
  },
  {
    sport: "CARROM",
    type: "SINGLES",
    rows: [
      "28|6:30|Bharat|Pruthvi|R16 1|Carrom 3|DONE|0-1",
      "28|7:30|Devang|Kaushik|R16 2|Carrom 3|UPCOMING",
      "29|6:00|Tushar|Sheel|R16 3|Carrom 3|UPCOMING",
      "29|7:00|Manoj|Kapil|R16 4|Carrom 3|UPCOMING",
      "31|6:30|>SF 1|>SF 2|Final|Carrom 3|WAITING",
    ],
  },
  {
    sport: "CARROM",
    type: "DOUBLES",
    rows: [
      "28|6:00|Vikas & Priyank|Pranjal & Prince|R16 1|Carrom 1|DONE|0-1",
      "28|6:00|Jay & Nirav|Rajesh & Dhruman|R16 2|Carrom 2|DONE|1-0",
      "28|6:30|Kishan & Kaif|Rutvik & Mohit|R16 3|Carrom 1|LIVE|/ 0-0",
      "28|7:30|Rahul & Tejas|Uzma & Karishma|R16 4|Carrom 1|UPCOMING",
      "28|7:30|Raj & Akshay|Niraj & Siddharth|R16 5|Carrom 2|UPCOMING",
      "28|8:00|Satyam & Kamlesh|Ankit & Harsh|R16 6|Carrom 1|UPCOMING",
      "29|6:00|Dhvani & Rutu|Jay & Nirav|QF 2|Carrom 2|UPCOMING",
      "29|7:00|Dipali & Rutvi|Pranjal & Prince|QF 1|Carrom 1|UPCOMING",
      "30|6:00|>QF 1|>QF 2|SF 1|Carrom 1|WAITING",
      "31|6:00|>SF 1|>SF 2|Final|Carrom 1|WAITING",
    ],
  },
  {
    sport: "FOOSBALL",
    type: "DOUBLES",
    rows: [
      "29|8:00|Rahul & Kandarp|Pranjal & Dhrimil|QF 1|Foosball 1|UPCOMING",
      "29|8:30|Jay & Tilak|Raj & Akshay|QF 2|Foosball 1|UPCOMING",
      "29|9:00|Niraj & Siddharth|Amit & Prince|QF 3|Foosball 1|UPCOMING",
      "29|9:30|Dipali & Rutvi|Mihir & Priyank|QF 4|Foosball 1|UPCOMING",
      "30|7:00|>QF 1|>QF 2|SF 1|Foosball 1|WAITING",
      "30|7:30|>QF 3|>QF 4|SF 2|Foosball 1|WAITING",
      "31|8:00|>SF 1|>SF 2|Final|Foosball 1|WAITING",
    ],
  },
];

const at = (day: string, time: string) => {
  const [h, m] = time.split(":").map(Number);
  // IST is UTC+5:30.
  return new Date(Date.UTC(2026, 11, Number(day), h! + 12, m!) - 5.5 * 3600_000);
};
const rounds = (s: string) =>
  [...s.matchAll(/(\d+)-(\d+)/g)].map((x) => ({ a: Number(x[1]), b: Number(x[2]) }));

/** Adds a match by hand: `sides` are first names joined by " & ", or ">SF 1" for its winner. */
export async function addMatch(
  gameId: string,
  sport: Sport,
  row: string,
  over: Partial<Prisma.MatchUncheckedCreateInput> = {},
) {
  const [day, time, a, b, label, venue, status, result = ""] = row.split("|") as string[];
  const entry = async (side: string) => {
    if (side.startsWith(">")) return null;
    const people = [];
    for (const name of side.split(" & ")) {
      const email = `${name.toLowerCase().replace(/ /g, ".")}@techholding.co`;
      people.push(
        await db.person.upsert({
          where: { email },
          update: {},
          // A surname and a phone, so the tests can prove that neither reaches the page.
          create: { name: `${name} Surnamesen`, email, phone: "9876543210" },
        }),
      );
    }
    const ids = people.map((p) => p.id);
    const found = await db.entry.findFirst({
      where: { gameId, members: { every: { personId: { in: ids } } } },
    });
    return (
      found ??
      (await db.entry.create({
        data: { gameId, members: { create: ids.map((personId) => ({ personId })) } },
      }))
    );
  };
  const [ea, eb] = [await entry(a!), await entry(b!)];
  const [past, now] = status === "LIVE" ? result.split("/") : [result, ""];
  const games = rounds(past ?? "");
  const won = (s: "a" | "b") => games.filter((g) => (s === "a" ? g.a > g.b : g.b > g.a)).length;
  const rules = newGameRules(sport as Exclude<Sport, "CRICKET">);
  const stage = label!.startsWith("SF") ? "semi" : label === "Final" ? "final" : "knockout";
  const match = await db.match.create({
    data: {
      gameId,
      stage: "KNOCKOUT",
      round: { R: 1, Q: 2, S: 3, F: 4 }[label![0]!] ?? 1,
      slot: Number(label!.split(" ")[1] ?? 1) - 1,
      label,
      bestOf: rules.bestOf[stage],
      entryAId: ea?.id,
      entryBId: eb?.id,
      scheduledAt: day ? at(day, time!) : null,
      venue: venue || null,
      status: status as Prisma.MatchUncheckedCreateInput["status"],
      winnerEntryId: status === "DONE" ? (won("a") > won("b") ? ea : eb)?.id : undefined,
      score:
        status === "DONE" || status === "LIVE"
          ? { games, ...(status === "LIVE" ? { current: rounds(now ?? "")[0] } : {}) }
          : undefined,
      startedAt: status === "LIVE" ? at(day!, time!) : undefined,
      rules,
      ...over,
    },
  });
  // "Winner of QF 1" comes from the match that feeds this one. A feeder that isn't drawn on the
  // mock gets a stand-in in the cricket game, which the page leaves out.
  for (const [side, name] of [
    ["A", a!],
    ["B", b!],
  ] as const) {
    if (!name.startsWith(">")) continue;
    const next = { nextMatchId: match.id, nextSide: side };
    const drawn = await db.match.updateMany({
      where: { gameId, label: name.slice(1), nextMatchId: null },
      data: next,
    });
    if (drawn.count) continue;
    const { tournamentId } = await db.game.findUniqueOrThrow({ where: { id: gameId } });
    const key = { tournamentId, sport: "CRICKET", entryType: "TEAM" } as const;
    const hidden = await db.game.upsert({
      where: { tournamentId_sport_entryType: key },
      update: {},
      create: { ...key, status: "COMING_SOON" },
    });
    await db.match.create({
      data: {
        gameId: hidden.id,
        stage: "KNOCKOUT",
        round: 1,
        slot: 0,
        bestOf: 3,
        label: name.slice(1),
        ...next,
      },
    });
  }
  return match;
}

export async function makeBoard() {
  // Two people with one first name, for the test that tells them apart. They play in no game here.
  // Made first, because the app reads who shares a name at most every 30 seconds.
  await db.person.createMany({
    data: [
      { name: "Zed Navasen", email: "zed.nava@techholding.co" },
      { name: "Zed Lakhasen", email: "zed.lakha@techholding.co" },
    ],
  });
  const t = await db.tournament.create({
    data: {
      name: "TH Khel Mahakumbh · Dec 2026",
      startsOn: new Date("2026-12-28"),
      endsOn: new Date("2026-12-31"),
      sports: ["TABLE_TENNIS", "CARROM", "FOOSBALL"],
      shareCode: CODE,
    },
  });
  for (const g of GAMES) {
    const rules = newGameRules(g.sport as Exclude<Sport, "CRICKET">);
    const game = await db.game.create({
      data: {
        tournamentId: t.id,
        sport: g.sport,
        entryType: g.type,
        status: "RUNNING",
        format: "KNOCKOUT",
        startsOn: t.startsOn,
        rules,
      },
    });
    for (const row of g.rows) await addMatch(game.id, g.sport, row);
  }
  return t;
}
