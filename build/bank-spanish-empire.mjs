#!/usr/bin/env node
// Bank the completed Spanish Empire outline. make-draw-targets.mjs derives
// the shipped Sketch pool and holds its multipart geometry in quarantine.
import { readFileSync, writeFileSync } from 'node:fs';

const EXTENTS = new URL('../assets/extents.json', import.meta.url);
const SOURCE = new URL('../out/spanish-empire.json', import.meta.url);
const ID = 'spanish-empire';

const extents = JSON.parse(readFileSync(EXTENTS));
if (ID in extents) throw new Error(`${ID} already banked`);
const record = JSON.parse(readFileSync(SOURCE));
if (record.type !== 'polygon' || record.class !== 'ghost' || !Array.isArray(record.polygons) || record.polygons.length !== 35) {
  throw new Error(`invalid completed Spanish Empire record`);
}
extents[ID] = {
  ...record,
  definitionNote: "Completed 2026-12-18 with Guam (561 km2) and the Northern Marianas (493 km2) added from the game's own country outlines; measured 11,339,274 km2, within 0.13% of the source dataset's total; the published 13,700,000 km2 figure stands 17.2% higher and the gap is the figure's, the piece set is complete at 35 parts.",
};
writeFileSync(EXTENTS, `${JSON.stringify(extents)}\n`);
console.log(`Banked ${ID}`);
