#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sphericalRingArea } from '../src/game/draw-geometry.js';

const DATA_REVISION = 'ca8f4b8f94e8edfd47e9620924784ea409fcb47f';
const INDEX_URL = `https://raw.githubusercontent.com/stfn3000/world-history/${DATA_REVISION}/public/borders/index.json`;
const SHARD_URL = `https://raw.githubusercontent.com/stfn3000/world-history/${DATA_REVISION}/public/borders/shard-`;
const OUT = new URL('../assets/extents.json', import.meta.url);

const GHOSTS = {
  'roman-empire': ['Roman Empire', 117, 'Roman Empire'],
  'mongol-empire': ['Mongol Empire', 1279, 'Mongol Empire'],
  'ottoman-empire': ['Ottoman Empire', 1683, 'Ottoman Empire'],
  'british-empire': ['British Colonial Empire', 1921, 'British Empire'],
  'spanish-empire': ['Spanish Empire', 1780, 'Spanish Empire'],
  'achaemenid-empire': ['Achaemenid Empire', -500, 'Achaemenid Empire'],
  'empire-of-alexander': ['Macedonian Empire', -323, 'Empire of Alexander'],
  'qing-empire': ['Qing Dynasty', 1750, 'Qing Empire'],
  'inca-empire': ['Inca Empire', 1527, 'Inca Empire'],
  'japanese-empire': ['Empire of Japan', 1942, 'Japanese Empire'],
  'soviet-union': ['Union of Soviet Socialist Republics', 1980, 'Soviet Union'],
  'austro-hungarian-empire': ['Austria-Hungary', 1910, 'Austro-Hungarian Empire'],
  yugoslavia: ['Socialist Federal Republic of Yugoslavia', 1980, 'Yugoslavia'],
  czechoslovakia: ['Czechoslovakia', 1960, 'Czechoslovakia'],
  'east-germany': ['German Democratic Republic', 1980, 'East Germany'],
  'confederate-states': ['Confederate States of America', 1863, 'Confederate States'],
};

const polygonsOf = (geometry) => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
const quantize = (polygons) => polygons.map((polygon) => polygon.map((ring) => ring.map(([x, y]) => [Number(x.toFixed(4)), Number(y.toFixed(4))])));
const cleanPolygons = (geometry) => quantize(polygonsOf(geometry)).filter((polygon) => polygon[0]?.length >= 4 && sphericalRingArea(polygon[0]) >= 1);

async function json(url) {
  const response = await fetch(url, { headers: { 'user-agent': 'World of Explore extent builder' } });
  if (!response.ok) throw new Error(`${response.status} fetching ${url}`);
  return response.json();
}

function disc(lng, lat, radiusKm, vertices = 72) {
  const angular = radiusKm / 6371.0088;
  const p = lat * Math.PI / 180;
  const l = lng * Math.PI / 180;
  const ring = [];
  for (let i = 0; i <= vertices; i++) {
    const bearing = i / vertices * Math.PI * 2;
    const q = Math.asin(Math.sin(p) * Math.cos(angular) + Math.cos(p) * Math.sin(angular) * Math.cos(bearing));
    const x = l + Math.atan2(Math.sin(bearing) * Math.sin(angular) * Math.cos(p), Math.cos(angular) - Math.sin(p) * Math.sin(q));
    ring.push([Number((x * 180 / Math.PI).toFixed(4)), Number((q * 180 / Math.PI).toFixed(4))]);
  }
  return [[ring]];
}

function newEngland() {
  const dir = mkdtempSync(join(tmpdir(), 'woe-new-england-'));
  const output = join(dir, 'new-england.geojson');
  try {
    execFileSync('mapshaper', [
      new URL('../assets/us-states.topo.json', import.meta.url).pathname,
      '-filter', 'FID == "ME" || FID == "NH" || FID == "VT" || FID == "MA" || FID == "CT" || FID == "RI"',
      '-dissolve', '-o', 'format=geojson', output,
    ], { stdio: 'ignore' });
    const collection = JSON.parse(readFileSync(output, 'utf8'));
    const geometry = collection.geometries?.[0] || collection.features?.[0]?.geometry;
    return quantize(polygonsOf(geometry));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const existingText = readFileSync(OUT, 'utf8');
const existing = JSON.parse(existingText);
const index = await json(INDEX_URL);
const shards = new Map();
const additions = {};
for (const [id, [datasetName, year, name]] of Object.entries(GHOSTS)) {
  if (id in existing) throw new Error(`additive-only collision: ${id}`);
  const row = index.rows.find((candidate) => candidate[0] === datasetName && candidate[1] <= year && year <= candidate[2]);
  if (!row) throw new Error(`missing Cliopatria row: ${datasetName} ${year}`);
  const shard = row[8];
  if (!shards.has(shard)) shards.set(shard, await json(`${SHARD_URL}${shard}.json`));
  const geometry = shards.get(shard)[row[9]];
  additions[id] = {
    name, type: 'polygon', class: 'ghost', polygons: cleanPolygons(geometry),
    source: `Cliopatria (Seshat Global History Databank), ${datasetName}, year ${year} (dataset layer ${row[1]}-${row[2]})`,
    sourceUrl: 'https://github.com/Seshat-Global-History-Databank/cliopatria',
    license: 'CC BY 4.0', attribution: 'Cliopatria and Seshat Global History Databank',
    sourceYear: year, sourceLayer: `${row[1]}-${row[2]}`,
  };
}

additions['bermuda-triangle'] = {
  name: 'Bermuda Triangle', type: 'polygon', class: 'playful-zone',
  polygons: [[[[-80.1918, 25.7617], [-64.7505, 32.3078], [-66.1057, 18.4655], [-80.1918, 25.7617]]]],
  source: 'Published conventional triangle joining Miami, Bermuda, and San Juan',
  sourceUrl: 'https://oceanservice.noaa.gov/facts/bermudatri.html', license: 'Public domain', attribution: 'NOAA',
  definition: 'Published convention: straight sides between Miami, Bermuda, and San Juan city coordinates',
};
additions['point-nemo'] = {
  name: 'Point Nemo', type: 'polygon', class: 'playful-zone', polygons: disc(-123.393, -48.876, 250),
  source: 'Published oceanic pole of inaccessibility, represented by the requested 250 km geodesic disc',
  sourceUrl: 'https://oceanservice.noaa.gov/facts/nemo.html', license: 'Public domain', attribution: 'NOAA',
  definition: '250 km geodesic disc centered at 48.876 S, 123.393 W',
};
additions['new-england'] = {
  name: 'New England', type: 'polygon', class: 'region', polygons: newEngland(),
  source: 'Dissolved union of ME, NH, VT, MA, CT, and RI from the Natural Earth admin-1 data used by build/make-us-states.mjs',
  sourceUrl: 'https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/',
  license: 'Public domain', attribution: 'Natural Earth',
};

for (const id of Object.keys(additions)) if (id in existing) throw new Error(`additive-only collision: ${id}`);
for (const [id, record] of Object.entries(additions)) {
  if (!record.polygons.length) throw new Error(`${id}: no non-sliver polygons`);
  for (const polygon of record.polygons) {
    const ring = polygon[0];
    if (ring.length < 4 || sphericalRingArea(ring) < 1) throw new Error(`${id}: degenerate or sliver ring`);
    for (const [lng, lat] of ring) if (lng < -180 || lng > 180 || lat < -90 || lat > 90) throw new Error(`${id}: coordinate out of bounds`);
  }
  if (Buffer.byteLength(JSON.stringify(record)) > 100_000) throw new Error(`${id}: record exceeds 100 KB`);
}
const additionsText = JSON.stringify(additions, null, 2).slice(1, -1).trim();
writeFileSync(OUT, `${existingText.trimEnd().slice(0, -1)},\n  ${additionsText}\n}\n`);
console.log(`Added ${Object.keys(additions).length} extents`);
