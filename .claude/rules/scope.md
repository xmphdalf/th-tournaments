# Scope: build what's designed, nothing more

- `docs/requirements.md` is the source of truth for WHAT to build; `docs/design.md` for HOW it looks.
- Do not add features, screens, settings or options that are not in those places. If something seems missing for a flow to work, stop and ask; record the answer in `docs/requirements.md` (Open questions → Decisions).
- Cricket is **parked**. Only the "Coming soon" page and the disabled "Box cricket" option exist. Do not build auction, teams, league or ball-by-ball scoring until requirements say so. Its parked designs are kept outside this repository.
- Hierarchy is fixed: **Tournament → Games (events) → Matches**. Registrations (the sign-up link, or a form CSV) belong to the tournament.
- Keep it minimal: one primary action per screen, the brand colour as the only strong colour.
