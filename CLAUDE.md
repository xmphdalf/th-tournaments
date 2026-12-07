# TH Tournaments

An internal app for Tech Holding's office sports tournaments: Table Tennis, Carrom, Foosball and Pickleball. Box cricket is coming later.

## Read first
- @docs/requirements.md: **what** to build. Roles, CSV import, formats, scoring rules, Simple/Detailed, no-shows, statuses. It's the source of truth.
- @docs/design.md: **how** it looks. Tokens, words, and the screen map from route to mock file.
- `design/mock/`: the approved Claude Design mocks, one `.dc.html` per screen. Phone mocks are `M-*`, scorer phone mocks `Scorer-*`, scorer web mocks `W-Scorer-*`. Read the markup for layout and copy, and the `renderVals()` block for sample data and states. Canvas order and titles are in `design/mock/canvas.json`; see `design/README.md`.
- `.claude/rules/`: rules that load by path (scope, design fidelity, scoring, roles and data, workflow).

## Commands
```bash
make setup           # first run: .env, packages, Postgres in Docker, migrate, seed
make dev             # Postgres in Docker + the app on your machine
make up / make down  # everything in Docker
npm run dev          # http://localhost:3000
npm run check        # typecheck + lint + tests, must pass before you call anything done
npm test             # vitest (scoring rules live in src/lib/scoring)
npm run db:migrate   # prisma migrate dev
npm run db:seed      # mock sample data (Kaushik, Neha, "TH Office Games · Dec 2026")
```

## Stack
- Next.js App Router (`src/app`), React, TypeScript (strict)
- Tailwind v4: tokens live in `src/app/globals.css` `@theme`
- Prisma + Postgres: `prisma/schema.prisma`; the client is generated to `src/generated/prisma`
- Better Auth with Google, restricted to `ALLOWED_EMAIL_DOMAIN`
- zod at every boundary; Vitest

## Layout
```
src/app/(site)/        public site: home, games, matches, cricket (coming soon)
src/app/scorer/        scorer: my matches, start, live pad, no-show
src/app/admin/         admin: tournament, new/edit tournament + CSV, game setup, edit match, people
src/app/api/           route handlers (auth, match events)
src/lib/scoring/       pure sport rules + tests: the only place rules live
src/lib/               db, auth, permissions, csv import, fixtures
design/mock/           Claude Design mocks (reference only, not shipped)
docs/                  requirements.md, design.md
```

## Ground rules
1. **Build only what's in the requirements and mocks.** No new features or settings. If something is missing, ask, and record the answer in requirements.md §13.
2. Cricket is parked. Build only the "Coming soon" page.
3. Every permission is checked on the server. Players never score. Phone numbers are admin-only.
4. Scores are derived from append-only `MatchEvent`s. Simple and Detailed store the same result.
5. Every screen works on desktop and at 390px. Match the mock's words exactly.
6. After UI work, use the `design-reviewer` agent. After scoring work, use `scoring-checker` or `/check-scoring`.
