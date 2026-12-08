"use server";

import type { EventKey } from "@/lib/import/registrations";
import { z } from "zod";
import { db } from "@/lib/db";
import { applyImport, personsByFormEmail, type ImportResult } from "@/lib/import/apply";
import { planImport, type ImportPlan } from "@/lib/import/plan";
import { Forbidden, getViewer, requireAdmin } from "@/lib/permissions";

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const allowedDomain = (process.env.ALLOWED_EMAIL_DOMAIN ?? "techholding.co").toLowerCase();

const fileSchema = z
  .instanceof(File, { error: "Choose a CSV file." })
  .refine((f) => f.size > 0, "That file is empty.")
  .refine((f) => f.size <= MAX_FILE_BYTES, "That file is too big.");

const previewSchema = z.object({ file: fileSchema });
const importSchema = z.object({ tournamentId: z.string().min(1), file: fileSchema });

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** What the admin sees before saving. The people themselves (phones) are not sent back. */
export type ImportPreview = Omit<ImportPlan, "people"> & {
  people: number;
  /** People on the file who aren't in the database yet. */
  newPeople: number;
  /** Flagged people already in People (email → id), so "Edit email" can open them. */
  personIds: Record<string, string>;
  /** The events each person ticked (no names), to count who plays in the ticked games. */
  eventsByPerson: EventKey[][];
};

async function admin() {
  const viewer = await getViewer();
  requireAdmin(viewer);
  if (!viewer.personId) throw new Forbidden();
  return { ...viewer, personId: viewer.personId };
}

function fail(error: unknown): { ok: false; error: string } {
  if (error instanceof Forbidden) return { ok: false, error: error.message };
  if (error instanceof z.ZodError) {
    return { ok: false, error: error.issues[0]?.message ?? "That didn't work." };
  }
  throw error;
}

/** Reads the CSV and shows the matched questions, the summary and the rows that need a look. Saves nothing. */
export async function previewRegistrations(
  formData: FormData,
): Promise<ActionResult<ImportPreview>> {
  try {
    await admin();
    const { file } = previewSchema.parse({ file: formData.get("file") });
    const plan = planImport(await file.text(), allowedDomain);
    const emails = plan.people.map((p) => p.email);
    const found = personsByFormEmail(
      await db.person.findMany({
        where: { OR: [{ email: { in: emails } }, { emailAliases: { hasSome: emails } }] },
        select: { id: true, email: true, emailAliases: true },
      }),
    );
    const known = emails.filter((e) => found.has(e)).length;
    const personIds = Object.fromEntries(
      plan.issues.flatMap((i) => {
        const p = found.get(i.email);
        return p ? [[i.email, p.id]] : [];
      }),
    );
    // A non-work email an admin already fixed in People isn't a problem any more.
    const fixedEarlier = (email: string) => {
      const p = found.get(email);
      return !!p && p.email !== email;
    };
    const issues = plan.issues.filter(
      (i) => !(i.kind === "NOT_WORK_EMAIL" && fixedEarlier(i.email)),
    );
    const { people, ...rest } = plan;
    return {
      ok: true,
      data: {
        ...rest,
        issues,
        people: people.length,
        newPeople: people.length - known,
        personIds,
        eventsByPerson: people.map((p) => p.games.map((g) => g.event)),
      },
    };
  } catch (error) {
    return fail(error);
  }
}

/** Saves the CSV for a tournament in one transaction. Safe to run again with the same or a newer file. */
export async function importRegistrations(formData: FormData): Promise<ActionResult<ImportResult>> {
  try {
    const viewer = await admin();
    const { tournamentId, file } = importSchema.parse({
      tournamentId: formData.get("tournamentId"),
      file: formData.get("file"),
    });
    if (!(await db.tournament.findUnique({ where: { id: tournamentId }, select: { id: true } }))) {
      return { ok: false, error: "That tournament doesn't exist." };
    }
    const plan = planImport(await file.text(), allowedDomain);
    const data = await db.$transaction(
      (tx) => applyImport(tx, { tournamentId, byId: viewer.personId, fileName: file.name, plan }),
      { timeout: 30_000 },
    );
    return { ok: true, data };
  } catch (error) {
    return fail(error);
  }
}
