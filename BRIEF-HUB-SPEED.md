# Brief: the Daily hub must load near instant

Workdir: this clone, branch `hub-speed`. Zero em dashes
anywhere, including code comments and UI copy.

Sean's field report (2026-12-07 12:25 PT): similar to the
Passport, the Daily container takes some time to load its
contents. It should be near instant.

Measure before you fix. In the capture harness (the
game.local Playwright pattern used by the other lanes; copy
one from a sibling workdir such as
~/workspace/map-game/woe-customize-design/shots-customize/capture-real.mjs),
open the Daily hub and record the timeline: what renders
immediately, what each later content piece waits on (which
fetch, which await chain), and when the hub reaches its final
state. The hub code is src/modes/daily-hub.js with
daily-game.js and daily-draw.js behind it; the account API is
https://api.where-on.earth (flagship config, friends, session
state are the likely network waits). Name the actual waits
with numbers in the report, including a run with realistic API
latency injected (a few hundred ms per call) so serial
waterfalls show up as the seconds Sean sees.

Fix principles:
1. The hub's structure and everything knowable locally (the
   two game cards, today's played state from the local
   stores, the streak) render IMMEDIATELY on open, without
   waiting on any network call.
2. Network-fed pieces (flagship ordering, friends state,
   server session state) fill into RESERVED slots whose size
   and position are final from the first paint, so nothing
   pushes content down when they land (same rule as the
   Passport fix running in parallel; do not conflict with it,
   it touches sheet.js and passport.js, you touch the hub).
3. No serial waterfall where calls are independent: fire them
   in parallel, and never let a slow or failing call block the
   hub (a failed fetch leaves the local state standing).
4. Cache what is stable within a day (the flagship answer, for
   example) in the local store with a sane freshness window,
   so repeat opens in a day do not refetch it.

Acceptance, measured in the harness with the latency
injection ON: the hub's final layout is on screen at first
paint, and content-complete time is reported before and after.
Captures in the FOREGROUND in shots-hub-speed/: the hub at
first paint and completed, before and after if practical.

Deliverables: the fix committed in phases on this branch and
pushed to the github remote (if the sandbox blocks git
writes, leave the tree complete and say so),
REPORT-HUB-SPEED.md with the measured waits, what changed,
and the before and after timings. Full suite: only the 3
pre-existing sharp failures acceptable. Do not merge or
deploy; the check-back does that.
