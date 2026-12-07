# Brief: redesign the Customize screens (design only)

Workdir: this clone, branch `customize-design`. DESIGN ONLY:
no app code changes. Zero em dashes.

Sean's complaint (2026-12-07), verbatim in substance: the
Customize screens (banner, seal, title, ink) are clunky. The
flow makes the player select an option and SAVE on each screen
for it to stick; changing two or three things means saving
after each one. The preview takes most of the space, the
options start below the fold, and there is little room to see
the options. His question: maybe lose the preview?

Read the current implementation first (renderCustomizer in
src/account/sheet.js, the IDENTITY_CATALOG kinds Seal, Titles,
Banners, and the Draw ink colors in the cabinet) so the
mockups redesign the real screens, at 390px, in the game's
dark navy and gold identity.

Deal TWO options as captures of the Banner screen (the one
Sean named), each also showing how the same pattern covers
Seal, Titles, and Ink:

A. No preview, tap to equip. The big preview is gone. A slim
   equipped strip at the top (small seal, name, current title,
   current banner swatch, about 56px tall) shows what is live.
   Options fill the screen from the top as a grid. Tapping an
   option equips it immediately: no Save button anywhere, the
   strip updates in place, a brief equipped check shows on the
   tile. Switching kind (Seal, Titles, Banners, Ink) is a tab
   row under the strip, so all four kinds are one screen, no
   navigation and no saves between them.
B. Collapsed preview band. Same tap-to-equip and one-screen
   tabs as A, but the strip is a half-height identity card
   (about 110px) that still shows the banner art at a readable
   size, for players who want to see the combination before
   committing. Options start higher than today but lower
   than A.

For each option: the capture, how many option tiles are
visible above the fold at 390x700 (count them), and the honest
tradeoff. Also state, for both: what happens on an accidental
tap (equip is reversible by tapping another option; there is
no undo problem), and where a locked option shows its unlock
condition (level or achievement) without a save flow.

Deliverables: MOCKUP-CUSTOMIZE.html, captures in
shots-customize/ (run the harness in the FOREGROUND and view
them), REPORT-CUSTOMIZE.md with the fold counts and your
recommendation labeled as yours. Commit and push to the
github remote.
