---
description: Build or update one screen to its design, desktop + phone.
argument-hint: <screen name or route, e.g. "game page" or /games/[gameId]>
---

Build the screen: $ARGUMENTS

1. Look it up in `docs/design.md` §Screen map → route, mock name, states.
2. Read the screen as built and `docs/requirements.md` for the rules and permissions behind it. The mocks themselves are kept outside this repository.
3. Implement with existing tokens/components; add data access through `src/lib/` (not inside components).
4. Cover every state the screen map lists. Phone (390px) and desktop.
5. Run `npm run check`, then use the `design-reviewer` agent and fix its Must-fix items.
6. Summarise what you built and which screens it follows.
