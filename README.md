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

**Sign-in:** with Google keys in `.env`, people sign in with Google (only `@techholding.co`, `ALLOWED_EMAIL_DOMAIN`); create a Web client in Google Cloud Console with the redirect URI `http://localhost:3000/api/auth/callback/google`. Without them, the sign-in page takes pilot email/password accounts made with `npm run account:create`. Locally, `DEV_LOGIN=1` adds `/api/auth/dev-login?as=viewer|player|scorer|admin`.

**API and deployment:** the REST API, the `/docs` explorer and the Railway setup are in [the backend guide](docs/backend-api.md). The API and the screens share one scoring engine.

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
- Every screen in the design: site, scorer pads and admin (desktop and phone)

Build each screen with `/build-screen <route>` in Claude Code.
