# Scope: build what's designed, nothing more

- `docs/requirements.md` is the source of truth for WHAT to build; `docs/design.md` and `design/mock/` for HOW it looks.
- Do not add features, screens, settings or options that are not in those three places. If something seems missing for a flow to work, stop and ask; record the answer in `docs/requirements.md` (Open questions → Decisions).
- Cricket is **parked**. Only the "Coming soon" page and the disabled "Box cricket" option exist. Do not build auction, teams, league or ball-by-ball scoring until requirements say so. Its parked designs live in `design/mock/` (page "Cricket · parked for later") for later.
- Hierarchy is fixed: **Tournament → Games (events) → Matches**. Registrations (CSV from the Google Form) belong to the tournament.
- Keep it minimal: one primary action per screen, #3D50E1 as the only strong colour.
