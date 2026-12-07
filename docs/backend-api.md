# Local backend API

Run `make setup`, set `LOCAL_API_ACTOR_EMAIL=kaushik@techholding.co` in the local environment and start the development server bound to loopback with `npm run dev -- --hostname 127.0.0.1`. The actor must exist in Person. All requests use that identity. These development routes are disabled in production. Google sessions and role checks are a later milestone.

Send JSON with `Content-Type: application/json`. Routes below are relative to `/api`.

| Method | Route | Use |
|---|---|---|
| GET / POST | /tournaments | List, or create with name, ISO startsOn and endsOn, and events |
| GET / PATCH | /tournaments/{id} | Read a tournament and its games, or update name and dates |
| GET / POST | /tournaments/{id}/registrations | List registrations, or import a CSV with fileName, csv and preview |
| GET / POST | /people | List people, or add a scorer with work email and name |
| GET | /scorer/matches | List matches assigned to the local actor |
| GET | /games/{id} | Read entries, members and fixtures |
| PUT | /games/{id}/entries | Set singles or pairs before fixtures exist with groups of person IDs |
| POST | /games/{id}/fixtures | Preview or generate a schedule |
| GET | /games/{id}/standings | Get ranks, points, head-to-head and game/point differences |
| POST | /games/{id}/withdrawals | Preview or apply a group-stage withdrawal using entryId and preview |
| GET / PATCH | /matches/{id} | Read a match, or assign/unassign scorerId |
| GET / POST | /matches/{id}/events | Poll a score, or append one scorer action |
| POST | /matches/{id}/decisions | Preview or apply a result edit, reschedule, replacement or walkover |

## Registration and fixtures

Event keys are TT_SINGLES, TT_DOUBLES, CARROM_SINGLES, CARROM_DOUBLES, FOOSBALL_SINGLES and PICKLEBALL_DOUBLES. Cricket is added as coming soon. The example seed includes a running tournament. Use its ID for imports while it is active.

CSV previews default to true. Send the same body with preview set to false to save. Fixtures accept KNOCKOUT, GROUPS, GROUPS_THEN_KNOCKOUT, ROUND_ROBIN and ROUND_ROBIN_THEN_FINAL. Times include an offset. The scheduler treats the interval as continuous, so use an interval within office hours for a single-day event.

```json
{"format":"ROUND_ROBIN_THEN_FINAL","startsAt":"2026-12-10T09:00:00+05:30","endsAt":"2026-12-10T17:00:00+05:30","slotMinutes":30,"venueCount":2,"preview":true}
```

## Scoring and decisions

Read the current seq before each new action. Reuse the same requestId and payload when retrying a tap. A stale sequence returns 409. Game boundaries can advance seq by two. Poll GET events every few seconds.

```json
{"requestId":"tap-001","expectedSeq":0,"event":{"type":"START","mode":"DETAILED","first":"A"}}
```

Scorer actions are START, POINT, ROUND, UNDO, MODE_CHANGE, RETIRE, NO_SHOW and PUBLISH. Their input fields are in src/lib/match-events.ts. No-show reporting opens ten minutes after the scheduled start.

Organiser decisions default to preview. To commit, send preview false with the current expectedSeq. Review the affected match IDs and previous statuses before committing.

```json
{"expectedSeq":14,"preview":true,"decision":{"type":"EDIT","games":[{"a":11,"b":8},{"a":11,"b":6}]}}
```

A walkover takes a missing side. A replacement takes side, outPersonId and inPersonId. Rescheduling takes scheduledAt and optionally venue. For two missing sides use reschedule until the organisers decide the double-walkover rule. Fully tied qualifiers stay pending.

## Verification

Run npm run check. Point DATABASE_URL at a separate empty PostgreSQL database with a name ending in _test, apply migrations with npx prisma migrate deploy, then run npm run test:backend.

Fixture setup also accepts target (points or goals per game), deciderCap for foosball, groupBestOf, knockoutBestOf and finalBestOf. Live play and edited results use the saved event rules.
