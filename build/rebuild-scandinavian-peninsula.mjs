#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = new URL('../', import.meta.url);
const extentsUrl = new URL('assets/extents.json', ROOT);
const quarantineUrl = new URL('assets/extents-quarantine.json', ROOT);
const countriesUrl = new URL('assets/country-outlines.topo.json', ROOT);
const id = 'scandinavian-peninsula';

function decodeArcs(topo) {
  const [sx, sy] = topo.transform.scale;
  const [tx, ty] = topo.transform.translate;
  return topo.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]);
  });
}

function joinRing(refs, arcs) {
  const points = [];
  for (const ref of refs) {
    const arc = ref < 0 ? arcs[~ref].slice().reverse() : arcs[ref];
    points.push(...arc.slice(points.length ? 1 : 0));
  }
  return points;
}

function geometryPolygons(geometry, arcs) {
  const polygons = geometry.type === 'Polygon' ? [geometry.arcs] : geometry.arcs;
  return polygons.map((polygon) => polygon.map((ring) => joinRing(ring, arcs)));
}

const extents = JSON.parse(fs.readFileSync(extentsUrl));
const quarantine = JSON.parse(fs.readFileSync(quarantineUrl));
const previous = quarantine[id] || extents[id];
if (!previous) throw new Error(`${id} is missing from both extents files`);

const countries = JSON.parse(fs.readFileSync(countriesUrl));
const arcs = decodeArcs(countries);
const sweden = countries.objects.data.geometries.find((geometry) => geometry.id === 'SWE');
if (!sweden) throw new Error('Sweden is missing from the Natural Earth country topology');

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'scandinavia-rebuild-'));
const input = path.join(temporary, 'input.geojson');
const output = path.join(temporary, 'output.geojson');
const features = [
  { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: previous.polygons[0] } },
  ...geometryPolygons(sweden, arcs).map((coordinates) => ({
    type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates },
  })),
];
fs.writeFileSync(input, JSON.stringify({ type: 'FeatureCollection', features }));
execFileSync('mapshaper', ['-i', input, 'combine-files', '-merge-layers', '-clean', '-dissolve', '-o', output], { stdio: 'inherit' });
const dissolved = JSON.parse(fs.readFileSync(output));
const geometry = dissolved.type === 'GeometryCollection' ? dissolved.geometries[0] : dissolved.features?.[0]?.geometry;
if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) throw new Error('mainland dissolve produced no polygon');
const components = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
components.sort((a, b) => b[0].length - a[0].length);

const roundPolygon = (polygon) => polygon.map((ring) => ring.map(([longitude, latitude]) => [
  Number(longitude.toFixed(4)), Number(latitude.toFixed(4)),
]));
const polygons = [components[0], previous.polygons[1], previous.polygons[2]].map(roundPolygon);
const record = {
  name: 'Scandinavian Peninsula',
  type: 'polygon',
  polygons,
  source: 'Natural Earth 1:10m land and country polygons, constructed definition: full Norway-Sweden mainland plus connected northwestern Finland from the prior White Sea-Gulf of Bothnia divide clip',
  sourceUrl: 'https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/',
  license: 'Public domain',
  attribution: 'Natural Earth',
  sourceVertices: polygons.flat(2).length,
  vertices: polygons.flat(2).length,
};

extents[id] = record;
delete quarantine[id];
fs.writeFileSync(extentsUrl, `${JSON.stringify(extents)}\n`);
fs.writeFileSync(quarantineUrl, `${JSON.stringify(quarantine)}\n`);
fs.rmSync(temporary, { recursive: true });
console.log(`Restored ${id} with ${polygons.length} components and ${record.vertices} vertices`);
