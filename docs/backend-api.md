# Backend API

Open `/docs` to sign in and try the API with your browser session. The OpenAPI 3.1 document is at `/api/openapi`. `GET /api/me` returns the signed-in identity, roster ID and role flags.

## Accounts

Run `make setup` locally and set BETTER_AUTH_URL and BETTER_AUTH_SECRET. To create an account, supply ACCOUNT_EMAIL, ACCOUNT_PASSWORD (12–128 characters), ACCOUNT_NAME and ACCOUNT_ROLE (viewer, scorer or admin) in the process environment and run `npm run account:create`. Clients can call `POST /api/auth/sign-in/email` with email and password, then `GET /api/me` using the session cookie. Use `POST /api/auth/sign-out` to end the session. Registrations link by email. Anyone with an allowed email (any address when `ALLOWED_EMAIL_DOMAIN` is empty) can also create an account at /signup (POST /api/auth/sign-up/email); an admin's email can't be signed up, admins come from the operator. Sign-up doesn't verify the email address yet.

## Deploying

The app is one Docker image (`Dockerfile`) and one Postgres database, and runs on any host that runs a container: Railway, AWS, Google Cloud, a server with Docker. See [deploy.md](deploy.md). Set DATABASE_URL, BETTER_AUTH_URL (the public HTTPS address) and BETTER_AUTH_SECRET. Before each new version runs, `npm run release` applies migrations, creates the first admin from PILOT_ADMIN_EMAIL and PILOT_ADMIN_PASSWORD (once; re-deploying keeps the password) and imports cricket history if CRICKET_HISTORY is set. Without GOOGLE_CLIENT_ID/SECRET the sign-in page shows the email and password form. More accounts can be created with the same provisioning command inside the running service. The health check is GET /api/health; it fails until the migrations have run.

## Access

All tournament reads require a session. People, registration imports and organiser writes require admin access, including previews. Match events require a current assignment or admin access and exclude participants on either side. Public endpoints are limited to sign-in/session operations, health and API documentation. A signed-in player can read their tournament and match information.

Send JSON with `Content-Type: application/json`. Routes below are relative to `/api`.

| Method | Route | Use |
|---|---|---|
| GET / POST | /tournaments | List, or create with name, ISO startsOn and endsOn, and events |
| GET / PATCH | /tournaments/{id} | Read a tournament and its games, or update name and dates |
| GET / POST | /tournaments/{id}/registrations | List registrations, or import a CSV with fileName, csv and preview |
| GET / POST | /people | List people, or add a scorer with email and name |
| GET | /scorer/matches | List matches assigned to the signed-in scorer |
| GET | /games/{id} | Read entries, members and fixtures |
| PUT | /games/{id}/entries | Set singles or pairs before fixtures exist with groups of person IDs |
| POST | /games/{id}/fixtures | Preview or generate a schedule |
| GET | /games/{id}/standings | Get ranks, points, head-to-head and game/point differences |
| POST | /games/{id}/withdrawals | Preview or apply a group-stage withdrawal using entryId and preview |
| GET / PATCH | /matches/{id} | Read a match, or assign/unassign scorerId |
| GET / POST | /matches/{id}/events | Poll a score, or append one scorer action |
| POST | /matches/{id}/decisions | Preview or apply a result edit, reschedule, replacement or walkover |

## Registration and fixtures

Event keys are TT_SINGLES, TT_DOUBLES, CARROM_SINGLES, CARROM_DOUBLES, FOOSBALL_SINGLES, PICKLEBALL_DOUBLES and CRICKET (one team game; teams are made in set-up, or with PUT /api/games/:id/entries and `teams`: `[{ name, members }]`). The example seed includes a running tournament. Use its ID for imports while it is active.

CSV previews default to true. Send the same body with preview set to false to save. The import is the same as the New tournament screen: it saves people and registrations, never entries. Use PUT /games/{id}/entries (or the Set up screen) to fix the players or pairs. Fixtures accept KNOCKOUT, GROUPS, GROUPS_THEN_KNOCKOUT, ROUND_ROBIN and ROUND_ROBIN_THEN_FINAL. Times include an offset. The scheduler treats the interval as continuous, so use an interval within playing hours for a single-day event.

```json
{"format":"ROUND_ROBIN_THEN_FINAL","startsAt":"2026-12-10T09:00:00+05:30","endsAt":"2026-12-10T17:00:00+05:30","slotMinutes":30,"venueCount":2,"preview":true}
```

## Scoring and decisions

The API and the scorer screens share one event reducer (src/lib/scoring/reduce.ts via src/lib/match-events.ts), so a match scored from either looks the same everywhere. Read the current seq before each new action. Reuse the same requestId when retrying a tap: it is saved once. A stale expectedSeq returns 409. Each action adds one event. A won game waits for GAME_END ("Start game N") before the next game; the match-winning game goes straight to PUBLISH. Poll GET events every few seconds. The scorer pads send the bare event without requestId or expectedSeq.

```json
{"requestId":"tap-001","expectedSeq":0,"event":{"type":"START","mode":"DETAILED","first":"A"}}
```

Scorer actions are START, POINT, ROUND, BALL, GAME_END, UNDO, MODE_CHANGE, RETIRE, NO_SHOW and PUBLISH. Cricket starts with `first` (who bats first) and `toss`, then one BALL per delivery (`runs`, `extra` WD/NB/B/LB, `extraRuns`, `wicket`, and in Detailed `striker`, `nonStriker`, `bowler` on every ball); GAME_END starts the next innings or the super over. Their input fields are in src/lib/match-events.ts. No-show reporting opens ten minutes after the scheduled start. When the last group or league match is finished, the knockout matches seeded "A1", "2"… are filled from the standings; a place still tied after every tie-break stays empty.

Organiser decisions default to preview. To commit, send preview false with the current expectedSeq. Review the affected match IDs and previous statuses before committing.

```json
{"expectedSeq":14,"preview":true,"decision":{"type":"EDIT","games":[{"a":11,"b":8},{"a":11,"b":6}]}}
```

A walkover takes a missing side; it is refused for a match that already has a result (edit the games instead). A replacement is a no-show decision: it needs an open no-show report and takes side, outPersonId and inPersonId (the lucky loser, or someone not in the event who isn't the match's scorer; singles only, as on the admin screen). Rescheduling takes scheduledAt and optionally venue, for matches that haven't started. For two missing sides use reschedule until the organisers decide the double-walkover rule. Decisions and withdrawals run as one transaction; a preview runs the same change and rolls it back.

## Verification

Run npm run check. Point DATABASE_URL at a separate empty PostgreSQL database with a name ending in _test, apply migrations with npx prisma migrate deploy, then run npm run test:backend. CI runs both against a Postgres service.

Fixture setup also accepts groupBestOf, knockoutBestOf and finalBestOf. Points per game are the sport rules in docs/requirements.md §7.
