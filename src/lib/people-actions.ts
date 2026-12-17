"use server";
/**
 * People page actions: "Add a scorer" and "Edit". Admin-only, checked here (the /admin
 * layout guard doesn't cover a direct POST to an action).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  AddScorerInput,
  addScorer,
  EditPersonInput,
  PeopleError,
  resetLogin,
  updatePerson,
} from "@/lib/people";
import { Forbidden, getViewer, requireAdmin } from "@/lib/permissions";

/** On an error the typed values come back, because React resets the form after an action. */
export type PeopleFormState = { error: string; values: Record<string, string> } | undefined;

function values(formData: FormData) {
  return Object.fromEntries(
    [...formData.entries()].filter(([, v]) => typeof v === "string") as [string, string][],
  );
}

async function run(
  formData: FormData,
  work: (actorId: string | null) => Promise<void>,
): Promise<PeopleFormState> {
  try {
    const viewer = await getViewer();
    requireAdmin(viewer);
    await work(viewer.personId);
  } catch (error) {
    if (error instanceof z.ZodError)
      return { error: error.issues[0]?.message ?? "Check the form.", values: values(formData) };
    if (error instanceof PeopleError || error instanceof Forbidden)
      return { error: error.message, values: values(formData) };
    throw error;
  }
}

/** Where to go back to: the People list, keeping the search. */
function back(formData: FormData) {
  const q = String(formData.get("q") ?? "").trim();
  return q ? `/admin/people?q=${encodeURIComponent(q)}` : "/admin/people";
}

export async function addScorerAction(
  _prev: PeopleFormState,
  formData: FormData,
): Promise<PeopleFormState> {
  let existing: string | null = null;
  const failed = await run(formData, async () => {
    const input = AddScorerInput.parse({
      name: formData.get("name"),
      email: formData.get("email"),
    });
    const before = await db.person.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    const id = await db.$transaction((tx) => addScorer(tx, input));
    if (before) existing = id;
  });
  if (failed) return failed;
  revalidatePath("/admin", "layout");
  // Someone already in People only became a scorer: say so instead of closing silently (#22).
  const to = back(formData);
  redirect(existing ? `${to}${to.includes("?") ? "&" : "?"}already=${existing}` : to);
}

export async function updatePersonAction(
  _prev: PeopleFormState,
  formData: FormData,
): Promise<PeopleFormState> {
  const failed = await run(formData, async (actorId) => {
    const input = EditPersonInput.parse({
      id: formData.get("id"),
      name: formData.get("name"),
      email: formData.get("email"),
      phone: formData.get("phone") ?? "",
      scorer: formData.get("scorer") === "on",
      // The form always sends "adminShown"; without it (older form) admin stays as it is.
      admin: formData.has("adminShown") ? formData.get("admin") === "on" : undefined,
    });
    await db.$transaction((tx) => updatePerson(tx, input, actorId));
  });
  if (failed) return failed;
  revalidatePath("/admin", "layout");
  redirect(back(formData));
}

/** People › Edit › Reset login (17 Dec, requirements §13). Admin-only, checked here. */
export async function resetLoginAction(
  personId: string,
  backHref: string,
): Promise<{ error: string } | undefined> {
  let to = "/admin/people";
  try {
    const viewer = await getViewer();
    requireAdmin(viewer);
    const id = z.string().min(1).parse(personId);
    to = z.string().parse(backHref);
    await db.$transaction((tx) => resetLogin(tx, id, viewer.personId));
  } catch (error) {
    if (error instanceof PeopleError || error instanceof Forbidden) return { error: error.message };
    if (error instanceof z.ZodError) return { error: "This person doesn't exist." };
    throw error;
  }
  revalidatePath("/admin", "layout");
  redirect(to.startsWith("/admin/people") ? to : "/admin/people");
}
