# Release v0.1: what has to work, and the plan

Branch: `release/v0.1.0`. Pilot: https://api-pilot-71e09ec3.up.railway.app (Railway, project th-tournaments, env pilot).
Status on 8 Dec 2026, after the merge of feat/frontend + feat/backend and a live test in Chrome.

## What already works (tested live)
- Sign-in with pilot accounts (email + password); Google when its keys are set.
- New tournament + Google Form CSV: matched questions, per-game summary, rows that need a look, idempotent import.
- Game set-up with the suggested format → fixtures generated across the dates and tables.
- Scorer pad (foosball tested): goals, undo across a game end, start next game, finish & publish.
- Public game page shows the result; the knockout seeds fill when the group stage ends.
- REST API + `/docs`, sharing one engine with the screens (integration tests pass).

## What doesn't work yet (found in the live test and a code sweep)
Every item is a link to `#` or a control with no action. They block the pilot unless marked minor.

| # | Where | Problem | Blocks |
|---|---|---|---|
| 1 | People | "Add a scorer" does nothing | Nobody but the admin can score |
| 2 | People | "Edit" on a person does nothing | Can't fix a non-work email, name or scorer role (req §5.6) |
| 3 | Admin game page | "Assign scorer" and the scorer pill do nothing | Scorers only via each match's Edit sheet |
| 4 | Admin game page | "Players" and "Rules" do nothing | minor |
| 5 | Admin no-show | Reschedule has no time input; it can never be saved | A no-show with **both** players missing is a dead end |
| 6 | Admin no-show | Replace → "Pick someone" does nothing; doubles can only take the suggested pair | Replacing with anyone but the lucky loser (req §9) |
| 7 | Game set-up | Format "Change" does nothing | Admin is stuck with the suggested format (req §6.2) |
| 8 | Game set-up | Doubles "Pick partner" does nothing | Unpaired players can't be paired (req §5.3, §6.1) |
| 9 | Game set-up | Rules "Edit" does nothing | Rules are fixed to the sport defaults (see Decisions) |
| 10 | Public game page | "Groups" and "Rules" tabs do nothing | Group standings invisible in groups-then-knockout games |
| 11 | Import preview | Skipped rows (e.g. no email) aren't listed; "Edit email / Choose pair / Pick partner" do nothing | req §5.8, §5.6 |
| 12 | Scorer pad | "Undo" still shows after publishing (the "games 0–0" header on the game-over screen matches the mock: it shows the tally before that game) | minor |

## Plan: one milestone per push

**Status (8 Dec):** milestones 1–7 done and pushed; each was tested locally (checks, API integration tests, desktop + 390px click-through) before the push.
Each milestone: build → `npm run check` → API integration tests on a local Postgres → click through on a local server at desktop and 390px (Playwright) → push → Railway deploy logs clean → check on the pilot in Chrome.

1. **People: add a scorer, edit a person** (#1, #2). Sheets on the People page: name + work email (Add a scorer); name, work email, phone and Scorer on/off (Edit). Server actions, admin-checked, zod-validated. Work email must be unique.
2. **Scorer assignment and admin game links** (#3, #4). Assign scorer / scorer pill open the match's Edit sheet at the Scorer field. Players → People filtered to that game. Rules → the public Rules view.
3. **No-show decisions complete** (#5, #6). Reschedule: new time ("Thu 10 Dec, 1:00 pm") and table. Replace: pick anyone not in the event and not the scorer; for doubles pick which partner is missing and who comes in; the pair keeps its slot (req §9).
4. **Game set-up complete** (#7, #8, #9). Format chooser (the 5 formats, groups count and how many go through). Pair up unpaired players. Rules "Edit" link hidden until the rules editor is decided.
5. **Public game page views** (#10). Bracket / Groups / Rules (and Table / Rules) switch by `?view=`.
6. **Import review** (#11). List skipped rows with the reason. Edit email → that person's Edit in People; Choose pair / Pick partner → the game's set-up. Before the tournament exists these say what to do after saving.
7. **Scorer pad polish** (#12).

## Decisions and questions
- **Rules editor (req §6.4 "editable")**: no mock and the live engine uses the sport defaults (req §7). v0.1 keeps the defaults and hides "Edit". Needs a mock before building.
- **Sign-in for scorers and players on the pilot**: the pilot has no Google keys, so only operator-made password accounts can sign in (`npm run account:create`). For real use, add `GOOGLE_CLIENT_ID/SECRET` on Railway (needs a Google Cloud OAuth client; redirect `https://api-pilot-71e09ec3.up.railway.app/api/auth/callback/google`).
- **Both players missing**: still open (req §13). Reschedule works after milestone 3; no double walkover.
