// The platform names no organisation, client, host or region in its code: an installation brings
// those through its settings. This keeps it that way.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOTS = [
  "src",
  "scripts",
  "prisma/schema.prisma",
  "prisma/seed.ts",
  "tests",
  "public",
  "docs",
  "design",
  ".claude",
  ".github",
  "README.md",
  "CLAUDE.md",
  "package.json",
  "compose.yaml",
  "compose.prod.yaml",
  "railway.toml",
  "Makefile",
  ".env.example",
  "Dockerfile",
  "docker",
];
// Words that stand alone as "TH" in prose and config (not the <th> table cell in JSX).
const PROSE = /\.(md|ya?ml|json|example|toml)$|Makefile$|Dockerfile$/;
const SKIP = new Set(["generated", "node_modules"]);
const BANNED = [
  /tech\s*holding/i,
  /techholding/i,
  /\bTH (Tournaments|Score|Office|Box)\b/,
  /\bth[-_]tournaments\b/i,
  /khel\s*mahakumbh/i,
  /railway\.app/i,
  /cricheroes/i,
  /\bslack\b/i,
  /google forms?\b/i,
  // Names from a real sign-up list and the owner's own, which once stood in sample data.
  /\b(navadiya|lakhani|ramoliya|zalavadia|pareshbhai|lathiya|mihir|kaushik)\b/i,
];

function files(path: string): string[] {
  if (statSync(path).isFile()) return [path];
  return readdirSync(path)
    .filter((n) => !SKIP.has(n))
    .flatMap((n) => files(join(path, n)));
}

describe("no organisation in the code", () => {
  it("names no organisation, client, host or region-specific product", () => {
    const hits: string[] = [];
    for (const root of ROOTS) {
      for (const file of files(join(process.cwd(), root))) {
        if (file.endsWith("neutral.test.ts")) continue;
        const text = readFileSync(file, "utf8");
        text.split("\n").forEach((line, i) => {
          const banned =
            BANNED.some((re) => re.test(line)) || (PROSE.test(file) && /\bTH\b/.test(line));
          if (banned) hits.push(`${file}:${i + 1}: ${line.trim()}`);
        });
      }
    }
    expect(hits).toEqual([]);
  });

  it("assumes no workplace in screens, messages or docs", () => {
    const WORK = [
      /\bwork (e-?mail|account|address)\b/i,
      /colleague/i,
      /co-?worker/i,
      /employee/i,
      /\boffice\b/i,
    ];
    const hits: string[] = [];
    for (const root of [
      "src",
      "docs",
      "README.md",
      "CLAUDE.md",
      ".claude",
      "prisma/schema.prisma",
    ]) {
      for (const file of files(join(process.cwd(), root))) {
        // Tests may feed a form whose header says "Work email": the import still reads it.
        if (/\.test\.ts$/.test(file)) continue;
        readFileSync(file, "utf8")
          .split("\n")
          .forEach((line, i) => {
            if (WORK.some((re) => re.test(line))) hits.push(`${file}:${i + 1}: ${line.trim()}`);
          });
      }
    }
    expect(hits).toEqual([]);
  });

  it("keeps a fixed India offset out of the date code", () => {
    const hits = files(join(process.cwd(), "src"))
      .filter(
        (f) => /\.(ts|tsx)$/.test(f) && !/zone(\.test)?\.ts$/.test(f) && !f.endsWith(".test.ts"),
      )
      .filter((f) => /Asia\/Kolkata|\+05:?30|330 \* 60|19800000/.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
