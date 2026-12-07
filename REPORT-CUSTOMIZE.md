# Customize redesign

Captures: `shots-customize/banner-a.png` and `shots-customize/banner-b.png`, both at 390 by 700.

## A. No preview, tap to equip

The 56px live strip retains only the useful identity confirmation: seal, player name, current title, and banner swatch. A four-way tab row keeps Seal, Titles, Banners, and Ink in one Customize screen. There is no Save control. An unlocked tile equips on tap, the strip updates in place, and the selected tile briefly carries its gold check.

Banner fold count: 9 tiles are visible above the 700px fold, including three available banners and six locked examples.

Tradeoff: this gives the strongest option density and solves the repeated-save interruption outright, but a small swatch is not enough to judge the full banner and seal combination before committing.

Accidental tap: it is reversible immediately by tapping the previously equipped or another unlocked option. There is no separate undo state to manage because the selected cosmetic is the live state.

Locked options: their tile remains visible, dimmed, with the unlock condition directly below its name, such as “Earn Return Ticket” or “Reach Level 5.” This is informational only and never routes into a save flow.

## B. Collapsed preview band

The 110px identity card includes readable banner art behind the seal, name, and title. It keeps the same four tabs, immediate equip behavior, live check, and no Save control as A.

Banner fold count: 6 whole tiles are visible above the 700px fold, including the first six banner options. A third row begins below the fold.

Tradeoff: players can assess the combined identity much more confidently, but the band costs roughly one full grid row versus A. It is still materially denser than the current full preview-first flow.

Accidental tap: it is reversible immediately by selecting another unlocked option, including the original option. No undo affordance is needed.

Locked options: the tile itself carries the level or achievement condition below the name, exactly as in A. A tap can give a small refusal motion, but it does not introduce a save step.

## My recommendation

I recommend B. B preserves the emotional payoff of seeing a banner as part of the player identity while still removing every per-category Save action and keeping six real options on screen. A is the right fallback if fast browsing proves more valuable than banner legibility in playtesting.
