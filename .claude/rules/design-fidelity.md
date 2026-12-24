---
paths:
  - "src/app/**"
  - "src/components/**"
---

# Match the design

- Before changing a screen, read it as built and its row in `docs/design.md` §Screen map. The approved mocks are kept outside this repository; the share page's are in `tests/share-page/mocks/` (HTML: markup for layout and copy, `renderVals()` for sample data and states).
- Every screen ships in **both** layouts, desktop and phone (390px). Build one responsive component, not two apps.
- Use the design tokens in `src/app/globals.css` (`@theme`). Never hard-code a hex that isn't a token; the brand colours come from each installation's settings. Font: Inter. Numbers in scores/tables use `tabular-nums`.
- Copy is part of the design: keep labels and status words exactly as in `docs/design.md` §Words (Live · Upcoming · Waiting · Done · Walkover; Simple / Detailed; "Can't continue?").
- Accessibility is required, not polish: touch targets ≥ 44px, real `<button>`/`<a>`/`<label>`, `aria-label` on icon-only buttons, text contrast ≥ 4.5:1, never colour alone for state.
- When the design and the requirements disagree, requirements win; note it in the PR.
- Never put an organisation's name, logo, domain or colours in code: they are settings (`src/lib/config.ts`).
