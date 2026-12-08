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

/** Google sign-in is on when its keys are set. The pilot runs without it. */
export function googleEnabled(): boolean {
  return !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
}

/**
 * Two ways in, both linked to a Person by work email (src/lib/permissions.ts):
 * - Google, for techholding.co accounts (requirements §3), when GOOGLE_CLIENT_ID/SECRET are set.
 * - Email and password for pilot accounts. Nobody can sign up: accounts are made by the
 *   operator with `npm run account:create` (docs/backend-api.md).
 * Users created through Better Auth (Google, dev login) must have a work email.
 */
export const auth = betterAuth({
  database: prismaAdapter(db, { provider: "postgresql" }),
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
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
        before: async (user) => {
          if (!isWorkEmail(user.email)) {
            throw new APIError("FORBIDDEN", { message: `Use your @${allowedDomain} account.` });
          }
          return { data: { ...user, email: user.email.toLowerCase() } };
        },
      },
    },
  },
  // Railway (and most hosts) put the client address in these headers; rate limiting needs it.
  advanced: { ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] } },
  // nextCookies() must stay last. The dev login is only registered when DEV_LOGIN=1 outside production.
  plugins: [...(devLoginEnabled() ? [devLoginPlugin()] : []), nextCookies()],
});
