# Brief: rebuild Customize as one tap-to-equip screen (Option A)

Workdir: this clone, branch `customize-build`. Zero em dashes
anywhere, including code comments and UI copy.

Sean approved Option A from the design lane (MOCKUP-CUSTOMIZE.html
and REPORT-CUSTOMIZE.md in this workdir; his thumbs up on the
presentation, 2026-12-07). Rebuild the Customize flow
(renderCustomizer in src/account/sheet.js and the Draw ink
cabinet) to match concept A:

1. ONE screen for all four kinds: Seal, Titles, Banners, Ink,
   switched by a tab row. No per-kind screens, no navigation
   between kinds.
2. NO Save button anywhere. Tapping an unlocked option equips
   it immediately and persists it through the same write path
   the current Save uses (find it and reuse it; the identity
   and ink state must land exactly where the old flow put
   them, so the Passport, friend profiles, and Draw surface
   keep reading the same fields).
3. The big preview is GONE. In its place, the slim equipped
   strip from the mockup (about 56px): small seal, name,
   current title, current banner swatch. The strip updates in
   place on every equip. The Ink tab's strip equivalent shows
   the current ink color chip.
4. Options grid starts immediately under the tabs. Equipped
   tile carries the gold check and ring from the mockup.
   Locked tiles show their unlock condition (level or
   achievement) and do not equip on tap.
5. Keep the entry and exit as they are today: Customize opens
   from the Passport cover pill, closes with the compact X at
   top right, and returns to the Passport, which must reflect
   the new identity when it reopens (it reads the same state,
   so verify rather than assume).
6. Centralize: the four kinds render from one shared grid and
   tile component driven by the IDENTITY_CATALOG data, not
   four copies. If the current code already shares, keep the
   sharing; do not add per-kind renderers.
7. Tests ship with the change: equip persists without any
   save step, switching tabs does not lose an equip, locked
   tiles do not equip, the strip reflects the latest equip.
   Full suite: only the 3 pre-existing sharp failures
   acceptable.
8. Captures in the FOREGROUND in shots-customize-build/: the
   Banners tab and the Ink tab at 390x700 (options visibly
   starting high, 9 banner tiles above the fold), viewed by
   you before reporting.
9. Commit in phases on this branch and push to the github
   remote (if the sandbox blocks git writes, leave the tree
   complete and say so). Write REPORT-CUSTOMIZE-BUILD.md.
   Do not merge or deploy; the check-back does that.
