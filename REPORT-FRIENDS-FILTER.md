# Friends results filter report

Changed `src/modes/daily-draw-friends.js` in the Sketch post-match results
render path: `mountDrawFriendSummary` now renders only server-returned friends
whose `played` state is true. The round strip already renders only friends with
a result for that round. When no friend played, the results render the existing
empty line. Pin results already build rows from submitted friend pins, so
unplayed friends are absent there without a change.

Changed `test/daily-draw-friends.test.mjs` to cover a played friend appearing,
an unplayed friend being absent, and the no-played-friends empty state.

Verification: `node --test test/daily-draw-friends.test.mjs` passed. The full
`node --test test/*.test.mjs` run passed 77 tests and had the three accepted
pre-existing failures in the image-mirror Sharp tests because `sharp` is not
installed.

Git commit and push were blocked because this sandbox mounts `.git` read-only.
