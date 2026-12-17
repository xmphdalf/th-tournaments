// Cricket history (2022 to 2025) for the Coming soon page: checking an import and finding the
// signed-in person's own row. Kept free of database code so it can be tested on its own.

/** One past player as the import writes them (the CricketPlayer table without its links). */
export type HistoryPlayer = {
  id: number;
  name: string;
  alsoCalled: string[];
  email: string | null;
  emailConfirmed: boolean;
  thScore: number;
  matches: number;
  seasons: number;
  runs: number;
  innings: number;
  ballsFaced: number;
  highest: number | null;
  highestNotOut: boolean;
  fours: number;
  sixes: number;
  wickets: number;
  ballsBowled: number;
  runsConceded: number;
  catches: number;
  runOuts: number;
  stumpings: number;
  titles: number;
  playerOfMatch: number;
  battingHand: string | null;
  bowlingStyle: string | null;
};

export type PersonEmails = { id: string; email: string; emailAliases: string[] };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What's wrong with an import, as plain sentences. Empty means it's safe to write. */
export function importProblems(players: readonly HistoryPlayer[]): string[] {
  const problems: string[] = [];
  if (players.length === 0) problems.push("The database has no players.");
  const ids = new Set<number>();
  const emails = new Map<string, string>();
  for (const p of players) {
    if (ids.has(p.id)) problems.push(`${p.name}: CricHeroes id ${p.id} appears twice.`);
    ids.add(p.id);
    if (!Number.isInteger(p.thScore) || p.thScore < 0 || p.thScore > 100) {
      problems.push(`${p.name}: TH Score ${p.thScore} isn't a whole number from 0 to 100.`);
    }
    if (p.matches < 1) problems.push(`${p.name}: has a TH Score but no matches.`);
    if (p.email === null) continue;
    if (p.email !== p.email.trim().toLowerCase() || !EMAIL.test(p.email)) {
      problems.push(`${p.name}: "${p.email}" isn't a lower-case email.`);
    }
    const other = emails.get(p.email);
    if (other) problems.push(`${p.name} and ${other} have the same email.`);
    emails.set(p.email, p.name);
  }
  return problems;
}

/**
 * Which Person each past player belongs to: the one whose email, or an email they had before,
 * is the player's work email. A player with no such person stays unlinked.
 */
export function linkPeople(
  players: readonly Pick<HistoryPlayer, "id" | "email">[],
  people: readonly PersonEmails[],
): Map<number, string> {
  const byEmail = new Map<string, string>();
  for (const person of people) {
    for (const email of [person.email, ...person.emailAliases]) {
      byEmail.set(email.trim().toLowerCase(), person.id);
    }
  }
  const links = new Map<number, string>();
  const taken = new Set<string>();
  for (const p of players) {
    const personId = p.email ? byEmail.get(p.email) : undefined;
    // One person, one history: a second player with the same person's email stays unlinked.
    if (!personId || taken.has(personId)) continue;
    links.set(p.id, personId);
    taken.add(personId);
  }
  return links;
}
