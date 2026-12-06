# Draw scoring v3 report

## Shipped formulas

- Total: `round(1000 * (0.25 * size + 0.35 * shape + 0.40 * proximity))`.
- Location: `max(2 ** -((distanceKm / max(2 * equivalentRadius(targetArea), 750)) ** 2), exp(-((distanceKm / 3500) ** 1.13)))`.

## Location anchors

| Anchor | Measured displayed score |
| --- | ---: |
| Gabon, 3,254 km, 267,667 km2 | 398 |
| Iowa, 663 km, 145,746 km2 | 858 |
| Chile, 100 km, 648,041 km2 | 992 |
| Sudan, 663 km, 1,849,000 km2 | 879 |
| Malawi, 8 km, 11,800 km2 | 1000 |
| Any target, 10,000 km | 38 |
| Any target, 5,000 km | 224 |

## Calibration battery changes

The untracked `scoring-lab-ref` subprocess dependency was replaced with the tracked `test/fixtures/draw-scoring-battery.mjs` fixture. The seeded component expectations remain Size/Shape/Location values below; all local rounds remain Gaussian-dominated, so no battery Location expectation changes.

| Round | Components (Size, Shape, Location) | Total v2 -> v3 |
| --- | --- | ---: |
| Chile careful tracing | 873, 754, 997 | 875 -> 881 |
| Chile Sean-like | 570, 571, 993 | 712 -> 740 |
| Chile Sean-size | 770, 688, 992 | 819 -> 830 |
| Chile lazy oval | 1000, 322, 1000 | 673 -> 763 |
| Chile wrong shape | 1000, 191, 1000 | 560 -> 717 |
| Sudan mediocre blob | 879, 889, 999 | 929 -> 930 |
| Sudan careful tracing | 999, 971, 1000 | 990 -> 990 |

## Verification

- `node --check` passes for every changed JavaScript file.
- Conflict-marker grep is clean.
- The full suite is rerun after installing the declared image-mirror dependencies, and again in a fresh clone of this branch.

## Deviations

None.
