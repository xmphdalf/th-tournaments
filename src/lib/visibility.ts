/**
 * Who sees a tournament on the site (23 Dec). Before its first day only admins do, until one
 * makes it Public in Manage; on the first day (app time zone) it's public by itself. The view-only link
 * has its own switch and doesn't use this. Pure: every page, API and calendar asks here.
 */
import { localDayKey } from "@/lib/format";

export type VisibilityFacts = { isPublic: boolean; startsOn: Date; endedAt?: Date | null };

/** What to select on a tournament to ask. */
export const visibilitySelect = { isPublic: true, startsOn: true, endedAt: true } as const;

/** Everyone who signs in sees it. */
export function isOnSite(t: VisibilityFacts, now = new Date()): boolean {
  if (t.isPublic) return true;
  const start = t.startsOn.toISOString().slice(0, 10);
  if (localDayKey(now) < start) return false;
  // Ended before it began (a rehearsal called off): its first day never comes.
  return !(t.endedAt && localDayKey(t.endedAt) < start);
}

export function canSeeTournament(
  viewer: { isAdmin: boolean } | null,
  t: VisibilityFacts,
  now = new Date(),
): boolean {
  return Boolean(viewer?.isAdmin) || isOnSite(t, now);
}

/** A match over the API: as its tournament, and always for the scorer it's assigned to. */
export function canReadMatch(
  viewer: { isAdmin: boolean; personId: string | null },
  m: { scorerId: string | null; game: { tournament: VisibilityFacts } },
  now = new Date(),
): boolean {
  if (viewer.personId && m.scorerId === viewer.personId) return true;
  return canSeeTournament(viewer, m.game.tournament, now);
}

/** A tournament as others may read it: without the codes that open its two links. */
export function forViewer<T extends { shareCode: string | null; signupCode: string | null }>(
  viewer: { isAdmin: boolean },
  t: T,
): T | Omit<T, "shareCode" | "signupCode"> {
  if (viewer.isAdmin) return t;
  const { shareCode: _share, signupCode: _signup, ...rest } = t;
  return rest;
}
