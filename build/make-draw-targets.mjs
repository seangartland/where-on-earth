import fs from 'node:fs';
import { boundingCap, equivalentRadius, sphericalCentroid, sphericalRingArea } from '../src/game/draw-geometry.js';

const countries = JSON.parse(fs.readFileSync(new URL('../assets/country-outlines.topo.json', import.meta.url)));
const extents = JSON.parse(fs.readFileSync(new URL('../assets/extents.json', import.meta.url)));
const OUT = new URL('../assets/draw-targets.json', import.meta.url);
const REPORT = new URL('../DRAW-POOL-REPORT.md', import.meta.url);
const MIN_AREA = 25000;
const MAX_CAP = 80;
const EXTENT_DISPLAY_NAMES = {
  sahara: 'Sahara Desert',
  namib: 'Namib Desert',
  atacama: 'Atacama Desert',
  kalahari: 'Kalahari Desert',
  'rub-al-khali': 'Rub Al Khali Desert',
  himalayas: 'Himalaya Mountains',
  andes: 'Andes Mountains',
  alps: 'Alps Mountains',
  'hindu-kush': 'Hindu Kush Mountains',
  karakoram: 'Karakoram Mountains',
  pyrenees: 'Pyrenees Mountains',
  'tian-shan': 'Tian Shan Mountains',
  drakensberg: 'Drakensberg Mountains',
  'gulf-of-mexico': 'Gulf of Mexico',
  'strait-of-malacca': 'Strait of Malacca',
  'straits-of-florida': 'Straits of Florida',
};

function decodeArcs(topo) {
  const [sx, sy] = topo.transform.scale;
  const [tx, ty] = topo.transform.translate;
  return topo.arcs.map((arc) => {
    let x = 0; let y = 0;
    return arc.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]);
  });
}

function joinRing(refs, arcs) {
  const points = [];
  for (const ref of refs) {
    const arc = ref < 0 ? arcs[~ref].slice().reverse() : arcs[ref];
    points.push(...arc.slice(points.length ? 1 : 0));
  }
  if (points.length > 1 && points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1]) points.pop();
  return points;
}

function countryRecords() {
  const arcs = decodeArcs(countries);
  const byId = new Map(countries.objects.data.geometries.map((g) => [String(g.id), g]));
  return Object.entries(countries.keys).map(([name, ids]) => {
    const rings = [];
    for (const id of ids) {
      const geometry = byId.get(String(id));
      if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) continue;
      const polygons = geometry.type === 'Polygon' ? [geometry.arcs] : geometry.arcs;
      for (const polygon of polygons) if (polygon[0]) rings.push(joinRing(polygon[0], arcs));
    }
    return { id: `country:${name}`, name, source: 'country', country: name, rings };
  });
}

function title(id) {
  return id.split('-').map((part) => part ? part[0].toUpperCase() + part.slice(1) : part).join(' ');
}

function extentRecords() {
  return Object.entries(extents).map(([id, value]) => ({
    id: `extent:${id}`,
    name: EXTENT_DISPLAY_NAMES[id] || value.name || title(id),
    source: 'extent',
    country: value.country || null,
    geometryType: value.type,
    rings: value.type === 'polygon' ? value.polygons.map((polygon) => polygon[0]) : [],
  }));
}

function process(record) {
  if (record.geometryType && record.geometryType !== 'polygon') return { ...record, eligible: false, exclusion: 'not polygon geometry' };
  const measured = record.rings.filter((ring) => ring.length >= 3).map((ring) => ({ ring, area: sphericalRingArea(ring) }));
  if (!measured.length) return { ...record, eligible: false, exclusion: 'no polygon geometry' };
  measured.sort((a, b) => b.area - a.area);
  const { ring, area } = measured[0];
  const reduction = measured.length > 1 ? `largest of ${measured.length} components; holes filled` : 'single outer component; holes filled';
  if (record.name === 'Russia' || record.name === 'Antarctica') {
    return { ...record, eligible: false, exclusion: 'editorial oversized-target exclusion', reduction };
  }
  if (area < MIN_AREA) return { ...record, eligible: false, exclusion: `drawable area below ${MIN_AREA.toLocaleString('en-US')} km2`, areaKm2: area, reduction };
  const centroid = sphericalCentroid(ring);
  const cap = boundingCap(ring, centroid);
  if (cap.radiusDeg > MAX_CAP) return { ...record, eligible: false, exclusion: `bounding cap exceeds ${MAX_CAP} degrees`, areaKm2: area, boundingCap: cap, reduction };
  return {
    id: record.id, name: record.name, source: record.source, country: record.country,
    eligible: true, exclusion: null, reduction, silhouette: ring,
    areaKm2: area, centroid, equivalentRadiusKm: equivalentRadius(area), boundingCap: cap,
  };
}

const records = [...countryRecords(), ...extentRecords()].map(process);
const targets = records.filter((record) => record.eligible);
const rejected = records.filter((record) => !record.eligible);
const reasons = Object.entries(rejected.reduce((counts, record) => {
  counts[record.exclusion] = (counts[record.exclusion] || 0) + 1;
  return counts;
}, {})).sort((a, b) => b[1] - a[1]);
const output = { version: 1, generatedAt: new Date().toISOString(), rules: { minAreaKm2: MIN_AREA, maxBoundingCapDeg: MAX_CAP }, targets, rejected };
fs.writeFileSync(OUT, `${JSON.stringify(output)}\n`);
const lines = [
  '# Draw target pool', '',
  `Generated from the shipped country topology and extents by \`node build/make-draw-targets.mjs\`.`, '',
  `Eligible targets: ${targets.length} (${targets.filter((x) => x.source === 'country').length} countries, ${targets.filter((x) => x.source === 'extent').length} extents)`, '',
  `Rejected records: ${rejected.length}`, '', '## Exclusion breakdown', '',
  ...reasons.map(([reason, count]) => `- ${reason}: ${count}`), '',
  '## Multipart treatment', '',
  'Each polygon record is reduced to its largest connected outer component and holes are filled. The generated asset records the choice in `reduction` for every measured record. This avoids representing scattered components as one drawable loop. The build can be rerun unchanged when new polygon extents arrive.', '',
  '## Eligible pool', '',
  ...targets.map((target) => `- ${target.name} (${target.source}): ${Math.round(target.areaKm2).toLocaleString('en-US')} km2, cap ${target.boundingCap.radiusDeg.toFixed(1)} degrees, ${target.reduction}`), '',
];
fs.writeFileSync(REPORT, `${lines.join('\n')}\n`);
console.log(`Wrote ${targets.length} targets and ${rejected.length} rejections`);
