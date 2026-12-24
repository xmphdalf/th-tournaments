# Working in this repo

- Before saying a task is done: `npm run check` (typecheck + lint + tests) must pass.
- Small, focused changes. One screen or one flow per PR; mention the screens you changed.
- Server Components by default; add `"use client"` only for interactive pieces (scorer pads, toggles, forms).
- Validate all input with `zod` at the boundary (server actions, route handlers, CSV rows).
- Dates: store UTC, show in the app time zone (`src/lib/zone.ts`, `APP_TIME_ZONE`, default Asia/Kolkata); never add a fixed offset. Format like the design: "Thu 3 Dec, 1:00 pm", "Today, 5:30 pm".
- Don't commit `.env`. Secrets go in `.env.local` / the host's env settings.
