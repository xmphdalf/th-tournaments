---
paths:
  - "src/app/**"
  - "src/components/**"
---

# Match the design mock

- Before building or changing a screen, open its mock in `design/mock/` (the map from route → mock file is in `docs/design.md` §Screen map) and its screenshot in `design/screenshots/` if present. The `.dc.html` files are HTML: read the markup for layout and copy, and the `renderVals()` block at the bottom for sample data and states.
- Every screen ships in **both** layouts: desktop (`*.dc.html`) and phone (`M-*.dc.html`; scorer phone screens are `Scorer-*.dc.html`, scorer web `W-Scorer-*.dc.html`). Build one responsive component, not two apps.
- Use the design tokens in `src/app/globals.css` (`@theme`). Never hard-code a hex that isn't a token. Font: Inter. Numbers in scores/tables use `tabular-nums`.
- Copy is part of the design: keep labels and status words exactly as in `docs/design.md` §Words (Live · Upcoming · Waiting · Done · Walkover; Simple / Detailed; "Can't continue?").
- Accessibility is required, not polish: touch targets ≥ 44px, real `<button>`/`<a>`/`<label>`, `aria-label` on icon-only buttons, text contrast ≥ 4.5:1, never colour alone for state.
- When a mock and the requirements disagree, requirements win; note it in the PR.
