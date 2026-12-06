# Design: the Daily hub, Daily Draw, and the friends view (2026-12-05)

Status: design for Sean's review. Every structural decision below is Sean's ruling of 2026-12-05; this document fills in the mechanics and lists the remaining open questions with recommended answers at the end. Mockups: mockups/01-daily-hub.html, 02-daily-draw-results-primary-chips.html (the primary friends design), 03-daily-draw-results-alt-a-card-grid.html, 04-daily-draw-results-alt-b-step-through.html, indexed by mockups/index.html.

Names (Sean, 2026-12-05, final): the guessing game is Pin, the drawing game is Sketch. No Daily prefix on either: the hub page itself carries the Daily context, and the hub is labeled Daily. Use Pin and Sketch on the hub cards and in streak, results, and history text. (Daily Draw was dropped because it reads as a raffle.) Each game carries an emoji where the two appear side by side in the app: Pin is 📍 and Sketch is ✍️. In share text the games are distinguished by the link itself, not a name line: Pin shares carry the line "where-on.earth/pin 📍" and Sketch shares "where-on.earth/sketch ✍️". Those two paths must deep-link: /pin opens the app at the Daily hub with Pin fronted (or straight into today's Pin session), /sketch the same for Sketch, implemented as rewrites to the app entry carrying the game intent.

## 1. The hub screen

One Daily screen, reached from the existing Daily entry point. Top to bottom:

- Date line and the shared streak (one flame, one count; see section 3).
- Two game cards, flagship on top (section 2). Each card shows: the game's name, today's state (not started / in progress with rounds done / completed with today's score), and a Play or Review action. A completed card shows the score and opens that game's results; it never offers a replay.
- Below the cards, the existing friends results for the guessing Daily stay where they are; Daily Draw friends live inside the Daily Draw results screen (section 5), not on the hub.

A player who plays only one game sees the same hub. The other card is one tap of temptation, never a nag: no badges, no streak warnings tied to a specific game, because the streak is shared.

## 2. The flagship rule

- Metric: completed sessions per game (a session counts when all 5 rounds are submitted), summed over the trailing 14 days, all players.
- Evaluation: once a week, with the Monday Daily reset. The order flips only if the trailing game leads by at least 10 percent; inside that band the current order holds (hysteresis, so the hub does not seesaw).
- The order is global, not personalized. One order for everyone keeps the screen predictable and the metric honest; personalization would also hide the trailing game from exactly the players most likely to try it.
- Until 14 days of data exist, the guessing Daily is the flagship (it is the incumbent).

## 3. One shared streak

- The streak increments on the first completed session of either game each local day, and is at risk only when neither game is completed that day.
- Per-game history stays separate: each game's results screen shows its own past scores; only the streak count and the hub's completion ticks are shared.
- Migration: the existing guessing-Daily streak becomes the shared streak on launch day. No player loses a day in the transition; Daily Draw simply starts counting toward it.

## 4. Daily Draw: session flow

- Seeding: the day's 5 targets derive from the local date and a seed version constant, hashed into a seeded RNG over the main Draw pool exactly as the pool builder ships it (5,000 km2 floor, the 17.1M km2 largeness cap, the 85 percent main-component rule, at most one US state per session). Same date and seed version produce the same 5 targets on every device, with no server round trip to start.
- No repeats: the SAME mechanism as the guessing Daily (src/daily.js), not a new one. One stable seeded shuffle of the eligible pool forms a fixed queue; each day walks the queue from offset 5 times the day number; a target is ineligible if it appeared in the trailing 29 days of picks, so nothing repeats inside a 30-day span. If the eligible pool ever runs short (it will not at current pool size), the window shrinks rather than repeating inside 7 days. Sean directed 2026-12-05 that extents follow the same rule as the pin Daily.
- Pool drift: the pool changes as extents ship. The seed version pins the selection algorithm, and the session records the 5 target ids at first launch of the day, so a mid-day pool deploy cannot change a day already in progress. A player who has not started yet gets the targets the current pool yields for that date; the recorded-ids rule only freezes days already started.
- Round flow: the shipped Practice Draw interaction and scoring, unchanged. Name-only clue, the player's ink color, the one-row controls, the reveal framing and draw-on, components in Location, Shape, Size order, totals out of 1,000. No timer. The only additions are the round dots showing Daily Draw progress (round n of 5) and a Quit that saves the partial session.
- Session boundary: a session belongs to the local date it was started on. Finishing after midnight still completes the start date's session and streak; the new day's session unlocks separately.
- Results: total out of 5,000, the five rounds with per-round totals, and a Share action producing the established Daily share format (the game's share link with its emoji, as defined in the names note at the top, plus date, five round scores, total), so a Daily Draw share reads like a guessing Daily share at a glance.

## 5. Friends view (primary: chips on your globe)

On the Daily Draw results screen, per round:

- The globe shows YOUR drawing against the truth outline, exactly as your own reveal framed it. This is the default and the anchor; your drawing is the one that never moves.
- Under the globe, a chip strip: one chip per friend who has completed that round, showing their seal initial, name, and that round's score, sorted by score descending. Your own chip sits first, pinned, marked You.
- Tapping a friend's chip swaps the globe to that friend's drawing against the same truth outline, with their three component scores replacing yours in the card. Tapping your own chip (or the same friend again) returns to yours. One drawing on the globe at a time, always; no screen ever overlays two friends.
- Loading: a friend's drawing loads only when their chip is tapped (a point list per round, a few KB), with the chip showing a brief loading state. Nothing preloads.
- Empty state: if no friend has played that round yet, the strip shows one quiet line, "No friends have played this round yet," plus the existing invite action. No empty chips, no placeholder globes.
- Many friends: the strip scrolls horizontally; chips beyond the first screenful cost nothing until tapped. Sorting is stable by score, then by completion time.
- Totals view: the results header total can also swap per friend (tap a chip on the summary row to see their five rounds listed), reusing the same swap mechanic instead of a second design.

Alternatives mocked for comparison: (a) a card grid, one small static globe render per friend per round: scannable, but the renders are tiny at phone width and it duplicates the globe a dozen times per round; (b) a step-through viewer, prev and next arrows walking friends on one globe: clean, but finding a specific friend is linear and slow past a handful of friends. The chip strip keeps the primary's one-globe rule and adds direct access to any friend in one tap.

## 6. Economy hooks

- XP: Daily Draw awards XP on the same per-round scale as the guessing Daily (a round's XP follows the same score-to-XP mapping the guessing Daily uses), so a perfect day in either game is worth the same. No new XP table.
- Postcards: completing Daily Draw can earn extent postcards through the extent-postcard system (Phase 1 ships separately behind its flag). The hook: a completed Daily Draw session is an earning event of the Daily kind, drawing from the SAME Daily cap of 5 postcards per day the guessing Daily uses. The two games share the cap; playing both never yields 10. Which postcard: an extent target from that day's session, when the round met the existing earning bar; otherwise the hook simply does not fire. No earning in Practice or PvP, as today.
- Nothing here changes PvP.

## 7. Data and worker needs

New storage on the account worker, one record per player per day:

- daily_draw_sessions: profile id, local date, seed version, the 5 target ids, per-round records, total, started and completed timestamps.
- Per round: the drawing as a simplified point list (lon, lat pairs at 0.01 degree precision, capped at 800 points; a typical round is 150 to 400 points), the three component scores, and the round total.
- Size estimate: roughly 6 to 15 KB of JSON per player per day uncompressed, about 2 to 4 KB stored as compact arrays. A year of one player's Daily Draw is on the order of 1 MB. Negligible next to the postcard assets.
- Read paths: (1) my session for a date (resume and results); (2) friends' round drawings: given a date and round, return the drawing and scores for one named friend, behind the same friendship check the guessing Daily's friends results already use. No bulk endpoint that returns every friend's drawings; the chip design never needs one.
- The guessing Daily's storage and endpoints are untouched.

## 8. Open questions, with recommended answers

DECIDED 2026-12-05: Sean approved every recommendation in this section as written ("Go with all the leans and start the build"). Treat each answer below as a ruling, not a proposal. The friends view is likewise settled: the chip design (section 5, mockup 02) is the build; the two alternates were considered and passed over.

1. Does a partial Daily Draw session (3 of 5 rounds) count for the streak? Recommended: no. The streak counts completed sessions in both games today; keep one rule.
2. Should Daily Draw have its own friends results on the hub, like the guessing Daily? Recommended: no. Friends live inside the results screen (section 5); the hub stays two cards and a streak.
3. Seed version bumps: when the selection algorithm changes, old days change retroactively for anyone who has not started them. Recommended: acceptable; only started days are frozen (section 4), and seed bumps ship with pool changes, never alone.
4. What if a day's seeded targets include an extent whose postcard has not shipped? Recommended: nothing special; the postcard hook (section 6) fires only for extents with a shipped postcard, other rounds simply do not earn.
5. Should the flagship metric count unique players instead of sessions? Recommended: sessions. It measures plays, which is what the flagship slot is for; unique players would barely move week to week.
6. Does Daily Draw get a practice-style free replay of today's targets after completing? Recommended: no. The day is the day, same as the guessing Daily; Practice already offers unlimited Draw.

## 9. Implementation plan (lane-sized)

1. Worker lane (mid tier): daily_draw_sessions storage, the session write and read endpoints, and the one-friend-round-drawing read, behind the existing friendship checks. Tests against the guessing Daily's friends endpoints as the pattern.
2. Hub lane (mid tier): the hub screen replacing the Daily entry, both cards with completion states, the shared streak read, flagship order from a config value the metric job sets.
3. Daily Draw session lane (mid tier): seeding module (date plus seed version, 14-day exclusion, one-state rule), the session wrapper around the shipped Practice Draw round flow, results screen, share text. Largest lane; it should land after lane 1.
4. Friends chip lane (mid tier): the chip strip and swap on the results globe, per section 5, loading on tap only.
5. Flagship metric job (light tier): a weekly job computing trailing-14-day completed sessions and writing the flagship order config, with the 10 percent hysteresis.
6. Frontier review gate: one review of lanes 1 to 4 together before the hub replaces the live Daily entry, plus a phone walk by Sean on the real build (hub, one full Daily Draw, one chip swap) before the flag flips for everyone.
