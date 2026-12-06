# Daily Sketch friends-list endpoint

Context: the Daily hub (Pin and Sketch) is live. Lane 4 shipped friend chips in the Sketch results (REPORT-DAILY-FRIENDS.md, in this workdir, is the contract) but there is no worker endpoint listing which friends completed today's Sketch, so the chips render their empty state. DESIGN-DAILY.md (in this workdir) is the design. Build the missing endpoint and wire the chips to it.

Deliverables:
1. Account worker: GET /v1/daily/draw/friends?date=YYYY-MM-DD returns the signed-in player's confirmed friends who have a completed Sketch session for that date, with exactly the fields the lane 4 chip contract needs (friend identity for the seal initial and name, per-round scores, session total). Friendship gating matches the existing friend-round endpoint. Unauthenticated returns 401. Friends without a completed session that date are excluded; non-friends are excluded even if they played.
2. Client: point the lane 4 chips data source at this endpoint where it currently falls back to the empty state. Empty list still renders the designed empty state.
3. Tests: worker tests for 401, non-friend excluded, friend without session excluded, friend with session included with correct scores; a client contract test that the chips consume the endpoint shape.
4. Deploy the account worker with the repo's established worker deploy path and verify GET /v1/daily/draw/friends answers 401 unauthenticated.
5. REPORT-FRIENDS-ENDPOINT.md in this workdir; commit and push branch daily-friends-endpoint. Do NOT deploy the site; the check lane merges and deploys.

Zero em dashes anywhere.
