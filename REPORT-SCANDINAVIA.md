# Report: Scandinavian Peninsula rebuild and gate-built extent audit

Status note: the Codex lane completed Part 1 in the tree, then died on a
websocket connection failure (run-scand2.log, 2026-12-07T00:08Z) before
writing this report or starting Part 2. The orchestrator verified Part 1
from the data, banked it, and compiled Part 2 from the quarantined
entries' source strings, their measured bounding boxes, and the
recognized boundary convention for each feature. Part 2 verdicts are
therefore an orchestrator audit for Sean to rule on, not lane output.

## Part 1: scandinavian-peninsula rebuilt and restored

Method: the lane dissolved the prior gate-clipped mainland polygon with
the full Sweden country polygon from the repo Natural Earth topology
(build/rebuild-scandinavian-peninsula.mjs, mapshaper dissolve), so Sweden
is included in full with no latitude gate. Finland rule used, per the new
source string: full Norway-Sweden mainland plus connected northwestern
Finland from the prior White Sea to Gulf of Bothnia divide clip, carried
over from the previous entry's mainland component. The two genuine island
components of the previous entry were retained. The entry moved from
assets/extents-quarantine.json back into assets/extents.json; the other
24 entries stay quarantined.

Measured results against the brief's sanity bars:

- Southern tip: 55.346 N (bar: at most 55.6 N). Pass.
- Northern tip: 71.1271 N (bar: about 71.1 N). Pass.
- Eastern reach: 32.0 E (bar: about 31 to 32 E). Pass.
- Spherical area, full extent: 842,055 km2 (bar: 780,000 to 880,000 km2). Pass.
- Mainland: one component, 838,414 km2. The Draw builder keeps that
  single mainland silhouette. Two additional island components
  (1,526 km2 and 2,115 km2) are retained from the previous entry.
- Bounding box of the full extent: lon 4.9268 to 32.0, lat 55.346 to 71.1271.
- Draw pools regenerated with build/make-draw-targets.mjs: main pool
  409 to 410 targets, extent:scandinavian-peninsula present with
  area 838,413.6 km2 and the corrected bbox above. Small pool unchanged
  at 27. REPORT-POOL2.md updated by the builder accordingly.
- Full suite, re-run by the orchestrator: 363 pass, 3 fail. The 3
  failures are exactly the pre-existing sharp image-mirror files
  (image-mirror-transcode, image-mirror-upload, image-mirror-verify-image),
  which fail because sharp is not installed. No other failures.

## Part 2: audit of the other 24 quarantined extents (report only)

Evidence for each: the gate rule is quoted from the entry's source
string, the bbox is measured from the quarantined geometry, and the
verdict judges whether the feature's own land continues past the gate
on the excluded side (peninsulas) or whether the shipped polygon covers
the commonly recognized delta plain (deltas).

- baja-california-peninsula: SOUND. Gate: land south of the US-Mexico
  border and west of the Gulf of California. Bbox -116.85 to -109.43,
  22.88 to 32.0. The border is the recognized northern limit of the
  Mexican peninsula; the eastern edge is water.
- kamchatka-peninsula: SOUND. Gate: land south of 61 N between the Sea
  of Okhotsk and the Pacific. Bbox 155.5 to 164.8, 50.86 to 61.0. The
  61 N line sits at the narrow neck; the peninsula proper lies south of it.
- korean-peninsula: SOUND. Gate: land south of the Yalu-Tumen gate at
  43.2 N. Bbox 124.0 to 131.2, 33.0 to 43.2. That line is the recognized
  northern border; land beyond it is Manchuria, not the peninsula.
- arabian-peninsula: JUDGMENT CALL. Gate: land south of the
  Sinai-Mesopotamia gate at 32.2 N. Bbox 34.8 to 59.63, 12.0 to 32.2.
  Convention question: the northern boundary is drawn anywhere from
  about 29 N to 32 N depending on source; 32.2 N is the generous end.
- iberian-peninsula: SOUND. Gate: land south of the Pyrenees gate at
  43.8 N. Bbox -9.5 to 3.4, 35.7 to 43.79. Spain's northernmost point is
  43.79 N, so the gate amputates nothing; the Pyrenees are the neck.
- yucatan-peninsula: SOUND. Gate: land north of the 17.3 N isthmus gate.
  Bbox -91.7 to -86.74, 17.3 to 21.62. The line sits at the isthmus neck.
- florida-peninsula: SOUND. Gate: land south of the 30.8 N panhandle
  gate. Bbox -83.7 to -80.03, 25.12 to 30.8. Matches the brief's own
  example of a sound gate at the recognized neck.
- sinai-peninsula: SOUND. Gate: land between the Suez and Gulf of Aqaba,
  south of 31.4 N. Bbox 32.0 to 35.0, 27.6 to 31.4. The northern edge is
  the Mediterranean coast itself; both side edges are water.
- malay-peninsula: JUDGMENT CALL. Gate: land south of the Kra isthmus
  gate at 13.7 N. Bbox 98.2 to 104.67, 1.0 to 13.7. Convention question:
  some definitions start the peninsula at the Kra narrows near 10 N, so
  the shipped polygon may over-include the Thai plain north of Kra
  rather than amputate anything.
- kola-peninsula: SOUND. Gate: land north and east of the White Sea
  gate. Bbox 30.0 to 41.39, 66.0 to 69.97. The White Sea to Kandalaksha
  line is the recognized southwestern boundary; other edges are water.
- taymyr-peninsula: JUDGMENT CALL. Gate: land north of the 69 N inland
  gate. Bbox 75.0 to 113.89, 69.0 to 77.73. Convention question: the
  southern boundary is variously drawn at the Khatanga and Taymyra
  rivers, roughly 70 to 73 N, so 69 N may over-include Siberian mainland.
- alaska-peninsula: SOUND. Gate: land southwest of the 59.5 N Lake
  Iliamna gate. Bbox -163.8 to -153.0, 54.61 to 59.5. The Iliamna line
  is the commonly used northeastern limit of the peninsula.
- jutland-peninsula: SOUND. Gate: land north of the Eider-Schleswig gate
  at 54.4 N. Bbox 8.1 to 10.9, 54.4 to 57.74. The Eider is the recognized
  historical southern boundary of Jutland.
- cape-york-peninsula: JUDGMENT CALL. Gate: land north of the 16.5 S
  inland gate. Bbox 141.29 to 145.47, -16.5 to -10.69. Convention
  question: the southern boundary is drawn between about 15 S and 17 S
  depending on source (Normanton to Laura line variants).
- antarctic-peninsula: SOUND. Gate: Antarctic land north of the 75.5 S
  base gate. Bbox -80.0 to -55.04, -75.5 to -61.9. The base line matches
  the recognized join toward Ellsworth Land; land south of it is the
  Antarctic mainland, not the peninsula.
- nile-delta: SOUND. Rule: Mediterranean coastal plain from Alexandria
  to Port Said, south to 30 N. Bbox 29.7 to 32.6, 30.0 to 31.61. The
  delta apex at Cairo sits at about 30 N, so the full fan is covered.
- mississippi-delta: JUDGMENT CALL. Gate: Louisiana deltaic plain south
  of 30.8 N. Bbox -91.8 to -88.6, 28.93 to 30.8. The shipped polygon
  covers the deltaic plain and birdfoot. Convention question: the inland
  region also called the Mississippi Delta (the Yazoo basin in northwest
  Mississippi state) is a different feature and is not, and should not
  be, in this polygon; the name needs Sean's ruling.
- mekong-delta: SOUND. Gate: Mekong distributary plain south of 11.2 N.
  Bbox 104.3 to 106.9, 8.57 to 11.2. Covers the recognized Vietnamese
  delta plain to the Ca Mau tip.
- ganges-delta: SOUND. Gate: Ganges-Brahmaputra delta plain south of
  24.2 N. Bbox 87.8 to 91.9, 21.52 to 24.2. The delta plain begins at
  about 24 N; the full fan to the coast is covered.
- irrawaddy-delta: SOUND. Gate: Irrawaddy distributary plain south of
  18.2 N. Bbox 94.21 to 96.8, 15.72 to 18.2. The delta apex is at about
  18.2 N, so the fan is covered.
- niger-delta: SOUND. Gate: Niger distributary coastal plain south of
  6.5 N. Bbox 4.4 to 7.8, 4.28 to 6.5. The river splits at about 5.6 N,
  well inside the gate; the full coastal fan is covered.
- orinoco-delta: SOUND. Gate: Orinoco distributary plain east of
  62.8 W. Bbox -62.8 to -59.5, 7.5 to 10.3. The delta apex near
  Barrancas is east of the gate line; the full fan is covered.
- volga-delta: SOUND. Gate: Volga distributary plain south of 48.1 N.
  Bbox 45.2 to 49.5, 45.0 to 48.1. The delta below Astrakhan is fully
  covered; the gate adds some upstream floodplain, amputates nothing.
- lena-delta: SOUND. Gate: Lena distributary plain north of 71 N. Bbox
  122.0 to 130.21, 71.0 to 73.81. The river splits at about 71.5 N; the
  full arctic fan is covered.

Summary: no AMPUTATED verdicts among the 24. 19 SOUND, 5 JUDGMENT CALL
(arabian-peninsula, malay-peninsula, taymyr-peninsula,
cape-york-peninsula, mississippi-delta). All 24 stay in quarantine until
Sean rules; only scandinavian-peninsula was restored.
