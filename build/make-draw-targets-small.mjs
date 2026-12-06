import fs from 'node:fs';
import { boundingCap, equivalentRadius, sphericalCentroid, sphericalRingArea } from '../src/game/draw-geometry.js';

const extents = JSON.parse(fs.readFileSync(new URL('../assets/extents.json', import.meta.url)));
const OUT = new URL('../assets/draw-targets-small.json', import.meta.url);
const MIN_AREA = 1000;
const MAX_AREA = 5000;
const MIN_MAIN_PART_SHARE = 0.85;

const title = (id) => id.split('-').map((word) => word ? word[0].toUpperCase() + word.slice(1) : word).join(' ');
const targets = [];
const rejected = [];

for (const [id, extent] of Object.entries(extents)) {
  if (extent.type !== 'polygon') continue;
  const parts = extent.polygons
    .filter((polygon) => polygon[0]?.length >= 3)
    .map((polygon) => ({ ring: polygon[0], area: sphericalRingArea(polygon[0]) }))
    .sort((a, b) => b.area - a.area);
  if (!parts.length) continue;
  const totalArea = parts.reduce((sum, part) => sum + part.area, 0);
  const main = parts[0];
  const mainPartShare = main.area / totalArea;
  const name = extent.name || title(id);
  if (main.area < MIN_AREA || main.area > MAX_AREA || mainPartShare < MIN_MAIN_PART_SHARE) {
    rejected.push({ id: `extent:${id}`, name, areaKm2: main.area, mainPartShare,
      exclusion: main.area < MIN_AREA ? `drawable area below ${MIN_AREA} km2`
        : main.area > MAX_AREA ? `drawable area above ${MAX_AREA} km2`
          : `main component share below ${MIN_MAIN_PART_SHARE * 100}%` });
    continue;
  }
  const centroid = sphericalCentroid(main.ring);
  targets.push({
    id: `extent:${id}`, name, source: 'extent', country: extent.country || null,
    areaKm2: main.area, centroid, equivalentRadiusKm: equivalentRadius(main.area),
    silhouette: main.ring, boundingCap: boundingCap(main.ring, centroid),
  });
}

const output = {
  version: 1,
  generatedAt: new Date().toISOString(),
  rules: { minAreaKm2: MIN_AREA, maxAreaKm2: MAX_AREA, minMainPartShare: MIN_MAIN_PART_SHARE },
  targets,
  rejected,
};
fs.writeFileSync(OUT, `${JSON.stringify(output)}\n`);
console.log(`Wrote ${targets.length} small targets and ${rejected.length} rejections`);
