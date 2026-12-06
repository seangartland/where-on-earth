# Draw scoring v2 report

## Shipped settings

- Area centers: signed fan-triangulation centroid at score time for both the drawing and target. `target.centroid` remains an asset fly-to value only.
- Shape: Lambert azimuthal equal-area projection, planar centroid alignment, equal-area scaling, 96 by 96 scanline masks, 5 percent target-radius chamfer dilation, 10 degree coarse and 1 degree fine rotation search.
- Location curve: `2^(-(distance / max(2 * equivalentRadius(area), 750))^2)`.
- Total: Size 25 percent, Shape 35 percent, Location 40 percent weighted geometric mean, with the 0.001 component floor. Only a zero-area drawing receives total 0.

## Location anchors

| Anchor | Shipped location score |
| --- | ---: |
| Iowa, 145,746 km2 at 663 km | 582 |
| Chile, 648,041 km2 at 100 km | 992 |
| Sudan, 1,849,000 km2 at 663 km | 879 |
| Iowa-sized target at 5,000 km | 0 |
| Lake Malawi-sized target at 8 km | 1,000 |

## Calibration battery

Components are Size / Shape / Location / Total. Production and Opus values are the pre-amendment measurements from the design verdict. Shipped v2 uses the amended location curve.

| Drawing | Old production | Opus proposal | Shipped v2 |
| --- | --- | --- | --- |
| Chile careful tracing | 873 / 0 / 592 / 0 | 873 / 754 / 986 / 871 | 873 / 754 / 997 / 874 |
| Chile Sean-like | 570 / 0 / 568 / 0 | 570 / 571 / 971 / 706 | 570 / 571 / 993 / 712 |
| Chile Sean-size | 770 / 0 / 568 / 0 | 770 / 688 / 970 / 812 | 770 / 688 / 992 / 819 |
| Chile lazy oval | 1000 / 0 / 34 / 0 | 1000 / 322 / 1000 / 672 | 1000 / 322 / 1000 / 672 |
| Chile equal-area circle | 1000 / 0 / 34 / 0 | 1000 / 191 / 1000 / 560 | 1000 / 191 / 1000 / 560 |
| Sudan mediocre blob | 879 / 714 / 930 / 836 | 879 / 889 / 995 / 927 | 879 / 889 / 999 / 929 |
| Sudan careful tracing | 999 / 781 / 971 / 906 | 999 / 971 / 1000 / 989 | 999 / 971 / 1000 / 989 |

The new location values are respectively 997, 993, 992, 1000, 1000, 999, and 1000. The old production values in the table used the prior curve and its stored target centroid; the Opus proposal used the prior curve with area centroids.

## Timing and verification

Warm calibration timing, average of 20 runs: Chile Sean-like 21.1 ms, United States tracing 31.5 ms, Sudan blob 14.5 ms. This is not a wide margin from the reference implementation, so the shipped resolution remains 96.

The v2 draw scoring tests, including the supplied seeded calibration battery, pass. The full `node --test "test/*.mjs"` run completed 313 passing tests and had 3 unrelated failures because the workspace lacks the `sharp` package required by the image-mirror tests. Conflict-marker and syntax checks pass.

No deviations from the brief.
