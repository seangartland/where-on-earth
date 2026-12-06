# Daily flagship metric

Context: the Daily hub shows Pin and Sketch. DESIGN-DAILY.md (in this workdir) rules the flagship slot: whichever game earns more completed sessions over the trailing 14 days takes the top slot, evaluated at the Monday reset, flipping only on a lead of at least 10 percent, global not personalized, and Pin stays flagship until 14 days of data exist.

Deliverables:
1. A worker-side computation of completed sessions per game over the trailing 14 days (Pin sessions from the canonical daily data, Sketch sessions from daily_draw_sessions), exposed so the hub can read the current flagship (an endpoint or a stored config the existing daily read already returns; pick the shape that fits the codebase and say why in the report).
2. The hub consumes it: card order follows the flagship, defaulting to Pin on any read failure, missing data, or fewer than 14 days of history.
3. The Monday evaluation and hysteresis applied in the computation, not the client.
4. Tests for: Pin default under 14 days, flip only at a 10 percent lead, no flip inside the hysteresis band, fallback to Pin on error.
5. REPORT-FLAGSHIP.md in this workdir, including how the Monday evaluation is triggered in production (if the worker has no scheduler surface, say so plainly and ship the computation so a trigger can call it). Commit and push branch daily-flagship-metric. Do NOT deploy; the check lane merges and deploys.

Zero em dashes anywhere.
