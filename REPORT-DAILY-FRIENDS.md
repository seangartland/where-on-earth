# Daily Sketch friends chips report

## Built

- Added `src/modes/daily-draw-friends.js`, a self-contained Sketch results module.
- Round chips pin **You** first and sort completed friends by round score descending, then completion time, preserving input order for exact ties.
- Friend drawings are fetched only after that friend's chip is tapped from `GET /v1/daily/draw/friend-round`; the active chip shows `Loading…` while it waits.
- Tapping the same friend or **You** restores the player's points and component scores. The module calls one drawing callback at a time, so it cannot overlay drawings.
- Added the required quiet empty line and an invite-action hook when a round has no completed friends.
- Added a matching totals-row module (`mountDrawFriendSummary`) using the same selection behavior for the five-round list supplied by the results screen.
- Added horizontal chip-strip styling to `src/styles/game.css`.

## Lane 3 integration point

Lane 3 should call `mountDrawFriendChips` after it has mounted the selected round's globe and component card. Pass:

```js
mountDrawFriendChips({
  host: roundFriendsHost,
  date: session.date,
  slot,
  ownRound: session.rounds[slot],
  friends: completedFriendRoundSummaries,
  renderDrawing: (points) => resultsGlobe.showDrawing(points),
  renderScores: (round) => componentCard.render(round),
  onInvite: openExistingInviteAction,
});
```

`friends` must contain only the completed friends visible to the results view, with `friendId`, `displayName`/`seal`, `completedAt`, and `rounds: [{ slot, total }]`. The module intentionally does not discover or preload friend drawings; it uses the existing one-friend worker route only on tap. For the totals screen, mount `mountDrawFriendSummary` beside the header total and have Lane 3 provide `loadFriendSession` and `renderSession`.

## Files changed

- `src/modes/daily-draw-friends.js`
- `src/styles/game.css`
- `test/daily-draw-friends.test.mjs`
- `REPORT-DAILY-FRIENDS.md`

## Verification

- `node --check src/modes/daily-draw-friends.js`
- `node --check test/daily-draw-friends.test.mjs`
- `node --test test/*.test.mjs`: 61 passed; 3 known pre-existing image-mirror failures because `sharp` is not installed (`transcode`, `upload`, and `verify-image`).
