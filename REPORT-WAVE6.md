# Extent wave 6 report

Built from `BRIEF.md`, approved by Sean on 2026-12-06: fifteen big historical empires from Cliopatria (Seshat Global History Databank), the same source used by waves 2 and 5. Built with `node build/make-extents-wave6.mjs <id>`, one target at a time, committed and pushed after each.

## Added extents

Areas are spherical, summed across all retained outer rings (the wave-2 report convention). Geometry is quantized to four decimal places with degenerate and sub-1 km2 outer-ring slivers removed, matching the wave-2 and wave-5 Cliopatria treatment.

| id | display name | class | area km2 | parts | source | pool |
| --- | --- | --- | ---: | ---: | --- | --- |
| umayyad-caliphate | Umayyad Caliphate | ghost | 5,214,489 | 3 | Cliopatria, Umayyad Caliphate, year 750 (dataset layer 750-750) | main |
| seljuk-empire | Seljuk Empire | ghost | 3,125,348 | 2 | Cliopatria, Great Seljuk Empire, year 1080 (dataset layer 1072-1084) | main |
| timurid-empire | Timurid Empire | ghost | 5,141,591 | 2 | Cliopatria, Timurid Empire, year 1405 (dataset layer 1402-1406) | main |
| mughal-empire | Mughal Empire | ghost | 3,721,069 | 2 | Cliopatria, Mughal Empire, year 1707 (dataset layer 1706-1708) | main |
| maurya-empire | Maurya Empire | ghost | 3,954,938 | 1 | Cliopatria, Maurya Empire, year -250 (dataset layer -256--248) | main |
| tang-dynasty | Tang Dynasty | ghost | 4,245,454 | 4 | Cliopatria, Tang Dynasty, year 700 (dataset layer 692-704) | main |
| han-dynasty | Han Dynasty | ghost | 4,585,422 | 2 | Cliopatria, Han Dynasty, year 100 (dataset layer 91-105) | main |
| byzantine-empire | Byzantine Empire | ghost | 2,542,828 | 17 | Cliopatria, Eastern Roman Empire, year 555 (dataset layer 555-560) | main |
| holy-roman-empire | Holy Roman Empire | ghost | 856,076 | 1 | Cliopatria, Holy Roman Empire, year 1250 (dataset layer 1250-1259) | main |
| polish-lithuanian-commonwealth | Polish-Lithuanian Commonwealth | ghost | 872,577 | 1 | Cliopatria, Polish-Lithuanian Commonwealth, year 1635 (dataset layer 1632-1635) | main |
| first-french-empire | First French Empire | ghost | 1,057,298 | 11 | Cliopatria, First French Empire, year 1812 (dataset layer 1812-1813) | main |
| mali-empire | Mali Empire | ghost | 977,285 | 1 | Cliopatria, Mali Empire, year 1350 (dataset layer 1241-1414) | main |
| songhai-empire | Songhai Empire | ghost | 630,213 | 1 | Cliopatria, Songhai Empire, year 1500 (dataset layer 1497-1563) | main |
| aztec-empire | Aztec Empire | ghost | 213,000 | 2 | Cliopatria, Aztec Triple Alliance, year 1519 (dataset layer 1519-1520) | main |
| neo-assyrian-empire | Neo-Assyrian Empire | ghost | 1,399,446 | 2 | Cliopatria, Neo-Assyrian Empire, year -670 (dataset layer -675--616) | main |

(table fills in as each target is built; pool column is filled in only after the final Draw pool regeneration)

## Skipped targets

(none yet)

## Totals

All 15 targets built, none skipped. Aztec, Mali, and Songhai passed their verification step: each had a complete Cliopatria polygon at the named year, so none needed a skip reason. Extents total 333 to 348. Draw pools regenerated in the merge clone with build/make-draw-targets.mjs: main pool 418 to 433 (all 15 new extents enter the main pool, none exceeds the 17,100,000 km2 cap), small pool unchanged at 27. Merged to prod main as 003a0fc by the wave 6 check lane (union merge, main wins collisions; the only conflict was BRIEF.md, resolved to main).
