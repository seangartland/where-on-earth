# Brief: mock up Passport direction C, Cover and Pages, with a lean cover

Workdir: this clone (the directions live here in
DIRECTIONS-PASSPORT-PAGES.md; read direction C in full first).
Faithful mockup mode: the mockup reuses the game's real styles,
tokens, and components from src/styles/game.css and
src/meta/passport.js at this commit. Sean picked direction C on
2026-12-06. This lane builds the mockup only; no app code changes.

Zero em dashes anywhere.

## Sean's amendment to direction C (2026-12-06, binding)

The cover as dealt carries too much: identity card, XP block, the
7-stat grid, the achievements preview, the Customize pill, and the
three page edges. A cover should not scroll, and that stack will not
fit a phone screen without scrolling. So the mockup's cover is
LEAN, and the overflow gets a deliberate home:

- ON the cover: the identity treatment only (seal, display name,
  title, on the navy cover board reusing the home tile's cover
  language), the level block (LEVEL line, gold progress bar,
  XP-to-go line; the XP explainer sentence is CUT, per the approved
  lean), the Customize pill, and the page-edge strip.
- OFF the cover: the 7-stat grid and the achievements preview move
  to a page of their own. Add a fourth page edge for them and name
  it in the game's voice (the directions file may suggest wording;
  "Record" is the working candidate). The mockup shows that page
  too, so Sean judges the whole system, not just the cover.
- The cover must fit a 390 by 700 viewport with NO scrolling, and
  sit comfortably at 390 by 844. State the cover's measured content
  height in the deliverable.

The other approved leans stand: inner pages are cream paper against
the navy cover; the Sketch gallery gets its own page; Postcards
carries the pack progress line and the shelf; Friends carries the
friend rows and Add friends; inner pages open sliding in from the
right with a back chevron at top left and the compact X at top
right (X icon only, no text label, per Sean's standing rule).

## Deliverable

One self-contained HTML file, MOCKUP-PASSPORT-C.html in this
workdir, with labeled sections at 390 px wide:

1. The cover (lean, as above) rendered at a 700 px tall frame so
   the no-scroll fit is visible, with the page-edge strip showing
   four edges: Postcards, Sketch, Friends, and the stats page, each
   with its count on the right.
2. The Postcards page in cream (pack progress line and the start of
   the shelf).
3. The stats page in cream (the 7-stat grid and the achievements
   preview, rearranged for the page, nothing dropped).
4. A one-line tradeoff note under each section, plus a short header
   note stating the mode (faithful), the token source file, and the
   cover's measured height.

Use realistic data (Sean's real shape of data: level 7, a plausible
XP-to-go, real pack names, three friends). Verify at 390: no
horizontal overflow, no unintended wrapping, truncation behaving
the way the real components behave. Screenshot the sections with
the repo's capture harness pattern (copies live in sibling workdirs,
for example ~/workspace/map-game/woe-home-spec-build/shots-spec/)
into shots-c/ and view them yourself before finishing; run captures
in the FOREGROUND.

Commit the HTML and the captures on this branch and push to the
github remote. If the sandbox blocks .git writes, leave the files in
the tree and say so in your final message. No app code, no deploy.
