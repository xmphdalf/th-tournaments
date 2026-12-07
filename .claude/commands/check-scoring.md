---
description: Verify scoring rules and scorer flows for one or all sports.
argument-hint: [sport: table-tennis | pickleball | foosball | carrom]
---

Use the `scoring-checker` agent to verify ${ARGUMENTS:-all sports}. Then run `npm test` and report the result in two lines: what passed, and anything wrong with the failing case.
