<p align="center">
  <img src="./public/logo.svg" width="48" alt="TH logo" />
</p>
<h1 align="center">TH Tournaments</h1>
<p align="center">Office sports. Seamlessly organised.</p>
<p align="center">
  <a href="https://th-tournaments.up.railway.app">Application</a> ·
  <a href="https://th-tournaments.up.railway.app/docs">API Reference</a> ·
  <a href="./docs/design.md">Design</a>
</p>

---

## Overview

TH Tournaments is an internal platform for organising sports tournaments at Tech Holding. It brings registrations, fixtures, live scoring, standings and results together in one place.

### Sports

<table>
  <tr>
    <td align="center" width="25%">🏓<br /><strong>Table Tennis</strong><br /><sub>Singles · Doubles</sub></td>
    <td align="center" width="25%">🎯<br /><strong>Carrom</strong><br /><sub>Singles · Doubles</sub></td>
    <td align="center" width="25%">⚽<br /><strong>Foosball</strong><br /><sub>Singles</sub></td>
    <td align="center" width="25%">🏓<br /><strong>Pickleball</strong><br /><sub>Doubles</sub></td>
  </tr>
</table>

<sub>Box Cricket · Coming soon</sub>

### Capabilities

| Participants | Scorers | Organisers |
| --- | --- | --- |
| Live scores | Mobile scoring | Tournament management |
| Match schedules | Sport-specific scoring | Registration import |
| Standings and brackets | Score correction | Fixture generation |
| Calendar subscriptions | Result publishing | People and scorer management |

## Built with

| | | | |
| --- | --- | --- | --- |
| <img src="https://cdn.simpleicons.org/nextdotjs/808080" width="18" alt="" /> Next.js | <img src="https://cdn.simpleicons.org/react/61DAFB" width="18" alt="" /> React | <img src="https://cdn.simpleicons.org/typescript/3178C6" width="18" alt="" /> TypeScript | <img src="https://cdn.simpleicons.org/tailwindcss/06B6D4" width="18" alt="" /> Tailwind CSS |
| <img src="https://cdn.simpleicons.org/prisma/808080" width="18" alt="" /> Prisma | <img src="https://cdn.simpleicons.org/postgresql/4169E1" width="18" alt="" /> PostgreSQL | Better Auth | <img src="https://cdn.simpleicons.org/zod/3E67B1" width="18" alt="" /> Zod |
| <img src="https://cdn.simpleicons.org/vitest/6E9F18" width="18" alt="" /> Vitest | <img src="https://cdn.simpleicons.org/docker/2496ED" width="18" alt="" /> Docker | <img src="https://cdn.simpleicons.org/railway/808080" width="18" alt="" /> Railway | <img src="https://cdn.simpleicons.org/githubactions/2088FF" width="18" alt="" /> GitHub Actions |

## Getting started

**Prerequisites:** Node.js 22+, Docker and Make.

```bash
git clone https://github.com/xmphdalf/th-tournaments.git
cd th-tournaments
git checkout release/v0.1.0

make setup
make dev
```

Open [localhost:3000](http://localhost:3000).

Setup installs dependencies, configures the local environment, applies database migrations and loads sample data.

To run everything inside Docker:

```bash
make up
```

## Project structure

```text
th-tournaments/
├── src/
│   ├── app/          # Pages and API routes
│   ├── components/   # Application components
│   └── lib/          # Domain logic and scoring
├── prisma/           # Schema and migrations
├── design/           # Design references
├── docs/             # Documentation
├── tests/            # Integration tests
├── scripts/          # Automation
└── docker/           # Container configuration
```

## Development

| Command | Description |
| --- | --- |
| `make dev` | Start development server |
| `make check` | Typecheck, lint and test |
| `make test` | Run unit tests |
| `make migrate` | Database migrations |
| `make studio` | Open Prisma Studio |
| `make logs` | View container logs |
| `make down` | Stop containers |

Run `make` for all available commands.

## Documentation

| Resource | Description |
| --- | --- |
| [Requirements](./docs/requirements.md) | Product scope and tournament rules |
| [Design](./docs/design.md) | Design system and screen references |
| [Backend API](./docs/backend-api.md) | API, authentication and deployment |
| [Release Plan](./docs/release-v0.1-plan.md) | Release scope and milestones |
| [Engineering Guidelines](./CLAUDE.md) | Development conventions |

---

<p align="center">
  <img src="./public/logo.svg" width="24" alt="" /><br />
  <sub>Built for the people of Tech Holding.</sub>
</p>
