#!/usr/bin/env node
// Extents2 expansion from named Natural Earth 1:10m polygons.
// Run after make-extents.mjs, or independently against the checked-in sidecar.
import { readFileSync, writeFileSync } from 'node:fs';

const TOLERANCE = 0.015;
const DEG = Math.PI / 180;
const ROOT = new URL('../', import.meta.url);
const extentsUrl = new URL('assets/extents.json', ROOT);
const lakes = JSON.parse(readFileSync(new URL('build/extent-sources/ne_10m_lakes.geojson', ROOT)));
const marine = JSON.parse(readFileSync(new URL('build/extent-sources/ne_10m_geography_marine_polys.geojson', ROOT)));
const records = JSON.parse(readFileSync(extentsUrl));

const SPECS = {
  'persian-gulf': [marine, ['Persian Gulf']],
  'hudson-bay': [marine, ['Hudson Bay']],
  'caribbean-sea': [marine, ['Caribbean Sea']],
  'south-china-sea': [marine, ['South China Sea']],
  'bay-of-bengal': [marine, ['Bay of Bengal']],
  'north-sea': [marine, ['North Sea']],
  'arabian-sea': [marine, ['Arabian Sea']],
  'coral-sea': [marine, ['Coral Sea']],
  'tasman-sea': [marine, ['Tasman Sea']],
  'gulf-of-california': [marine, ['Golfo de California']],
  'gulf-of-guinea': [marine, ['Gulf of Guinea']],
  'barents-sea': [marine, ['Barents Sea']],
  'bering-sea': [marine, ['Bering Sea']],
  'sea-of-okhotsk': [marine, ['Sea of Okhotsk']],
  'sea-of-japan': [marine, ['Sea of Japan']],
  'east-china-sea': [marine, ['East China Sea']],
  'yellow-sea': [marine, ['Yellow Sea']],
  'philippine-sea': [marine, ['Philippine Sea']],
  'irish-sea': [marine, ['Irish Sea']],
  'bay-of-biscay': [marine, ['Bay of Biscay']],
  'gulf-of-alaska': [marine, ['Gulf of Alaska']],
  'gulf-of-st-lawrence': [marine, ['Gulf of Saint Lawrence']],
  'chesapeake-bay': [marine, ['Chesapeake Bay']],
  'lake-maracaibo': [marine, ['Lago de Maracaibo']],
  sognefjord: [marine, ['Sognefjorden']],
  'great-bear-lake': [lakes, ['Great Bear Lake']],
  'great-slave-lake': [lakes, ['Great Slave Lake']],
  'lake-winnipeg': [lakes, ['Lake Winnipeg']],
  'lake-athabasca': [lakes, ['Lake Athabasca']],
  'lake-chad': [lakes, ['Lake Chad']],
  'lake-eyre': [lakes, ['Lake Eyre North', 'Lake Eyre South']],
  'lake-van': [lakes, ['Lake Van']],
  'tonle-sap': [lakes, ['Tonlé Sap']],
  'qinghai-lake': [lakes, ['Qinghai Hu']],
};

function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    const cosine = Math.cos((points[start][1] + points[end][1]) / 2 * DEG);
    const x = points[start][0] * cosine;
    const y = points[start][1];
    const dx = points[end][0] * cosine - x;
    const dy = points[end][1] - y;
    const length = Math.hypot(dx, dy);
    let selected = -1;
    let maximum = tolerance;
    for (let i = start + 1; i < end; i++) {
      const u = points[i][0] * cosine - x;
      const v = points[i][1] - y;
      const distance = length > 1e-12 ? Math.abs(u * dy - v * dx) / length : Math.hypot(u, v);
      if (distance > maximum) { maximum = distance; selected = i; }
    }
    if (selected >= 0) {
      keep[selected] = 1;
      stack.push([start, selected], [selected, end]);
    }
  }
  return points.filter((_, index) => keep[index]);
}

function simplifyRing(ring) {
  const midpoint = ring.length >> 1;
  return [...simplify(ring.slice(0, midpoint + 1), TOLERANCE).slice(0, -1), ...simplify(ring.slice(midpoint), TOLERANCE)]
    .map(([lng, lat]) => [Number(lng.toFixed(4)), Number(lat.toFixed(4))]);
}

for (const [id, [collection, names]] of Object.entries(SPECS)) {
  const features = collection.features.filter((feature) => names.includes(feature.properties.name));
  const found = new Set(features.map((feature) => feature.properties.name));
  if (names.some((name) => !found.has(name))) throw new Error(`${id}: named Natural Earth feature missing`);
  const polygons = features.flatMap((feature) => feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates)
    .map((polygon) => polygon.map(simplifyRing));
  const kind = collection === lakes ? 'lakes' : 'geography marine polygons';
  records[id] = {
    type: 'polygon', polygons,
    source: `Natural Earth 1:10m ${kind}, ${names.map((name) => `"${name}"`).join(' + ')}`,
    sourceUrl: collection === lakes
      ? 'https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-lakes/'
      : 'https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-geography-marine-polys/',
    license: 'Public domain', attribution: 'Natural Earth',
    sourceVertices: features.flatMap((feature) => feature.geometry.coordinates).flat(4).length / 2,
    vertices: polygons.flat(2).length,
  };
}

const text = `${JSON.stringify(records, null, 2)}\n`;
for (const id of Object.keys(SPECS)) {
  const record = records[id];
  if (Buffer.byteLength(JSON.stringify(record)) > 100_000) throw new Error(`${id} exceeds 100 KB`);
}
if (Buffer.byteLength(text) > 4_500_000) throw new Error('extent sidecar exceeds 4.5 MB');
writeFileSync(extentsUrl, text);
console.log(`Wrote ${Object.keys(records).length} extents (${Object.keys(SPECS).length} Extents2 additions)`);
