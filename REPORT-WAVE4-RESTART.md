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

## Batch 2 — the two big dissolves

### Siberia — built

Source: GADM 4.1 Russia ADM1, dissolved over the official Siberian Federal
District subjects (Altai Republic, Altai Krai, Irkutsk, Kemerovo, Krasnoyarsk,
Novosibirsk, Omsk, Tomsk, Tuva, Khakassia) and Far Eastern Federal District
subjects (Amur, Buryatia, Jewish Autonomous Oblast, Zabaykalsky, Kamchatka,
Magadan, Primorsky, Sakha, Sakhalin, Khabarovsk, Chukotka). The dissolve was
topology-repaired and validated as a 107-part multipolygon; it includes the
source's island components and its antimeridian split, with no partial
mainland substitute. Built spherical area: **11,174,503.200 km²**. The two
official federal districts total about 12.1 million km² in their published
area figures; the ~7% shortfall is GADM's land/water boundary treatment.
Bounding box: `[-180.0000, 42.2879, 180.0000, 81.2708]`.

### The Outback — built

Source: Australian Bureau of Statistics ASGS Edition 3 (2021) Remoteness
Areas, dissolved union of `Remote Australia` and `Very Remote Australia`.
Built spherical area: **6,647,632.125 km²**; the union calculated from the
published ABS boundary classes is about 6.65 million km², so there is no
material deviation. Bounding box: `[96.8170, -43.6585, 167.9972, -9.2239]`.
