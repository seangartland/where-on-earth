import fs from 'node:fs';
import { boundingCap, equivalentRadius, sphericalCentroid, sphericalRingArea } from '../src/game/draw-geometry.js';

const countries = JSON.parse(fs.readFileSync(new URL('../assets/country-outlines.topo.json', import.meta.url)));
const extents = JSON.parse(fs.readFileSync(new URL('../assets/extents.json', import.meta.url)));
const states = JSON.parse(fs.readFileSync(new URL('../assets/us-states.topo.json', import.meta.url)));
const OUT = new URL('../assets/draw-targets.json', import.meta.url);
const REPORT = new URL('../REPORT-STATES.md', import.meta.url);
const MIN_AREA = 25000;
const MAX_CAP = 80;
const MIN_MAIN_PART_SHARE = 0.85;
const EXISTING_FIELDS = ['id', 'name', 'areaKm2', 'centroid', 'silhouette', 'boundingCap'];
const EXTENT_DISPLAY_NAMES = {
  sahara: 'Sahara Desert',
  namib: 'Namib Desert',
  atacama: 'Atacama Desert',
  kalahari: 'Kalahari Desert',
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

function topologyRecords(topo, source, country) {
  const arcs = decodeArcs(topo);
  return topo.objects.data.geometries.map((geometry) => {
    const polygons = geometry.type === 'Polygon' ? [geometry.arcs] : geometry.type === 'MultiPolygon' ? geometry.arcs : [];
    const rings = polygons.filter((polygon) => polygon[0]).map((polygon) => joinRing(polygon[0], arcs));
    return { id: `state:${geometry.properties.name.toLowerCase().replaceAll(' ', '-')}`, name: geometry.properties.name, source, country, stateCode: geometry.id, rings };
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

function stateRecords() {
  return topologyRecords(states, 'state', 'United States');
}

function process(record) {
  if (record.geometryType && record.geometryType !== 'polygon') return { ...record, eligible: false, exclusion: 'not polygon geometry' };
  const measured = record.rings.filter((ring) => ring.length >= 3).map((ring) => ({ ring, area: sphericalRingArea(ring) }));
  if (!measured.length) return { ...record, eligible: false, exclusion: 'no polygon geometry' };
  measured.sort((a, b) => b.area - a.area);
  const { ring, area } = measured[0];
  const totalArea = measured.reduce((sum, component) => sum + component.area, 0);
  const mainPartShare = area / totalArea;
  const reduction = measured.length > 1 ? `largest of ${measured.length} components; holes filled` : 'single outer component; holes filled';
  if (record.name === 'Russia' || record.name === 'Antarctica') {
    return { ...record, eligible: false, exclusion: 'editorial oversized-target exclusion', reduction };
  }
  if (record.source === 'state' && mainPartShare < MIN_MAIN_PART_SHARE) {
    return { ...record, eligible: false, exclusion: `main component share ${(mainPartShare * 100).toFixed(1)}% is below ${(MIN_MAIN_PART_SHARE * 100).toFixed(0)}%`, areaKm2: area, mainPartShare, reduction };
  }
  if (area < MIN_AREA) return { ...record, eligible: false, exclusion: `drawable area below ${MIN_AREA.toLocaleString('en-US')} km2`, areaKm2: area, reduction };
  const centroid = sphericalCentroid(ring);
  const cap = boundingCap(ring, centroid);
  if (cap.radiusDeg > MAX_CAP) return { ...record, eligible: false, exclusion: `bounding cap exceeds ${MAX_CAP} degrees`, areaKm2: area, boundingCap: cap, reduction };
  return {
    id: record.id, name: record.name, source: record.source, country: record.country, ...(record.stateCode ? { stateCode: record.stateCode } : {}),
    eligible: true, exclusion: null, reduction, silhouette: ring,
    areaKm2: area, centroid, equivalentRadiusKm: equivalentRadius(area), boundingCap: cap,
  };
}

const records = [...countryRecords(), ...extentRecords(), ...stateRecords()].map(process);
const targets = records.filter((record) => record.eligible);
const rejected = records.filter((record) => !record.eligible);
const previous = JSON.parse(fs.readFileSync(OUT));
const previousExisting = previous.targets.filter((target) => target.source !== 'state');
const nextExisting = targets.filter((target) => target.source !== 'state');
const existingTargetsIdentical = previousExisting.length === nextExisting.length && previousExisting.every((target) => {
  const next = nextExisting.find((candidate) => candidate.id === target.id);
  return next && EXISTING_FIELDS.every((field) => JSON.stringify(next[field]) === JSON.stringify(target[field]));
});
if (!existingTargetsIdentical) throw new Error('existing country or extent draw target changed');
const output = { version: 1, generatedAt: new Date().toISOString(), rules: { minAreaKm2: MIN_AREA, maxBoundingCapDeg: MAX_CAP, minMainPartShare: MIN_MAIN_PART_SHARE }, targets, rejected };
fs.writeFileSync(OUT, `${JSON.stringify(output)}\n`);
const stateTargets = targets.filter((target) => target.source === 'state');
const stateRejected = rejected.filter((record) => record.source === 'state');
const lines = [
  '# Draw states report', '',
  'Generated by `node build/make-draw-targets.mjs`.', '',
  '## Data source', '',
  '- Natural Earth v5.1.1, Admin 1 States, Provinces (1:10m), public domain.',
  '- https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_1_states_provinces.zip',
  '- The shipped `assets/us-states.topo.json` was built from that source by `build/make-us-states.mjs`, using the project\'s existing 0.02 degree simplification and 1e-4 quantization.', '',
  '## Pool result', '',
  `New pool total: ${targets.length} (${targets.filter((x) => x.source === 'country').length} countries, ${targets.filter((x) => x.source === 'extent').length} extents, ${stateTargets.length} states).`, '',
  '## Added states', '',
  ...stateTargets.map((target) => `- ${target.name}: ${Math.round(target.areaKm2).toLocaleString('en-US')} km2`), '',
  '## Excluded states', '',
  ...stateRejected.map((record) => `- ${record.name}: ${record.exclusion}${record.mainPartShare ? ` (main-part share ${(record.mainPartShare * 100).toFixed(1)}%)` : ''}`), '',
  '## Multipart rule', '',
  `A state uses its largest connected outer component, with holes filled. States require a main-part share of at least ${(MIN_MAIN_PART_SHARE * 100).toFixed(0)}%; this preserves a single drawable silhouette.`, '',
  '## Additive-only proof', '',
  `PASS: all ${previousExisting.length} pre-existing country and extent targets have identical ids, names, areas, centroids, bounding caps, and silhouettes. The regenerated asset adds only ${stateTargets.length} \`state:\` targets.`, '',
  '## Verification', '',
  '- `node --test "test/*.mjs"`: see commit-time test run.',
  '- `node --check` on changed JavaScript files: see commit-time guard.',
  '- Conflict-marker scan: see commit-time guard.', '',
  '## Sean phone verification', '',
  '- Start Draw the Shape repeatedly on a phone. Confirm a state clue has no suffix, its outline reveals correctly, and a five-round session never offers a second US state.', '',
];
fs.writeFileSync(REPORT, `${lines.join('\n')}\n`);
console.log(`Wrote ${targets.length} targets and ${rejected.length} rejections`);
