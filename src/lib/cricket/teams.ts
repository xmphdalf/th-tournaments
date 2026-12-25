/**
 * Cricket teams (25 Dec). Pure: the set-up form and the server check the same rules.
 * A team is a name and its squad (person ids). Everyone in a squad signed up for cricket.
 */

export type Team = { name: string; members: string[] };

export const TEAM_NAME_MAX = 40;
/** A cricket match's slot on a first set-up: two innings of 10 overs, about 90 minutes. */
export const CRICKET_MATCH_MINUTES = 90;

/** The fewest players a team can bat with: two batters at the crease. */
export const TEAM_MIN = 2;

/** "Team 1", "Team 2"… for a first set-up. */
export function defaultTeams(count: number): Team[] {
  return Array.from({ length: Math.max(2, count) }, (_, i) => ({
    name: `Team ${i + 1}`,
    members: [],
  }));
}

/** Why these teams can't play yet, or null when they can. */
export function teamsProblem(teams: Team[]): string | null {
  if (teams.length < 2) return "Make at least 2 teams.";
  const names = teams.map((t) => t.name.trim());
  if (names.some((n) => !n)) return "Give every team a name.";
  if (names.some((n) => n.length > TEAM_NAME_MAX))
    return `Keep team names to ${TEAM_NAME_MAX} letters.`;
  const lower = names.map((n) => n.toLowerCase());
  const twice = names.find((n, i) => lower.indexOf(n.toLowerCase()) !== i);
  if (twice) return `Two teams are called ${twice}.`;
  const short = teams.find((t) => t.members.length < TEAM_MIN);
  if (short) return `${short.name.trim()} needs at least ${TEAM_MIN} players.`;
  const seen = new Set<string>();
  for (const t of teams)
    for (const m of t.members) {
      if (seen.has(m)) return "Someone is in two teams.";
      seen.add(m);
    }
  return null;
}
