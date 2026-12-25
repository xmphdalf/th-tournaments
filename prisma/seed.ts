/**
 * Seeds the sample data the design mocks use: 41 people, the four sports, and the games,
 * brackets and matches in the states the screens show, so built screens can be compared 1:1.
 *
 * Run: npm run db:seed. It replaces all people, tournaments, games and matches each time
 * (not the sign-in accounts), and gives the same ids every run, so links stay valid.
 *
 * Dates: the mocks' "today" is Tue 1 Dec 2026. By default every date is moved so that mock
 * "today" is today in the app time zone ("Today, 5:30 pm" then reads right). To get the exact mock dates, run
 *   SEED_TODAY=2026-12-01 npm run db:seed
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  PrismaClient,
  type EntryType,
  type GameFormat,
  type GameStatus,
  type MatchEventType,
  type MatchStatus,
  Prisma,
  type ScoringMode,
  type Sport,
  type Stage,
} from "../src/generated/prisma/client";
import { localDayKey } from "../src/lib/format";
import { zonedTime } from "../src/lib/zone";
import * as pickleball from "../src/lib/scoring/pickleball";
import { reduce, type Sport as ScoredSport } from "../src/lib/scoring/reduce";
import { toReducerEvent } from "../src/lib/match-events";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// ───────────────────────── dates ─────────────────────────

const TODAY = process.env.SEED_TODAY ?? localDayKey(new Date());
const dayKey = (offset: number) => {
  const d = new Date(`${TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
/** The mock day `offset` days from mock-today (1 Dec), at a local clock time like "14:40". */
const at = (offset: number, time: string) => {
  const [h, m] = time.split(":").map(Number);
  return zonedTime(dayKey(offset), h! * 60 + m!);
};
const dateOnly = (offset: number) => new Date(`${dayKey(offset)}T00:00:00Z`);

// ───────────────────────── people ─────────────────────────

type Role = "admin" | "scorer" | undefined;
// [first name, surname, role, phone]. Phones for the nine people the People mock shows are theirs.
const PEOPLE: [string, string, Role, string?][] = [
  ["Kunal", "Shah", "admin", "98250 41122"],
  ["Neha", "Joshi", "scorer", "99099 18734"],
  ["Arjun", "Rao", "scorer", "98980 55210"],
  ["Meera", "Iyer", "scorer"],
  ["Sana", "Khan", "scorer"],
  ["Ritu", "Kapoor", "scorer", "97277 30418"],
  ["Ananya", "Iyer", undefined, "99250 76341"],
  ["Dev", "Malhotra", undefined, "98241 66509"],
  ["Isha", "Verma", undefined, "90990 31287"],
  ["Manav", "Desai", undefined, "97129 44863"],
  ["Priya", "Nair", undefined, "98795 20374"],
  ["Rohan", "Kumar", undefined],
  ["Vikram", "Singh", undefined],
  ["Rahul", "Sharma", undefined],
  ["Pooja", "Menon", undefined],
  ["Kabir", "Bose", undefined],
  ["Harsh", "Patel", undefined],
  ["Tanvi", "Mehta", undefined],
  ["Nikhil", "Gupta", undefined],
  ["Tara", "Sen", undefined],
  ["Omkar", "Kulkarni", undefined],
  ["Kavya", "Reddy", undefined],
  ["Siddharth", "Jain", undefined],
  ["Manish", "Agarwal", undefined],
  ["Zoya", "Ansari", undefined],
  ["Varun", "Chopra", undefined],
  ["Divya", "Pillai", undefined],
  ["Aarav", "Bhatt", undefined],
  ["Yash", "Thakkar", undefined],
  ["Aditya", "Saxena", undefined],
  ["Karan", "Malik", undefined],
  ["Riya", "Banerjee", undefined],
  ["Nisha", "Pandey", undefined],
  ["Anjali", "Desai", undefined],
  ["Rajat", "Sinha", undefined],
  ["Shreya", "Bansal", undefined],
  ["Pranav", "Kale", undefined],
  ["Meghna", "Roy", undefined],
  ["Tejas", "Naik", undefined],
  ["Farhan", "Qureshi", undefined],
  ["Swati", "Mishra", undefined],
];

const key = (first: string) => first.toLowerCase();
const pid = (first: string) => `p-${key(first)}`;
const phoneFor = (i: number) =>
  `${90000 + ((i * 3571) % 9999)} ${String(10000 + ((i * 7919 + 1234) % 89999))}`;

// ───────────────────────── scoring events ─────────────────────────

type G = [number, number];
type EventRow = { type: MatchEventType; payload?: Prisma.InputJsonValue };

/** Points one at a time, alternating, so the game ends exactly on its last point. */
function points(games: G[]): EventRow[] {
  const out: EventRow[] = [];
  for (const [a, b] of games) {
    let x = 0;
    let y = 0;
    const aWins = a > b;
    while (x < a || y < b) {
      // the loser's point first, so the winner scores last
      if (aWins) {
        if (y < b && (y <= x || x >= a)) (y++, out.push({ type: "POINT", payload: { side: "B" } }));
        else (x++, out.push({ type: "POINT", payload: { side: "A" } }));
      } else {
        if (x < a && (x <= y || y >= b)) (x++, out.push({ type: "POINT", payload: { side: "A" } }));
        else (y++, out.push({ type: "POINT", payload: { side: "B" } }));
      }
    }
  }
  return out;
}

/** Pickleball rallies under side-out scoring that end on the game's last point. */
function rallies(games: G[], first: "A" | "B"): EventRow[] {
  const out: EventRow[] = [];
  games.forEach(([a, b], gi) => {
    const startSide = gi % 2 === 0 ? first : first === "A" ? "B" : "A";
    let st = pickleball.start(startSide);
    const aWins = a > b;
    while (st.a < a || st.b < b) {
      // The side that should score next (the loser's points first, the winner's last).
      const want: "A" | "B" = aWins
        ? st.b < b && (st.b <= st.a || st.a >= a)
          ? "B"
          : "A"
        : st.a < a && (st.a <= st.b || st.b >= b)
          ? "A"
          : "B";
      // Win rallies until that side serves, then it scores.
      out.push({ type: "POINT", payload: { side: want } });
      st = pickleball.rallyWon(st, want);
    }
    if (gi < games.length - 1) out.push({ type: "GAME_END" });
  });
  return out;
}

/** "Start game N" taps between finished games, as the scorer pad stores them. */
function withGameEnds(perGame: EventRow[][], live: boolean): EventRow[] {
  const out: EventRow[] = [];
  perGame.forEach((g, i) => {
    out.push(...g);
    if (i < perGame.length - 1 || live) out.push({ type: "GAME_END" });
  });
  return out;
}

/** Carrom rounds (simple mode): chunks of at most 8 points, the winner's last. */
function rounds(games: G[]): EventRow[] {
  const chunks = (n: number) => {
    const k = Math.max(1, Math.ceil(n / 8));
    return Array.from(
      { length: k },
      (_, i) => Math.floor((n * (i + 1)) / k) - Math.floor((n * i) / k),
    );
  };
  const out: EventRow[] = [];
  for (const [a, b] of games) {
    const w = a > b ? "A" : "B";
    const l = w === "A" ? "B" : "A";
    const wc = chunks(Math.max(a, b)).filter((n) => n > 0);
    const lc = chunks(Math.min(a, b)).filter((n) => n > 0);
    wc.forEach((n, i) => {
      const lose = lc[i];
      if (lose) out.push({ type: "ROUND", payload: { winner: l, points: lose } });
      out.push({ type: "ROUND", payload: { winner: w, points: n } });
    });
  }
  return out;
}

// ───────────────────────── the data ─────────────────────────

type Spec = {
  id: string;
  stage: Stage;
  round: number;
  slot: number;
  label: string;
  bestOf: number;
  a?: string; // entry key
  b?: string;
  seedA?: string;
  seedB?: string;
  next?: [string, "A" | "B"]; // match id, side
  when?: Date;
  venue?: string;
  scorer?: string; // first name
  status: MatchStatus;
  mode?: ScoringMode;
  first?: "A" | "B";
  games?: G[]; // finished games
  current?: G; // live game
  winner?: "A" | "B";
  started?: Date;
  finished?: Date;
  withdrew?: "A" | "B";
  noShow?: { by: string; at: Date };
  recorded?: { by: string; at: Date }; // walkover recorded by an admin
  carrom?: boolean;
  liveEvents?: EventRow[]; // hand-written events after the finished games (live carrom)
};

async function main() {
  // Replace the app data. Sign-in accounts (user, session, account) stay.
  await db.matchEvent.deleteMany();
  await db.match.deleteMany();
  await db.entryMember.deleteMany();
  await db.entry.deleteMany();
  await db.registrationGame.deleteMany();
  await db.registration.deleteMany();
  await db.registrationImport.deleteMany();
  await db.game.deleteMany();
  await db.tournament.deleteMany();
  await db.person.deleteMany();

  await db.person.createMany({
    data: PEOPLE.map(([first, last, role, phone], i) => ({
      id: pid(first),
      name: `${first} ${last}`,
      email: `${key(first)}@example.com`,
      phone: phone ?? phoneFor(i),
      isAdmin: role === "admin",
      isScorer: role === "scorer",
    })),
  });

  const T = "t-dec26";
  await db.tournament.create({
    data: {
      id: T,
      name: "Club Games · Dec 2026",
      startsOn: dateOnly(-1),
      endsOn: dateOnly(17),
      sports: ["TABLE_TENNIS", "CARROM", "FOOSBALL", "PICKLEBALL", "CRICKET"],
    },
  });
  await db.registrationImport.createMany({
    data: [
      {
        tournamentId: T,
        fileName: "Club Games – Registrations.csv",
        responses: 43,
        newPeople: 41,
        byId: pid("Kunal"),
        createdAt: at(-6, "11:00"),
      },
      {
        tournamentId: T,
        fileName: "Club Games – Registrations.csv",
        responses: 46,
        newPeople: 3,
        byId: pid("Kunal"),
        createdAt: at(0, "09:30"),
      },
    ],
  });

  // ── games ──
  type GameDef = {
    id: string;
    sport: Sport;
    entryType: EntryType;
    status: GameStatus;
    format?: GameFormat;
    mode: ScoringMode;
    venues: number;
    startsOn?: Date;
    endsOn?: Date;
  };
  const games: GameDef[] = [
    {
      id: "g-tt-s",
      sport: "TABLE_TENNIS",
      entryType: "SINGLES",
      status: "RUNNING",
      format: "GROUPS_THEN_KNOCKOUT",
      mode: "DETAILED",
      venues: 2,
    },
    {
      id: "g-tt-d",
      sport: "TABLE_TENNIS",
      entryType: "DOUBLES",
      status: "RUNNING",
      format: "GROUPS_THEN_KNOCKOUT",
      mode: "SIMPLE",
      venues: 2,
    },
    {
      id: "g-ca-s",
      sport: "CARROM",
      entryType: "SINGLES",
      status: "RUNNING",
      format: "ROUND_ROBIN_THEN_FINAL",
      mode: "SIMPLE",
      venues: 2,
    },
    {
      id: "g-ca-d",
      sport: "CARROM",
      entryType: "DOUBLES",
      status: "NOT_SET_UP",
      mode: "SIMPLE",
      venues: 2,
      startsOn: dateOnly(6),
      endsOn: dateOnly(10),
    },
    {
      id: "g-fo-s",
      sport: "FOOSBALL",
      entryType: "SINGLES",
      status: "RUNNING",
      format: "KNOCKOUT",
      mode: "SIMPLE",
      venues: 1,
    },
    {
      id: "g-pb-d",
      sport: "PICKLEBALL",
      entryType: "DOUBLES",
      status: "RUNNING",
      format: "GROUPS",
      mode: "SIMPLE",
      venues: 2,
    },
    {
      id: "g-cr-t",
      sport: "CRICKET",
      entryType: "TEAM",
      // Ticked, waiting for its teams: the 24 sign-ups below are ready for set-up (25 Dec).
      status: "NOT_SET_UP",
      mode: "SIMPLE",
      venues: 1,
    },
  ];
  for (const g of games) {
    await db.game.create({
      data: {
        id: g.id,
        tournamentId: T,
        sport: g.sport,
        entryType: g.entryType,
        status: g.status,
        format: g.format ?? null,
        defaultScoringMode: g.mode,
        venueCount: g.venues,
        startsOn: g.startsOn ?? (g.status === "RUNNING" ? dateOnly(-1) : null),
        endsOn: g.endsOn ?? (g.status === "RUNNING" ? dateOnly(10) : null),
      },
    });
  }

  // ── registrations (who ticked what; doubles keep the partner as typed) ──
  const signups = new Map<string, Map<string, string | null>>(); // person → game → partner text
  const signUp = (first: string, game: string, partner: string | null = null) => {
    if (!signups.has(first)) signups.set(first, new Map());
    signups.get(first)!.set(game, partner);
  };

  // ── entries ──
  const entryIds = new Map<string, string>(); // "g-tt-s:Dev" → entry id
  async function entry(game: string, members: string[], group?: string, k?: string) {
    const id = `e-${game.slice(2)}-${members.map(key).join("-")}`;
    await db.entry.create({
      data: {
        id,
        gameId: game,
        group: group ?? null,
        members: { create: members.map((m) => ({ personId: pid(m) })) },
      },
    });
    entryIds.set(`${game}:${k ?? members[0]!}`, id);
    for (const m of members) {
      const partner = members.length === 2 ? members.find((x) => x !== m)! : null;
      signUp(m, game, partner);
    }
    return id;
  }
  const ent = (game: string, k: string) => {
    const id = entryIds.get(`${game}:${k}`);
    if (!id) throw new Error(`no entry ${game}:${k}`);
    return id;
  };

  // Table Tennis singles: 13 players in four groups, then quarterfinals.
  const ttGroups: Record<string, string[]> = {
    A: ["Ananya", "Kabir", "Rahul", "Tanvi"],
    B: ["Priya", "Rohan", "Harsh"],
    C: ["Kunal", "Isha", "Nikhil"],
    D: ["Dev", "Manav", "Tara"],
  };
  for (const [g, ms] of Object.entries(ttGroups)) for (const m of ms) await entry("g-tt-s", [m], g);

  // Table Tennis doubles: 8 pairs in two groups (Anjali has no partner yet).
  const ttPairs: Record<string, [string, string][]> = {
    A: [
      ["Dev", "Arjun"],
      ["Rohan", "Kabir"],
      ["Omkar", "Kavya"],
      ["Siddharth", "Manish"],
    ],
    B: [
      ["Varun", "Divya"],
      ["Aarav", "Yash"],
      ["Aditya", "Karan"],
      ["Riya", "Nisha"],
    ],
  };
  for (const [g, ps] of Object.entries(ttPairs)) for (const p of ps) await entry("g-tt-d", p, g);
  signUp("Anjali", "g-tt-d");

  // Carrom singles: 5 players, everyone plays everyone.
  for (const m of ["Isha", "Vikram", "Kunal", "Rahul", "Pooja"]) await entry("g-ca-s", [m]);

  // Carrom doubles: not set up. 11 signed up, 5 pairs and Priya without a partner.
  for (const [a, b] of [
    ["Kunal", "Ananya"],
    ["Isha", "Manav"],
    ["Tanvi", "Nikhil"],
    ["Tara", "Omkar"],
    ["Kavya", "Harsh"],
  ] as const) {
    signUp(a, "g-ca-d", b);
    signUp(b, "g-ca-d", a);
  }
  signUp("Priya", "g-ca-d");

  // Foosball singles: 8 players, knockout.
  for (const m of ["Dev", "Aarav", "Tanvi", "Yash", "Rohan", "Vikram", "Arjun", "Nikhil"])
    await entry("g-fo-s", [m]);

  // Pickleball doubles: 6 pairs in two groups of three.
  const pbPairs: Record<string, [string, string][]> = {
    A: [
      ["Neha", "Swati"],
      ["Shreya", "Pranav"],
      ["Meghna", "Tejas"],
    ],
    B: [
      ["Farhan", "Anjali"],
      ["Rajat", "Zoya"],
      ["Harsh", "Tara"],
    ],
  };
  for (const [g, ps] of Object.entries(pbPairs)) for (const p of ps) await entry("g-pb-d", p, g);

  // Cricket: 24 interested, 6 would own a team.
  const cricket = [
    "Kunal",
    "Ananya",
    "Manav",
    "Priya",
    "Kabir",
    "Isha",
    "Dev",
    "Rohan",
    "Neha",
    "Arjun",
    "Sana",
    "Meera",
    "Pooja",
    "Rahul",
    "Vikram",
    "Harsh",
    "Tanvi",
    "Nikhil",
    "Tara",
    "Omkar",
    "Kavya",
    "Siddharth",
    "Manish",
    "Zoya",
  ];
  const owners = new Set(["Kunal", "Manav", "Priya", "Kabir", "Rohan", "Rahul"]);
  for (const m of cricket) signUp(m, "g-cr-t");

  await withdraw("g-tt-s", "Kabir");
  async function withdraw(game: string, k: string) {
    await db.entry.update({ where: { id: ent(game, k) }, data: { withdrawnAt: at(0, "10:00") } });
  }

  let n = 0;
  for (const [first, gs] of signups) {
    const reg = await db.registration.create({
      data: {
        tournamentId: T,
        personId: pid(first),
        submittedAt:
          at(-7, "10:00").getTime() + n++ * 60_000 > 0
            ? new Date(at(-7, "10:00").getTime() + n * 60_000)
            : at(-7, "10:00"),
        cricketOwner: gs.has("g-cr-t") ? owners.has(first) : null,
      },
    });
    await db.registrationGame.createMany({
      data: [...gs].map(([gameId, partnerText]) => ({
        registrationId: reg.id,
        gameId,
        partnerText: partnerText ? `${partnerText}` : null,
      })),
    });
  }

  // ── matches ──
  const specs: { game: string; spec: Spec }[] = [];
  const add = (game: string, spec: Spec) => specs.push({ game, spec });
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

  // TT singles groups, all played on Mon 30 Nov. Winner is the first-listed player.
  const losers = [7, 9, 5, 8, 6, 4, 9, 3, 7, 5, 8, 6, 4, 9, 7];
  const ttSchedule: [string, number, string, string][] = [
    ["A", 1, "Ananya", "Rahul"],
    ["A", 1, "Kabir", "Tanvi"],
    ["A", 2, "Ananya", "Kabir"],
    ["A", 2, "Rahul", "Tanvi"],
    ["A", 3, "Ananya", "Tanvi"],
    ["A", 3, "Kabir", "Rahul"],
  ];
  for (const g of ["B", "C", "D"]) {
    const [x, y, z] = ttGroups[g]!;
    ttSchedule.push([g, 1, x!, y!], [g, 2, x!, z!], [g, 3, y!, z!]);
  }
  ttSchedule.forEach(([g, round, a, b], i) => {
    const t = 10 * 60 + Math.floor(i / 2) * 30;
    const time = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
    add("g-tt-s", {
      id: `m-tt-s-g${g.toLowerCase()}-${i + 1}`,
      stage: "GROUP",
      round,
      slot: i + 1,
      label: `Group ${g}`,
      bestOf: 1,
      a,
      b,
      when: at(-1, time),
      venue: `Table ${(i % 2) + 1}`,
      scorer: i % 2 ? "Arjun" : "Neha",
      status: "DONE",
      mode: "SIMPLE",
      games: [[11, losers[i]!]],
      winner: "A",
      started: at(-1, time),
      finished: new Date(at(-1, time).getTime() + 12 * 60_000),
    });
  });
  // TT singles knockout: the states the mocks show.
  const ko = { stage: "KNOCKOUT", bestOf: 3 } as const;
  add("g-tt-s", {
    ...ko,
    id: "m-tt-s-qf1",
    round: 1,
    slot: 1,
    label: "QF 1",
    a: "Ananya",
    b: "Rohan",
    next: ["m-tt-s-sf1", "A"],
    seedA: "A1",
    seedB: "B2",
    when: at(0, "11:30"),
    venue: "Table 1",
    scorer: "Neha",
    status: "DONE",
    mode: "DETAILED",
    first: "A",
    games: [
      [11, 8],
      [9, 11],
      [11, 6],
    ],
    winner: "A",
    started: at(0, "11:30"),
    finished: at(0, "12:05"),
  });
  add("g-tt-s", {
    ...ko,
    id: "m-tt-s-qf2",
    round: 1,
    slot: 2,
    label: "QF 2",
    a: "Kunal",
    b: "Manav",
    next: ["m-tt-s-sf1", "B"],
    seedA: "C1",
    seedB: "D2",
    when: at(2, "13:00"),
    venue: "Table 1",
    scorer: "Arjun",
    status: "UPCOMING",
  });
  add("g-tt-s", {
    ...ko,
    id: "m-tt-s-qf3",
    round: 1,
    slot: 3,
    label: "QF 3",
    a: "Priya",
    b: "Kabir",
    next: ["m-tt-s-sf2", "A"],
    seedA: "B1",
    seedB: "A2",
    status: "WALKOVER",
    withdrew: "B",
    winner: "A",
    recorded: { by: "Kunal", at: at(0, "10:00") },
  });
  add("g-tt-s", {
    ...ko,
    id: "m-tt-s-qf4",
    round: 1,
    slot: 4,
    label: "QF 4",
    a: "Dev",
    b: "Isha",
    next: ["m-tt-s-sf2", "B"],
    seedA: "D1",
    seedB: "C2",
    when: at(0, "14:40"),
    venue: "Table 2",
    scorer: "Neha",
    status: "LIVE",
    mode: "DETAILED",
    first: "A",
    games: [[11, 8]],
    current: [7, 5],
    started: at(0, "14:40"),
  });
  add("g-tt-s", {
    ...ko,
    id: "m-tt-s-sf1",
    round: 2,
    slot: 1,
    label: "SF 1",
    a: "Ananya",
    next: ["m-tt-s-final", "A"],
    // Due today and unassigned, so the admin home shows "2 matches have no scorer".
    when: at(0, "13:00"),
    venue: "Table 1",
    status: "WAITING",
  });
  add("g-tt-s", {
    ...ko,
    id: "m-tt-s-sf2",
    round: 2,
    slot: 2,
    label: "SF 2",
    a: "Priya",
    next: ["m-tt-s-final", "B"],
    when: at(0, "14:00"),
    venue: "Table 1",
    status: "WAITING",
  });
  add("g-tt-s", {
    ...ko,
    id: "m-tt-s-final",
    round: 3,
    slot: 1,
    label: "Final",
    bestOf: 5,
    when: at(10, "16:00"),
    venue: "Table 1",
    scorer: "Neha",
    status: "WAITING",
  });

  // TT doubles: groups (5 of 12 played), then semifinals and a final from the group places.
  const dd = (g: string, a: number, b: number) => {
    const ps = ttPairs[g]!;
    return [ps[a]![0]!, ps[b]![0]!] as const;
  };
  const ttdPlan: [string, number, number, number, number, boolean][] = [
    // group, round, pair a, pair b, loser's score (0 = not played yet), played
    ["A", 1, 0, 1, 0, false],
    ["A", 1, 2, 3, 0, false],
    ["A", 2, 1, 2, 7, true],
    ["A", 2, 0, 3, 0, false],
    ["A", 3, 1, 3, 5, true],
    ["A", 3, 0, 2, 0, false],
    ["B", 1, 0, 1, 8, true],
    ["B", 1, 2, 3, 6, true],
    ["B", 2, 0, 2, 9, true],
    ["B", 2, 1, 3, 0, false],
    ["B", 3, 0, 3, 0, false],
    ["B", 3, 1, 2, 0, false],
  ];
  let up = 0;
  ttdPlan.forEach(([g, round, a, b, lose, played], i) => {
    const [ka, kb] = dd(g, a, b);
    const withArjun = [ka, kb].includes("Dev");
    const t = 15 * 60 + (i % 4) * 30;
    const time = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
    const base = {
      id: `m-tt-d-g${g.toLowerCase()}-${i + 1}`,
      stage: "GROUP" as const,
      round,
      slot: i + 1,
      label: `Group ${g}`,
      bestOf: 1,
      a: ka,
      b: kb,
      venue: `Table ${(i % 2) + 1}`,
    };
    if (played) {
      add("g-tt-d", {
        ...base,
        when: at(-1, time),
        scorer: "Arjun",
        status: "DONE",
        mode: "SIMPLE",
        games: [[11, lose]],
        winner: "A",
        started: at(-1, time),
        finished: new Date(at(-1, time).getTime() + 12 * 60_000),
      });
    } else {
      add("g-tt-d", {
        ...base,
        when: at(1 + Math.floor(up / 4), time),
        scorer: withArjun ? undefined : "Arjun",
        status: "UPCOMING",
      });
      up++;
    }
  });
  add("g-tt-d", {
    ...ko,
    id: "m-tt-d-sf1",
    round: 1,
    slot: 1,
    label: "SF 1",
    seedA: "A1",
    seedB: "B2",
    next: ["m-tt-d-final", "A"],
    when: at(9, "13:00"),
    venue: "Table 2",
    status: "WAITING",
  });
  add("g-tt-d", {
    ...ko,
    id: "m-tt-d-sf2",
    round: 1,
    slot: 2,
    label: "SF 2",
    seedA: "B1",
    seedB: "A2",
    next: ["m-tt-d-final", "B"],
    when: at(9, "14:00"),
    venue: "Table 2",
    status: "WAITING",
  });
  add("g-tt-d", {
    ...ko,
    id: "m-tt-d-final",
    round: 2,
    slot: 1,
    label: "Final",
    bestOf: 3,
    when: at(10, "17:00"),
    venue: "Table 2",
    status: "WAITING",
  });

  // Carrom singles: everyone plays everyone (6 of 10 played), then a final for the top two.
  const ca = { stage: "GROUP", round: 1, bestOf: 3, carrom: true } as const;
  const caDone: [number, string, string, string, string, G[], string][] = [
    [
      -1,
      "11:00",
      "Isha",
      "Kunal",
      "Carrom 2",
      [
        [25, 14],
        [25, 20],
      ],
      "Neha",
    ],
    [
      -1,
      "14:00",
      "Isha",
      "Vikram",
      "Carrom 1",
      [
        [25, 20],
        [22, 25],
        [25, 17],
      ],
      "Meera",
    ],
    [
      -1,
      "15:00",
      "Isha",
      "Pooja",
      "Carrom 1",
      [
        [25, 10],
        [25, 18],
      ],
      "Neha",
    ],
    [
      -1,
      "16:00",
      "Kunal",
      "Rahul",
      "Carrom 2",
      [
        [25, 19],
        [25, 13],
      ],
      "Meera",
    ],
    [
      0,
      "11:00",
      "Vikram",
      "Kunal",
      "Carrom 1",
      [
        [25, 21],
        [18, 25],
        [25, 15],
      ],
      "Meera",
    ],
    [
      0,
      "12:30",
      "Vikram",
      "Pooja",
      "Carrom 1",
      [
        [25, 12],
        [25, 16],
      ],
      "Neha",
    ],
  ];
  caDone.forEach(([d, time, a, b, venue, gs, scorer], i) => {
    add("g-ca-s", {
      ...ca,
      id: `m-ca-s-${i + 1}`,
      slot: i + 1,
      label: "League",
      a,
      b,
      when: at(d, time),
      venue,
      scorer,
      status: "DONE",
      mode: "SIMPLE",
      games: gs,
      winner: "A",
      started: at(d, time),
      finished: new Date(at(d, time).getTime() + 40 * 60_000),
    });
  });
  add("g-ca-s", {
    ...ca,
    id: "m-ca-s-7",
    slot: 7,
    label: "League",
    a: "Rahul",
    b: "Vikram",
    when: at(0, "16:10"),
    venue: "Carrom 1",
    scorer: "Meera",
    status: "LIVE",
    mode: "DETAILED",
    games: [
      [25, 17],
      [20, 25],
    ],
    current: [12, 9],
    started: at(0, "16:10"),
    liveEvents: [
      { type: "MODE_CHANGE", payload: { mode: "DETAILED" } },
      {
        type: "ROUND",
        payload: { winner: "A", coinsLeft: 5, queenCoveredByWinner: false, foulsA: 0, foulsB: 0 },
      },
      {
        type: "ROUND",
        payload: { winner: "B", coinsLeft: 4, queenCoveredByWinner: false, foulsA: 0, foulsB: 0 },
      },
      {
        type: "ROUND",
        payload: { winner: "A", coinsLeft: 4, queenCoveredByWinner: true, foulsA: 0, foulsB: 0 },
      },
      {
        type: "ROUND",
        payload: { winner: "B", coinsLeft: 6, queenCoveredByWinner: false, foulsA: 0, foulsB: 1 },
      },
    ],
  });
  add("g-ca-s", {
    ...ca,
    id: "m-ca-s-8",
    slot: 8,
    label: "League",
    a: "Kunal",
    b: "Pooja",
    when: at(0, "17:30"),
    venue: "Carrom 2",
    scorer: "Neha",
    status: "UPCOMING",
  });
  add("g-ca-s", {
    ...ca,
    id: "m-ca-s-9",
    slot: 9,
    label: "League",
    a: "Pooja",
    b: "Rahul",
    when: at(1, "12:30"),
    venue: "Carrom 1",
    scorer: "Neha",
    status: "UPCOMING",
  });
  add("g-ca-s", {
    ...ca,
    id: "m-ca-s-10",
    slot: 10,
    label: "League",
    a: "Isha",
    b: "Rahul",
    when: at(2, "12:30"),
    venue: "Carrom 1",
    scorer: "Meera",
    status: "UPCOMING",
  });
  add("g-ca-s", {
    stage: "KNOCKOUT",
    round: 2,
    slot: 1,
    id: "m-ca-s-final",
    label: "Final",
    bestOf: 3,
    carrom: true,
    seedA: "1",
    seedB: "2",
    when: at(10, "15:00"),
    venue: "Carrom 1",
    status: "WAITING",
  });

  // Foosball singles: quarterfinals played, SF 1 done, SF 2 has a no-show waiting for the admin.
  const fo = { stage: "KNOCKOUT", bestOf: 3, scorer: "Meera" } as const;
  add("g-fo-s", {
    ...fo,
    id: "m-fo-s-qf1",
    round: 1,
    slot: 1,
    label: "QF 1",
    a: "Dev",
    b: "Aarav",
    next: ["m-fo-s-sf1", "A"],
    when: at(-1, "14:00"),
    venue: "Table 1",
    status: "DONE",
    mode: "SIMPLE",
    games: [
      [5, 3],
      [5, 2],
    ],
    winner: "A",
    started: at(-1, "14:00"),
    finished: at(-1, "14:25"),
  });
  add("g-fo-s", {
    ...fo,
    id: "m-fo-s-qf2",
    round: 1,
    slot: 2,
    label: "QF 2",
    a: "Tanvi",
    b: "Yash",
    next: ["m-fo-s-sf1", "B"],
    when: at(-1, "14:30"),
    venue: "Table 1",
    status: "DONE",
    mode: "SIMPLE",
    games: [
      [5, 4],
      [3, 5],
      [5, 1],
    ],
    winner: "A",
    started: at(-1, "14:30"),
    finished: at(-1, "15:05"),
  });
  add("g-fo-s", {
    ...fo,
    id: "m-fo-s-qf3",
    round: 1,
    slot: 3,
    label: "QF 3",
    a: "Rohan",
    b: "Vikram",
    next: ["m-fo-s-sf2", "B"],
    when: at(-1, "15:30"),
    venue: "Table 1",
    status: "DONE",
    mode: "SIMPLE",
    games: [
      [5, 2],
      [5, 3],
    ],
    winner: "A",
    started: at(-1, "15:30"),
    finished: at(-1, "15:55"),
  });
  add("g-fo-s", {
    ...fo,
    id: "m-fo-s-qf4",
    round: 1,
    slot: 4,
    label: "QF 4",
    a: "Arjun",
    b: "Nikhil",
    next: ["m-fo-s-sf2", "A"],
    when: at(-1, "16:00"),
    venue: "Table 1",
    status: "DONE",
    mode: "SIMPLE",
    games: [
      [5, 1],
      [5, 3],
    ],
    winner: "A",
    started: at(-1, "16:00"),
    finished: at(-1, "16:30"),
  });
  add("g-fo-s", {
    ...fo,
    id: "m-fo-s-sf1",
    round: 2,
    slot: 1,
    label: "SF 1",
    a: "Dev",
    b: "Tanvi",
    next: ["m-fo-s-final", "A"],
    when: at(0, "10:30"),
    venue: "Table 1",
    status: "DONE",
    mode: "SIMPLE",
    games: [
      [5, 3],
      [5, 4],
    ],
    winner: "A",
    started: at(0, "10:30"),
    finished: at(0, "11:05"),
  });
  add("g-fo-s", {
    ...fo,
    id: "m-fo-s-sf2",
    round: 2,
    slot: 2,
    label: "SF 2",
    a: "Arjun",
    b: "Rohan",
    next: ["m-fo-s-final", "B"],
    when: at(0, "13:00"),
    venue: "Table 1",
    status: "UPCOMING",
    noShow: { by: "Meera", at: at(0, "13:12") },
  });
  add("g-fo-s", {
    ...fo,
    id: "m-fo-s-final",
    round: 3,
    slot: 1,
    label: "Final",
    a: "Dev",
    when: at(10, "15:00"),
    venue: "Table 1",
    scorer: undefined,
    status: "WAITING",
  });

  // Pickleball doubles: two groups of three, four of six played.
  const pb = { stage: "GROUP", bestOf: 3, scorer: "Sana" } as const;
  const pbPlan: [string, number, number, number, G[] | null][] = [
    [
      "A",
      1,
      0,
      1,
      [
        [11, 7],
        [11, 9],
      ],
    ],
    [
      "A",
      2,
      0,
      2,
      [
        [11, 5],
        [8, 11],
        [11, 6],
      ],
    ],
    ["A", 3, 1, 2, null],
    [
      "B",
      1,
      0,
      1,
      [
        [11, 4],
        [11, 8],
      ],
    ],
    [
      "B",
      2,
      0,
      2,
      [
        [9, 11],
        [11, 7],
        [11, 9],
      ],
    ],
    ["B", 3, 1, 2, null],
  ];
  pbPlan.forEach(([g, round, a, b, gs], i) => {
    const ps = pbPairs[g]!;
    const base = {
      ...pb,
      id: `m-pb-d-g${g.toLowerCase()}-${i + 1}`,
      round,
      slot: i + 1,
      label: `Group ${g}`,
      a: ps[a]![0]!,
      b: ps[b]![0]!,
      venue: `Court ${(i % 2) + 1}`,
    };
    const day = gs ? -1 : 1;
    const time = gs ? `${11 + (i % 3)}:00` : `12:${i % 2 ? "30" : "00"}`;
    if (gs)
      add("g-pb-d", {
        ...base,
        when: at(day, time),
        status: "DONE",
        mode: "SIMPLE",
        games: gs,
        winner: "A",
        started: at(day, time),
        finished: new Date(at(day, time).getTime() + 30 * 60_000),
      });
    else add("g-pb-d", { ...base, when: at(day, time), status: "UPCOMING" });
  });

  // ── write matches, then bracket links, then events ──
  const scorerOf = (s: Spec) => (s.scorer ? pid(s.scorer) : null);
  for (const { game, spec: s } of specs) {
    const winnerKey = s.winner === "A" ? s.a : s.winner === "B" ? s.b : undefined;
    const gs = s.games ?? [];
    const projected =
      s.status === "DONE" || s.status === "LIVE"
        ? {
            mode: s.mode ?? "SIMPLE",
            games: gs.map(([a, b]) => ({ a, b })),
            current: s.current ? { a: s.current[0], b: s.current[1] } : null,
          }
        : null;
    await db.match.create({
      data: {
        id: s.id,
        gameId: game,
        stage: s.stage,
        round: s.round,
        slot: s.slot,
        label: s.label,
        bestOf: s.bestOf,
        entryAId: s.a ? ent(game, s.a) : null,
        entryBId: s.b ? ent(game, s.b) : null,
        seedA: s.seedA ?? null,
        seedB: s.seedB ?? null,
        nextSide: s.next?.[1] ?? null,
        scheduledAt: s.when ?? null,
        venue: s.venue ?? null,
        scorerId: scorerOf(s),
        status: s.status,
        winnerEntryId: winnerKey ? ent(game, winnerKey) : null,
        score: projected ?? undefined,
        startedAt: s.started ?? null,
        finishedAt: s.finished ?? s.recorded?.at ?? null,
        noShowAt: s.noShow?.at ?? null,
      },
    });
  }
  for (const { spec: s } of specs)
    if (s.next) await db.match.update({ where: { id: s.id }, data: { nextMatchId: s.next[0] } });

  // A scorer is never a player in the match they score.
  for (const { game, spec: s } of specs) {
    if (!s.scorer) continue;
    for (const k of [s.a, s.b]) {
      if (!k) continue;
      const members = await db.entryMember.findMany({ where: { entryId: ent(game, k) } });
      if (members.some((m) => m.personId === pid(s.scorer!)))
        throw new Error(`${s.id}: scorer ${s.scorer} is playing`);
    }
  }

  const events: Prisma.MatchEventCreateManyInput[] = [];
  for (const { game, spec: s } of specs) {
    let list: EventRow[] = [];
    let by = s.scorer ? pid(s.scorer) : "";
    let start = s.started ?? s.when ?? at(0, "12:00");
    if (s.status === "DONE" || s.status === "LIVE") {
      const gs = s.games ?? [];
      const mode = s.carrom ? "SIMPLE" : (s.mode ?? "SIMPLE");
      // Carrom and pickleball always pick who starts; TT Detailed picks the first server.
      const needsFirst =
        s.carrom || game === "g-pb-d" || (game.startsWith("g-tt") && mode === "DETAILED");
      const first = s.first ?? (needsFirst ? "A" : undefined);
      list.push({ type: "START", payload: { mode, ...(first ? { first } : {}) } });
      const live = s.status === "LIVE";
      if (game === "g-pb-d") list.push(...rallies(gs, first ?? "A"));
      else
        list.push(
          ...withGameEnds(
            gs.map((g) => (s.carrom ? rounds([g]) : points([g]))),
            live && gs.length > 0,
          ),
        );
      // Live carrom's current game comes from its hand-written rounds (liveEvents).
      if (s.current && !s.carrom) list.push(...points([s.current]));
      if (s.liveEvents) list.push(...s.liveEvents);
      if (s.status === "DONE") list.push({ type: "PUBLISH" });
    } else if (s.status === "WALKOVER" && s.recorded) {
      list = [{ type: "WALKOVER", payload: { withdrew: s.withdrew! } }];
      by = pid(s.recorded.by);
      start = s.recorded.at;
    } else if (s.noShow) {
      list = [{ type: "NO_SHOW", payload: { missing: ["B"] } }];
      by = pid(s.noShow.by);
      start = s.noShow.at;
    }
    list.forEach((e, i) =>
      events.push({
        matchId: s.id,
        seq: i + 1,
        type: e.type,
        payload: e.payload ?? undefined,
        byId: by,
        createdAt: new Date(start.getTime() + i * 20_000),
      }),
    );
  }
  await db.matchEvent.createMany({ data: events });

  // Match.score is the reducer's projection of the events (only the reducer writes it).
  for (const m of await db.match.findMany({
    include: { game: true, events: { orderBy: { seq: "asc" } } },
  })) {
    if (m.game.sport === "CRICKET" || m.events.length === 0) continue;
    const p = reduce(
      {
        sport: m.game.sport as ScoredSport,
        bestOf: m.bestOf,
        bothSidesKnown: !!m.entryAId && !!m.entryBId,
      },
      m.events.map(toReducerEvent),
    );
    if (p.status !== m.status) throw new Error(`${m.id}: events give ${p.status}, not ${m.status}`);
    await db.match.update({
      where: { id: m.id },
      data: { score: p.score ? (p.score as unknown as Prisma.InputJsonValue) : Prisma.DbNull },
    });
  }

  const counts = {
    people: await db.person.count(),
    games: await db.game.count(),
    entries: await db.entry.count(),
    matches: await db.match.count(),
    events: await db.matchEvent.count(),
  };
  console.log(`Seeded "${TODAY}" as mock today:`, counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
