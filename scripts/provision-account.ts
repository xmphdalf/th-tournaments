import "dotenv/config";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { db } from "../src/lib/db";

async function main() {
  const bootstrap = process.argv.includes("--bootstrap");
  const email = z
    .email()
    .parse(
      (bootstrap ? process.env.PILOT_ADMIN_EMAIL : process.env.ACCOUNT_EMAIL)?.trim().toLowerCase(),
    );
  const password = z
    .string()
    .min(8)
    .max(128)
    .parse(bootstrap ? process.env.PILOT_ADMIN_PASSWORD : process.env.ACCOUNT_PASSWORD);
  const role = bootstrap
    ? "admin"
    : z.enum(["viewer", "admin", "scorer"]).default("viewer").parse(process.env.ACCOUNT_ROLE);
  const name = process.env.ACCOUNT_NAME || email.split("@")[0]!;
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE "user" IN SHARE ROW EXCLUSIVE MODE`;
    const existing = await tx.user.findUnique({ where: { email } });
    if (existing) {
      // Every deploy runs the bootstrap. Once the account exists, leave it as it is: an admin may
      // have removed its admin access on People, and that must not fail the deploy.
      if (bootstrap) return;
      throw new Error("Account already exists.");
    }
    const userId = randomUUID();
    await tx.user.create({
      data: {
        id: userId,
        email,
        name,
        emailVerified: false,
        accounts: {
          create: {
            id: randomUUID(),
            accountId: userId,
            providerId: "credential",
            password: await hashPassword(password),
          },
        },
      },
    });
    await tx.person.upsert({
      where: { email },
      create: { email, name, isAdmin: role === "admin", isScorer: role === "scorer" },
      update: {
        ...(role === "admin" ? { isAdmin: true } : {}),
        ...(role === "scorer" ? { isScorer: true } : {}),
      },
    });
  });
}
main()
  .catch(() => {
    console.error(
      "Account provisioning failed. Check the email, role, password length and database connection.",
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
