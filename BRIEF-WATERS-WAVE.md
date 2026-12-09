# Brief: Waters extent wave (Sean approved 2026-12-08)

Routing label: woe-waters-wave. Workdir is this repo, branch
waters-wave, based on current main (bank has 323 extents, Draw pool
434). NON-INTERACTIVE: never ask a permission or clarification
question. WebSearch and WebFetch are authorized. A target whose
source is unusable becomes a documented skip in the report, never a
stall.

## Job

Add the water extents below to assets/extents.json, in the bank
format of the existing sea entries (read arabian-sea and
chesapeake-bay first and match their source, license, attribution,
and geometry style; the existing seas come from published marine
boundary data, use the same family of sources so definitions stay
consistent). Commit after EACH target so a dead lane loses at most
one. Batches are just ordering; bank progress per target regardless.

Batch A (sounds, bays, Atlantic side):
pamlico-sound, puget-sound, long-island-sound, albemarle-sound,
san-francisco-bay, tampa-bay, galveston-bay, mobile-bay,
delaware-bay, cook-inlet, bristol-bay, james-bay, labrador-sea

Batch B (Arctic, Indo-Pacific, Mediterranean):
east-siberian-sea, kara-sea, laptev-sea, chukchi-sea, beaufort-sea,
norwegian-sea, greenland-sea, mozambique-channel, arafura-sea,
timor-sea, celebes-sea, banda-sea, sulu-sea, gulf-of-thailand,
adriatic-sea, aegean-sea, ionian-sea, tyrrhenian-sea, white-sea,
great-australian-bight

## Verification per target (in REPORT-WATERS.md)

Source, measured spherical area from the built geometry vs the
published area figure for the water body, and a built-or-skipped
verdict with the reason for any skip. Flag deviations over about 10
percent and explain them (estuary mouths, bay definition variants)
instead of hiding them. Albemarle Sound sits just over the game's
1,000 km2 pool floor on published figures; if the built geometry
lands under it, say so plainly in the report (it can still bank for
the guessing game).

## Non-goals

Do not touch existing bank entries. Do not run the pool builder or
commit draw-targets files; the orchestrator regenerates the pool at
merge. Do not push, do not deploy.
