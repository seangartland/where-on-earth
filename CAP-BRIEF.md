# Build brief: the largeness rule for the Draw pool (2026-12-05)

Base: current prod main, branch draw-oversize-cap. Commit here, do NOT push or deploy. Zero em dashes.

## Sean's ruling (2026-12-05)

Oversized Draw targets are excluded by a general rule, not by name: any target whose drawable area exceeds Russia's (about 17.1 million km2) is ineligible for the Draw pool. Russia itself was previously excluded by an editorial name check; the Soviet Union (22.19M km2) and the Mongol Empire (27.89M km2) entered the pool through the wave-2 empires because no general cap existed. Both stay in assets/extents.json and in the guessing game; this change affects Draw eligibility only.

## The change

In build/make-draw-targets.mjs, implement the cap as a named constant with a comment citing the rule (the Russia standard, Sean 2026-12-05): a target whose drawable area (the same area measure the builder already uses for eligibility, the main-component area after the 85 percent rule) is greater than 17,100,000 km2 is marked ineligible with a clear exclusion reason naming the cap. Keep the existing editorial exclusion working for Russia the country if it is still needed for the record to be absent or ineligible; the general rule is the governing mechanism from now on. Do not change any other eligibility rule (floor, main-part share, bounding cap).

Regenerate assets/draw-targets.json and assets/draw-targets-small.json with the existing builder path. Verify the diff: exactly the targets above the cap change eligibility (expect soviet-union and mongol-empire, and nothing else; if any other target crosses the cap, name it in the report). Add a builder test asserting the cap behavior (a synthetic over-cap target is excluded, an under-cap one is not, and the two named empires are ineligible in the regenerated pool). Full suite node --test "test/*.mjs" passes. Grep for conflict markers; node --check changed JS.

Report (REPORT-CAP.md): the constant and where it sits, the eligibility changes with areas, the new eligible pool count, suite counts.
