#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { sphericalRingArea } from '../src/game/draw-geometry.js';

const DATA_REVISION = 'ca8f4b8f94e8edfd47e9620924784ea409fcb47f';
const INDEX_URL = `https://raw.githubusercontent.com/stfn3000/world-history/${DATA_REVISION}/public/borders/index.json`;
const SHARD_URL = `https://raw.githubusercontent.com/stfn3000/world-history/${DATA_REVISION}/public/borders/shard-`;
const OUT = new URL('../assets/extents.json', import.meta.url);

// [Cliopatria dataset name, target year, display name]
const TARGETS = {
  'umayyad-caliphate': ['Umayyad Caliphate', 750, 'Umayyad Caliphate'],
  'seljuk-empire': ['Great Seljuk Empire', 1080, 'Seljuk Empire'],
  'timurid-empire': ['Timurid Empire', 1405, 'Timurid Empire'],
  'mughal-empire': ['Mughal Empire', 1707, 'Mughal Empire'],
  'maurya-empire': ['Maurya Empire', -250, 'Maurya Empire'],
  'tang-dynasty': ['Tang Dynasty', 700, 'Tang Dynasty'],
  'han-dynasty': ['Han Dynasty', 100, 'Han Dynasty'],
  'byzantine-empire': ['Eastern Roman Empire', 555, 'Byzantine Empire'],
  'holy-roman-empire': ['Holy Roman Empire', 1250, 'Holy Roman Empire'],
  'polish-lithuanian-commonwealth': ['Polish-Lithuanian Commonwealth', 1635, 'Polish-Lithuanian Commonwealth'],
  'first-french-empire': ['First French Empire', 1812, 'First French Empire'],
  'mali-empire': ['Mali Empire', 1350, 'Mali Empire'],
  'songhai-empire': ['Songhai Empire', 1500, 'Songhai Empire'],
  'aztec-empire': ['Aztec Triple Alliance', 1519, 'Aztec Empire'],
  'neo-assyrian-empire': ['Neo-Assyrian Empire', -670, 'Neo-Assyrian Empire'],
};

const id = process.argv[2];
if (!(id in TARGETS)) throw new Error(`usage: node build/make-extents-wave6.mjs <${Object.keys(TARGETS).join('|')}>`);

const json = async (url) => {
  const response = await fetch(url, { headers: { 'user-agent': 'World of Explore extent builder' } });
  if (!response.ok) throw new Error(`${response.status} fetching ${url}`);
  return response.json();
};
const polygonsOf = (geometry) => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
const quantize = (polygons) => polygons.map((polygon) => polygon.map((ring) => ring.map(([x, y]) => [Number(x.toFixed(4)), Number(y.toFixed(4))])));
const cleanPolygons = (geometry) => quantize(polygonsOf(geometry)).filter((polygon) => polygon[0]?.length >= 4 && sphericalRingArea(polygon[0]) >= 1);

const existingText = readFileSync(OUT, 'utf8');
const existing = JSON.parse(existingText);
if (id in existing) throw new Error(`additive-only collision: ${id}`);
const [datasetName, year, name] = TARGETS[id];
const index = await json(INDEX_URL);
const row = index.rows.find((candidate) => candidate[0] === datasetName && candidate[1] <= year && year <= candidate[2]);
if (!row) throw new Error(`missing Cliopatria row: ${datasetName} ${year}`);
const shard = await json(`${SHARD_URL}${row[8]}.json`);
const polygons = cleanPolygons(shard[row[9]]);
if (!polygons.length) throw new Error(`${id}: no non-sliver polygons`);
for (const polygon of polygons) {
  const ring = polygon[0];
  if (ring.length < 4 || sphericalRingArea(ring) < 1) throw new Error(`${id}: degenerate or sliver ring`);
  for (const [lng, lat] of ring) if (lng < -180 || lng > 180 || lat < -90 || lat > 90) throw new Error(`${id}: coordinate out of bounds`);
}
const record = {
  name, type: 'polygon', class: 'ghost', polygons,
  source: `Cliopatria (Seshat Global History Databank), ${datasetName}, year ${year} (dataset layer ${row[1]}-${row[2]})`,
  sourceUrl: 'https://github.com/Seshat-Global-History-Databank/cliopatria',
  license: 'CC BY 4.0', attribution: 'Cliopatria and Seshat Global History Databank',
  sourceYear: year, sourceLayer: `${row[1]}-${row[2]}`,
};
if (Buffer.byteLength(JSON.stringify(record)) > 100_000) throw new Error(`${id}: record exceeds 100 KB`);
writeFileSync(OUT, `${existingText.trimEnd().slice(0, -1)},\n  ${JSON.stringify({ [id]: record }, null, 2).slice(1, -1).trim()}\n}\n`);
const area = polygons.reduce((sum, polygon) => sum + sphericalRingArea(polygon[0]), 0);
console.log(`Added ${id}: ${polygons.length} part${polygons.length === 1 ? '' : 's'}, ${Math.round(area).toLocaleString('en-US')} km2, year ${year}, layer ${row[1]}-${row[2]}`);
