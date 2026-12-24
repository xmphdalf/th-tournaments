import { appName } from "@/lib/config";
export function GET() {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${appName()} · API explorer</title><link rel="stylesheet" href="/api-explorer/vendor/swagger-ui.css"><link rel="stylesheet" href="/api-explorer/explorer.css"></head><body><header><h1>TH Tournaments API</h1><form id="login"><label>Email <input type="email" name="email" required autocomplete="username"></label><label>Password <input type="password" name="password" required autocomplete="current-password"></label><button>Sign in</button></form><button id="logout" hidden>Sign out</button><p id="status" aria-live="polite"></p></header><main id="swagger-ui"></main><script defer src="/api-explorer/vendor/swagger-ui-bundle.js"></script><script defer src="/api-explorer/explorer.js"></script></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
