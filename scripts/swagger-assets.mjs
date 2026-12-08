import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
const source = dirname(createRequire(import.meta.url).resolve("swagger-ui-dist/package.json"));
const target = "public/api-explorer/vendor";
mkdirSync(target, { recursive: true });
for (const name of ["swagger-ui-bundle.js", "swagger-ui.css", "LICENSE", "NOTICE"])
  copyFileSync(join(source, name), join(target, name));
