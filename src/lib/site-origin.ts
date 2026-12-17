/** The live site's address, used when nothing better is known. */
export const LIVE_ORIGIN = "https://th-tournaments.up.railway.app";

type HeaderReader = { get(name: string): string | null };

const isLocal = (host: string) =>
  /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/i.test(host);

/**
 * The site's public address (https://host, no trailing slash) for links that people copy or
 * share, like the sign-up link (17 Dec). Behind Railway the request's Host header can read
 * localhost:3000, so the configured BETTER_AUTH_URL comes first, then the proxy's forwarded host.
 * In production it never answers with a localhost address.
 */
export function publicOrigin(
  configured: string | undefined,
  headers: HeaderReader,
  production = process.env.NODE_ENV === "production",
): string {
  const candidates: string[] = [];
  if (configured) {
    try {
      candidates.push(new URL(configured).origin);
    } catch {
      // Not a URL: ignore it.
    }
  }
  const host = headers.get("x-forwarded-host")?.split(",")[0]?.trim() || headers.get("host");
  if (host) {
    const proto =
      headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || (isLocal(host) ? "http" : "https");
    candidates.push(`${proto}://${host}`);
  }
  for (const origin of candidates) {
    if (!production || !isLocal(new URL(origin).host)) return origin;
  }
  return production ? LIVE_ORIGIN : (candidates[0] ?? "http://localhost:3000");
}

/** "th-tournaments.up.railway.app/join/abc123": the link as shown on the page. */
export function withoutScheme(url: string): string {
  return url.replace(/^https?:\/\//, "");
}
