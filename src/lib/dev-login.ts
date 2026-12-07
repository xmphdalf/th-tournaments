import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import * as z from "zod";

/**
 * Development-only sign-in, so every role can be tried without Google keys.
 *
 * GET /api/auth/dev-login?as=viewer|player|scorer|admin|ritu[&next=/path]
 *
 * It exists only when NODE_ENV is not "production" AND DEV_LOGIN=1. The plugin is not even
 * registered otherwise (src/lib/auth.ts), and the handler checks again, so a production build
 * has no such route. The session is created by Better Auth itself (user → session → its own
 * signed session cookie), the same as a real sign-in.
 */
export function devLoginEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.DEV_LOGIN === "1";
}

/** Seeded accounts (prisma/seed.ts). `viewer` has no Person row: signed in, not registered. */
export const DEV_USERS = {
  viewer: { email: "sneha@techholding.co", name: "Sneha Kulkarni" }, // Viewer, not enrolled
  player: { email: "isha@techholding.co", name: "Isha Verma" }, // Player: live match, carrom match coming up
  scorer: { email: "neha@techholding.co", name: "Neha Joshi" }, // Scorer + Player, has matches
  admin: { email: "kaushik@techholding.co", name: "Kaushik Shah" }, // Admin + Player
  ritu: { email: "ritu@techholding.co", name: "Ritu Kapoor" }, // In the scorer pool, no matches yet
} as const;

export type DevRole = keyof typeof DEV_USERS;

export const devLoginPlugin = (): BetterAuthPlugin => ({
  id: "dev-login",
  endpoints: {
    devLogin: createAuthEndpoint(
      "/dev-login",
      {
        method: "GET",
        query: z.object({ as: z.string(), next: z.string().optional() }),
      },
      async (ctx) => {
        if (!devLoginEnabled()) throw new APIError("NOT_FOUND");
        const who = DEV_USERS[ctx.query.as as DevRole];
        if (!who) {
          throw new APIError("BAD_REQUEST", {
            message: `as must be one of: ${Object.keys(DEV_USERS).join(", ")}`,
          });
        }
        const { internalAdapter } = ctx.context;
        const existing = await internalAdapter.findUserByEmail(who.email);
        const user =
          existing?.user ??
          (await internalAdapter.createUser(
            { email: who.email, name: who.name, emailVerified: true },
            { method: "dev-login" },
          ));
        const session = await internalAdapter.createSession(user.id);
        await setSessionCookie(ctx, { session, user });
        const next = ctx.query.next;
        // Only same-site paths, never "//host" or "/\host".
        const safe = next && /^\/(?![/\\])/.test(next) ? next : "/";
        throw ctx.redirect(safe);
      },
    ),
  },
});
