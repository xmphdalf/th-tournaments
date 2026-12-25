# Tournaments: Requirements

This file is the source of truth for **what** to build. [design.md](design.md) covers **how it looks**.
If the mock and this file disagree, this file wins. Note the difference in your PR.

Status: design approved (reviewer green, 7 Dec 2026). Version 1.0.

---

## 1. What it is

Tournaments is a web app for running your own sports tournaments. Each installation sets its own name, logo, colour, email domain and time zone (see `.env.example`).

People use it to:

- see what's running, follow live scores and check results;
- know when they play next.

The organisers use it to:

- take sign-ups through a link, or import them from a sign-up form's CSV;
- generate fixtures;
- assign scorers;
- handle no-shows and fix results.

It is **minimal on purpose**. Each screen has one main action and there are no extra settings. If a flow seems to need something that isn't here, stop and ask, then record the answer in §13.

It works on desktop and phone. Scorers mostly use phones and sometimes a laptop.

## 2. Hierarchy

```
Tournament  (e.g. "Club Games · Dec 2026", 30 Nov – 18 Dec 2026)
 ├─ Registrations   ← the sign-up link, or one form CSV per tournament (re-uploadable)
 └─ Games (events)  ← e.g. "Table Tennis singles", "Carrom doubles"
     └─ Matches     ← e.g. "QF 2 · Kunal vs Manav · Thu 3 Dec 1:00 pm · Table 1"
```

- Only **one tournament runs at a time**. Admins can create the next one once the current one has ended. Until then the button shows "New tournament · after 18 Dec" and is disabled.
- Before its first day a tournament is **Private** (only admins see it on the site) until an admin makes it **Public**; on its first day it's public by itself (23 Dec, §13).
- Past tournaments stay viewable, read-only on the site. Admins can still fix their results (decided 8 Dec, §13).
- A _game_ (event) is one sport with one entry type, such as TT singles. One sport can have several events.
- The tournament lists its **sports** (Table Tennis, Carrom, Foosball, Pickleball). Each sport's set-up picks its games: **Singles, Doubles or both** for Table Tennis, Carrom and Foosball; Pickleball is doubles, so that game is added straight away. The other kind can be added later from the tournament page ("+ Add Table Tennis doubles"). Decided 8 Dec, §13.

## 3. Roles and permissions

People sign in with email and password, or with Google when its keys are set. When `ALLOWED_EMAIL_DOMAIN` is set, only addresses in that domain can sign in and imports flag other addresses; when it is empty, any address can. A person's role comes from their data, not from a role picker.

| Role       | Who                                                               | Can see                                                                                | Can do                                                                                                                                                                                                                             |
| ---------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Viewer** | Anyone signed in                                                  | Running tournament, games, brackets/tables, live scores, results, past tournaments     | Nothing else                                                                                                                                                                                                                       |
| **Player** | Registered in the running tournament (matched by email)           | Everything a Viewer sees, plus "Your matches" / next-match card on Home                | **Never enters scores**                                                                                                                                                                                                            |
| **Scorer** | In the scorer pool (People › Add a scorer) or assigned to a match | Viewer view, plus "Score matches" (their assigned matches, then everyone else's today) | Start a match, score it live, undo, switch Simple/Detailed, report a no-show, report "Can't continue", finish & publish                                                                                                            |
| **Admin**  | `Person.isAdmin`                                                  | Everything, plus "Manage"                                                              | Create/edit tournament, import CSV, set up games and generate fixtures, edit pairs, edit matches (time, place, scorer, result, walkover), assign scorers, decide no-shows, add scorers, manage people, make or remove other admins |

Rules:

- Roles combine. Kunal is Admin + Player. Neha is Scorer + Player. Ritu is Scorer only.
- **Header links come from the role.** Admins see "Manage". Scorers (in the pool or assigned to at least one match) see "Score matches" ("Score" on phone). Everyone sees "View site".
- **Players in a match can never score it.** The edit sheet greys them out as "playing".
- Any scorer, or an admin, can score any match (21 Dec, §13): the assigned scorer is who the admin expects, and whoever starts it scores it. A live match is scored from one phone at a time.
- **Enforce every permission on the server**, in each route handler and server action. Hiding a button is not security.
- **Phone numbers appear only on admin screens.** Never log them or send them to non-admin clients.

## 4. Games in scope

| Event                | Entry          | Status                                                                                                                                                                  |
| -------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Table Tennis singles | 1 player       | In scope                                                                                                                                                                |
| Table Tennis doubles | pair           | In scope                                                                                                                                                                |
| Carrom singles       | 1 player       | In scope                                                                                                                                                                |
| Carrom doubles       | pair           | In scope                                                                                                                                                                |
| Foosball singles     | 1 player (1v1) | In scope                                                                                                                                                                |
| Foosball doubles     | pair (2v2)     | In scope (decided 22 Dec)                                                                                                                                               |
| Pickleball doubles   | pair           | In scope. If it isn't on the sign-up form, organisers add it.                                                                                                           |
| Cricket              | team           | In scope (decided 25 Dec): ticked like any sport; teams are made in set-up from the cricket sign-ups and scored ball by ball. No auction. See §13 "Cricket is a sport". |

## 5. Registrations (form CSV)

Registrations are imported **at tournament level**, on the _New tournament_ page (step 3), and again on _Edit tournament & registrations_. They are not imported per game or on People.

**Where the file comes from:** the sign-up form's responses, downloaded as a .csv (most form tools offer this). Each row is one form submission.

**Columns matched** (by header text, case-insensitive and trimmed; show the match to the admin):

| Form question                                   | Field                                                        |
| ----------------------------------------------- | ------------------------------------------------------------ |
| Timestamp                                       | submission time (used for "latest wins")                     |
| Full Name (Name Surname)                        | name                                                         |
| Email (any header that names an email)          | email, used to sign in. Lower-cased.                         |
| Phone Number                                    | phone (admin-only)                                           |
| Gender                                          | gender                                                       |
| Games (checkbox: multi-select, comma-separated) | which events they joined. Each option is mapped to an event. |
| Table Tennis doubles partner                    | partner text                                                 |
| Carrom doubles partner                          | partner text                                                 |
| Foosball doubles partner                        | partner text                                                 |
| Pickleball partner                              | partner text                                                 |
| Own a cricket team without playing?             | saved; not used (teams are made in set-up)                   |

**Import rules**

1. **Idempotent.** Re-uploading the same or a newer file never duplicates people. The key is the lower-cased email, and the **latest submission per email wins**. Sample: 43 responses → 41 people after removing 2 repeat submissions.
2. Everyone imported becomes a **Player** in the events they ticked.
3. **Pairing for doubles.** Pair two people when each names the other (match by name or email, ignoring case and spaces). Flag these as "need a look" and don't block the import:
   - one-sided or conflicting partner choices (e.g. "Rohan named Kabir, Kabir named Dev"; action: _Choose pair_);
   - no partner named (_Pick partner_; such a person can still be paired with someone else who needs a partner);
   - a partner who isn't on the form (_Pick partner_).
4. **An email outside the allowed domain** (only when `ALLOWED_EMAIL_DOMAIN` is set) is flagged "isn't on [domain], so they can't sign in" (_Edit email_). The person is still imported.
5. Show a per-game summary before saving: signed up, ready, and how many need a look.
6. The admin can fix flagged rows now or later in People. The tournament can be created with open issues.
7. **Re-upload on Edit:** add new people and update changed rows. **Games already set up keep their fixtures.** New people in an event that's already set up appear in that event's setup as unplaced, and the admin decides.
8. Validate each row with zod. Never fail the whole file because of one bad row; list the bad rows instead.

## 6. Game set-up and fixtures

For a sport with two kinds (Table Tennis, Carrom), **Set up** first asks which games to run: Singles, Doubles or both, with how many signed up for each. Then, for each event, the admin opens **Set up** (_Admin-NewGame_):

1. **Entries.** Check the entries: players, or pairs from the import. Fix pairs here.
2. **Format.** Choose one:
   - **Knockout.** Byes go to the top of the draw when the number isn't a power of 2.
   - **Groups, then knockout.** The top N per group go through.
   - **Everyone plays everyone** (round robin), optionally with a **top 2 final**.
   - **Groups** only.

   Show the consequence, e.g. "5 pairs · 10 league matches + 1 final · each pair plays 4 · about 4½ hours of board time".

3. **When and where.** Set start and end dates, the number of tables or boards (venues), the time of the first match each day (inside the tournament's hours, from their start by default), the **match length** (any number of minutes from 5 to 180; 30 by default) and whether weekends are included (off by default).
4. **Scorers.** Optionally pick several default scorers from People's scorers. Generating shares the matches out between them (fewest in this game first), never to someone who plays in that match or plays or scores at the same time. Any match can still be changed in Edit match.
5. **Rules.** Use the sport defaults from §7. "Edit" opens the rules editor: points (goals) to win a game, best of for group, knockout and final matches, the foosball decider cap and the carrom queen limit. Also set the **default scoring mode**, Simple or Detailed; scorers can switch.
6. **Generate N fixtures.** This creates the matches:
   - Later knockout rounds start as **Waiting**, with sources like "Winner of QF 2".
   - Times and venues are spread across the date range so that nobody plays two matches at once. Matches start one match length apart from the first-match time and finish by the tournament's end time, on weekdays only unless weekends are included, and never on the tournament's days off. An admin can still move any match to any day and time in Edit match.

**Standings** (groups and round robin):

- A win is 2 points and a loss is 0.
- Ties on points (decided 9 Dec, §13): 0. Fewer matches lost by not turning up (walkovers, Both out) ranks higher, as the ITTF's 1 point for a played loss and 0 for an unplayed one.
  1. Then the table tennis "countback". Among the tied players only: points from their matches with each other, then their games won ÷ lost, then their points won ÷ lost. Whenever a step separates some of them, the ones still level start again from step 1 with only their own matches (so two left level are split by their own match).
  2. Still level: games won − lost, then point difference, over all their group matches.
  3. Still level on everything: a **play-off** decides. The admin gets a card ("Rahul and Pooja are level in Group A" · Add play-off). A play-off is an added match between them that only settles their order: it adds no points, games or matches played, so nobody else's place can move. Three or more level: play-offs between them, read by the countback like any match among the tied.

  Walkover matches don't count toward point difference (§9).

- Show a tie note when a tie-break decided a place.

## 7. Scoring rules (per sport)

These are pure functions in `src/lib/scoring/`, with tests. The defaults are below; admins can edit them per event, in set-up or later from the game's Rules page. Each match keeps its own copy of the rules: an edit reaches only matches not started, and live or finished matches keep the rules they were played under. "Win by 2" (TT, pickleball) and the carrom foul are fixed.

**Table tennis**

- Games go to 11 and must be won by 2.
- Group matches are 1 game. Knockout matches are best of 3. The final can be best of 5.
- **Serve:** it changes every 2 points, and every point from 10–10. The first server alternates each game. The scorer picks the first server at Start.
- Doubles: a side serves as a unit. The design doesn't track individual servers.

**Pickleball (doubles)**

- **Side-out scoring.** Only the serving side scores.
- Games go to 11, win by 2.
- The game starts at **0-0-2**: the first serving side has only one server.
- Server 1 then server 2; side out after both have faulted.
- Score call: "serving score – receiving score – server number", e.g. **4-2-1**.

**Foosball (singles and doubles)**

- Games go to **5**. Best of 3.
- **Decider:** must be won by 2, capped at **8**, so 8–7 wins.

**Carrom**

- **Scoring (decided 10 Dec):** a new carrom game defaults to **Pick the winner**: the scorer only taps who won each game (round), with no boards, points, queen or fouls; it's recorded 1–0. Knockout matches are 1 round, the **semi-finals and final best of 3**. "Count points" in the rules editor switches back to the full rules below. Games set up before 10 Dec keep the full rules. An edited pick-the-winner result must be 1–0 per round.
- Full rules: games go to **25**, best of 3. **There is no round limit.**
- **Round points** = the opponent's coins left on the board, **+3 for the queen** if the round winner covered it, but only while the winner's game score is **below 22**.
- **Foul = −1** to the player who fouled. The score can't go below 0.
- Doubles score per pair.

**Walkover:** see §9.

## 8. Live scoring: Simple and Detailed

Every sport has a **Simple / Detailed** switch.

- The admin sets the default per event.
- The scorer can switch at Start or at any time during the match.
- **Both modes store the same result for the same play.** Detailed only adds inputs and feedback.
- Switching never loses data.

| Sport        | Simple                                                                                                    | Detailed                                                          |
| ------------ | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Table tennis | Tap the side that won the point. No serve tracking.                                                       | Serve ring, deuce hint, first-server choice                       |
| Pickleball   | Tap the side that won the rally. Side-outs and the server are handled silently.                           | Score call (4-2-1), server 1/2 shown                              |
| Foosball     | Goal taps only (same in both modes)                                                                       | Same as Simple                                                    |
| Carrom       | Round winner + points chip (1–12). **Fouls aren't counted in Simple. Switch to Detailed if one happens.** | Coins left, queen covered (and by whom), foul steppers per player |

**Scorer flow**

1. **My matches.** The scorer sees their assigned matches: today's first, then upcoming. Done matches are shown for reference. Under them, **Other matches today**: everyone else's, and ones with no scorer, which any scorer can start or take over (21 Dec, §13).
2. **Start.**
   - Confirm the players and the venue.
   - Pick who serves or breaks first. Skip this for TT Simple and for foosball.
   - Choose Simple or Detailed.
   - Or report "A player didn't turn up" (§9).
3. **Live.**
   - Big tap targets: at least 44px, and the scoring buttons are larger.
   - The score is published to the site **live**.
   - **Undo** works step by step, **including across game boundaries**. For foosball it reads "Undo last goal".
4. **Game end.** The next game starts automatically.
5. **Can't continue?** Use this when a player is injured or has to leave. It needs a confirm step: the scorer picks who can't continue, the other side wins, and the scorer publishes it. In standings it counts like a walkover. The admin can still change the result in Edit match (decided 8 Dec, §13).
6. **Finish & publish.** The match becomes Done and the winner advances. After that, **only an admin can change the result**.

**Storage:** each match has an append-only list of **MatchEvents**:

- START, POINT, ROUND, FOUL, MODE_CHANGE, GAME_END
- UNDO, which references the event it undoes
- RETIRE, WALKOVER, PUBLISH, EDIT

The current score is always derived from the events. Undo appends an event; nothing is ever deleted.

**Live updates:** viewers see the score change without reloading. Polling every few seconds or server-sent events are both fine. A score must reach the site within about 5 seconds.

## 9. No-shows, walkovers and replacements

**1. Report.**

- The scorer waits **10 minutes** after the start time, then taps _A player didn't turn up_.
- They choose who isn't there: **one or both** players.
- They tap _Report to admin_. The admin sees a "Needs attention" card on the tournament page.

**2. Until decided.** The public site shows the match as **Upcoming · "Waiting for the organiser"**.

**3. The admin decides** (_Admin-NoShow_). The options are:

- **Reschedule.** A new time, and optionally a new venue. Nothing else changes.
- **Walkover.** The player or pair who showed up wins.
  - Knockout: the winner advances.
  - In standings, a walkover counts as **a win (2 pts)**. Games are recorded as won without playing (**1–0 or 2–0, depending on the format**). **No round points are recorded**, so it doesn't affect point difference.
  - The match page shows "Walkover" and "[Name] withdrew · no games played".
- **Replace.** Someone else takes the no-show's place.
  - **Knockout:** suggest the **lucky loser**, the player the no-show beat in the previous round (e.g. Vikram lost to Rohan in QF 3). Or pick anyone **not already in that event**, **except the match's own scorer**. The replacement takes the bracket slot. Same time and venue if they're free; otherwise the admin picks a new time.
  - **Groups and round robin:** results the no-show already played **stay**. The replacement takes over their row and plays **only the remaining matches**.
  - **Doubles:** replace just the missing partner. The pair keeps its slot.
  - The no-show is out of **this event only**. Their other events aren't affected.
- **Both players missing** (decided 9 Dec): **Reschedule** (the usual choice), or **Both out**, a double walkover:
  - Groups and league: a loss for both, with the games recorded as lost without playing and no points. It counts as not turning up (the first tie-break, §6).
  - Knockout: neither goes through; whoever reaches the next match from the other side goes through on a **bye** (a walkover, "Bye"). If both sides of the next match came from double walkovers, it's a double walkover too.
  - The final needs a winner, so it can only be rescheduled.

**4. Withdrawing from a whole event** (People › Edit › Withdraw, decided 9 Dec):

- Groups and round robin: if they played **fewer than half** their matches, all their results are **removed** from the standings. Otherwise, played results stay and the rest become walkovers to their opponents.
- Knockout: their next match becomes a walkover to the opponent, once the opponent is known.
- Their other events aren't affected. "What changes" shows before saving.

**5. Preview.** Before saving, show **"What changes"**: the new pairing, the time, who scores it, and anything that resets.

## 10. Editing a match (admin)

_Admin-EditMatch_ changes the time, the venue, the scorer or the result, or records a walkover.

- The players can't be changed here directly. For a no-show use Replace (§9); before a match starts, "Change who plays" swaps places in the draw (§13).
- **A new result that changes who goes through resets the dependent later matches.** Show the list before saving, e.g. "SF 1 resets to Rohan vs winner of QF 2. It hasn't been played, so nothing else is lost." The save button names it: "Save and reset SF 1".
- If a reset match was already played, say so clearly, because its result will be lost.
- The public match page shows "Result edited by [admin]". The edit is stored as an EDIT event.

## 11. Status words

Use these everywhere, and only these:

| Status       | Meaning                                     |
| ------------ | ------------------------------------------- |
| **Live**     | Being scored now (red)                      |
| **Upcoming** | Scheduled and both sides are known          |
| **Waiting**  | One side isn't known yet ("Winner of QF 2") |
| **Done**     | Published result (green)                    |
| **Walkover** | Decided without play (amber)                |

Events and tournaments use **Running**, **Not set up**, **Coming soon** and **Ended**.

## 12. Non-functional

- **Stack:** Next.js (App Router) and React; TypeScript; Tailwind v4; Prisma with Postgres; Better Auth with Google; zod; Vitest. See `package.json`.
- **Time zone:** store UTC and display in the app time zone (**`APP_TIME_ZONE`**, default Asia/Kolkata). The format follows the mock: "Thu 3 Dec, 1:00 pm" and "Today, 5:30 pm".
- **Accessibility:**
  - Touch targets ≥ 44px and text contrast ≥ 4.5:1.
  - Real buttons and labels, with `aria-label` on icon buttons.
  - Never use colour alone to show state.
- **Performance:** the home page and a game page load in under 2 s on ordinary Wi-Fi on a phone. Live scores update within about 5 s.
- **Privacy:** phone numbers are admin-only (§3). No analytics on personal data.
- **Scale:** about 50–200 people per tournament and one tournament at a time. Keep it simple: no queues, no microservices.

## 13. Open questions and decisions

**Decisions**

- Foosball offers **singles, doubles or both**, picked in its set-up like Table Tennis and Carrom (22 Dec; it was singles only before). The form's partner question is "Foosball doubles partner"; a plain "Foosball" option counts as singles.
- Pickleball doubles **stays**. The form will get it.
- The form adds an **Email** question and **one partner question per doubles game**.
- The CSV import is **tournament level**.
- Players never enter scores.
- Carrom has **no 8-round limit**. Games go to 25.
- Cricket was parked as "Coming soon" until 25 Dec; it's now a sport (§13 "Cricket is a sport").
- **Sign-in without Google (8 Dec):** until Google keys are set, people with an allowed email create an account with email and password (/signup): registered for the tournament → Player, otherwise Viewer. Admin accounts are made by the operator, never by sign-up. Sign-up doesn't verify the email address, so switch to Google (or add email verification) before a wide rollout. The header avatar opens Sign out.

- **E2E test fixes (8 Dec, plan approved):**
  - A scorer who comes into their own match as a player (a winner moving on, a replacement) can't score it. The admin page shows "[Name] can't score [match]", and the scorer's list leaves the match out.
  - People who sign up for a game after it's set up get an admin card ("N new players aren't in [game]") and a "Not in the draw yet" note on the game page. The admin decides, for example with Replace.
  - A match a player couldn't finish counts like a walkover in standings (a win, games won without playing, no point difference). Lists say "[Name] couldn't continue".
  - Fixtures avoid clashes across all games of the tournament (people and same-sport venues) and never start before the time they're generated.
  - Edit tournament refuses dates that leave matches still to play outside them.

- **Answers from the E2E review (8 Dec):**
  - "Can't continue?": the scorer confirms who can't continue and publishes the result (the other player wins). The admin can still change it in Edit match.
  - After a tournament ends, it is read-only on the site, but admins can still fix results.
  - The registrations CSV is optional when creating a tournament; it can be uploaded later on Edit.
  - **Add to calendar (8 Dec):** an upcoming match with a time and both sides known has an "Add to calendar" button on its match page and on the "Your matches" next-match card. On iPhone it opens the .ics file in iOS's own Add to Calendar sheet; on Android it opens Google Calendar filled in; on a laptop it offers Google Calendar or Apple/Outlook (.ics). The entry links to the match page, since a time can still move. A self-updating subscription link is a possible later step.
  - **Rules editor (8 Dec, built):** set-up's "Edit" on Rules & scoring, and a Rules page per game after fixtures (`/admin/games/[id]/rules`). Saving names how many matches it changes ("Save · 9 matches not started").
  - **Hand edits after fixtures (8–9 Dec, built):**
    - **Change who plays** (Edit match › "Change who plays"): swap one side of a match not started with another player or pair of the game. The two swap places in the draw, so every not-started match of theirs in that stage changes (and their groups too). Refused once either has played in that stage, while a no-show is open, or when it changes nothing (same group, or everyone plays everyone).
    - **Add match** (game page): two sides, a time, a place and a scorer. "Play-off" (same group only) settles the order between the two in the table and adds no points (§6, refined 9 Dec); off, it's a friendly, listed but never counted. Knockout-only games add friendlies.
    - **Delete match** (Edit match): only a match not started and outside a bracket (group, league or added). Knockout matches use Redo the draw.
    - **Redo the draw** (game page): only while nothing has been played. Matches and the draw go; sign-ups and rules stay; the game goes back to set-up.
    - Each shows "What changes" before saving.
  - **Sports first (#53):** the New/Edit tournament page ticks sports, not games. Singles, doubles or both is picked in each sport's set-up (`/admin/tournaments/[id]/sports/[sport]`), and the other kind can be added later. A sport with a game already set up can't be unticked. Until a sport's games are picked, the admin page shows "[Sport] isn't set up yet" and Home shows the sport as "Not set up".

  - **Calendar subscription (9 Dec):** "Sync to calendar" (Home's Your matches, the scorer page) opens `/calendar`: one private link per person with every match they play or score, from a month back. iPhone gets Calendar's Subscribe sheet (webcal), Android and laptops Google Calendar's add-by-URL; laptops also Apple Calendar and Copy link (Outlook). The calendar app refreshes on its own schedule (Google: every few hours), so the match page stays the one to trust on the day. The link works without signing in (calendar apps can't), holds no phone numbers, and "Reset link" replaces it.
  - **Withdraw (#46, 9 Dec):** People › Edit lists the games they play in, each with Withdraw (§9.4). In a knockout after the groups, their group table stays as played. Their play-offs and friendlies not started go too.
  - **Both players missing (9 Dec):** Reschedule or Both out (§9.3), researched against tennis, chess and USATT practice of a "double walkover/forfeit". A Both-out or bye result can't be edited afterwards; Both out is refused where it would leave the final with nobody.
  - **Tie-breaks (9 Dec):** ITTF countback for every sport (§6), then a play-off. Chosen over USA Pickleball's order (head-to-head, then overall point differential) because it ranks three-way ties fairly and uses one rule for every sport.

  - **Scheduling (#12, 9 Dec):** generated matches go on weekdays only, from 6:00 pm. Set-up has "First match" (any half hour, 7:00 am to 9:30 pm) and "Include weekends" per game; both are kept for Redo the draw. Edit match can still put any match on a weekend.
  - **Rounds, not games (10 Dec):** on every screen the games inside a match are called **rounds** (Round 1, best of 3 rounds, Rounds +/−). This document still says "game" for them (§6–§9). Carrom's scoring turns inside a round are **boards**, and carrom venues are named "Carrom 1", "Carrom 2" so they don't clash with boards. "Game" keeps meaning an event, such as Table Tennis singles.
  - **End, Reopen and Delete a tournament (10 Dec):** at the bottom of Edit tournament & registrations.
    - **End tournament** (with a "What changes" confirm): it shows as Ended under past tournaments from today, its matches can't be scored or changed, and New tournament unlocks. Its dates stay as they were.
    - **Reopen tournament** undoes End, while no other tournament is open and its end date hasn't passed.
    - **Delete tournament** removes it for good with its games, matches, results and registrations; people and logins stay. The dialog shows what goes and asks the admin to type the phrase it shows, "delete [tournament name]" (capitals and the "·" don't matter). Allowed even when matches have results; the dialog counts them.
  - **Reset tournament (17 Dec):** in the same section, between End and Delete, while the tournament hasn't ended. It takes the tournament back to just after it was made: every game that was set up goes back to **Not set up**, and all its matches, results, scores, times, scorers, no-show reports, pairs, replacements and withdrawals are removed (Redo the draw for every game, played or not). The tournament, its dates and hours, people, registrations and uploads stay, and each game keeps its rules and set-up choices as the starting point. An older tournament's parked cricket row stays as it is. The dialog counts what goes and asks the admin to type "reset [tournament name]" (same rules as delete). It can't be undone.
    - To rehearse a real tournament, create it, simulate it, then Delete it (or Redo the draw per game) and start clean. Only one tournament runs at a time (§2); two at once was considered and not chosen.
  - **Admins (10 Dec):** an admin can make someone an admin, or remove another admin's access, with the Admin tick in People › Edit. Rules: nobody removes their own admin access ("Ask another admin"); only someone who already has an account can be made admin (sign-up refuses admin emails, so marking first would lock them out); there is always at least one admin. The change applies on their next page load.
  - **Reset login (17 Dec):** People › Edit shows a **Login** row with the person's login addresses and **Reset login**, which opens "Reset [Name]'s login" with "What changes". It removes their logins, both their address and any "+tag" copy of it (name+1@the allowed domain reaches the same inbox, so people who forgot their password sometimes sign up that way), and signs them out everywhere. Their person, games and results stay, and they sign up again with their own email and a new password. It stands in for "Forgot password" on the pilot. Not offered for your own login or an admin's (sign-up refuses admin emails, so untick Admin first), and refused for an email outside the domain.
  - **Tournament hours, days off and match length (10 Dec):**
    - New/Edit tournament sets **Matches from** and **Matches end by** (6:00–10:00 pm by default). Every game's matches go inside these hours; a game can still start later ("First match").
    - **Days off:** tap dates inside the tournament to keep them free (e.g. 29 Dec between 28 and 30 Dec). No game puts a match on them. Edit tournament refuses a day off that still has matches to play; move them first (Edit match, or Redo the draw if nothing is played).
    - **Match length** per game in set-up: 15, 30, 45 or 60 minutes. Each match gets one slot that long; clashes across games use each game's length, and calendar entries last that long.
    - These apply when fixtures are generated. Games already set up keep their times until Redo the draw; Edit match can still put a match at any day and time.
  - **Second round of organiser feedback (10 Dec):**
    - **Match length** is any number of minutes (5 to 180), not a fixed list.
    - **Carrom, Pick the winner:** the simplest scoring, where the scorer only picks who won each round (§7). New carrom games use it; knockout 1 round, semi-finals and final best of 3. The rules editor has a **Semi-finals** best-of row for every sport (it starts equal to the knockout matches, so nothing changes elsewhere).
    - **Default scorers** in game set-up (§6 step 4): pick several; generating shares the matches out. Kept for Redo the draw.
  - **Bracket lines (10 Dec):** on desktop the bracket joins each match to the next with thin grey lines; a finished match's line to the next round is dark (the winner's path), and draws itself in once when a result arrives while the page is open. A live match's line is dashed in the live card's red, flowing slowly, and stops at the join (the winner isn't known). Nothing moves with reduced motion. This is the one place a status colour goes beyond a chip: it extends the live card's own border. Phones keep one round at a time, with "Winner plays [Name] in [SF 1]" or "Winner goes to [SF 1]" under each match not yet decided.
  - **Shared first names (10 Dec):** lists show first names, but when two people share one, every screen adds the surname's initial ("Sam N." and "Sam L."), or the whole surname if the initials match too. Found with a real sign-up list (several first names were shared).
  - **Cricket Coming soon (17 Dec):** the page hypes up cricket that isn't scored here yet, instead of a plain notice. It shows one cricket card per visit, picked in the browser: the first visit shows the viewer's own score card, then every card once before any comes back, never the same card twice in a row, and two cards about the same player not back to back when another is left. Under it, a Hall of winners and a dashed tile for this year. The line under the heading, the cards and the winners are the installation's own content (`CRICKET_CARDS`); without it the page shows a plain line, the viewer's own card and no Hall of winners. Still no sign-ups, teams, auction or scoring.
    - **Card slider (17 Dec):** the cards now move by themselves, a new one every 10 seconds, sliding sideways. Above the card: "A new card every 10 seconds." ("Paused. Use the arrows to see more." while paused), then < and > with a "3 / 20" count and a pause button; phones can swipe. It opens on the viewer's own score card on a first visit and later on a card they haven't seen, then shows every other card once (unseen first, a player's cards never back to back). It stops while hovered, touched or focused from the keyboard and while the tab is hidden; with reduced motion it doesn't move by itself until the viewer presses play. Replaces "A new card each time you open this page."
    - **Cricket page tidy-up (24 Dec):** each card is as tall as what it holds, and the box follows the card on show (it used to take the tallest card's height, leaving short cards half empty); the controls moved above the card so they stay put. With only one card (no cards content set) there are no controls and it never turns. The watermark on the blue card is the logo's two sides and line, whole, in the bottom right beside the last line. The blue card's last line reads "Play again and it moves." (it named the year). On phones an over's name sits above its balls, so a whole over stays on one row. The sport is called **Cricket** everywhere (the page heading, Manage, the forms and Sign-ups said "Box cricket"). Edit tournament showed Cricket ticked and locked, Coming soon, since every tournament had it (until 25 Dec: cricket is now ticked like any sport).
    - **Score card:** only the signed-in person ever sees their own score ("Only you see this"); nobody else's row is read. People with no cricket history see "No Score yet". The rating's name is `CRICKET_SCORE_NAME` (default "Score").
    - **Cricket history data:** one `CricketPlayer` row per past player with their rating and career totals, imported from a cricket history database (SQLite, format in `scripts/import-cricket-history.ts`) by `npm run cricket:import` (dry run unless `--apply`). A hosted database is often only reachable from inside the host, so there the players go in the `CRICKET_HISTORY` variable (made with `--export`) and `npm run release` imports them before each deploy; with no variable it does nothing. Mobile numbers are not copied. A row links to a Person by email (or an earlier email); the page falls back to the sign-in email. The database file stays out of the repo.
  - **Sign-up link (17 Dec, replaces the form; CSV stays):** a tournament can take sign-ups through its own link (`/join/[code]`) instead of a form and CSV. Mocks: Admin-New, Admin-Signups, M-Signup-Join, -Form, -Partner, -Done, -Home.
    - **New tournament** asks "How do people sign up?": **Sign-up link** (default) or **Upload a CSV** (the old flow, unchanged). The link closes the day before the tournament at 6:00 pm (app time zone) by default; the admin can pick another date and time (on the half hour) before the tournament ends, and choose whether it asks for phone (on) and gender (off). **Edit tournament** offers **Open a sign-up link** for a tournament made from a CSV, for late sign-ups; people from the CSV keep their games.
    - **Sign-ups page** (admin): the link and a message to copy for the group chat, closing time (change, close now, reopen), counts by game, people still waiting for a partner with **Pick partner**, and the people list with search and **Add someone** (signs a person up with no partners). Admins pair anyone still unpaired when sign-ups close; there's no automatic pairing.
    - **Signing in:** "Continue with Google" when Google sign-in is set up, otherwise the email and password sign-in or sign-up, and both come back to the link (only `/join/…` addresses are followed back). Only work emails can sign up.
    - **The form:** name, phone and gender if asked, then each game with a tick. Doubles games pick a partner from the people already signed up (each shows "Looking for a partner", "Already playing with X" or "Your partner") or invite an email that hasn't signed up yet. A returning player starts from last tournament's games and partners. "Days you're away" are taps on the tournament's days (not its days off); there's a free note. A game already set up can't be added or dropped ("Already set up"). Cricket is one row with a tick (25 Dec; it showed greyed out, Coming soon, before).
    - **Pairs** still follow §5: two people are partners only when each names the other. Naming someone sends them a request (one at a time per game); they **Accept** or **Decline** from the home page or the request page. If they already play that game with someone, the request offers **Keep playing with X** or **Switch to Y**, and X goes back to looking for a partner. The person who asked can **Cancel request** from the form and from "You're in" (17 Dec). Choosing someone who already asked you pairs you at once.
    - **You're in:** each game as In, Waiting for X or Looking for a partner (Organiser pairs you, once closed), with **Change my sign-up** and **Withdraw** (two steps; refused once one of their games is set up).
    - **Home page:** while sign-ups are open, a partner's request shows with **Answer**, then **Sign up to play** (closing time) or **You're signed up · N games** with Change. Before the tournament starts, its name shows with a "Sign-ups open" chip and the games with how many signed up.
    - No email or chat messages are sent (§13 Open): people see requests on the home page, and the group chat message is for the admin to post.
    - **CSV and link together:** the latest answer wins per person, as in §5. A CSV upload replaces that person's link sign-up and marks it CSV; a later link sign-up replaces it again. Registrations remember where they came from (CSV, link, admin).
    - **Data:** additive migration only: the tournament's link code, closing time and what it asks; a registration's source, days away and note; a new PartnerRequest table (asked, accepted, declined, cancelled, ended). Nothing else changes.
  - **Sharing fixtures without signing in (21 Dec, organiser feedback):** a **view-only link** (`/share/[code]`) and a **CSV download**, so people who don't want to sign in can still see who plays whom and when.
    - An admin turns the link on in Edit tournament › **Share fixtures** (off by default), then **Copy link**, **New link** (the old one stops working) or **Turn off**. Anyone with the link sees every game's matches by day, with times (IST), places and results; it refreshes while a match is live. It shows only what the signed-in site shows: first names, times, places and scores. Never emails or phone numbers, and no links into the signed-in pages. Search engines are asked not to index it.
    - **Download CSV** (one row per match: game, round, day, date, time, place, both sides, status, rounds, winner, note) from the link's page and for admins in Edit tournament. **Print or save as PDF** on the link's page gives a clean print-out for WhatsApp or a notice board.
    - Cricket shows like any game (25 Dec); an older tournament's parked Coming soon row is left out. Data: one additive column, the tournament's share code.
    - **Tabs per game (23 Dec):** one long list of every game was too much. Mocks: Share-Fixtures, M-Share-Fixtures, Share-Print.
      - **Today** first (every game playing today, by time), then a tab per game. The link opens on Today when something plays, otherwise on the first game with matches; `?game=table-tennis-doubles` opens one game, so its address can be shared. Once the tournament has ended there's no Today tab. A game gets a tab once it has fixtures (23 Dec); while none has, one line says when the tournament starts.
      - Inside a game: its line (format, pairs, match length, places), day buttons for the days it plays on, **Live now**, then the matches by day. No counts on the tabs.
      - **Export per tab:** Download CSV and Print give the open tab only: that game, or today. A print is one clean A4 list of all the game's days, whatever day is picked, and a saved PDF gets the game's name. The footer still downloads every game.
      - A match with an open no-show shows "Waiting for the organiser" here too (§9).
    - **Find a player (23 Dec):** a search box above the tabs shows one person's matches **across every game**. Mocks: the same, plus Share-Print-Player.
      - Typing lists the names that start with it, each with the games they play. It searches only the names the page shows ("Rahul", "Sam N."), so a surname, email or phone finds nobody. People are listed once they have a match.
      - A pick replaces the tabs with their matches by day, live ones on top, and their partner in each game. The x or "< All games" brings back the tab and day as they were. `?player=rahul` opens someone's matches, so it can be shared.
      - Only matches they're in are shown. While they're still in a knockout, a line says later rounds show once they're decided.
      - Download CSV and Print give only their matches, named after them.
  - **The next tournament on the site, Private or Public (23 Dec):** people who sign in can check the next tournament in the same view as a running one, once an admin shows it.
    - **Visibility** on the tournament page in Manage, until the first day: **Private** (every new tournament) or **Public**. It saves at once and can be changed back. On the first day (midnight IST) it goes public by itself. Reset tournament makes it Private again, so a new draw isn't shown early.
    - **Public:** Home shows the tournament with "Coming soon", each sport with "Starts [day of its first match]", and "Your matches" with Add to calendar. Game and match pages open as usual. A sport without fixtures is left out while another has them. While sign-ups are open and there are no fixtures yet, the sign-up view stays.
    - **Private:** nobody but admins gets it from Home, a game or match address, the API or a synced calendar. Admins see the full view with a "Private" chip. A scorer still gets the matches assigned to them, and no others. One ended before its first day never shows under Past tournaments.
    - The **share link** keeps its own switch: when it's on, anyone with it sees the fixtures while the tournament is Private, and Manage says so. **Sign-ups** work as before: while they're open, everyone who signs in sees its name, dates and games on Home, and Manage says so.
    - A game that isn't set up and that nobody signed up for isn't mentioned on the site (Home's sport line, the Singles/Doubles switch).
    - The API gives the share and sign-up codes to admins only. Data: one additive column, `Tournament.isPublic`; `src/lib/visibility.ts` is the one rule.
  - **Any scorer can score any match (21 Dec):** "any scorer can see any scorer's match and start by themselves", because scorers sort out among themselves who scores on the day and changing the scorer in Manage was too slow. Built as:
    - **Who:** anyone in the scorer pool or assigned to a match, and admins, never someone playing in the match. Players still never score.
    - **My matches** adds **Other matches today** under the scorer's own: today's matches of other scorers and ones with no scorer, live first, each with "Scorer: [Name]" or "No scorer yet" and **Start match**, or for a live one "[Name] is scoring" and **Take over**. "Any scorer can start one, and it moves to your list."
    - **Start** on someone else's match says "[Name] is down to score it. Starting makes it yours." Starting makes the starter the match's scorer, so their list, the game page in Manage and calendars show who really scores. If two scorers press Start together, one starts it and the other sees who did.
    - **One phone per live match:** a live match takes taps only from its scorer (and admins, as before). Another scorer who opens it sees "[Name] is scoring" with **Take over scoring** ("Take over if [Name] can't carry on. The score so far stays, and [Name]'s phone stops saving points as soon as you do."). After a take-over, the old scorer's next tap is refused and their screen shows the same Take over page, so they can take it back.
    - Every tap already records who made it (MatchEvent.by). Admins still assign scorers and default scorers in set-up; assignment is now who is expected, not a lock.
  - **Cricket is a sport (25 Dec):** "the whole module of cricket, not just Coming soon". Built the way the other sports work, with these defaults (each one an admin can change in the game's set-up where it says so):
    - **Ticked like any sport** on New and Edit tournament ("Teams"). A tournament made before this keeps its old Coming soon cricket row out of sight everywhere until Cricket is ticked; ticking it brings that game back as Not set up with its sign-ups. Sign-ups get one Cricket row on the form.
    - **Teams** are made in set-up from the cricket sign-ups: a number of teams, "Share out players" (in sign-up order; ratings stay private, so they aren't used), rename, move or leave out a player. Every team needs a name and at least 2 players, nobody plays in two. Formats and fixtures as for the other sports; one match each (no best of). The venue is "Ground"; a first set-up gives each match 90 minutes and Detailed scoring.
    - **Rules (set-up, Rules):** 10 overs a side (1 to 50), 8 players a side (2 to 15), at most 2 overs a bowler (or no limit; the limit gives way when nobody else can bowl), no bowler bowls two overs in a row, and the last batter can't bat alone (or "Bats alone"). A side is all out when one batter is left.
    - **Scoring:** the scorer picks who won the toss and who bats first, then scores ball by ball: 0 to 6, Wicket, Wide, No-ball, Bye, Leg bye. A wide or no-ball is 1 run and bowled again; runs off it count too. Byes and leg byes go to the team. Wickets: bowled, caught, lbw, run out, stumped, hit wicket, or just "out". Detailed also asks who is on strike, at the other end and bowling (swap ends, change batter or bowler), and keeps the batting and bowling cards; Simple keeps the team's runs, wickets and overs only, the same result. Undo takes back the last ball, across innings too. An innings ends at its overs, all out, or once the chase passes the target.
    - **A tie** goes to a super over: 1 over and 2 wickets each, the side that batted second bats first; a tied super over is played again.
    - **Results:** "Lions won by 12 runs", "Tigers won by 3 wickets with 8 balls to spare", "Lions won the super over". A walkover: "no balls bowled".
    - **Standings:** 2 points a win; level on points: turned up, then net run rate (runs per over scored less runs per over given; an all-out side counts its full overs; super overs and walkovers left out), then head to head, then a play-off.
    - **Pages:** Home's Cricket card and live rows, the game page (table with NRR, Teams, Stats: top run scorers and wicket takers from Detailed matches), the match page (big score, at the crease, this over, run rates, each innings' scorecard, fall of wickets, over by over), the share page, My matches and the scorer's pad. With no cricket in a tournament, Home's Cricket tile opens each person's own cricket card as before.
    - **Edit match:** each side's runs, wickets and overs, who batted first, and the super over when the totals are level; the winner follows the totals.
    - **Your cricket card** keeps the imported rating; this tournament's runs, wickets and matches are added to the career totals on your own card. The rating isn't worked out again here (its formula isn't part of this app).
    - Data (additive): `Entry.name` (a team's name) and the `BALL` match event.
  - **Cricket auction, stats and MVPs (25 Dec):** "Auction and personal stats", "tournament wise stats", "mvp by bat, ball, overall". Built with these defaults:
    - **Auction** (set-up, "Run an auction", or Admin › the game › auction): an admin runs it live from one screen, or the captains bid from their phones (see "Who runs the auction" below); everyone signed in can follow the live board (from the game page). Each team has a captain, picked by the admin, who costs nothing (those who said on the form they'd run a team are suggested first, then sign-up order). Purse 1000 points a team, base price 50, bids up 10 at a time below 200 and 25 from 200, at most 8 players a team with the captain (the players per side). A team can't bid more than leaves it enough to fill its fair share of players at the base price, and a full team can't bid. Players come up in sign-up order, or the admin calls up anyone waiting. Nobody bids: unsold; once everyone has come up, the unsold come back once. The admin can take back the last bid, finish, reopen, or start over (with a check). The finished auction's teams fill set-up's team builder, where people can still be moved. Data: one additive table, `CricketAuction` (the auction as one JSON value with a version, so two screens can't both sell a player).
    - **MVP points** (from Detailed scorecards): batting 1 a run, 1 more for a four, 2 more for a six, 8 for a 30 and 8 more for a 50; bowling 20 a wicket, 8 a maiden, 8 for 3 wickets in an innings; fielding 8 a catch, 12 a run out or stumping. **Player of the match**: the most points in a finished match (level: the winning side, then more wickets, then more runs), shown on the match page.
    - **Stats tab:** most valuable players overall, by the bat and by the ball; most runs, highest scores, best strike rate (10 balls or more), most sixes, most fours; most wickets, best bowling, best economy (2 overs or more), most dismissals in the field; and team stats (runs and wickets, run rate, runs per over given away, highest and lowest totals, sixes). Names open the player's page; a one-match record opens its match.
    - **A player's page** (`/cricket/players/:id`, from any name on the Stats tab, scorecards, Teams, player of the match and "All your stats" on the cricket card): MVP points and rank, player of the match count, batting, bowling and fielding numbers, match by match, and tournament by tournament. Their imported history (rating and career totals) shows only on their own page. Matches scored in Simple count as matches played but add no one's runs or wickets.
    - **Your cricket card** with no past seasons shows this app's runs, matches and wickets instead of "No Score yet".
  - **Who runs the auction, and a shortlist (25 Dec):** "give option: either people who are on auction does the auction, or there's host", "list view for the players going to be there in auction, before auction to shortlist". Built with these defaults:
    - **Who bids** is picked when the auction is set up. **Captains bid on their phones** (the default): each captain opens the auction page and taps Bid; the server takes bids one at a time, so two captains tapping at once never both get the same amount (the second is told the next bid), and purse and squad rules are checked on the server. A player is up for 20 seconds for the first bid, and each bid gives at least 10 seconds more (both 5 to 120, set by the admin). When the clock runs out the player is sold to the highest bid or goes unsold, and the next comes up by itself; the unsold come back once, then the auction finishes. The admin can pause and carry on (at least 5 seconds after carrying on), close bidding early (sold or unsold), take back a bid, bid for a team, finish or start over. **A host takes the bids**: as before, the admin calls each player and taps in the bids from the room. The host's buttons read "Who bids 70?" with "Lions bids 70" on each team, and the team with the highest bid shows "Highest bid", so they don't read as bids already made.
    - **Players in the auction**: a list of everyone signed up for cricket, before the auction and while it runs (game page link "Players for the auction"; the admin's auction page; the auction board): name, "would run a team", matches, runs, best, strike rate and wickets scored in this app, and where each stands (captain, up for bids, sold to a team for a price, unsold, waiting). Search by name. The host's list can call any waiting player up.
    - **Shortlist**: anyone signed up for that cricket game, and admins, can star players; each shortlist is private to its owner (nobody else, admins included, sees it). "My shortlist" shows only starred players, and the board marks a starred player when they come up. Data: one more additive table, `AuctionShortlist` (game, owner, player).
    - **Team stats on phones** show a card per team (runs and wickets, run rate, conceded, sixes, high, low); the table stays from tablet width up.
  - **Import wording (9 Dec):** a named partner who filled in the form but didn't tick that game is flagged "[Name] didn't sign up for [game]", not "isn't on the form".

**Open (ask before building)**

- Do players get any notification (email or chat) for their next match? **Not in v1** unless asked. Instead, "Add to calendar" (decided 8 Dec, below).
- Should past tournaments keep player phone numbers after they end? The suggested default is to clear them 30 days after the end.
