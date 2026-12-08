/**
 * People writes behind the People page (Add a scorer, Edit) and POST /api/people.
 * Pure input rules here; the server actions in src/lib/people-actions.ts check the admin.
 */
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";

export class PeopleError extends Error {}

const allowedDomain = () => (process.env.ALLOWED_EMAIL_DOMAIN ?? "techholding.co").toLowerCase();

export function isWorkAddress(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${allowedDomain()}`);
}

const name = z.string().trim().min(1, "Write their name.").max(200);
const email = z
  .email("Write a valid email.")
  .trim()
  .transform((e) => e.toLowerCase());

/** Add a scorer: scorers sign in, so a work email is required. */
export const AddScorerInput = z.object({
  name,
  email: email.refine(isWorkAddress, {
    message: "Use their work email, so they can sign in.",
  }),
});

/** Edit a person. A non-work email is allowed (it's flagged), so imports can be fixed later. */
export const EditPersonInput = z.object({
  id: z.string().min(1),
  name,
  email,
  phone: z
    .string()
    .trim()
    .max(30)
    .transform((p) => p || null),
  scorer: z.boolean(),
});

/** Adds a scorer, or makes an existing person a scorer (same email). Returns their id. */
export async function addScorer(
  tx: Prisma.TransactionClient,
  input: z.infer<typeof AddScorerInput>,
): Promise<string> {
  const person = await tx.person.upsert({
    where: { email: input.email },
    create: { email: input.email, name: input.name, isScorer: true },
    update: { isScorer: true },
    select: { id: true },
  });
  return person.id;
}

/** The old email joins the aliases when it changes; the new one is never its own alias. */
export function aliasesAfter(aliases: string[], oldEmail: string, newEmail: string): string[] {
  const all = oldEmail === newEmail ? aliases : [...aliases, oldEmail];
  return [...new Set(all)].filter((e) => e !== newEmail);
}

export async function updatePerson(
  tx: Prisma.TransactionClient,
  input: z.infer<typeof EditPersonInput>,
): Promise<void> {
  const person = await tx.person.findUnique({
    where: { id: input.id },
    select: { id: true, email: true, emailAliases: true },
  });
  if (!person) throw new PeopleError("This person doesn't exist.");
  const clash = await tx.person.findFirst({
    where: { email: input.email, id: { not: input.id } },
    select: { name: true },
  });
  if (clash) throw new PeopleError(`${clash.name} already has ${input.email}.`);
  await tx.person.update({
    where: { id: input.id },
    data: {
      name: input.name,
      email: input.email,
      phone: input.phone,
      isScorer: input.scorer,
      // Keep the old address so a re-uploaded form still finds this person (req §5.1).
      emailAliases: aliasesAfter(person.emailAliases, person.email, input.email),
    },
  });
}
