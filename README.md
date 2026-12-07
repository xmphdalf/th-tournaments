# TH Tournaments

An internal app for Tech Holding's office sports: Table Tennis, Carrom, Foosball and Pickleball (Box cricket is coming soon).
People follow live scores and results, scorers score matches from their phones, and admins run the tournament from a Google Form CSV.

| | |
|---|---|
| What to build | [docs/requirements.md](docs/requirements.md) |
| How it looks | [docs/design.md](docs/design.md) and the mocks in [design/mock](design/README.md) |
| Live design canvas | https://claude.ai/artifact/4mK62ndUmJmV8te2Pra7mf |
| Working with Claude Code | [CLAUDE.md](CLAUDE.md) and `.claude/` (rules, agents, `/build-screen`, `/check-scoring`) |

## Setup

You need Node 22+ and a Postgres database.

```bash
cp .env.example .env              # fill DATABASE_URL, BETTER_AUTH_SECRET, Google OAuth keys
npm install
npm run db:generate
npm run db:migrate -- --name init
npm run db:seed                   # the same sample people and matches as the mocks
npm run dev                       # http://localhost:3000
```

**Google OAuth:** create a Web client in Google Cloud Console and set its redirect URI to `http://localhost:3000/api/auth/callback/google`. Only `@techholding.co` accounts can sign in (`ALLOWED_EMAIL_DOMAIN`).

## Checks

```bash
npm run check   # typecheck + lint + tests (CI runs the same)
```

## What's here so far

- The full data model (`prisma/schema.prisma`)
- Sign-in wiring (`src/lib/auth.ts`)
- Server-side permission helpers (`src/lib/permissions.ts`)
- **Scoring rules** for all four sports, with tests (`src/lib/scoring`)
- The **CSV registration parser**, with tests (`src/lib/import`)
- A placeholder page for every route in the screen map

Build each screen with `/build-screen <route>` in Claude Code.
