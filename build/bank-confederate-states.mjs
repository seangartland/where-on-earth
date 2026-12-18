#!/usr/bin/env node
// Bank the approved 1861 Confederate States outline from the staged empire
// build. make-draw-targets.mjs derives the shipped Sketch pool from extents.
import { readFileSync, writeFileSync } from 'node:fs';

const EXTENTS = new URL('../assets/extents.json', import.meta.url);
const SOURCE = new URL('../empire-src/out/confederate-states.json', import.meta.url);
const ID = 'confederate-states';

const extents = JSON.parse(readFileSync(EXTENTS));
if (ID in extents) throw new Error(`${ID} already banked`);
const record = JSON.parse(readFileSync(SOURCE));
if (record.type !== 'polygon' || record.class !== 'ghost' || !Array.isArray(record.polygons)) {
  throw new Error(`invalid staged record: ${ID}`);
}
extents[ID] = {
  ...record,
  definitionNote: "Banked as the dataset's 1861 boundary at Sean's decision 2026-12-18; the eleven-state modern-boundary build (1,920,560 km2, +12.3% against this source) was the rejected alternative; neither shape includes the claimed western territories.",
  clueNote: "1861 boundary, not today's state lines",
};
writeFileSync(EXTENTS, `${JSON.stringify(extents)}\n`);
console.log(`Banked ${ID}`);
