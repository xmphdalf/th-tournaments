<p align="center">
  <img src="./public/logo.svg" width="48" alt="Tournaments logo" />
</p>
<h1 align="center">Tournaments</h1>
<p align="center">Sports tournaments. Seamlessly organised.</p>
<p align="center">
  <a href="./docs/deploy.md">Deploy</a> ·
  <a href="./docs/backend-api.md">API Reference</a> ·
  <a href="./docs/design.md">Design</a>
</p>

---

## Overview

Tournaments is a self-hosted platform for running your own sports tournaments. It brings registrations, fixtures, live scoring, standings and results together in one place.

Each installation sets its own name, logo, brand colour, sign-in email domain and time zone in its environment (see [`.env.example`](./.env.example)), and runs on any host that runs a Docker container next to Postgres: Railway, AWS, Google Cloud or your own server.

### Sports

<table>
  <tr>
    <td align="center" width="25%">🏓<br /><strong>Table Tennis</strong><br /><sub>Singles · Doubles</sub></td>
    <td align="center" width="25%">🎯<br /><strong>Carrom</strong><br /><sub>Singles · Doubles</sub></td>
    <td align="center" width="25%">⚽<br /><strong>Foosball</strong><br /><sub>Singles · Doubles</sub></td>
    <td align="center" width="25%">🏓<br /><strong>Pickleball</strong><br /><sub>Doubles</sub></td>
  </tr>
</table>

<sub>Cricket · Teams, ball by ball</sub>

### Capabilities

| Participants           | Scorers                | Organisers                   |
| ---------------------- | ---------------------- | ---------------------------- |
| Live scores            | Mobile scoring         | Tournament management        |
| Match schedules        | Sport-specific scoring | Registration import          |
| Standings and brackets | Score correction       | Fixture generation           |
| Calendar subscriptions | Result publishing      | People and scorer management |

## Built with

|                                                                                      |                                                                                          |                                                                                                 |                                                                                             |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| <img src="https://cdn.simpleicons.org/nextdotjs/808080" width="18" alt="" /> Next.js | <img src="https://cdn.simpleicons.org/react/61DAFB" width="18" alt="" /> React           | <img src="https://cdn.simpleicons.org/typescript/3178C6" width="18" alt="" /> TypeScript        | <img src="https://cdn.simpleicons.org/tailwindcss/06B6D4" width="18" alt="" /> Tailwind CSS |
| <img src="https://cdn.simpleicons.org/prisma/808080" width="18" alt="" /> Prisma     | <img src="https://cdn.simpleicons.org/postgresql/4169E1" width="18" alt="" /> PostgreSQL | Better Auth                                                                                     | <img src="https://cdn.simpleicons.org/zod/3E67B1" width="18" alt="" /> Zod                  |
| <img src="https://cdn.simpleicons.org/vitest/6E9F18" width="18" alt="" /> Vitest     | <img src="https://cdn.simpleicons.org/docker/2496ED" width="18" alt="" /> Docker         | <img src="https://cdn.simpleicons.org/githubactions/2088FF" width="18" alt="" /> GitHub Actions |                                                                                             |

## Getting started

**Prerequisites:** Node.js 22+, Docker and Make.

```bash
git clone <this repository> tournaments
cd tournaments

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
tournaments/
├── src/
│   ├── app/          # Pages and API routes
│   ├── components/   # Application components
│   └── lib/          # Domain logic and scoring
├── prisma/           # Schema and migrations
├── docs/             # Documentation
├── tests/            # Integration tests
├── scripts/          # Automation
└── docker/           # Container configuration
```

## Development

| Command        | Description              |
| -------------- | ------------------------ |
| `make dev`     | Start development server |
| `make check`   | Typecheck, lint and test |
| `make test`    | Run unit tests           |
| `make migrate` | Database migrations      |
| `make studio`  | Open Prisma Studio       |
| `make logs`    | View container logs      |
| `make down`    | Stop containers          |

Run `make` for all available commands.

## Documentation

| Resource                               | Description                                         |
| -------------------------------------- | --------------------------------------------------- |
| [Requirements](./docs/requirements.md) | Product scope and tournament rules                  |
| [Design](./docs/design.md)             | Design system and screen references                 |
| [Backend API](./docs/backend-api.md)   | API and authentication                              |
| [Deploy](./docs/deploy.md)             | Hosting on Railway, AWS, Google Cloud or any server |
| [Engineering Guidelines](./CLAUDE.md)  | Development conventions                             |

---

<p align="center">
  <img src="./public/logo.svg" width="24" alt="" /><br />
  <sub>Built for people who play.</sub>
</p>
