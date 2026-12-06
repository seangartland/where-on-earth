# Passport pages: three directions

Design directions only, against prod main 50ca941. No app code changed.
Full mockups follow once Sean picks a direction.

## What the screen is today (read from the code)

`initPassport` in `src/meta/passport.js` builds one scrolling dialog
(`.passport-screen .pp-card`, full bleed `#0b1120` at 560px and below)
in this order:

1. Sticky header row (`.pp-header-row`): "Your passport" in the
   `.logotype` face, with the fixed `.icon-close` X at top right.
2. Identity (`data-pp="identity"`, signed in only): the
   `.traveler-card.pp-id-card` (seal at 80px, LEVEL line, name, title,
   the yellow Customize pill straddling the bottom edge), then
   `.profile-xp` (`renderXpBar`, "N XP total", and the explainer line
   "Earn XP in the Daily. The closer your guesses, the more you earn."),
   then the 7-stat `.traveler-stats.pp-stats` grid, then the
   achievements preview (top 3 earned, `earned/total`, View cabinet).
3. Pack progress line (`.pp-pack-progress`: "N / M pack postcards
   collected").
4. The postcard shelf (`data-pp="dex"`): one collapsible
   `.pp-pack-head` per pack (World Capitals, World Cities, from
   `PASSPORT_PACKS`), then "Other Postcards". The Browse filter toolbar
   exists in the markup but is hidden.
5. The Sketch gallery, appended inside the shelf by
   `mountSketchGallery`.
6. Friends (`data-pp="friends"`, signed in only): friend rows on their
   banner cards, then Add friends.

Two corrections to the brief's list: extent postcards are not their own
section (an earned slot swaps to its extent card face through
`extentPostcardFor`, inside the pack grids and on the postcard detail),
and the pack progress line sits between the profile block and the
shelf. Customize, the cabinet and Add friends each open the account
sheet (`openCustomizerSheet`, `openCabinetSheet`, `openFriendsSheet`)
over the Passport; friend rows open `openFriendProfile`.

## 1. The problem

The scroll stacks three jobs that run at different speeds: who you are
(identity, level, stats, achievements: read in a glance, changes once a
day), what you have collected (the pack shelf: browsed, long, grows to
hundreds of cards), and who you play with (friends: social, reached
rarely). Today the friends list sits under every pack grid and the Sketch
gallery, so on a phone it is the farthest thing on the screen, and the
packs push the profile out of view the moment you start browsing. Pages
give each job its own height and its own scroll position, put friends
one gesture away instead of a long scroll, and make the passport metaphor
literal instead of a cover on the home tile that opens onto a generic
dark list.

The cost is reach and discoverability. A scroll shows everything to
anyone who keeps scrolling; a page hides what is not on it, so the
navigation has to be visible without explanation. Horizontal swipe also
competes with things that already move on this screen: the postcard
detail's flip, the pack placement animation (`playPackPlacement`
scrolls `passportScreen` itself, so it must land on the right page and
scroll inside it), and the OS back swipe at the left edge on iOS. And
every page needs a stable scroll container, which changes how the
sticky header and the hidden Browse toolbar's sticky sentinel behave.

What stays fixed in every direction: the identity card's contents (seal,
LEVEL, name, title, banner from the loadout), the XP bar and total, the
seven stats, the achievement data and cabinet, the pack shelf's slots,
tiers, numbering and pack placement, the Sketch gallery entries, the
friend rows, the account sheet views, the fixed X close at top right,
and the home cover tile as the way in. The directions vary only the
container and the movement between parts.

## 2. Directions

### A. The Book

Rationale: a real passport, opened: a cover, a contents page, and pages
you turn.

Page split, in order:

- Cover (opening state): full-bleed navy board reusing the home tile's
  treatment (the `.start-screen .passport` gradient stack, the inset
  `::before` gold rule at `inset: 6px` and `rgba(var(--rgb-gold),.38)`,
  the player's seal in `.passport-seal`, the spaced Oswald
  `.passport-wordmark`). Tapping the home tile plays a short open: the
  cover hinges left and reveals page 1. On repeat opens within a session
  it skips straight to the last page read.
- Contents (page 0, behind the cover's left side): a short ruled list,
  one row per page with its page number, drawn on `--mail-paper` with
  `--mail-ink` type. Rows: Holder, Postcards, Sketch, Friends.
- p.1 Holder: identity card, XP block, stats grid, achievements preview
  with View cabinet. Customize stays the straddling pill and opens the
  sheet as today.
- p.2 Postcards: pack progress line, then the pack shelf (World
  Capitals, World Cities, Other Postcards).
- p.3 Sketch: the Sketch gallery on its own page.
- p.4 Friends: friend rows, then Add friends.

Movement: horizontal swipe turns pages (scroll-snap on a horizontal
track, each page its own vertical scroller); a centered page number at
the foot ("2 / 4") in `--fs-caption` Oswald, spaced like the wordmark;
the contents page is reached by swiping right from p.1 or tapping the
page number. Why it fits: page numbers and a contents page are what a
booklet has, and they need no explanatory copy.

Styling: inside pages switch from today's dark `#0b1120` card to the
cream `--mail-paper` (already "the book's own material" per the comment
above `.start-screen .passport` in game.css), with `--mail-ink`,
`--mail-ink-2` and `--mail-gold` for text and rules. A 1px
`rgba(101,78,38,.18)` gutter shadow on the inner edge (the same ink the
`.pp-dex .pp-slot` inset uses) suggests the spine. Page heads use the
`.logotype` face at the `#pp-title` size (24px). The identity card,
stats and friend rows keep their current classes; the stats grid's
`rgba(30,78,156,.2)` hairlines already read on paper.

Cost: the most motion and the most new chrome; the contents page is a
tap most players will never need; the pack shelf on cream changes the
look of every slot's surroundings.

### B. The Sectioned Passport

Rationale: one book, four stamped sections you jump to directly, the way
a passport's visa pages are tabbed.

Page split, in order:

- Profile: identity card, XP block, stats grid, achievements preview.
- Postcards: pack progress line and the pack shelf.
- Sketch: the Sketch gallery.
- Friends: friend rows and Add friends.

Movement: a row of four stamp tabs directly under the sticky header,
inside `.pp-header-row`'s sticky band so it never scrolls away. Each
tab is a small rounded-rectangle stamp (2px `--mail-ring`-weight border,
`--fs-caption` uppercase label) that reads as inked when active (gold
`var(--gold)` border and text) and faint when not
(`rgba(var(--rgb-line),.35)`). Tap a tab or swipe horizontally between
sections. No cover, no contents page, no page numbers: the tabs are the
contents.

Opening state: the Profile section, header and tabs visible. Pack
placement opens straight to Postcards with the pack expanded, as today.

Styling: keeps today's dark `#0b1120` screen, the `.logotype` header
and the fixed `.icon-close`; adds only the tab row. The tab row gets
the `.pp-header-row.is-stuck` hairline (`rgba(var(--rgb-line),.14)`).
Section content keeps every current class and spacing.

Cost: the least passport-specific of the three, closest to a generic
tabbed screen with stamp-styled tabs; four tabs at 390px leave about
85px each, fine for one-word labels and no more.

### C. Cover and Pages (hybrid)

Rationale: the profile is the cover of the opened book and stays put;
the collections are the pages behind it.

Page split, in order:

- The cover page (opening state, not swiped away): the identity card
  set on a navy board that reuses the home tile's gradient and gold
  inset rule, then the XP block and the stats grid in gold-on-navy, then
  the achievements preview. Customize stays the straddling pill.
- Below the profile, a strip of three page edges, like the fore-edge of
  a closed book: Postcards, Sketch, Friends. Each is a full-width row
  with a count on the right (pack postcards collected, sketches played,
  friends).
- Tapping a row turns to that page: the page slides in from the right
  over the cover as its own screen, cream `--mail-paper`, with a back
  chevron at top left and the same X at top right. Postcards holds the
  pack progress line and the shelf; Sketch holds the gallery; Friends
  holds the rows and Add friends.

Movement: tap a page edge to open; swipe right or the back chevron to
return to the cover. No horizontal swipe between collection pages, so
there is no gesture fight with the postcard flip or the iOS edge swipe
beyond the one standard back.

Styling: the cover page reuses `.start-screen .passport` treatment at
screen scale (the 20px radius drops to 0 at full bleed; the gold rule
stays at 6px inset with a 14px radius, matching the tile), so the home
tile and the opened Passport read as one object. Gold type uses
`#e7bf72` as on the tile; the stats' numbers move from `#1e4e9c` to
`#e7bf72` with `rgba(var(--rgb-gold),.24)` hairlines. Page-edge rows are
48px tall like `.pp-pack-head`, drawn as stacked paper edges
(`--mail-paper` with a 1px `rgba(101,78,38,.22)` rule between them).
Inner pages are cream, matching the shelf's slot paper.

Cost: Postcards becomes one tap deeper than today's scroll for players
who open the Passport to look at cards; the cover gets visually heavier
than the current dark profile.

## 3. Recommendation

Build C, Cover and Pages.

It keeps the identity where Sean put it in the fold (the first thing in
the Passport), makes the home tile and the open Passport one continuous
object, and replaces the long scroll with three short destinations
without a swipe track. It is also the smallest change to the code that
exists: the identity block, the shelf, the Sketch gallery and the
friends block already render into separate containers
(`data-pp="identity"`, `data-pp="dex"`, `data-pp="friends"`), so each
inner page is one of those containers moved into its own pushed view,
and pack placement only has to open the Postcards page before it
scrolls.

What I would cut from Sean's sketch: Customize does not get its own
page. It is an edit action on the profile, not a place you browse, and
it already opens as a sheet over the Passport and returns to it. A page
would put an editor between the profile and the collections in the
reading order. Keep the straddling pill. I would also drop the
contents page from A in any build: in C the page-edge strip is the
contents.

The one risk: the Postcards page becomes a tap away, and the shelf is
the reason most players open the Passport today. If players open the
Passport to browse cards more than to see their profile, C adds a tap
to the most common path. Mitigation inside C: show the pack progress
count prominently on the Postcards edge and land pack placement
straight on that page.

## 4. Open questions for Sean

1. Inner pages: cream paper or the current dark? Lean: cream for the
   inner pages and navy for the cover, so the Passport has the two
   materials a real passport has.
2. Does the Sketch gallery earn its own page, or does it sit at the end
   of Postcards as it does today? Lean: its own page; it is a different
   kind of thing (drawings, not cards), and on the Postcards page it sits
   under hundreds of slots.
3. Should the explainer line under the XP bar ("Earn XP in the Daily.
   The closer your guesses, the more you earn.") survive the move to the
   cover? Lean: cut it; it is the rationale copy the clean-surface rule
   asks to remove, and the cover is better without it.
