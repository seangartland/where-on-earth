#!/usr/bin/env node
// Checks assets/locations-bank.json. Fails when an entry lacks a
// known kind or a continent, when a playable candidate (kind landmark that
// the game's own isPlayableLocation accepts: real image, not Antarctic)
// carries a v2 difficultyWhy that disagrees with its difficulty, or when an
// id repeats. Extent, orphan-geometry and approved-area rules are below.
//
// Difficulty ruling: difficulty was retired on 2026-10-29 (modes draw at
// random; difficulty data stays on entries, unused). Sean confirmed on
// 2026-12-22 that the old "playable landmark must carry a frozen v2
// difficultyWhy" rule is stale, so a missing or non-v2 difficultyWhy is no
// longer a failure. Nothing was rescored or backfilled. An entry whose
// difficultyWhy does match the v2 pattern must still agree with its own
// difficulty field, so a self-contradicting record is still caught.
//
// Usage (from demo/): node scripts/validate-landmarks.mjs
// Tests: node --test test/validate-landmarks.test.mjs

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isPlayableLocation } from '../src/daily.js';
import { isPoolLandmark } from '../src/modes/landmarks.js';

const KINDS = new Set(['landmark', 'area', 'extent', 'settlement']);
const V2_WHY = /^p(?:1|\.\d{2})(?:\(via [^)]+\))?·fb\d+·K[\d.]+·iso\d+ → \d+(?:\.\d)? → (\d+)$/;
export const APPROVED_AREAS = new Map([
  ['black-forest', 80],
  // Added 2026-10-30 with the audit-2 glaring landforms chunk; radii
  // follow the same ~0.5-0.6x longest-dimension precedent, Baikal cap.
  ['amazon-rainforest', 340],
  ['aral-sea', 200],
  // Added 2026-10-30 with the diffuse conversions; radii per
  // docs/diffuse-review-2026-10-30.md. Xochimilco and Cappadocia left
  // this map on 2026-11-01, converted to OSM polygons in the borders
  // five round.
  // copper-canyon removed 2026-12-22: its bank entry was quarantined in
  // ddcbde9 on 2026-11-01.
  ['danakil-depression', 50],
  ['strait-of-gibraltar', 30],
  // gobi approved 2026-10-30 (f582078); matches the list in
  // test/extent-aware-scoring.test.mjs.
  ['gobi', 340],
  // Added 2026-10-30 with the Great Lakes completion chunk; measured
  // farthest-shore radii from the P625 anchors (Lake Superior precedent).
]);

// extents.json also holds Sketch/Draw geometry that has no bank entry by
// design. An extents id is an orphan only if it has neither a bank extent
// entry nor an `extent:<id>` target in assets/draw-targets.json (eligible or
// not). Triage item 1, option a, approved 2026-12-22.
export function validateBank(items, extents, approvedAreas = APPROVED_AREAS, drawTargetIds = new Set()) {
  const failures = [];
  const seen = new Set();

  for (const x of items) {
    if (seen.has(x.id)) failures.push(`duplicate id: ${x.id}`);
    seen.add(x.id);
    if (!KINDS.has(x.kind)) failures.push(`missing or unknown kind: ${x.id} (${x.kind})`);
    if (typeof x.continent !== 'string' || !x.continent) failures.push(`missing continent: ${x.id}`);
    if (x.kind === 'landmark' && isPlayableLocation(x)) {
      // Missing or non-v2 difficultyWhy is allowed (difficulty retired
      // 2026-10-29; rule confirmed stale by Sean 2026-12-22).
      const m = V2_WHY.exec(x.difficultyWhy || '');
      if (m && Number(m[1]) !== x.difficulty) failures.push(`difficulty ${x.difficulty} does not match difficultyWhy: ${x.id}`);
    }
    if (x.kind === 'extent') {
      if (!['line', 'polygon'].includes(x.extentType)) failures.push(`invalid extentType: ${x.id}`);
      if (Object.hasOwn(x, 'extentKm')) failures.push(`extent also has extentKm: ${x.id}`);
      if (!extents[x.id] || extents[x.id].type !== x.extentType) failures.push(`missing or mismatched extent geometry: ${x.id}`);
      if (!isPlayableLocation(x)) failures.push(`extent is not playable: ${x.id}`);
    }
  }

  for (const id of Object.keys(extents)) if (!items.some((x) => x.id === id && x.kind === 'extent') && !drawTargetIds.has(`extent:${id}`)) failures.push(`orphan extent geometry: ${id}`);

  const admittedAreas = items.filter((x) => x.kind === 'area' && isPoolLandmark(x));
  const admittedAreaMap = new Map(admittedAreas.map((x) => [x.id, x.extentKm]));
  for (const [id, extentKm] of approvedAreas) {
    if (admittedAreaMap.get(id) !== extentKm) failures.push(`approved area missing or wrong extent: ${id} (${admittedAreaMap.get(id)})`);
  }
  for (const [id, extentKm] of admittedAreaMap) {
    if (approvedAreas.get(id) !== extentKm) failures.push(`unexpected admitted area: ${id} (${extentKm})`);
  }

  const playable = items.filter((x) => x.kind === 'landmark' && isPlayableLocation(x)).length;
  const byKind = items.reduce((m, x) => m.set(x.kind, (m.get(x.kind) || 0) + 1), new Map());
  return { failures, playable, admittedAreas: admittedAreas.length, byKind };
}

function main() {
  const items = JSON.parse(readFileSync(new URL('../assets/locations-bank.json', import.meta.url), 'utf8'));
  const extents = JSON.parse(readFileSync(new URL('../assets/extents.json', import.meta.url), 'utf8'));
  const drawTargets = JSON.parse(readFileSync(new URL('../assets/draw-targets.json', import.meta.url), 'utf8'));
  const drawTargetIds = new Set(drawTargets.targets.map((t) => t.id));
  const { failures, playable, admittedAreas, byKind } = validateBank(items, extents, APPROVED_AREAS, drawTargetIds);
  console.log(`${items.length} entries; by kind ${JSON.stringify(Object.fromEntries(byKind))}`);
  console.log(`playable landmark candidates: ${playable}`);
  console.log(`approved playable areas: ${admittedAreas}`);
  if (failures.length) {
    console.log(`FAIL: ${failures.length} problem(s)`);
    for (const f of failures) console.log(`  ${f}`);
    process.exit(1);
  }
  console.log('PASS');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
