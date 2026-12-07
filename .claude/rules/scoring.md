---
paths:
  - "src/lib/scoring/**"
  - "src/app/scorer/**"
  - "src/app/api/matches/**"
---

# Scoring rules

- All sport rules live in `src/lib/scoring/` as **pure functions** (no DB, no React). UI and API call them; they never re-implement a rule.
- Every rule change needs a test in `src/lib/scoring/*.test.ts`. Run `npm test` before finishing.
- Simple and Detailed mode must produce the **same stored result** for the same play. Detailed only adds inputs/feedback (serve, score call, coins/queen/fouls). Switching mode mid-match never loses data.
- Live scoring is an append-only list of events per match (point, round, foul, undo, game end, walkover, publish). Scores are derived from events; Undo appends an undo event, it never deletes.
- A match can only be scored by its assigned scorer (or an admin), and never by someone playing in it. Check on the server.
- After "Finish & publish", only an admin can change the result (Edit match). If the winner changes, later matches that depended on it reset — show the list before saving.
