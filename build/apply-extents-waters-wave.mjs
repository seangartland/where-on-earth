#!/usr/bin/env node
// Waters wave (BRIEF-WATERS-WAVE.md, 2026-12-08): sounds, bays, channels and seas.
// Natural Earth 1:10m marine polygons by name (the arabian-sea/chesapeake-bay precedent,
// apply-extents2.mjs's SPECS/simplify/TOLERANCE verbatim) with an OpenStreetMap polygon
// fallback (the waterways/common.py precedent) for the handful of bodies NE's 10m marine
// layer does not carry as a named feature.
// Usage: node build/apply-extents-waters-wave.mjs <id> [<id> ...]
import { readFileSync, writeFileSync } from 'node:fs';

const TOLERANCE = 0.015;
const DEG = Math.PI / 180;
const EARTH = 6371.0088;
const ROOT = new URL('../', import.meta.url);
const extentsUrl = new URL('assets/extents.json', ROOT);
const marine = JSON.parse(readFileSync(new URL('build/extent-sources/ne_10m_geography_marine_polys.geojson', ROOT)));

const NE_SPECS = {
  'pamlico-sound': ['Pamlico Sound'],
  'long-island-sound': ['Long Island Sound'],
  'albemarle-sound': ['Albemarle Sound'],
  'san-francisco-bay': ['San Francisco Bay'],
  'delaware-bay': ['Delaware Bay'],
  'cook-inlet': ['Cook Inlet'],
  'bristol-bay': ['Bristol Bay'],
  'james-bay': ['James Bay'],
  'labrador-sea': ['Labrador Sea'],
  'east-siberian-sea': ['East Siberian Sea'],
  'kara-sea': ['Kara Sea'],
  'laptev-sea': ['Laptev Sea'],
  'chukchi-sea': ['Chukchi Sea'],
  'beaufort-sea': ['Beaufort Sea'],
  'norwegian-sea': ['Norwegian Sea'],
  'greenland-sea': ['Greenland Sea'],
  'mozambique-channel': ['Mozambique Channel'],
  'arafura-sea': ['Arafura Sea'],
  'timor-sea': ['Timor Sea'],
  'celebes-sea': ['Celebes Sea'],
  'banda-sea': ['Banda Sea'],
  'sulu-sea': ['Sulu Sea'],
  'gulf-of-thailand': ['Gulf of Thailand'],
  'adriatic-sea': ['Adriatic Sea'],
  'aegean-sea': ['Aegean Sea'],
  'ionian-sea': ['Ionian Sea'],
  'tyrrhenian-sea': ['Tyrrhenian Sea'],
  'white-sea': ['White Sea'],
  'great-australian-bight': ['Great Australian Bight'],
};

const OSM_SPECS = {
  'puget-sound': { kind: 'relation', ref: 13316229, title: 'Puget Sound' },
  'mobile-bay': { kind: 'relation', ref: 10736849, title: 'Mobile Bay' },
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

function sphericalRingAreaKm2(ring) {
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    let d = (b[0] - a[0]) * DEG;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    total += d * (2 + Math.sin(a[1] * DEG) + Math.sin(b[1] * DEG));
  }
  const area = Math.abs(total) * EARTH * EARTH / 2;
  return Math.min(area, 4 * Math.PI * EARTH * EARTH - area);
}

function polygonsAreaKm2(polygons) {
  let area = 0;
  for (const rings of polygons) {
    area += sphericalRingAreaKm2(rings[0]);
    for (const hole of rings.slice(1)) area -= sphericalRingAreaKm2(hole);
  }
  return area;
}

function buildFromNE(id, names) {
  const features = marine.features.filter((feature) => names.includes(feature.properties.name));
  const found = new Set(features.map((feature) => feature.properties.name));
  if (names.some((name) => !found.has(name))) throw new Error(`${id}: named Natural Earth feature missing`);
  const polygons = features.flatMap((feature) => feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates)
    .map((polygon) => polygon.map(simplifyRing));
  return {
    type: 'polygon', polygons,
    source: `Natural Earth 1:10m geography marine polygons, ${names.map((name) => `"${name}"`).join(' + ')}`,
    sourceUrl: 'https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-geography-marine-polys/',
    license: 'Public domain', attribution: 'Natural Earth',
    sourceVertices: features.flatMap((feature) => feature.geometry.coordinates).flat(4).length / 2,
    vertices: polygons.flat(2).length,
  };
}

function buildFromOSM(id, spec) {
  const raw = JSON.parse(readFileSync(new URL(`build/extent-sources/${id}-osm.geojson`, ROOT)));
  const rawPolygons = raw.type === 'Polygon' ? [raw.coordinates] : raw.coordinates;
  const polygons = rawPolygons.map((polygon) => polygon.map(simplifyRing));
  const sourceVertices = rawPolygons.flat(2).length;
  return {
    type: 'polygon', polygons,
    source: `${spec.title}: OpenStreetMap ${spec.kind} ${spec.ref}, natural=bay/strait boundary (no Natural Earth 1:10m marine polygon feature for this body)`,
    sourceUrl: `https://www.openstreetmap.org/${spec.kind}/${spec.ref}`,
    license: 'ODbL', attribution: '© OpenStreetMap contributors',
    sourceVertices, vertices: polygons.flat(2).length,
  };
}

const records = JSON.parse(readFileSync(extentsUrl));
const ids = process.argv.slice(2);
if (!ids.length) throw new Error('usage: apply-extents-waters-wave.mjs <id> [<id> ...]');

for (const id of ids) {
  if (id in records) throw new Error(`${id}: already in extents.json`);
  const record = id in NE_SPECS ? buildFromNE(id, NE_SPECS[id]) : id in OSM_SPECS ? buildFromOSM(id, OSM_SPECS[id]) : (() => { throw new Error(`${id}: no spec`); })();
  const nbytes = Buffer.byteLength(JSON.stringify(record));
  if (nbytes > 100_000) throw new Error(`${id}: record ${nbytes} bytes exceeds the 100 KB cap`);
  const areaKm2 = polygonsAreaKm2(record.polygons);
  records[id] = record;
  writeFileSync(extentsUrl, `${JSON.stringify(records, null, 2)}\n`);
  console.log(JSON.stringify({ id, areaKm2: Math.round(areaKm2), sourceVertices: record.sourceVertices, vertices: record.vertices, bytes: nbytes, source: record.source }));
}
