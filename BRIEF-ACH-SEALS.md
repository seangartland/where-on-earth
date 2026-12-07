# Brief: rebuild the achievement badges on the Passport seals system

Workdir: this clone, branch `ach-seals-build`. Zero em dashes
anywhere, including code comments and UI copy.

Sean picked system C, Passport seals (2026-12-07), from the
design lane in ~/workspace/map-game/woe-ach-icons-design
(MOCKUP-ACH-ICONS.html and REPORT-ACH-ICONS.md there; read the
C section before building). Replace the shipped bespoke glyph
set in src/meta/achievement-badges.mjs (and wherever the
Passport Achievements page renders badges) with the seal
system:

1. Every badge is a passport stamp seal: a circular stamp
   ring, the category carried by ring color and style, the
   achievement carried by a short monogram (one or two
   letters) plus a tier value chip where the achievement is
   part of a ladder (1, 25, 100 style).
2. MONOGRAM UNIQUENESS PASS (the design capture collided):
   assign monograms across ALL current definitions so no two
   achievements share a monogram within a category ring, and
   prefer globally unique monograms; where two names genuinely
   collide, differentiate with the second word's initial or a
   numeral. List the final assignment table in the report.
3. Earned seals in navy and gold on the cream page; unearned
   flat gray, same as today. The secret pair (perfect-itinerary,
   around-the-world) unearned stays a blank seal: ring only, no
   monogram, labeled SECRET, and the modal keeps hiding name,
   condition, and unlocks until earned.
4. The modal keeps its three states and the Unlocks rule
   (shown only where the reward is non-null); the big badge in
   the modal is the seal at large size.
5. Scaling rule, enforced in code shape: the badge renderer
   takes (category, monogram, tierValue, earned, secret) and
   nothing achievement-specific; adding a future achievement
   is a data row plus a monogram, no new drawing code. Keep
   the renderer in the existing shared module so the friend
   profile achievement lists can adopt it later (do not change
   friend profiles in this lane).
6. Tests ship with the change: monogram uniqueness across the
   live definitions, the renderer carrying no per-achievement
   branches, secret seal blankness. Full suite: only the 3
   pre-existing sharp failures acceptable.
7. Captures in the FOREGROUND in shots-seals-build/: the full
   grid at 390 and one earned modal; view them yourself before
   reporting and say honestly whether the seals read cleanly
   at grid size.
8. Commit in phases on this branch and push to the github
   remote (if the sandbox blocks git writes, leave the tree
   complete and say so). Write REPORT-ACH-SEALS.md with the
   monogram table, test results, and the capture verdict.
   Do not merge or deploy; the check-back does that.
