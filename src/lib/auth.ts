import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { allowedDomain, isAllowedEmail } from "@/lib/config";
import { db } from "@/lib/db";
import { devLoginEnabled, devLoginPlugin } from "@/lib/dev-login";

/** May sign in: in ALLOWED_EMAIL_DOMAIN, or any address when the install sets no domain. */
export function canSignInWith(email: string | null | undefined): boolean {
  return isAllowedEmail(email);
}

/** Google sign-in is on when its keys are set. The pilot runs without it. */
export function googleEnabled(): boolean {
  return !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
}

/**
 * Ways in, all linked to a Person by email (src/lib/permissions.ts):
 * - Google, for accounts in the allowed domain (requirements §3), when GOOGLE_CLIENT_ID/SECRET are set.
 * - Email and password: anyone in the allowed domain can create an account (/signup). If they're
 *   registered for the tournament they're a Player; otherwise a Viewer. Admin accounts are
 *   made by the operator (`npm run account:create`), never by sign-up.
 * Every user Better Auth creates (Google, sign-up, dev login) must pass canSignInWith.
 */
export const auth = betterAuth({
  database: prismaAdapter(db, { provider: "postgresql" }),
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  socialProviders: googleEnabled()
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID as string,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
          prompt: "select_account",
        },
      }
    : {},
  databaseHooks: {
    user: {
      create: {
        before: async (user, ctx) => {
          if (!canSignInWith(user.email)) {
            throw new APIError("FORBIDDEN", { message: `Use your @${allowedDomain()} account.` });
          }
          // Sign-up doesn't prove the email is yours, so nobody can sign up as an admin.
          if (ctx?.path === "/sign-up/email") {
            const admin = await db.person.findFirst({
              where: { email: user.email.toLowerCase(), isAdmin: true },
              select: { id: true },
            });
            if (admin) {
              throw new APIError("FORBIDDEN", {
                message: "Admin accounts are made by the organisers. Ask them for yours.",
              });
            }
          }
          return { data: { ...user, email: user.email.toLowerCase() } };
        },
      },
    },
  },
  // Hosts behind a proxy put the client address in these headers; rate limiting needs it.
  advanced: { ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] } },
  // nextCookies() must stay last. The dev login is only registered when DEV_LOGIN=1 outside production.
  plugins: [...(devLoginEnabled() ? [devLoginPlugin()] : []), nextCookies()],
});
