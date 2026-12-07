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

You need Docker and Node 22+.

```bash
make setup    # .env, packages, Postgres in Docker, migrations, sample data (same as the mocks)
make dev      # http://localhost:3000
```

No Node on your machine? `make up` runs Postgres and the app in Docker (`make logs`, `make down`).
Run `make` to see every command.

**Google OAuth:** create a Web client in Google Cloud Console and set its redirect URI to `http://localhost:3000/api/auth/callback/google`. Put the keys in `.env`. Only `@techholding.co` accounts can sign in (`ALLOWED_EMAIL_DOMAIN`).

## Checks

```bash
make check    # typecheck + lint + tests (CI runs the same)
```

## What's here so far

- The full data model (`prisma/schema.prisma`)
- Sign-in wiring (`src/lib/auth.ts`)
- Server-side permission helpers (`src/lib/permissions.ts`)
- **Scoring rules** for all four sports, with tests (`src/lib/scoring`)
- The **CSV registration parser**, with tests (`src/lib/import`)
- [Local backend APIs](docs/backend-api.md) for tournament registration, fixtures, scoring, standings and organiser decisions
- A placeholder page for every route in the screen map

Build each screen with `/build-screen <route>` in Claude Code.
