import { describe, expect, it } from "vitest";
import { publicOrigin, withoutScheme } from "./site-origin";

const h = (values: Record<string, string>) => ({ get: (n: string) => values[n] ?? null });

describe("publicOrigin", () => {
  it("uses the configured address over the request's Host header", () => {
    expect(
      publicOrigin("https://tournaments.example.com/", h({ host: "localhost:3000" }), true),
    ).toBe("https://tournaments.example.com");
  });

  it("uses the proxy's forwarded host when nothing is configured", () => {
    expect(
      publicOrigin(
        undefined,
        h({
          host: "localhost:3000",
          "x-forwarded-host": "play.example.com",
          "x-forwarded-proto": "https",
        }),
        true,
      ),
    ).toBe("https://play.example.com");
  });

  it("prefers a real address over localhost in production", () => {
    for (const configured of ["http://localhost:3000", "not a url"]) {
      const origin = publicOrigin(
        configured,
        h({ host: "localhost:3000", "x-forwarded-host": "play.example.com" }),
        true,
      );
      expect(origin).toBe("https://play.example.com");
    }
    expect(
      publicOrigin("https://tournaments.example.com", h({ host: "localhost:3000" }), true),
    ).toBe("https://tournaments.example.com");
  });

  it("keeps localhost when developing", () => {
    expect(publicOrigin(undefined, h({ host: "localhost:3000" }), false)).toBe(
      "http://localhost:3000",
    );
  });

  it("shows the link without its scheme", () => {
    expect(withoutScheme("https://tournaments.example.com/join/abc123")).toBe(
      "tournaments.example.com/join/abc123",
    );
  });
});

// 17 Dec: the sign-up link card read localhost:3000 on the live site, because the page built
// the link from the Host header, which reads localhost when Next renders the page after a form
// save. Any file that reads the Host header must also go by the configured site address.
describe("links built from the Host header", () => {
  it("every file that reads the Host header prefers the configured address", async () => {
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (name === "generated" || name === "node_modules") continue;
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(p);
      }
    };
    walk(join(process.cwd(), "src"));
    const offenders = files.filter((f) => {
      const text = readFileSync(f, "utf8");
      return (
        /\.get\(\s*["']host["']\s*\)/.test(text) &&
        !f.endsWith("site-origin.ts") &&
        !text.includes("BETTER_AUTH_URL")
      );
    });
    expect(offenders).toEqual([]);
  });
});
