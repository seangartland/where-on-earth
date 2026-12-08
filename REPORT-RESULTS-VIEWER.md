# Report: post-game Sketch round viewer, gallery far-miss framing, stored-drawing audit

Branch `results-round-viewer`. Brief: `BRIEF-RESULTS-VIEWER-OPUS.md`.

## Result

- **Results screen.** Daily results rows are now buttons (chevron, press state). Tapping one opens that round on the globe: your stored drawing against the true outline, the round's Location, Shape, and Size scores, and the friend chips for that round. Tapping a friend's chip swaps in their drawing and scores. **Back to results** returns to the list.
- **Passport gallery.** A round drawn far from its target no longer shrinks to an empty tile. The true outline stays readable, and the drawing sits in its own dashed panel on the side where it landed.
- **POST count across the whole review flow: 0.** This was measured by the harness, which counts every non-GET request to `api.where-on.earth`. It covers a signed-in pass and a signed-out pass.
- **Full suite:** `node --test test/*.test.mjs` gives 445 tests: 442 pass, 3 fail. The 3 failures are the pre-existing sharp ones (`image-mirror-transcode`, `image-mirror-upload`, `image-mirror-verify-image`). The baseline before this change was 433 tests with the same 3 failures, so this branch adds 12 tests.

## The root cause that made stored drawings unreliable on the globe

`renderStoredDrawPath` (used by the friend chips) placed the drawing on screen once, at call time. The frame loop's `refreshDrawPreview` re-placed only the live stroke (`completed`), and it did so every frame in `draw-reveal` mode. Two consequences:

1. **Live reveal friend chips:** tapping a friend's chip changed the score and reframed the camera. On the very next frame, though, the ink was overwritten with your own stroke. **The friend's drawing never actually stayed on screen.**
2. **Any stored drawing shown while the camera moves:** the path stayed stuck at its starting screen position while the globe flew to the target.

Fix (`src/game/draw-interaction.js`): the stored drawing is now tracked as `storedVectors`. In `draw-reveal` it takes precedence over the live stroke and is re-placed every frame. `clear()` (each new round) and `endDrawInteraction()` reset it. The harness proves this: nudging the camera moves the friend's path, and the path never reverts to your own.

## What changed

| File | Change |
|---|---|
| `src/game/draw-interaction.js` | `storedVectors` re-placed every frame (fix above). `renderStoredDrawPath` applies the submitted-ink look itself. New `beginDrawReview({ clue, round })` shows the round header without drawing controls or the guidance line, and clears any leftover live stroke. |
| `src/modes/draw-mode.js` | `resultRow`/`renderResultRows` build the rows in one place, for both the results screen and the friend-totals swap. `openRoundViewer(slot)` and `closeRoundViewer()` reuse the reveal screen (`#draw-reveal`, `#draw-reveal-friends`, `#draw-next` relabelled **Back to results**). `mountRoundFriends(entry)` is now the single chip mount shared by the live reveal and the viewer; `mountDrawFriendChips` is called in exactly one place. Live results entries now carry `points`. |
| `src/modes/daily-draw.js` | `openDailySketch` passes each stored round's `points` in its results entries. This works signed in and local-only. |
| `src/meta/daily-sketch-gallery.js` | New tile layout `sketchTileLayout` (replaces `sketchDrawingViewport`). Tiles look targets up by `round.slot`. |
| `src/styles/game.css` | Row button style (5 lines) and the dashed far-miss panel (1 rule, next to the existing gallery rules). This is the only change outside the gallery module for part B, because the gallery's styles already live in this file. |
| `test/results-round-viewer.test.mjs` | New: 7 tests (details below). |
| `test/daily-sketch-gallery.test.mjs` | 5 new layout tests and the slot test. The viewport test was rewritten for the new layout. |
| `test/draw-mode.test.mjs` | One test renamed: the globe-local decode it guards now lives in the results entry. |
| `scripts/capture-results-viewer.mjs` | Capture harness. |

### A. Post-game round viewer (details)

- **Rows and wiring.** Rows are tappable only for the player's own Daily session. A single click listener on `#draw-result-list` opens `openRoundViewer(Number(row.dataset.slot))`.
- **No side effects.** The viewer only paints the round. It never calls `onRound`, `onResults`, a session save, the streak, XP, or postcards, and Back does not re-run `showResults`.
- **Friend totals stay plain.** When the results-screen friend totals chip swaps a friend's day in, those rows are the friend's and are not tappable. Switching back to **You** restores your tappable rows.
- **Round names for friends.** Rows with no target now fall back to the day's target name. Before, a friend's swapped-in totals read "Round 1…Round 5"; they now read "Italy 849, Japan 782…" (capture 07).
- **Friend chips use the played slot.** They now use `entry.slot` instead of `results.length - 1`. The old value gave the wrong slot whenever a healed session had a gap in its played slots.
- **Late friend lists are dropped.** A friend list that arrives after the player has moved on is no longer mounted.
- **Practice rows: unchanged** (plain text, not tappable), as the brief directs.
- **Back control (judgment call).** It reuses the reveal header's primary button, labelled **Back to results**, in the same spot as **Next round**. The top-right X in that header already means "go home", so a second X for "back" would be ambiguous.

### B. Gallery far-miss framing (design)

The tile is a 100×70 local map with longitude scaled by cos(latitude), so shapes keep their real proportions. The old tile stretched longitude and latitude independently and distorted every shape. Drawings that cross the antimeridian are unwrapped, so the tile never spans the globe the long way.

- **Overlay**, when both shapes would fill at least 20% of a shared frame: the drawing sits on top of the outline in one projection. This is the common case: four of the five capture rounds.
- **Apart**, when either shape would be a speck: the true outline gets most of the tile, and the drawing gets a dashed panel on the east or west side, matching where it landed. Both use the truth's scale, except that neither shape shrinks below 60% of its own panel. The dashed panel is the honest cue that the drawing is not where it is shown.
- **Accessible label.** It says "landed about 12,591 km away" for a true miss, or "at a very different size" when an oversized drawing overlaps the target.
- **Measured in the capture (rendered px at 390 wide):** for the Japan far miss (drawn over southern Africa, 12,591 km away), the truth renders at 20×19 and the drawing at 16×15. Both are visible and recognisable (capture 05b).

## C. Surface audit

| Surface | Verdict |
|---|---|
| Live reveal friend chips (`mountRoundFriends` during play) | **Fixed here.** The friend's ink was overwritten by your own stroke on the next frame; it now stays and follows the camera. Chip, score, and selection behaviour are otherwise unchanged, and the shared mount now uses the correct slot. Verified by tests and by the same code path in the viewer captures, **not** by a capture of live drawing (the harness does not draw strokes). |
| Results totals friends summary (`mountDrawFriendSummary`) | **Works, small fix here.** A friend's rows now show target names instead of "Round N", and your own rows become tappable again when you switch back to **You** (capture 07 and harness log). |
| Results round viewer (new) | **Works** (captures 01–04, 06, 08). |
| Daily hub Review of a completed day | **Works, no regression.** Review landed on the completed results with 0 POSTs, both signed in (server-only row) and signed out (local-only row). **Pre-existing label race (not changed):** on a signed-in device with no local copy, the Sketch card can briefly read **Play**. The hub draws from local data before the server read lands, and 3 of the 6 signed-in runs I logged read "Play". Tapping it still opens the completed results with 0 POSTs. |
| Passport Sketch gallery | **Fixed here:** far-miss tiles, shape proportions, antimeridian, and target lookup by slot. **Still broken, not changed:** a signed-out player sees the empty state even with completed local days, because `fetchSketchSessions` returns `[]` without a token. Fixing it needs a local-sessions reader in `daily-draw.js`, which is outside this brief's gallery-only scope. Recommended as a follow-up. |
| Friend profile / other players' Sketch views | **None exist.** I grepped `src` for every stored-drawing renderer and friend Sketch read; the only consumers are the four surfaces above. |

**Open item for Sean:** in the round viewer, a far-miss round frames the **true outline** (capture 06: Japan). The drawing (over southern Africa) is off-screen. This is the shared reveal framing, which deliberately keeps the target in view when a drawing is very far away (`opposite-side drawing uses the target-favored frame` in `test/draw-mode.test.mjs`). I left it unchanged, because changing it would also change the live reveal. If you want the viewer to show far drawings too, the smallest option is a wider frame for the viewer only. That is a design call, so it is not built.

## Acceptance captures (390×844)

All are in `shots-results-viewer/`, with the full run log in `shots-results-viewer/run-log.txt`.

1. `01-results-tappable-390x844.png`: results with five tappable rows (chevrons), plus the **You** and **Maya** totals chips.
2. `02-viewer-own-drawing-390x844.png`: Italy, own drawing against the true outline, score 904 (372 / 301 / 231), chips **You 904** and **Maya 849**.
3. `03-viewer-friend-swapped-390x844.png`: Maya's chip selected; her drawing swapped in, score 849 (355 / 280 / 214).
4. `04-back-at-results-390x844.png`: back on results; viewer closed, globe ink cleared, rows still tappable.
5. `05-passport-gallery-390x844.png` and `05b-passport-gallery-entry-zoom.png`: the same day in the Passport gallery. The Japan far-miss tile shows the outline and the drawing in its dashed west-side panel.

Extras:

- `06-viewer-far-miss-round-390x844.png`: the far-miss round in the viewer (see the open item above).
- `07-results-friend-totals-390x844.png`: Maya's day swapped into the totals, with named rows that are not tappable.
- `08-signed-out-viewer-390x844.png`: a signed-out, local-only session's viewer (Madagascar), showing the drawing and the existing empty-friends line with the invite link.

## Harness

`node scripts/capture-results-viewer.mjs`, run in the foreground. It uses the game.local pattern with `api.where-on.earth` mocked.

**Seeded data.** A completed Daily session in the production server row shape. The five drawings are derived from the real silhouettes (decimated, scaled, shifted, and wobbled), then rounded to 0.01° as `normalizeDrawing` stores them:

- Italy, Madagascar, Iceland, and Peru are near rounds.
- Japan is the far miss, drawn over southern Africa with Location 0.
- One friend, Maya, played the same day. `/v1/daily/draw/friends` and `/v1/daily/draw/friend-round` are mocked in the worker's response shapes.

**What it checks:**
- that the camera actually arrives at the solver's view (truth centroid on screen at about (195, 305) for every round);
- that the friend's path differs from yours, follows a camera nudge, and does not revert;
- the Back state;
- the rendered tile sizes in the gallery;
- the POST count.

**Harness limits:**
- Software WebGL renders only a few frames per second, so waits run on the app's own clock (`state.elapsed`), not on wall time, and the capture uses device scale factor 1. My first runs at scale 2, with wall-clock waits, captured the camera mid-flight and briefly looked like a framing bug. Measuring `state.elapsed` showed only 18 frames had rendered.
- The harness does not play a live round, so the live reveal is covered by tests, not by a capture.

## Tests added

- **`test/results-round-viewer.test.mjs`.** These read the real source, the same way `draw-mode.test.mjs` does, because `draw-mode.js` imports three and cannot load under node. They check:
  - Daily rows are buttons with their slot; practice rows and friend rows are plain.
  - The row click opens the viewer for that slot, and Back closes it.
  - The viewer paints through the shared `renderRoundDrawing`, `renderRoundScores`, and `mountRoundFriends` functions, and `mountDrawFriendChips` has exactly one call site.
  - Opening the viewer, closing it, the chip mount, and the drawing renderer contain no save, streak, XP, postcard, or completion calls.
  - The chip mount uses the played slot.
  - Daily results entries carry the stored points.
  - The stored path takes precedence over the live stroke and is reset on clear and end.
- **`test/daily-sketch-gallery.test.mjs`** runs the real layout function:
  - A near drawing overlays.
  - A drawing on another continent goes apart, with the panel on the correct side for both west and east misses, both shapes above legibility minimums, and everything inside the tile.
  - An oversized overlapping drawing is labelled as a size mismatch.
  - An equatorial square stays square.
  - An antimeridian drawing overlays its target.
  - Tiles look targets up by slot.

## Housekeeping

Every full suite run rewrites `assets/draw-targets.json` (it reproduced on the final run) with a new `generatedAt` and otherwise identical content; I checked this with a JSON comparison. I did not identify which test writes it. I restored the file so it is not part of this change.
