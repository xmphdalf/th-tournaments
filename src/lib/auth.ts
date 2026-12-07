import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/lib/db";
import { devLoginEnabled, devLoginPlugin } from "@/lib/dev-login";

const allowedDomain = (process.env.ALLOWED_EMAIL_DOMAIN ?? "techholding.co").toLowerCase();

export function isWorkEmail(email: string | null | undefined): boolean {
  return !!email && email.trim().toLowerCase().endsWith(`@${allowedDomain}`);
}

/**
 * Google sign-in for work accounts only (requirements §3).
 * After sign-in, the session's user is linked to a Person by work email (see src/lib/permissions.ts).
 */
export const auth = betterAuth({
  database: prismaAdapter(db, { provider: "postgresql" }),
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
      prompt: "select_account",
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          if (!isWorkEmail(user.email)) {
            throw new APIError("FORBIDDEN", { message: `Use your @${allowedDomain} account.` });
          }
          return { data: { ...user, email: user.email.toLowerCase() } };
        },
      },
    },
  },
  // nextCookies() must stay last. The dev login is only registered when DEV_LOGIN=1 outside production.
  plugins: [...(devLoginEnabled() ? [devLoginPlugin()] : []), nextCookies()],
});
