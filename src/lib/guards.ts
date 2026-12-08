import { cache } from "react";
import { redirect } from "next/navigation";
import { Forbidden, getViewer, type Viewer } from "@/lib/permissions";

/**
 * Guards for pages and layouts (they redirect). For route handlers and server actions use
 * `getViewer()` and `requireAdmin()` / `canScoreMatch()` from "@/lib/permissions" and return
 * 401/403 instead: a redirect is the wrong answer for a fetch.
 */

/** The signed-in viewer for this request, or null. Cached for the request. */
export const currentViewer = cache(getViewer);

/** Any signed-in employee. Not signed in → /signin. */
export async function requireSession(): Promise<Viewer> {
  const viewer = await currentViewer();
  if (!viewer) redirect("/signin");
  return viewer;
}

/** Admins only. Others go home. */
export async function requireAdminSession(): Promise<Viewer> {
  const viewer = await requireSession();
  if (!viewer.isAdmin) redirect("/");
  return viewer;
}

/** Scorers (and admins, who may score any match). Others go home. */
export async function requireScorerSession(): Promise<Viewer> {
  const viewer = await requireSession();
  if (!viewer.isScorer && !viewer.isAdmin) redirect("/");
  return viewer;
}

/** For server actions that write as a person (events, edits). Throws Forbidden if the account has no Person row. */
export async function requirePerson(): Promise<Viewer & { personId: string }> {
  const viewer = await currentViewer();
  if (!viewer?.personId)
    throw new Forbidden("Sign in with a work account that is on the people list.");
  return { ...viewer, personId: viewer.personId };
}
