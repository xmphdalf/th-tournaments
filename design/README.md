# Design mocks

The approved designs for TH Tournaments, exported from Claude Design. The reviewer gave them a green verdict on 7 Dec 2026.

- **Live canvas:** https://claude.ai/artifact/4mK62ndUmJmV8te2Pra7mf (open it in Claude to click through as a prototype)
- **Copy here:** `mock/`, one `.dc.html` file per artboard, plus `canvas.json`
- **Which screen is which:** see [../docs/design.md](../docs/design.md) §4 Screen map

## Reading a mock file

Each `*.dc.html` file is plain HTML with a small template layer:

- `{{name}}`: a value from the `renderVals()` script at the bottom of the file. That script holds the **sample data** for every state.
- `<sc-for list="{{rows}}" as="r">` and `<sc-if value="{{x}}">`: loops and conditions.
- `<dc-import name="TopBar" mode="site" …>`: a shared part (`TopBar.dc.html`, `MHeader.dc.html`) and its props.
- `data-props='{…}'` on the script: the mock's **Tweaks**. These are other states of the same screen, e.g. `state: live | upcoming | done | walkover`, `scoring: simple | detailed`, `mode: new | edit`. Some frames, like `Match-Done.dc.html`, just import another frame with a fixed tweak.

Inline styles are the source of truth for spacing and sizes. Colours map to the tokens in `docs/design.md` §2.

## Naming

| Prefix | Meaning |
|---|---|
| (none) | Desktop site or admin, 1440 wide |
| `M-` | Phone, 390 wide |
| `Scorer-` | Scorer on phone |
| `W-Scorer-` | Scorer on web/laptop |
| `Cricket-*`, `Auction-*`, `Captain-*`, `Admin-Teams` | **Parked.** Don't build |

## Screenshots

`screenshots/` is for PNG exports of the artboards. Add them when useful; agents will use them if present.

## Brand

`brand-logo-sheet.svg` is the Tech Holding logo sheet. `public/logo.svg` is the hexagon "H" used in the header.
