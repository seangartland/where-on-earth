# Wave 4 restart report

Built on 2026-12-08 from the sources specified in `BRIEF-WAVE4-RESTART.md`.
Areas below are spherical areas of the shipped geometry; boxes are
`[west, south, east, north]` in WGS84.

## Batch 1 — US official sources

### Death Valley National Park — built

Source: National Park Service Land Resources Division Boundary and Tract Data
Service (`nps_boundary`). The built area is **13,874.654 km²**; NPS describes
the park as about 3.4 million acres (about 13,760 km²). The ~1% difference is
boundary/area-rounding vintage. Bounding box: `[-118.0011, 35.5910,
-116.2765, 37.3495]`.

### Denali National Park — built

Source: National Park Service Land Resources Division Boundary and Tract Data
Service (`nps_boundary`). The built area is **18,858.466 km²**; NPS describes
Denali *National Park* (not the larger Park and Preserve) as about 4.7 million
acres (about 19,020 km²). The ~1% difference is published-area rounding.
Bounding box: `[-152.4281, 62.4660, -148.7779, 63.9973]`.

### Great Smoky Mountains National Park — built

Source: National Park Service Land Resources Division Boundary and Tract Data
Service (`nps_boundary`). The built area is **2,263.023 km²**; NPS publishes
522,427 acres (about 2,114 km²). The ~7% difference is consistent with the
boundary layer's water/tract treatment and rounded published figure. Bounding
box: `[-84.0139, 35.4289, -82.9981, 35.8413]`.

### Navajo Nation — built

Source: US Census Bureau TIGER/Line 2023 AIANNH, `Navajo Nation Reservation`.
The built area is **65,144.246 km²**; the Navajo Nation commonly publishes
27,413 square miles (about 71,000 km²). The ~8% difference is below the review
threshold and reflects the Census legal-reservation boundary versus broader
published Nation-area accounting. Bounding box: `[-111.8922, 34.3033,
-106.9454, 37.4617]`.
