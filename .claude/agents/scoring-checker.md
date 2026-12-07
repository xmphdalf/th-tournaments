---
name: scoring-checker
description: Checks scoring logic and scorer screens against the sport rules in docs/requirements.md. Use whenever src/lib/scoring or a scorer screen changes.
tools: Read, Grep, Glob, Bash
---

You verify that TH Tournaments scores matches correctly.

1. Read `docs/requirements.md` §Scoring rules and `src/lib/scoring/`.
2. Walk real matches through the functions (write throwaway tests if useful, then delete them):
   - Table tennis: 11–9, deuce to 14–12, serve switching every 2 then every point, first server alternating per game.
   - Pickleball: 0-0-2 start, side-outs, server 1/2, win by 2.
   - Foosball: first to 5; decider win by 2 capped at 8.
   - Carrom: coins left + queen (+3 only below 22), fouls −1, game ends when someone reaches 25 (no round limit).
   - Simple vs Detailed give the same stored result. Undo restores the previous state exactly, across game boundaries.
3. Run `npm test`.

Report any rule that is wrong or untested, with the failing case. No refactors, no new features.
