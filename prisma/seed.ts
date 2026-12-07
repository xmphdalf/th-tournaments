/**
 * Seeds the same sample data the mocks use (design/mock), so built screens can be compared 1:1.
 * "Today" in the mocks is Tue 1 Dec 2026. Run: npm run db:seed
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type EntryType, type Sport } from "../src/generated/prisma/client";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const IST = (d: string) => new Date(`${d}+05:30`);
const day = (d: string) => new Date(`${d}T00:00:00Z`); // calendar date (@db.Date)

async function main() {
  const people = [
    { name: "Kaushik Shah", email: "kaushik@techholding.co", isAdmin: true },
    { name: "Neha Joshi", email: "neha@techholding.co", isScorer: true },
    { name: "Arjun Rao", email: "arjun@techholding.co", isScorer: true },
    { name: "Meera Iyer", email: "meera@techholding.co", isScorer: true },
    { name: "Sana Khan", email: "sana@techholding.co", isScorer: true },
    { name: "Ritu Desai", email: "ritu@techholding.co", isScorer: true },
    { name: "Pooja Verma", email: "pooja@techholding.co" },
    { name: "Mihir Dave", email: "mihir@techholding.co" },
    { name: "Ananya Iyer", email: "ananya@techholding.co" },
    { name: "Rohan Kumar", email: "rohan@techholding.co" },
    { name: "Dev Mehta", email: "dev@techholding.co" },
    { name: "Isha Verma", email: "isha@techholding.co" },
    { name: "Vikram Singh", email: "vikram@techholding.co" },
    { name: "Rahul Sharma", email: "rahul@techholding.co" },
    { name: "Priya Nair", email: "priya@techholding.co" },
    { name: "Kabir Bose", email: "kabir@techholding.co" },
  ];
  const byName: Record<string, string> = {};
  for (const p of people) {
    const row = await db.person.upsert({ where: { email: p.email }, update: p, create: p });
    byName[p.name.split(" ")[0]!] = row.id;
  }

  const t =
    (await db.tournament.findFirst({ where: { name: "TH Office Games · Dec 2026" } })) ??
    (await db.tournament.create({
      data: {
        name: "TH Office Games · Dec 2026",
        startsOn: day("2026-11-30"),
        endsOn: day("2026-12-18"),
      },
    }));

  const games: [Sport, EntryType, "NOT_SET_UP" | "RUNNING" | "COMING_SOON"][] = [
    ["TABLE_TENNIS", "SINGLES", "RUNNING"],
    ["TABLE_TENNIS", "DOUBLES", "RUNNING"],
    ["CARROM", "SINGLES", "RUNNING"],
    ["CARROM", "DOUBLES", "NOT_SET_UP"],
    ["FOOSBALL", "SINGLES", "RUNNING"],
    ["PICKLEBALL", "DOUBLES", "RUNNING"],
    ["CRICKET", "TEAM", "COMING_SOON"],
  ];
  for (const [sport, entryType, status] of games) {
    await db.game.upsert({
      where: { tournamentId_sport_entryType: { tournamentId: t.id, sport, entryType } },
      update: { status },
      create: { tournamentId: t.id, sport, entryType, status, venueCount: 2 },
    });
  }

  // One knockout match per state the mocks show, in TT singles.
  const tt = await db.game.findUniqueOrThrow({
    where: {
      tournamentId_sport_entryType: {
        tournamentId: t.id,
        sport: "TABLE_TENNIS",
        entryType: "SINGLES",
      },
    },
  });
  if ((await db.match.count({ where: { gameId: tt.id } })) === 0) {
    await db.game.update({
      where: { id: tt.id },
      data: { format: "GROUPS_THEN_KNOCKOUT", defaultScoringMode: "DETAILED" },
    });
    const entry = async (first: string) =>
      (
        await db.entry.create({
          data: { gameId: tt.id, members: { create: { personId: byName[first]! } } },
        })
      ).id;
    const [ananya, rohan, kaushik, mihir, dev, isha] = await Promise.all(
      ["Ananya", "Rohan", "Kaushik", "Mihir", "Dev", "Isha"].map(entry),
    );
    const knockout = { gameId: tt.id, stage: "KNOCKOUT", bestOf: 3 } as const;
    const sf1 = await db.match.create({
      data: { ...knockout, label: "SF 1", round: 2, slot: 1, entryAId: ananya },
    });
    await db.match.createMany({
      data: [
        {
          ...knockout,
          label: "QF 1",
          round: 1,
          slot: 1,
          entryAId: ananya,
          entryBId: rohan,
          nextMatchId: sf1.id,
          nextSide: "A",
          status: "DONE",
          winnerEntryId: ananya,
          venue: "Table 1",
          scorerId: byName.Neha,
          scheduledAt: IST("2026-12-01T11:30:00"),
        },
        {
          ...knockout,
          label: "QF 2",
          round: 1,
          slot: 2,
          entryAId: kaushik,
          entryBId: mihir,
          nextMatchId: sf1.id,
          nextSide: "B",
          status: "UPCOMING",
          venue: "Table 1",
          scorerId: byName.Arjun,
          scheduledAt: IST("2026-12-03T13:00:00"),
        },
        {
          ...knockout,
          label: "QF 4",
          round: 1,
          slot: 4,
          entryAId: dev,
          entryBId: isha,
          status: "LIVE",
          venue: "Table 2",
          scorerId: byName.Neha,
          scheduledAt: IST("2026-12-01T14:40:00"),
        },
      ],
    });
  }
  console.log(`Seeded ${people.length} people and "${t.name}".`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
