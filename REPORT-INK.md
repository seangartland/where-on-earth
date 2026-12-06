# Draw ink colors

Final palette: ink-pink `#FF4D8D`, ink-orange `#FF8A3D`, ink-gold `#FFC93D`, ink-blue `#3D7BFF`, ink-violet `#9D6BFF`, ink-lime `#8CE83D`, and ink-red `#FF3B30`. No starting hexes changed. Their hue/lightness differences keep thin strokes distinct, and each has sufficient contrast against the globe's desert, ocean, and land imagery at phone size.

Checked colors: Draw's truth outline is country outline `#B9F7FF` in `src/globe/outlines.js`; the globe coastline border is `#7FD2F4` in `src/globe/surface.js`. No palette color is close to either cyan.

Ownership: pink, orange, and gold are immediate; blue is Level 5; violet is Level 10; lime requires `sharp-eye`; red requires `around-the-world`.

The customizer persists `outlineId` through `POST /v1/progression/loadout`. This required an account-worker change, not a pvp-worker change: migration `0010_draw_ink.sql` adds `profile_loadouts.outline_id`; validation and profile response were extended in `account-worker/src/friends.js` and `account-worker/src/progression.js`.

Render sites rerouted: the SVG path, closing ribbon, and start marker in `src/game/draw-interaction.js`, plus completed-loop fill in `src/modes/draw-mode.js`, use `src/game/draw-ink.js`. The helper resolves saved loadout, then `woe-draw-ink`, then pink; profile loading syncs the mirror and selecting an outline updates it.

Verification: all changed JavaScript files pass `node --check`; targeted client tests pass (10/10), including the new palette, ownership, and fallback tests. The full root command ran 316 tests: 313 passed; 3 image-mirror tests could not load the pre-existing missing `sharp` dependency. The account-worker test run passed the new outline test; one unrelated invite-preview assertion expects retired `og-v3.png` while the code emits `og-v4.jpg`. Conflict-marker and whitespace checks pass. No deviations.
