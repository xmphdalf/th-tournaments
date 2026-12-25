# Tournaments: Design

This file covers **how it looks**. For the rules and permissions behind each screen, see [requirements.md](requirements.md).

**Mocks:** the approved design mocks are kept outside this repository. The mock names in the screen map below refer to them; the screens as built are the reference here. The view-only share page's mocks are copied in [`tests/share-page/mocks/`](../tests/share-page/mocks/) for its browser test.

## 1. Principles

- **Minimal.** Each screen has one main action. Use white space, not boxes inside boxes.
- **The brand colour is the only strong colour** (`--color-brand`, set per installation with `APP_BRAND_COLOR`). Sport colours appear only as small tags. Status colours appear only on status chips.
- **The score is the hero.** Live scores are big, tabular and readable from across a table.
- **Same product on phone and desktop.** Build one responsive component per screen. Phone mocks are `M-*`; scorer phone mocks are `Scorer-*` and scorer web mocks are `W-Scorer-*`.
- **Plain words.** Write "Everyone plays everyone", not "round robin". Write "Can't continue?", not "Retire".

## 2. Tokens

Put these in `src/app/globals.css` (`@theme`). Never use a hex that isn't a token.

| Token                            | Value                                       | Use                                    |
| -------------------------------- | ------------------------------------------- | -------------------------------------- |
| `--color-brand`                  | `#2B59C3` (default; `APP_BRAND_COLOR`)      | Primary buttons, links, selected state |
| `--color-brand-dark`             | `#21479F` (default; `APP_BRAND_COLOR_DARK`) | Hover, link hover                      |
| `--color-brand-tint`             | `#ECF1FB` (default; `APP_BRAND_COLOR_TINT`) | Selected backgrounds, admin chips      |
| `--color-ink`                    | `#1F2233`                                   | Headings, scores                       |
| `--color-text`                   | `#333333`                                   | Body                                   |
| `--color-muted`                  | `#5F6577`                                   | Secondary text                         |
| `--color-muted-2`                | `#4A5068`                                   | Secondary buttons, chip text           |
| `--color-surface`                | `#F6F7FA`                                   | Page sections, notes                   |
| `--color-border`                 | `#E4E6EE`                                   | Card and input borders                 |
| `--color-divider`                | `#EEF0F4`                                   | Table row lines                        |
| `--color-live` / `-dark` / `-bg` | `#E03131` / `#B42323` / `#FFECEC`           | Live dot, chip                         |
| `--color-done` / `-bg`           | `#1E6B30` / `#E8F6EC`                       | Done chip, winner                      |
| `--color-warn` / `-bg` / `-dot`  | `#8A4B00` / `#FFF8EC` / `#E8890C`           | Walkover, needs-attention              |
| `--color-tt` / `-bg`             | `#C2410C` / `#FFF0E6`                       | Table Tennis tag                       |
| `--color-pickleball` / `-bg`     | `#1E6B30` / `#E8F6EC`                       | Pickleball tag                         |
| `--color-foosball` / `-bg`       | `#0A6170` / `#E5F5F8`                       | Foosball tag                           |
| `--color-carrom` / `-bg`         | `#7A2A8F` / `#F6ECFA`                       | Carrom tag                             |

**Type:** Inter, using weights 400, 600 and 700. Scores and tables use `font-variant-numeric: tabular-nums`.

| Style         | Size / weight                                         |
| ------------- | ----------------------------------------------------- |
| Page title    | 28–32 / 700, letter-spacing −0.02em                   |
| Section title | 16–18 / 700                                           |
| Body          | 15–16 / 400                                           |
| Meta          | 13–14 / 400, muted                                    |
| Live score    | 64–96 / 700 tabular on the match page; scorer pad 72+ |

**Shape:**

- Radius: 12px for inputs and rows, 14–16px for cards and buttons, 999px for chips.
- Buttons are 48–56px high on phone and 44px minimum everywhere.

**Logo:** the built-in mark, "Versus" (two sides joined by one line, one filled and one outlined, cut out of a rounded square), is drawn in `src/lib/brand-mark.ts` and shown by `LogoMark` in the brand colour; the tab icon (`/brand/mark.svg`) follows `APP_BRAND_COLOR` too, and `public/logo.svg` is a static copy in the default blue. An installation can show its own logo with `APP_LOGO_URL`; the product name comes from `APP_NAME`.

## 3. Words

Use this copy exactly.

- **Status:** Live · Upcoming · Waiting · Done · Walkover.
- **Event status:** Running · Not set up · Coming soon · Ended.
- **Scoring:** Simple / Detailed · "How do you want to score?" · "Can't continue?" · "Finish & publish" · "Undo" ("Undo last goal" for foosball, "Undo last board" for carrom).
- **Rounds (10 Dec):** a match is played in **rounds**, never "games": "Round 2 over", "Start round 3", "Best of 3", "1 round", "Rounds +/−", "rounds to 11". In carrom each turn at the board inside a round is a **board** ("Board 3 · Kunal +6", "Boards so far"), and carrom venues are "Carrom 1", "Carrom 2". "Game" still means an event, such as Table Tennis singles.
- **No-show:**
  - "A player didn't turn up" · "Who isn't here?" · "Pick one or both." · "Report to admin"
  - Admin card: "[Name] didn't turn up" · Decide
  - Admin options: Reschedule / Walkover to [Name] / Replace [Name]
  - Before saving: "What changes"
  - Public status meanwhile: "Waiting for the organiser"
- **Both missing / byes (9 Dec):** "Both out" · "Neither turned up" · "Bye" · "No one from [QF 1]" · "Winner gets a bye in [SF 1]" · "The final needs a winner, so it can only be rescheduled."
- **Ties (9 Dec):** card "[A] and [B] are level in Group A" · Add play-off · tie note "… on turning up for their matches".
- **Walkover rule note:** "A walkover counts as a win (2 pts). Rounds are recorded as won without playing (1–0 or 2–0, depending on the format), and no points are recorded."
- **Formats:** Knockout · Groups, then knockout · Everyone plays everyone, top 2 in a final · Groups.
- **Edits:**
  - "Result edited by [admin]"
  - "Save and reset [match]"
  - "Games already set up keep their fixtures."
- **Set-up times:** "First match" (a half-hour list inside the tournament's hours) · "Match length" (a number with "min"; note under the row "Match length: 5 to [n] minutes.", out of range adds "Still using [n] min." in red) · "Include weekends" with "Off: matches go Monday to Friday. You can still move one to a weekend." · note "Tournament hours 4:00 pm – 10:00 pm · days off Tue 29 Dec. Change them on Edit tournament."
- **Scorers in set-up (10 Dec):** section "Scorers" · "Pick one or more. The matches are shared out between them, and nobody scores a match they play in or two at once. You can change any match later." · chip "[Name] · plays" · "N scorers picked" / "None picked: assign scorers per match after generating." · empty "No scorers yet. Add them in People, or assign scorers per match after generating."
- **Carrom, pick the winner (10 Dec):** rules editor "Scoring": "Pick the winner" / "Count points", hint "The scorer picks who won each round" / "Boards, coins, queen and fouls count to a total"; "Semi-finals" best-of row · rules line "Pick the winner · 1 round, semis and final best of 3" (no groups part for a knockout-only game) · Start "1 round · Pick the winner" and "After each round, tap who won it." · match page "Round N in play · rounds won" / "Round N over · rounds won", rounds list shows only the winner · pad caption "rounds won · tap if they won round N" · "Undo last round" · Edit match "The scorer picks each round's winner, so a round is 1–0."
- **Bracket (10 Dec):** desktop lines: grey `border-strong` 1px; winner's path `ink` 2px (draws in once on a new result); live `live-border` 1.5px dashed, flowing, to the join only. Every desktop card is one height (note up to two lines). Phone: "Winner plays [Name] in [SF 1]" · "Winner goes to [SF 1]" · "Winner goes to the final".
- **Tournament hours (10 Dec):** "Matches from" · "Matches end by" · "Every game plays inside these hours. A game can still start later." · "Days off" with "Tap a day to keep it free. No game puts a match on it." (chip "Tue 29 Dec · off"), or "Pick the dates first." before the dates are set.
- **People › Edit:** "Admin · can manage tournaments, people and results" · locked notes "You can't remove your own admin access. Ask another admin." and "They need to sign in once before they can be an admin." · row "Login" with their login addresses (or "No login yet") and "Reset login" · sheet "Reset [Name]'s login" with "What changes:" / "Can't do this:" and button "Reset login" (17 Dec).
- **End, reset or delete (Edit tournament, 10 Dec; Reset 17 Dec):** section "End, reset or delete" · "End tournament" (sheet "End [name]?", button "End [name]") · "Reopen tournament" · "Reset tournament" (sheet "Reset [name]?", "To confirm, type reset [name]", button "Reset tournament") · "Delete tournament" (sheet "Delete [name]?", "To confirm, type delete [name]", hint "Capitals and the "·" don't matter.", button "Delete for good").
- **Visibility (23 Dec):** Manage select "Private" / "Public" (label Visibility) · "Only admins see it on the site. It goes public by itself on Mon 28 Dec." · "The share link is on, so anyone with that link still sees the fixtures." · "Sign-ups are open, so everyone who signs in still sees its name, dates and games." · "Everyone who signs in sees it on the site." · Home before the first day: chip "Coming soon" (plus "Private" for admins), cards "Starts Mon 28 Dec".
- **View-only link (23 Dec):** tabs "Today" and each game's full name · "Every game playing today, by time." · "All days" / "Today" / "Tue 29" · "Live now" · "Download CSV · this game" / "Print this game" (Today: "Download CSV · today" / "Print today"; phone: "CSV · this game") · footer "Playing or scoring? Sign in with your account to see your matches and the standings." and "Download all games (CSV)" (phone: "All games (CSV)") · "No matches today. The next is Mon 28 Dec, 6:00 pm." · "Fixtures aren't out yet. It starts Mon 28 Dec." · print "Printed Mon 28 Dec, 7:05 pm. Times can still change, so check the link." · search "Find a player" (Clear search) · 'No player called "[letters]". Try their first name.' · "< All games" · "TT doubles with Satyam · Carrom doubles with Tejas" · "Later rounds show here once they're decided." · "Download CSV · Rahul" / "Print Rahul's matches" (phone: "CSV · Rahul" / "Print matches")
- **Header links:** Manage · Score matches (on phone: Score) · View site.
- **Dates:** "Thu 3 Dec, 1:00 pm" · "Today, 5:30 pm" · ranges "30 Nov – 18 Dec".

## 4. Screen map

Routes are suggestions and match the folders in `src/app/`. "Tweaks" are mock props that show other states of one file.

### Site (viewer and player)

| Route                                   | Screen                                                                                                                                        | Desktop mock                                                                                                              | Phone mock                                                                                       | States                                                                                                                                                                                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/signin`                               | Sign in (email and password, or Google)                                                                                                       | `Signin`                                                                                                                  | `M-Signin`                                                                                       | Default, wrong-domain error                                                                                                                                                                                                                       |
| `/`                                     | Home: running tournament, its games, live now, past tournaments; players also see next match and their matches                                | `Main` (role: player / viewer / scorer), `Home-Viewer`                                                                    | `M-Home` (role), `M-Home-Viewer`, `M-Home-Scorer`                                                | Viewer, player (Kunal is also admin), scorer not playing (Ritu); no past tournaments                                                                                                                                                              |
| `/games/[gameId]`                       | Game: knockout bracket with group stage (TT), or table and matches (Carrom)                                                                   | `Game-TT` (Singles/Doubles switch), `Game-Carrom`                                                                         | `M-Game-TT`, `M-Game-Carrom`                                                                     | Group stage, knockout, Waiting rows, walkover row, tie note                                                                                                                                                                                       |
| `/games/[gameId]` Pickleball / Foosball | Reuse the layouts above: **Foosball** is a knockout, so use the Game-TT layout; **Pickleball** is groups, so use the Game-Carrom table layout | (reuse)                                                                                                                   | (reuse)                                                                                          | No dedicated mock                                                                                                                                                                                                                                 |
| `/matches/[matchId]`                    | Match: score, games, info, who scores it                                                                                                      | `Match-Live` (state: live / upcoming / done / walkover), `Match-Upcoming`, `Match-Done`, `Match-Walkover`, `Match-Carrom` | `M-Match-Live` (state), `M-Match-Upcoming`, `M-Match-Done`, `M-Match-Walkover`, `M-Match-Carrom` | All 4 states. Carrom shows rounds. Edited-result note. "Waiting for the organiser" while a no-show is open                                                                                                                                        |
| `/calendar`                             | Sync your matches to your calendar (no mock; the site header and Match page buttons)                                                          | —                                                                                                                         | —                                                                                                | iPhone, Android, laptop buttons; Copy link; Reset link                                                                                                                                                                                            |
| `/share/[code]`                         | View-only fixtures and results, no sign-in: Today, then a tab per game                                                                        | `Share-Fixtures` (tab; `q` typing, `who` a player picked), `Share-Print`, `Share-Print-Player` (A4)                       | `M-Share-Fixtures` (the same)                                                                    | Live now, day buttons; find a player; CSV and print per tab or player; not in the mocks: no matches today, fixtures not out, no time yet, ended, "This link doesn't work any more". Round names follow the app ("R16 1"; the mock says "Round 1") |
| `/cricket`                              | Cricket card                                                                                                                                  | `Cricket-Soon-2027`                                                                                                       | `M-Cricket-Soon-2027`                                                                            | One card per visit (`CricketCard`, all cards on `Cricket-Cards`): the first visit shows the viewer's own score card. `Cricket-Soon` is the older version                                                                                          |

### Scorer

| Route                                              | Screen           | Phone mock                                                                                          | Web mock                | States                                                                                                       |
| -------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| `/scorer`                                          | My matches       | `Scorer-Home`                                                                                       | `W-Scorer-Home`         | Today, later, done; none assigned. Plus "Other matches today" (21 Dec, not in the mocks: built from Up next) |
| `/scorer/matches/[matchId]` (before start)         | Start match      | `Scorer-Start`                                                                                      | `W-Scorer-Start`        | Serve/break first (hidden for TT Simple and foosball), Simple/Detailed, "A player didn't turn up"            |
| `/scorer/matches/[matchId]` (live, another scorer) | Take over        | (none, 21 Dec: the Start layout)                                                                    | (same)                  | "[Name] is scoring", Take over scoring                                                                       |
| `/scorer/matches/[matchId]` TT                     | Live pad         | `Scorer-TT` (sport: tt; scoring: detailed / simple)                                                 | `W-Scorer-TT`           | Serve ring, deuce, undo across games, Can't continue confirm, published                                      |
| … Foosball                                         | Live pad         | `Scorer-Foosball` (Scorer-TT with sport=foosball)                                                   | `W-Scorer-TT`           | Goal taps, "Undo last goal", decider to 8                                                                    |
| … Pickleball                                       | Live pad         | `Scorer-Pickleball`, `Scorer-Pickleball-Simple`                                                     | (use the TT web layout) | Score call 4-2-1, server 1/2                                                                                 |
| … Carrom                                           | Live pad         | `Scorer-Carrom` (view: round / simple / gameover), `Scorer-Carrom-Simple`, `Scorer-Carrom-GameOver` | `W-Scorer-Carrom`       | Coins, queen, foul steppers, "Save · Kunal +6 · Pooja −1"; Simple points chip; game over                     |
| `/scorer/matches/[matchId]/no-show`                | Report a no-show | `Scorer-NoShow`                                                                                     | (same layout, centred)  | One or both missing                                                                                          |

### Admin

| Route                                                                            | Screen                                                                                                                                             | Desktop mock                       | Phone mock               | States                                                                                                                                                                                 |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin`                                                                         | Tournament: needs attention, then games                                                                                                            | `Admin-Games`                      | `M-Admin-Games`          | No-show card, no-scorer card, not-set-up card; New tournament disabled while running. Before the first day: the Visibility row under the title (23 Dec, no mock)                       |
| `/admin/tournaments/new`                                                         | New tournament: details, sports, CSV                                                                                                               | `Admin-NewTournament` (mode: new)  | `M-Admin-NewTournament`  | Matched questions, per-game summary, 4 rows need a look                                                                                                                                |
| `/admin/tournaments/[id]/edit`                                                   | Edit tournament and re-upload CSV                                                                                                                  | `Admin-EditTournament` (mode=edit) | `M-Admin-EditTournament` | "3 new people since last time"                                                                                                                                                         |
| `/admin/tournaments/[id]/sports/[sport]`                                         | Set up a sport: Singles, Doubles or both (no mock; Admin-NewGame's header, the New tournament tick list)                                           | —                                  | —                        | First time; "Add [Sport]" with one kind already added                                                                                                                                  |
| `/admin/games/[gameId]/setup`                                                    | Set up a game                                                                                                                                      | `Admin-NewGame`                    | `M-Admin-NewGame`        | Pairs, unpaired person, format, venues, default scoring mode                                                                                                                           |
| `/admin/games/[gameId]/rules`                                                    | A game's rules after fixtures (no mock; Admin-NewGame's header and its Rules & scoring editor)                                                     | —                                  | —                        | Not started count on Save; started matches keep their rules                                                                                                                            |
| `/admin/games/[gameId]`                                                          | Manage a game: matches and scorers                                                                                                                 | `Admin-Game`                       | `M-Admin-Game`           | Filter tabs, "Assign scorer", group stage hidden. Phone adds Players and Rules links at the bottom (desktop has them as header buttons)                                                |
| `/admin/matches/[matchId]`                                                       | Edit match (sheet over the game)                                                                                                                   | `Admin-EditMatch`                  | `M-Admin-EditMatch`      | Players greyed as scorer, result change with reset list, walkover                                                                                                                      |
| `/admin/matches/[matchId]/swap`, `/delete`; `/admin/games/[gameId]/add`, `/redo` | Hand edits after fixtures: Change who plays, Delete match, Add match, Redo the draw (no mocks; Admin-EditMatch's sheet, fields and "What changes") | —                                  | —                        | Preview before saving; refused with a reason                                                                                                                                           |
| `/admin/matches/[matchId]/no-show`                                               | No-show decision (sheet)                                                                                                                           | `Admin-NoShow`                     | `M-Admin-NoShow`         | Reschedule / Walkover / Replace (lucky loser suggested, scorer excluded), What changes                                                                                                 |
| `/admin/people`                                                                  | People                                                                                                                                             | `Admin-People`                     | `M-Admin-People`         | 41 people, email, phone (admin only), events, "Add a scorer". Edit lists "Playing in" with Withdraw (`?withdraw=<entry>` shows "What changes") and Login with Reset login (`?reset=1`) |

### Shared parts

| Component          | Mock      | Props                                                                              |
| ------------------ | --------- | ---------------------------------------------------------------------------------- |
| `TopBar` (desktop) | `TopBar`  | `mode` site / admin / scorer, `active`, `ini` (avatar initials), `manage`, `score` |
| `MHeader` (phone)  | `MHeader` | `mode`, `active`, `back`, `backHref`, `ini`, `manage`, `score`                     |

Other shared pieces, which appear inside screens and have no mock file of their own: status chip, sport tag, match row, bracket column, standings table, score pad button, bottom sheet, segmented switch (Simple/Detailed, Singles/Doubles).

### Cricket (25 Dec)

Cricket is built on the screens every sport shares, in their look (requirements §13 "Cricket is a sport"): the game page (table with NRR, Teams, Stats), the match page (big score, at the crease, this over, scorecards), the scorer's pad (keys 0 to 6, Wicket, Wide, No-ball, Bye, Leg bye; a sheet for extras and wickets), set-up (teams built from the cricket sign-ups) and Edit match (runs, wickets and overs). The parked mocks were kept outside this repository, so none of them is copied.

The player auction (25 Dec) is built on the shared look too: an admin board at `/admin/games/:id/auction` (set-up, then the player up for bids, a bid button per team, sold, unsold and the teams' purses) and the room's board at `/games/:id/auction`, where a captain in a captains' auction bids from their phone (a big Bid button with their purse, and a countdown). Both pages list the players going in, with each person's own shortlist (a star per player, only its owner sees it). A player's stats are at `/cricket/players/:id`.

## 5. Empty and edge states

- **No running tournament:** "No tournament running right now", with past tournaments below. Admins also get "New tournament".
- **No past tournaments:** hide the section.
- **Viewer with no matches:** no "Your matches" section. Don't show an empty box.
- **Scorer with nothing assigned:** "No matches to score right now."
- **Waiting match:** show the sources ("Winner of QF 2") in place of names. It isn't clickable for scoring.
- **Game not set up:** viewers see "Starts [date]". Admins see "Set up".
- **Long names:** truncate with an ellipsis in rows. Show the full name on the match page.

## 6. Known mock shortcuts

- Some rows in the mocks link to `#`, for example Carrom upcoming and done rows and the Pickleball and Foosball tiles. In the app every match row opens its match page.
- `Scorer-Start` links its no-show entry to a sample for a different match (Arjun vs Rohan). In the app it opens the no-show for the match being started.
- The mocks use fixed sample people and dates, with "today" = Tue 1 Dec 2026. `prisma/seed.ts` recreates the same data so screens can be compared one to one.
