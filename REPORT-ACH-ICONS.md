# Report: scalable Passport achievement badges

This is a design-only exploration. `MOCKUP-ACH-ICONS.html` presents the same
cream Passport achievements grid at 390px for all three systems. It uses the
27 current definitions from `account-worker/src/progression.js` and excludes
`thanksgiving-2026-leaf-cluster`.

## A. Motif kit

The kit is a fixed vocabulary of eight small, carefully drawn motifs: route,
pin, eye, globe, ticket, stamp, star, and calendar. An achievement receives
the motif assigned to its gameplay family, one of the existing category frames
(shield, wreath, banner, or seal), and, where it belongs to a ladder, pips or
a compact tier number. A new achievement is a composition from that inventory,
so its visual cost is a short assignment in the content design rather than new
illustration.

The First Departure, Regular Route, and Seasoned Traveler ladder uses the same
route motif and consistency shield. One, two, and three pips plus 1, 25, and
100 distinguish the progression without pretending they are unrelated awards.

Tradeoff: this has the best balance of character and scale, but its vocabulary
needs disciplined ownership. A new motif should be added rarely, or the kit
will gradually become another bespoke icon collection.

## B. Category rank

There is one mark per category: DAY for consistency, PIN for precision, MAP
for breadth, and DAY for seasonal participation. Achievement rank is expressed
only through a bronze, silver, or gold ring and the small value chip. A future
achievement gets its category mark, its ring rank, and its value, with no new
symbol required.

First Departure, Regular Route, and Seasoned Traveler are the same DAY mark
with bronze, silver, and gold treatment, then 1, 25, and 100 in the chip.

Tradeoff: this is the clearest and cheapest system to add to, but it gives up
most individual recognition. Scanning the grid feels systematic rather than
collectible.

## C. Passport seals

Each badge is a passport-stamp seal. The circular ring treatment names the
category through its ink color and texture, while a short monogram carries the
achievement. A future achievement needs only an approved one or two letter
monogram, a category ring, and tier value, all using the same stamp template.

First Departure, Regular Route, and Seasoned Traveler share the ROUTE ring
style. Their FD, RR, and ST monograms can differ, but the 1, 25, and 100 value
chip makes the ladder explicit.

Tradeoff: this is most faithful to the Passport fiction and gracefully handles
large counts, but monograms ask players to read rather than instantly recognize
an image. It also has a little less warmth than the motif kit.

## My recommendation: A. Motif kit

I recommend the motif kit. It keeps the small reward of seeing a recognizable
object while putting a hard ceiling on visual entropy. The category frame and
tier mark make ladders legible, and the fixed motif inventory means new content
can be designed in a few decisions: family, frame, motif, and tier.

## Captures

`shots-icons/capture.mjs` is the foreground 390px harness. It writes one full
grid and one earned-modal image for each option:

- `motif-grid-390.png` and `motif-earned-modal-390.png`
- `rank-grid-390.png` and `rank-earned-modal-390.png`
- `seal-grid-390.png` and `seal-earned-modal-390.png`

Run it with `node shots-icons/capture.mjs`. The harness validates that every
capture has 27 badges, a 390px page width, the correct selected option, and an
open earned modal.

Capture note: the foreground run in this environment was blocked before page
creation by the local Chromium binary terminating with `SIGTRAP` after a
crashpad socket permission error. No PNGs were fabricated. The harness includes
the workspace-required WebGL domain manifest and is otherwise ready to rerun.
