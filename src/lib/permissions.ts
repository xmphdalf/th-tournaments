import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { refreshNameContext } from "@/lib/name-context";

/** Who is looking, and what they may do (requirements §3). Always checked on the server. */
export type Viewer = {
  personId: string | null;
  name: string;
  email: string;
  isAdmin: boolean;
  isPlayer: boolean;
  /** In the scorer pool or assigned to a match → sees "Score matches" and may score any match. */
  isScorer: boolean;
};

export async function getViewer(requestHeaders?: Headers): Promise<Viewer | null> {
  const session = await auth.api.getSession({ headers: requestHeaders ?? (await headers()) });
  if (!session) return null;
  // Every signed-in page and action passes here: keep "Raj N." / "Raj L." current.
  await refreshNameContext();
  const email = session.user.email.toLowerCase();
  const today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
  const person = await db.person.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      isAdmin: true,
      isScorer: true,
      _count: {
        select: {
          scoring: true,
          registrations: {
            where: {
              tournament: { startsOn: { lte: today }, endsOn: { gte: today }, endedAt: null },
            },
          },
        },
      },
    },
  });
  return {
    personId: person?.id ?? null,
    name: person?.name ?? session.user.name,
    email,
    isAdmin: person?.isAdmin ?? false,
    isPlayer: (person?._count.registrations ?? 0) > 0,
    isScorer: (person?.isScorer ?? false) || (person?._count.scoring ?? 0) > 0,
  };
}

export class Forbidden extends Error {
  constructor(message = "You can't do that.") {
    super(message);
    this.name = "Forbidden";
  }
}

export function requireAdmin(viewer: Viewer | null): asserts viewer is Viewer {
  if (!viewer?.isAdmin) throw new Forbidden();
}

/**
 * Pure rule: who may score a match.
 * Any scorer or admin may open, start or take over any match (21 Dec: scorers sort out who
 * scores on the day), but never someone playing in it. Players never score.
 */
export function canScoreMatch(
  viewer: (Pick<Viewer, "personId" | "isAdmin"> & { isScorer?: boolean }) | null,
  match: { scorerId: string | null; playerIds: string[] },
): boolean {
  if (!viewer?.personId) return false;
  if (match.playerIds.includes(viewer.personId)) return false;
  return viewer.isAdmin || !!viewer.isScorer || match.scorerId === viewer.personId;
}

/**
 * Pure rule: who may tap points into a live match. Its scorer (the person who started it or
 * took it over) holds it, so two phones can't score one match at once; another scorer takes
 * it over first. Admins may still score any match.
 */
export function holdsMatch(
  viewer: Pick<Viewer, "personId" | "isAdmin"> | null,
  match: { scorerId: string | null },
): boolean {
  if (!viewer?.personId) return false;
  return viewer.isAdmin || !match.scorerId || match.scorerId === viewer.personId;
}

/** Phone numbers are admin-only (requirements §3). Use this before sending a person to the client. */
export function redactPhone<T extends { phone?: string | null }>(row: T, viewer: Viewer | null): T {
  return viewer?.isAdmin ? row : { ...row, phone: null };
}
