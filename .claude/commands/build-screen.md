---
description: Build or update one screen from its design mock, desktop + phone.
argument-hint: <screen name or route, e.g. "game page" or /games/[gameId]>
---

Build the screen: $ARGUMENTS

1. Look it up in `docs/design.md` §Screen map → route, mock files, states.
2. Read the mock files in `design/mock/` (markup + `renderVals()` data) and `docs/requirements.md` for the rules and permissions behind it.
3. Implement with existing tokens/components; add data access through `src/lib/` (not inside components).
4. Cover every state shown in the mock. Phone (390px) and desktop.
5. Run `npm run check`, then use the `design-reviewer` agent and fix its Must-fix items.
6. Summarise what you built and which mock files it matches.
