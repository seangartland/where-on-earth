# Home screen refresh report (2026-12-05)

Brief: `BRIEF.md` (Sean, 2026-12-05). Branch `home-redesign`. Not deployed.

Screenshots at 390x844, DPR 2, signed-in returning player (30 places, 12 postcards, Level 5, 38 XP to go, 1 pack ready):

- `home-before.png`
- `home-after.png`

## Method

Designed with the vendored Impeccable skill (v4.8.2). `impeccable context` ran from the project root: no PRODUCT.md or DESIGN.md, so the incumbent CSS and assets were the design authority (its SCOPED_EXISTING_ALLOWED path for a narrow refinement). Playbook: `reference/polish.md` (refinement of an existing surface). `reference/craft-floor.md` was read immediately before the first UI edit. No structured question tool was available in this session, so the direction was inferred from the brief alone. The detector (`impeccable detect`) ran once over the changed files. It reported one pre-existing finding, `.pack-flip-back::before` on the pack screen, which is outside this scope and was not touched.

## Treatment choices

### Button grid (Daily, Packs, Practice)

The triptych over one continuous globe image is the incumbent identity, so it stays. The refinement:

- One 20px radius, shared with the Passport card below, replacing 18px on the panels and 18px on the card.
- The gutter goes from 8px to 10px. The slice math already reads `--pg`, so the three slices still line up as one picture.
- The old 1px lavender border (left over from the earlier pill buttons) is gone. In its place, a neutral 14% white hairline with a 20% top light is drawn over the image by a `::after` layer, so the edge reads on both bright ice and dark ocean.
- An offset soft shadow (`0 10px 22px`) lifts each card off the globe.
- The label area has slightly more room (32px fade, 12px sides, 3px name-to-status gap).
- New states: a visible keyboard focus ring (the same cyan the Passport card already uses), and a 2px lift on hover on pointer devices only. Press-to-shrink is kept on every device.
- No frosted glass on the labels. The craft floor lists blur used as decoration as a default to refuse, and the existing scrims already keep the labels readable.
- All tap targets are at least 48px. The panels are 225px tall, the Passport card is 185px, and the identity block is at least 48px.

Labels, order, destinations, gold-state logic, the pack token pill, and the refill bar are unchanged.

### Passport card as a passport cover

- **Cover board:** deep navy (`#1b3a78` to `#0b1c43`), from the logotype's own `#1E4E9C` family, so the game's navy-and-gold identity carries over. It has a faint 45° grain and a soft sheen at the top left, both at very low alpha.
- **Foil:** an inset 1px gold rule 6px inside the edge, like the border blocked into a cover. A gold globe emblem (authored inline SVG, one stroke weight) with a 1px pressed shadow.
- **Cover text:** `PASSPORT` in Oswald 700, the project's self-hosted condensed face, at 12px with 0.34em tracking, in foil gold. Leading padding equal to the tracking keeps it optically centered.
- **Layout:** centered like a real cover. Emblem, then wordmark, then the existing `30 places · 12 postcards` count, then the recent stamps. One gold chevron, vertically centered on the right, is the single tap cue.
- It keeps the grid's width and radius, so it sits as the fourth card of the set. The whole card is still the Passport button (`role="button"`, Enter/Space, `aria-label` unchanged).

The only copy change is the visible word "Passport", which the cover treatment requires.

### Centered seal

- The player's seal (60px, unchanged loadout rendering) now heads the start screen, centered above the logotype.
- The player name sits under it, centered. The chevron is positioned absolutely, so the name itself stays on the center axis.
- Under the name, a 196px XP bar has `Level 5` at its left end and `38 XP to go` at its right end, so the two flank the center symmetrically.
- The whole block is one profile button with the same label, keyboard handling, and `openTravelerProfile` call as before.
- Signed out, the block is hidden, exactly as the old XP row was.

What is shown, compared with before:

- **Seal, level, XP-to-go, and the XP fill:** all present, as before.
- **Name:** this is new on the home. Before, it appeared only as the seal's initials. The brief asks for the name next to the seal, so it is now shown, read from `profile.displayName`.
- **Streak:** unchanged, and therefore not on screen in this state. On the current home, `.start-screen.has-passport .streak` hides the streak line whenever the player has a passport (2026-11 cleanup rule), and that is still the case. It still shows for first-run players exactly as before. Bringing it back for returning players would reverse a deliberate earlier ruling, so I left that rule alone. Say if you want the streak under the level line.

## Files changed

- `src/meta/passport.js`: the cover emblem and wordmark markup on the home card. The profile row moves out of the card into a new centered `.home-id` block, prepended to `#start-screen`. `refreshHomeProgression` also fills the name.
- `src/styles/game.css`:
  - The home panel refinements, scoped to `.home-panels`.
  - The Passport cover, scoped to `.start-screen .passport*`, plus the new `.passport-cover` and `.passport-emblem` rules.
  - A max-width 360px rule for the stamp size.
  - The `.home-id` identity block.
  - Removed: the now-orphaned `.passport-xp*` rules, and the superseded dark-glass card background.
  - No Daily hub selectors were touched.
- `test/passport-summary.test.mjs`, `test/ui-fixes-ef.test.mjs`: these tests pinned the old in-card XP row. They now assert the cover wordmark, the separate `home-id` profile button, and the 60px seal on it.

## No-overflow verification

The capture harness is `.view/home-shot.mjs` in the workdir (Playwright, VM Chromium, local file routing, mocked progression API). It loads the real home and measures:

- `document.documentElement.scrollWidth` and `body.scrollWidth` against the viewport width.
- Every element under `#start-screen` whose box extends past either viewport edge.

| Width | scrollWidth | Elements past an edge | Seal center |
|---|---|---|---|
| 320 | 320 | none | 160 (centered) |
| 375 | 375 | none | 188 (centered) |
| 390 | 390 | none | 195 (centered) |
| 430 | 430 | none | 215 (centered) |

The signed-out state at 390 was also checked: scrollWidth 390, no element past an edge, and the identity block hidden.

The first look at 320px showed two defects: the stamp row touched the inset foil rule, and the count line crowded the chevron. Both were fixed (34px stamps at 360px and below, 24px side padding on the count), and the second look was clean. No page errors in any run.

## Tests

`node --test test/*.mjs` after the final change: **332 tests, 329 pass, 3 fail.**

Pre-existing failures:

- The 3 sharp image-mirror tests: `image-mirror-transcode`, `image-mirror-upload`, and `image-mirror-verify-image`. These fail identically on the untouched base (331 tests, 328 pass, 3 fail).
- The drake `extent-aware-scoring` failure the brief anticipated did not occur in this clone. That test passes on both base and branch.

No new failures. The one extra test is the new home-id assertion.

Side effect to know about: running the suite rewrites `assets/draw-targets.json`. That change was reverted and is not in this commit.
