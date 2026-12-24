/**
 * People writes behind the People page (Add a scorer, Edit) and POST /api/people.
 * Pure input rules here; the server actions in src/lib/people-actions.ts check the admin.
 */
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { allowedDomain, isAllowedEmail } from "@/lib/config";

export class PeopleError extends Error {}

/** In the allowed email domain (any address when the install sets none), so they can sign in. */
export function isAllowedAddress(email: string): boolean {
  return isAllowedEmail(email);
}

const name = z.string().trim().min(1, "Write their name.").max(200);
const email = z
  .email("Write a valid email.")
  .trim()
  .transform((e) => e.toLowerCase());

/** Add a scorer: scorers sign in, so an allowed email is required. */
export const AddScorerInput = z.object({
  name,
  email: email.refine(isAllowedAddress, {
    error: () => `Use their ${allowedDomain()} email, so they can sign in.`,
  }),
});

/** Edit a person. An email outside the domain is allowed (it's flagged), so imports can be fixed later. */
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
  /** Admin on or off. Left out: unchanged. */
  admin: z.boolean().optional(),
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

/**
 * Saves People › Edit. `actorId` is the admin saving it (their Person id), for the admin rules
 * (decided 10 Dec, requirements §13):
 * - nobody removes their own admin access;
 * - only someone who already has an account can be made admin (sign-up refuses admin emails,
 *   src/lib/auth.ts, so marking someone first would lock them out);
 * - there is always at least one admin, even when two admins save at the same moment.
 */
export async function updatePerson(
  tx: Prisma.TransactionClient,
  input: z.infer<typeof EditPersonInput>,
  actorId?: string | null,
): Promise<void> {
  const person = await tx.person.findUnique({
    where: { id: input.id },
    select: { id: true, email: true, emailAliases: true, isAdmin: true },
  });
  if (!person) throw new PeopleError("This person doesn't exist.");
  const admin = input.admin ?? person.isAdmin;
  if (admin !== person.isAdmin) {
    if (!admin) {
      if (person.id === actorId) {
        throw new PeopleError("You can't remove your own admin access. Ask another admin.");
      }
      // Serialise admin changes so two admins can't remove each other at once.
      await tx.$executeRaw`LOCK TABLE "Person" IN SHARE ROW EXCLUSIVE MODE`;
      const others = await tx.person.count({ where: { isAdmin: true, id: { not: person.id } } });
      if (others === 0) throw new PeopleError("There has to be at least one admin.");
    } else {
      const account = await tx.user.findUnique({
        where: { email: input.email },
        select: { id: true },
      });
      if (!account) {
        throw new PeopleError(
          "They need to sign in once (create their account) before they can be an admin.",
        );
      }
    }
  }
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
      isAdmin: admin,
      // Keep the old address so a re-uploaded form still finds this person (req §5.1).
      emailAliases: aliasesAfter(person.emailAliases, person.email, input.email),
    },
  });
}

/**
 * Whether a login address is this person's mailbox: the same address, or the same address with
 * a "+tag" (name+1@example.com), which most mail services deliver to the same inbox. People
 * who forget their password sometimes sign up again that way (17 Dec, requirements §13).
 */
export function isSameMailbox(personEmail: string, loginEmail: string): boolean {
  const person = personEmail.trim().toLowerCase();
  const login = loginEmail.trim().toLowerCase();
  if (person === login) return true;
  const [local, domain] = person.split("@");
  const [loginLocal, loginDomain] = login.split("@");
  if (!local || !domain || !loginLocal || domain !== loginDomain) return false;
  return loginLocal.startsWith(`${local}+`) && loginLocal.length > local.length + 1;
}

/** The logins (Better Auth users) that belong to this person's mailbox, oldest first. */
export async function findLogins(
  tx: Pick<Prisma.TransactionClient, "user">,
  personEmail: string,
): Promise<{ id: string; email: string }[]> {
  const email = personEmail.trim().toLowerCase();
  const [local, domain] = email.split("@");
  if (!local || !domain) return [];
  const users = await tx.user.findMany({
    where: {
      OR: [
        { email },
        { AND: [{ email: { startsWith: `${local}+` } }, { email: { endsWith: `@${domain}` } }] },
      ],
    },
    select: { id: true, email: true },
    orderBy: { createdAt: "asc" },
  });
  return users.filter((u) => isSameMailbox(email, u.email));
}

/**
 * People › Edit › Reset login: what it would do, or why it can't. Admins can't be reset, because
 * sign-up refuses admin emails (src/lib/auth.ts) and they would be locked out; nobody resets
 * their own login.
 */
export function resetLoginPlan(input: {
  person: { id: string; email: string; isAdmin: boolean };
  logins: { email: string }[];
  actorId: string | null;
}): { error: string } | { text: string } {
  const { person, logins, actorId } = input;
  if (person.id === actorId) return { error: "You can't reset your own login. Ask another admin." };
  if (person.isAdmin) {
    return {
      error:
        "Admins can't sign up again, so this would lock them out. Untick Admin and save first, then reset their login.",
    };
  }
  if (logins.length === 0)
    return { error: `They have no login yet. They can sign up with ${person.email}.` };
  if (!isAllowedAddress(person.email)) {
    return {
      error: `${person.email} isn't on ${allowedDomain()}, so they couldn't sign up again. Fix the email first.`,
    };
  }
  const list = logins.map((l) => l.email).join(" and ");
  return {
    text: `${logins.length === 1 ? "Removes their login" : `Removes their ${logins.length} logins`}, ${list}, and signs them out everywhere. Their name, games and results stay. They can sign up again with ${person.email} and a new password.`,
  };
}

/** Removes the person's logins (sessions and passwords go with them). Returns the emails removed. */
export async function resetLogin(
  tx: Prisma.TransactionClient,
  personId: string,
  actorId: string | null,
): Promise<string[]> {
  const person = await tx.person.findUnique({
    where: { id: personId },
    select: { id: true, email: true, isAdmin: true },
  });
  if (!person) throw new PeopleError("This person doesn't exist.");
  const logins = await findLogins(tx, person.email);
  const plan = resetLoginPlan({ person, logins, actorId });
  if ("error" in plan) throw new PeopleError(plan.error);
  // Session and Account rows cascade from User (prisma/schema.prisma).
  await tx.user.deleteMany({ where: { id: { in: logins.map((l) => l.id) } } });
  return logins.map((l) => l.email);
}
