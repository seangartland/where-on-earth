#!/usr/bin/env node
import fs from 'node:fs';
import { boundingCap, equivalentRadius, sphericalCentroid, sphericalRingArea } from '../src/game/draw-geometry.js';

const extents = JSON.parse(fs.readFileSync(new URL('../assets/extents.json', import.meta.url)));
const OUT = new URL('../assets/draw-targets-small.json', import.meta.url);
const MIN_AREA = 1000;
const MAX_AREA = 5000;
const MAX_CAP = 80;
const MIN_MAIN_PART_SHARE = 0.85;

const title = (id) => id.split('-').map((part) => part ? part[0].toUpperCase() + part.slice(1) : part).join(' ');
const records = Object.entries(extents).map(([id, value]) => ({
  id: `extent:${id}`, name: value.name || title(id), source: 'extent', country: value.country || null,
  geometryType: value.type, rings: value.type === 'polygon' ? value.polygons.map((polygon) => polygon[0]) : [],
}));

function process(record) {
  if (record.geometryType !== 'polygon') return { ...record, eligible: false, exclusion: 'not polygon geometry' };
  const measured = record.rings.filter((ring) => ring.length >= 3).map((ring) => ({ ring, area: sphericalRingArea(ring) })).sort((a, b) => b.area - a.area);
  if (!measured.length) return { ...record, eligible: false, exclusion: 'no polygon geometry' };
  const totalArea = measured.reduce((sum, component) => sum + component.area, 0);
  const { ring, area } = measured[0];
  const mainPartShare = area / totalArea;
  const reduction = measured.length > 1 ? `largest of ${measured.length} components; holes filled` : 'single outer component; holes filled';
  if (area < MIN_AREA || area >= MAX_AREA) return { ...record, eligible: false, exclusion: `largest component outside ${MIN_AREA}-${MAX_AREA} km2 band`, areaKm2: area, mainPartShare, reduction };
  if (mainPartShare < MIN_MAIN_PART_SHARE) return { ...record, eligible: false, exclusion: `main component share ${(mainPartShare * 100).toFixed(1)}% is below 85%`, areaKm2: area, mainPartShare, reduction };
  const centroid = sphericalCentroid(ring);
  const cap = boundingCap(ring, centroid);
  if (cap.radiusDeg > MAX_CAP) return { ...record, eligible: false, exclusion: `bounding cap exceeds ${MAX_CAP} degrees`, areaKm2: area, mainPartShare, reduction };
  return { id: record.id, name: record.name, source: record.source, country: record.country, eligible: true, exclusion: null, reduction, silhouette: ring, areaKm2: area, centroid, equivalentRadiusKm: equivalentRadius(area), boundingCap: cap };
}

const processed = records.map(process);
const output = {
  version: 1, generatedAt: new Date().toISOString(),
  rules: { minAreaKm2: MIN_AREA, maxAreaKm2Exclusive: MAX_AREA, maxBoundingCapDeg: MAX_CAP, minMainPartShare: MIN_MAIN_PART_SHARE, source: 'extent' },
  targets: processed.filter((record) => record.eligible), rejected: processed.filter((record) => !record.eligible),
};
fs.writeFileSync(OUT, `${JSON.stringify(output)}\n`);
console.log(`Wrote ${output.targets.length} small extent targets and ${output.rejected.length} rejections`);
