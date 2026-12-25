# Tournaments

A neutral, self-hosted app for running sports tournaments: Table Tennis, Carrom, Foosball, Pickleball and Cricket (teams, ball by ball). It names no organisation: each installation brings its name, logo, colour, email domain and time zone through its environment (`src/lib/config.ts`, `.env.example`).

## Read first

- @docs/requirements.md: **what** to build. Roles, CSV import, formats, scoring rules, Simple/Detailed, no-shows, statuses. It's the source of truth.
- @docs/design.md: **how** it looks. Tokens, words, and the screen map from route to mock name.
- The approved design mocks live outside this repository; the screens as built are the reference. The share page's mocks are in `tests/share-page/mocks/` for its browser test.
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
npm run db:seed      # sample data (Kunal, Neha, "Club Games · Dec 2026")
```

## Stack

- Next.js App Router (`src/app`), React, TypeScript (strict)
- Tailwind v4: tokens live in `src/app/globals.css` `@theme`
- Prisma + Postgres: `prisma/schema.prisma`; the client is generated to `src/generated/prisma`
- Better Auth: email and password, and Google when its keys are set; limited to `ALLOWED_EMAIL_DOMAIN` when set
- zod at every boundary; Vitest

## Layout

```
src/app/(site)/        public site: home, games, matches, cricket card
src/app/scorer/        scorer: my matches, start, live pad, no-show
src/app/admin/         admin: tournament, new/edit tournament + CSV, game setup, edit match, people
src/app/api/           route handlers (auth, match events)
src/lib/scoring/       pure sport rules + tests: the only place rules live
src/lib/               db, auth, permissions, csv import, fixtures
docs/                  requirements.md, design.md
```

## Ground rules

1. **Build only what's in the requirements and the screens as designed.** No new features or settings. If something is missing, ask, and record the answer in requirements.md §13.
2. Cricket is a team sport (25 Dec): rules in `src/lib/scoring/cricket.ts`, teams in set-up. The player auction is bid by the captains from their phones or run by a host (admin).
3. Every permission is checked on the server. Players never score. Phone numbers are admin-only.
4. Scores are derived from append-only `MatchEvent`s. Simple and Detailed store the same result.
5. Every screen works on desktop and at 390px. Keep the screens' words exactly.
6. Never name an organisation, host or region in code or docs: put it in a setting (`src/lib/neutral.test.ts` checks).
7. After UI work, use the `design-reviewer` agent. After scoring work, use `scoring-checker` or `/check-scoring`.
