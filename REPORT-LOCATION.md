# Draw location scoring fix

## Root cause

The target asset uses the normal y-up geographic vector convention: x and z describe longitude, and y describes latitude. Draw strokes arrive from the Three.js globe with the z longitude axis mirrored by its texture orientation. The scorer decoded those globe vectors as if they were target vectors, so a correct drawing was measured against its east-west mirror. Target centroids and bounding caps already matched each other and the reveal path, so the asset was not regenerated.

## Reproduction

Scoring Estonia's own stored silhouette after converting it to the real globe stroke-vector format produced these results:

| Version | Center distance | Location | Size | Shape | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before | 2,852.13 km | 0 | 100 | 79 | 58 |
| After | 0.00 km | 100 | 100 | 100 | 1,000 |

The pre-fix distance is in the same thousands-of-kilometers range reported from the phone test.

## Pool audit

The audit compared each stored centroid with the centroid of that target's silhouette as interpreted by the scorer, across all 196 eligible targets.

| Version | Worst target | Worst center distance |
| --- | --- | ---: |
| Before | Strait Of Malacca | 17,602.48 km |
| After | Zagros Mountains | 0.000190 km |

Before the fix, even the best target was 147.80 km apart. After the fix, every target is below 0.001 km apart. The minor nonzero value is floating-point rounding.

## Change and verification

Added an explicit conversion between globe-local vectors and the scoring coordinate system. `scoreDrawing` applies it only to incoming three-component stroke vectors. Target centroids, bounding caps, reveal behavior, and the generated asset remain unchanged. Added a regression test using perfect self-drawings for Estonia, Argentina, United States Of America, and Australia.
