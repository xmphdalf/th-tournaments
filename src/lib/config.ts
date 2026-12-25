/**
 * Everything one installation can set, read from the environment in one place. Nothing here
 * names an organisation: an install brings its own name, logo, colour and email domain.
 * See .env.example for the list.
 */
import { timeZone } from "@/lib/zone";

const env = (name: string): string | undefined => {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
};

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const color = (name: string, fallback: string) => {
  const v = env(name);
  return v && HEX.test(v) ? v : fallback;
};

/** The product name shown in the header, tab titles and calendar feeds. */
export function appName(): string {
  return env("APP_NAME") ?? "Tournaments";
}

/** One line under the name on the sign-in page and in the page description. */
export function appTagline(): string {
  return env("APP_TAGLINE") ?? "Follow live scores, see your matches.";
}

/** A logo image (any URL the browser can load, or a path under /public). Null: the built-in mark. */
export function logoUrl(): string | null {
  return env("APP_LOGO_URL") ?? null;
}

/** The brand colour and its darker and lighter shades (globals.css --color-brand*). */
export function brandColors(): { brand: string; dark: string; tint: string } {
  return {
    brand: color("APP_BRAND_COLOR", "#2b59c3"),
    dark: color("APP_BRAND_COLOR_DARK", "#21479f"),
    tint: color("APP_BRAND_COLOR_TINT", "#ecf1fb"),
  };
}

/** The page language, e.g. "en-IN". */
export function locale(): string {
  return env("APP_LOCALE") ?? "en-IN";
}

export { timeZone };

/**
 * The email domain people sign in with, lower-cased without "@" (e.g. "example.com"). Empty: any
 * address can sign in and nothing is flagged as outside the domain.
 */
export function allowedDomain(): string {
  return (env("ALLOWED_EMAIL_DOMAIN") ?? "").replace(/^@/, "").toLowerCase();
}

/** Whether an address may sign in here: in the allowed domain, or any address when none is set. */
export function isAllowedEmail(email: string | null | undefined): boolean {
  const e = email?.trim().toLowerCase();
  if (!e || !e.includes("@")) return false;
  const domain = allowedDomain();
  return !domain || e.endsWith(`@${domain}`);
}

/** The site's public address as configured (BETTER_AUTH_URL), or undefined. */
export function configuredOrigin(): string | undefined {
  return env("BETTER_AUTH_URL");
}

/** The name of the cricket rating on the cricket card page ("Your Score"). */
export function cricketScoreName(): string {
  return env("CRICKET_SCORE_NAME") ?? "Score";
}
