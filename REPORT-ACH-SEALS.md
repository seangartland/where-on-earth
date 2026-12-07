# Passport achievement seals report

## Monogram assignment

| Category | Achievement | Monogram | Tier |
| --- | --- | --- | --- |
| Consistency | First Departure | FD | 1 |
| Consistency | Return Ticket | RT | 3 |
| Consistency | One Week Abroad | WA | 7 |
| Consistency | Regular Route | RR | 25 |
| Consistency | No Fixed Address | NA | 30 |
| Consistency | Seasoned Traveler | ST | 100 |
| Consistency | Plus One | PO | 1 |
| Consistency | Travel Agent | TA | 3 |
| Consistency | Tour Guide | TG | 5 |
| Precision | Postmarked | PM | 1 |
| Precision | Right on the Map | RM | 1 |
| Precision | Sharp Eye | SE | 10 |
| Precision | Five-Star Landing | FS | 5 |
| Precision | Perfect Itinerary | PI | 5K |
| Precision | High-Flyer | HF | 10 |
| Breadth | New Stamp | NS | 5 |
| Breadth | Border Crosser | BC | 25 |
| Breadth | Worldly | WY | 50 |
| Breadth | Continental Breakfast | CB | 3 |
| Breadth | Around the World | AW | none |
| Breadth | Frequent Flyer | FF | 10 |
| Seasonal | Holiday Hat | HH | none |
| Seasonal | Holiday Antlers | HA | none |
| Seasonal | Thanksgiving 2026: Harvest | TH | none |
| Seasonal | Thanksgiving 2026: Grateful Traveler | GT | none |
| Seasonal | Christmas 2026: Winter Post | WP | none |
| Seasonal | Christmas 2026: Sleigh Captain | SC | none |

All monograms are unique within their category and globally unique.

## Tests

- Focused achievement tests: 3 files passed.
- Root suite: 74 passed, 3 existing failures due to unavailable `sharp` for the image-mirror tests.
- Account worker suite: 5 files passed, 1 existing unrelated assertion expects `og-v3.png` while the response uses `og-v4.jpg`.
- `git diff --check` passed.

## Foreground capture

Ran `node shots-ach-build/capture.mjs` in the foreground. The lane's first
attempt failed inside its sandbox (Chromium crashpad socket permission error,
`SIGTRAP`) and produced no images. The check-back reran the same harness
outside that sandbox on 2026-12-07 and it completed: `seals-grid-390.png` and
`seals-earned-modal-390.png` are in `shots-seals-build/`, with the harness
reporting 27 badges, "9 of 27 earned", and both secret badges labeled Secret.
Visual verdict from the check-back's own read of the captures: the seals read
cleanly at grid size. Monograms are large and legible, category ring colors
separate cleanly (teal consistency, red precision, green breadth), earned
seals carry navy monograms with gold tier chips, unearned seals are flat
gray, and both secret seals render blank, ring only, labeled SECRET. The
earned modal shows the seal at large size with Unlocks and Earned sections
intact.
