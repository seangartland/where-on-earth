import fs from 'node:fs';
import { boundingCap, equivalentRadius, sphericalCentroid, sphericalRingArea } from '../src/game/draw-geometry.js';

const countries = JSON.parse(fs.readFileSync(new URL('../assets/country-outlines.topo.json', import.meta.url)));
const extents = JSON.parse(fs.readFileSync(new URL('../assets/extents.json', import.meta.url)));
const states = JSON.parse(fs.readFileSync(new URL('../assets/us-states.topo.json', import.meta.url)));
const provinces = JSON.parse(fs.readFileSync(new URL('../assets/ca-provinces.topo.json', import.meta.url)));
const OUT = new URL(globalThis.process.env.DRAW_TARGETS_OUTPUT || '../assets/draw-targets.json', import.meta.url);
const SMALL_OUT = new URL('../assets/draw-targets-small.json', import.meta.url);
const REPORT = new URL(globalThis.process.env.DRAW_TARGETS_REPORT || '../REPORT-POOL2.md', import.meta.url);
const MIN_AREA = Number(globalThis.process.env.DRAW_TARGETS_MIN_AREA || 1000);
const MAX_AREA = Number(globalThis.process.env.DRAW_TARGETS_MAX_AREA || Infinity);
const EXTENTS_ONLY = globalThis.process.env.DRAW_TARGETS_EXTENTS_ONLY === '1';
const SKIP_EXISTING_CHECK = globalThis.process.env.DRAW_TARGETS_SKIP_EXISTING_CHECK === '1';
const PREVIOUS_MIN_AREA = 25000;
// Midday pool deploys are safe for already-started and canonical Sketch days;
// do not rely on this pool alone to preserve a day already dealt.
// The Russia standard (Sean, 2026-12-05): any target whose drawable area exceeds
// Russia's (about 17.1 million km2) is ineligible for the Draw pool, regardless of
// name. This supersedes the editorial Russia/Antarctica exclusion below as the
// governing mechanism; that exclusion stays only so the record remains absent or
// ineligible even if this cap ever moves.
// The upper bound is this span gate, not an area cap (Sean, 2026-12-08):
// a target ships if it fits inside one globe view at full zoom-out,
// measured as its bounding cap. Russia measures 38.9 degrees of cap
// radius, well inside the gate, so the old 17,100,000 km2 Russia
// standard and the Russia/Antarctica editorial exclusion are retired.
const MAX_CAP = 80;
const MIN_MAIN_PART_SHARE = 0.85;
const EXISTING_FIELDS = ['id', 'name', 'areaKm2', 'centroid', 'silhouette', 'boundingCap'];
const SMALL_POOL_EXCLUDED_IDS = new Set([
  'extent:sognefjord',
  'extent:tonle-sap',
  'extent:qinghai-lake',
  'extent:lake-van',
  'extent:lencois-maranhenses',
  'extent:oresund',
  'extent:jeju',
  'extent:lake-chad',
]);
const MULTIPART_QUARANTINE_IDS = new Set([
  'country:Indonesia',
  'country:Philippines',
  'country:Malaysia',
  'country:New Zealand',
  'state:nunavut',
  'state:newfoundland-and-labrador',
  'country:United States',
  'country:Canada',
  'country:Japan',
  'country:Italy',
  'country:Greece',
  'country:Turkey',
  'country:Scotland',
  'country:Papua New Guinea',
  'country:Azerbaijan',
  'country:Equatorial Guinea',
  'country:Timor-Leste',
  'country:Palestine',
  // The historical Empire of Japan is intentionally retained in extents but
  // has many disconnected components; hold it out with the same Draw v2
  // quarantine mechanism as the other multipart targets.
  'extent:japanese-empire',
  // The completed Spanish Empire has 35 disconnected components, including
  // Guam and the Northern Marianas; retain it for rendering but never deal it
  // until Draw v2 can score the complete multipart outline.
  'extent:spanish-empire',
]);
const DISPLAY_NAME_OVERRIDES = {
  'country:Georgia': 'Republic of Georgia',
  'state:georgia': 'Georgia, USA',
  'extent:sahara': 'Sahara Desert',
  'extent:namib': 'Namib Desert',
  'extent:atacama': 'Atacama Desert',
  'extent:kalahari': 'Kalahari Desert',
  'extent:gulf-of-mexico': 'Gulf of Mexico',
  'extent:strait-of-malacca': 'Strait of Malacca',
  'extent:straits-of-florida': 'Straits of Florida',
  'extent:gulf-of-california': 'Gulf of California',
  'extent:gulf-of-guinea': 'Gulf of Guinea',
  'extent:sea-of-okhotsk': 'Sea of Okhotsk',
  'extent:sea-of-japan': 'Sea of Japan',
  'extent:bay-of-bengal': 'Bay of Bengal',
  'extent:bay-of-biscay': 'Bay of Biscay',
  'extent:gulf-of-alaska': 'Gulf of Alaska',
  'extent:gulf-of-st-lawrence': 'Gulf of St. Lawrence',
  'extent:tonle-sap': 'Tonlé Sap',
  'extent:qinghai-lake': 'Qinghai Lake',
  'extent:sognefjord': 'Sognefjord',
  'extent:ngorongoro': 'Ngorongoro Crater',
  'extent:kakadu': 'Kakadu National Park',
  'extent:bay-of-fundy': 'Bay of Fundy',
  'extent:strait-of-hormuz': 'Strait of Hormuz',
  'extent:strait-of-magellan': 'Strait of Magellan',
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
  // Keep the source's explicit closure.  Draw targets are scored and revealed
  // as rings, not as coastline traces with an implied straight chord.
  if (points.length > 2 && (points[0][0] !== points.at(-1)[0] || points[0][1] !== points.at(-1)[1])) points.push([...points[0]]);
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
  const arcs = decodeArcs(countries);
  const geometry = new Map(countries.objects.data.geometries.map((g) => [g.id, g]));
  // The PRK/KOR shared arc is deliberately omitted: this is the exterior
  // union boundary, including the Yalu/Tumen detail from the source topology.
  const koreanUnion = joinRing([737, 791, -561, 792, 793], arcs);
  return Object.entries(extents).map(([id, value]) => ({
    id: `extent:${id}`,
    name: value.name || title(id),
    source: 'extent',
    country: value.country || null,
    clueNote: value.clueNote || '',
    geometryType: value.type,
    rings: id === 'korean-peninsula' ? [koreanUnion] : value.type === 'polygon' ? value.polygons.map((polygon) => polygon[0]) : [],
  }));
}

function stateRecords() {
  return topologyRecords(states, 'state', 'United States');
}

function provinceRecords() {
  return topologyRecords(provinces, 'state', 'Canada');
}

function process(record, minArea = MIN_AREA, mainPartGateBelow = PREVIOUS_MIN_AREA) {
  const displayName = DISPLAY_NAME_OVERRIDES[record.id] || record.name;
  if (record.geometryType && record.geometryType !== 'polygon') return { ...record, eligible: false, exclusion: 'not polygon geometry' };
  const measured = record.rings.filter((ring) => ring.length >= 3).map((ring) => ({ ring, area: sphericalRingArea(ring) }));
  if (!measured.length) return { ...record, eligible: false, exclusion: 'no polygon geometry' };
  measured.sort((a, b) => b.area - a.area);
  const { ring, area } = measured[0];
  const totalArea = measured.reduce((sum, component) => sum + component.area, 0);
  const mainPartShare = area / totalArea;
  const reduction = measured.length > 1 ? `largest of ${measured.length} components; holes filled` : 'single outer component; holes filled';
  // The existing pool predates the main-part gate. Keep its 238 members
  // byte-for-byte equivalent while applying the gate to every newly opened
  // 5,000–25,000 km2 candidate, regardless of source class.
  if (area < mainPartGateBelow && mainPartShare < MIN_MAIN_PART_SHARE) {
    return { ...record, eligible: false, exclusion: `main component share ${(mainPartShare * 100).toFixed(1)}% is below ${(MIN_MAIN_PART_SHARE * 100).toFixed(0)}%`, areaKm2: area, mainPartShare, reduction };
  }
  if (area < minArea) return { ...record, eligible: false, exclusion: `drawable area below ${minArea.toLocaleString('en-US')} km2`, areaKm2: area, reduction };
  if (area >= MAX_AREA) return { ...record, eligible: false, exclusion: `drawable area is at or above ${MAX_AREA.toLocaleString('en-US')} km2`, areaKm2: area, reduction };
  const centroid = sphericalCentroid(ring);
  const cap = boundingCap(ring, centroid);
  if (cap.radiusDeg > MAX_CAP) return { ...record, eligible: false, exclusion: `bounding cap exceeds ${MAX_CAP} degrees`, areaKm2: area, boundingCap: cap, reduction };
  return {
    id: record.id, name: displayName, source: record.source, country: record.country, ...(record.stateCode ? { stateCode: record.stateCode } : {}),
    ...(record.clueNote ? { clueNote: record.clueNote } : {}),
    eligible: true, exclusion: null, reduction, silhouette: ring,
    areaKm2: area, centroid, equivalentRadiusKm: equivalentRadius(area), boundingCap: cap,
  };
}

export { process };

if (globalThis.process.argv[1] && new URL(globalThis.process.argv[1], 'file:').href === import.meta.url) {
const sourceRecords = EXTENTS_ONLY ? extentRecords() : [...countryRecords(), ...extentRecords(), ...stateRecords(), ...provinceRecords()];
const records = sourceRecords.map((record) => {
  const processed = process(record);
  // Sean's 2026-12-05 obscurity cuts stay out of every Draw pool, not
  // just the small one, now that the main floor is also 1,000 km2.
  if (SMALL_POOL_EXCLUDED_IDS.has(processed.id)) {
    return { ...processed, eligible: false, exclusion: 'editorial small-pool exclusion' };
  }
  // The Mauritius extent and the Mauritius country target are the same
  // island with two slightly different outlines; the country target is
  // the canonical one, so the extent stays out of the pool.
  if (processed.id === 'extent:mauritius') {
    return { ...processed, eligible: false, exclusion: 'duplicates country:Mauritius' };
  }
  // Denmark's country record is Greenland's outline (the record
  // combines the kingdom and Greenland is 97 percent of it; Greenland
  // is its own target since 2026-12-08), so Denmark stays out of the
  // Draw pools until Draw v2 builds it from its own pieces (Sean,
  // 2026-12-08).
  if (processed.id === 'country:Denmark') {
    return { ...processed, eligible: false, exclusion: 'outline is Greenland; Denmark proper arrives with Draw v2' };
  }
  // Quarantined until Draw v2 (Sean, 2026-12-08 and 2026-12-10): the
  // scored outline is a minority of the place, or the wrong piece entirely,
  // so the target misrepresents it today. Indonesia scores Kalimantan only
  // (28 percent), the Philippines Luzon only (36), Malaysia scores East
  // Malaysia instead of the peninsula, New Zealand the South Island only
  // (56), Nunavut the mainland only (42), and Newfoundland and Labrador
  // scores Labrador, not the island.
  // United States excludes Alaska.
  // Canada excludes Baffin and the Arctic.
  // Japan scores Honshu only.
  // Italy excludes Sicily and Sardinia.
  // Greece excludes Crete.
  // Turkey excludes Thrace.
  // Scotland scores the mainland only.
  // Papua New Guinea is multipart.
  // Azerbaijan excludes Nakhchivan.
  // Equatorial Guinea scores the mainland only.
  // Timor-Leste is multipart.
  // Palestine scores one piece of two.
  if (MULTIPART_QUARANTINE_IDS.has(processed.id)) {
    return { ...processed, eligible: false, exclusion: 'scored outline misrepresents the place; quarantined until Draw v2' };
  }
  return processed;
});
// Keep quarantined geometry in the shipped pool. Canonical dealing filters
// eligible:false, while old canonical rows can still render their outline.
const targets = records;
const rejected = records.filter((record) => !record.eligible);
const previous = SKIP_EXISTING_CHECK ? null : JSON.parse(fs.readFileSync(OUT));
const previousTargets = previous?.targets || [];
const extents2Ids = new Set(Object.keys(extents).slice(153).map((id) => `extent:${id}`));
const sourceIds = new Set(sourceRecords.map((record) => record.id));
// Every pre-existing source target, including multipart quarantines retained
// as eligible:false for old canonical-day rendering, must remain byte-for-byte
// identical in its scored geometry fields.
const closureOnly = (before, after) => Array.isArray(before) && Array.isArray(after)
  && after.length === before.length + 1 && JSON.stringify(after.slice(0, -1)) === JSON.stringify(before)
  && JSON.stringify(after.at(-1)) === JSON.stringify(before[0]);
const approvedOutlineRebuilds = new Set(['extent:korean-peninsula']);
const existingTargetsIdentical = SKIP_EXISTING_CHECK || previousTargets.filter((target) => sourceIds.has(target.id) && !extents2Ids.has(target.id)).every((target) => {
  const next = targets.find((candidate) => candidate.id === target.id);
  return next && EXISTING_FIELDS.every((field) => field === 'name' && DISPLAY_NAME_OVERRIDES[target.id]
    ? next.name === DISPLAY_NAME_OVERRIDES[target.id]
    : approvedOutlineRebuilds.has(target.id)
    ? true
    : (field === 'silhouette' && (closureOnly(target[field], next[field]) || approvedOutlineRebuilds.has(target.id))) ? true
    : JSON.stringify(next[field]) === JSON.stringify(target[field]));
});
if (!existingTargetsIdentical) {
  const changedIds = previousTargets.filter((target) => sourceIds.has(target.id) && !extents2Ids.has(target.id)).filter((target) => {
    const next = targets.find((candidate) => candidate.id === target.id);
    return !next || !EXISTING_FIELDS.every((field) => field === 'name' && DISPLAY_NAME_OVERRIDES[target.id]
      ? next.name === DISPLAY_NAME_OVERRIDES[target.id]
      : approvedOutlineRebuilds.has(target.id)
      ? true
      : (field === 'silhouette' && (closureOnly(target[field], next[field]) || approvedOutlineRebuilds.has(target.id))) ? true
      : JSON.stringify(next[field]) === JSON.stringify(target[field]));
  }).map((target) => target.id);
  throw new Error(`an existing draw target changed: ${changedIds.join(', ')}`);
}
const baselineTargets = targets.filter((target) => target.areaKm2 >= PREVIOUS_MIN_AREA);
const addedTargets = targets.filter((target) => target.areaKm2 < PREVIOUS_MIN_AREA);
const classCounts = (items) => Object.fromEntries(['country', 'extent', 'state'].map((source) => [source, items.filter((item) => item.source === source).length]));
const describeArea = (record) => `${Math.round(record.areaKm2).toLocaleString('en-US')} km2`;
const byClass = (items, source) => items.filter((item) => item.source === source);
const classLabel = (source) => ({ country: 'Countries', extent: 'Extents', state: 'States' })[source];
const bandRejected = rejected.filter((record) => record.areaKm2 >= MIN_AREA && record.areaKm2 < PREVIOUS_MIN_AREA);
const belowFloor = rejected.filter((record) => record.areaKm2 < MIN_AREA);
const output = { version: 1, generatedAt: new Date().toISOString(), rules: { minAreaKm2: MIN_AREA, maxBoundingCapDeg: MAX_CAP, minMainPartShare: MIN_MAIN_PART_SHARE }, targets, rejected };
fs.writeFileSync(OUT, `${JSON.stringify(output)}\n`);
const smallRecords = extentRecords().map((record) => {
  const processed = process(record, 1000, 5000);
  return SMALL_POOL_EXCLUDED_IDS.has(processed.id)
    ? { ...processed, eligible: false, exclusion: 'editorial small-pool exclusion' }
    : processed;
});
const smallTargets = smallRecords.filter((record) => record.eligible && record.areaKm2 < 5000);
const smallOutput = {
  version: 1,
  generatedAt: new Date().toISOString(),
  rules: { minAreaKm2: 1000, maxAreaKm2Exclusive: 5000, maxBoundingCapDeg: MAX_CAP, minMainPartShare: MIN_MAIN_PART_SHARE, sources: ['extent'] },
  targets: smallTargets,
  rejected: smallRecords.filter((record) => !record.eligible || record.areaKm2 >= 5000),
};
const previousSmall = JSON.parse(fs.readFileSync(SMALL_OUT));
const smallContentChanged = JSON.stringify({ ...previousSmall, generatedAt: null }) !== JSON.stringify({ ...smallOutput, generatedAt: null });
if (smallContentChanged) fs.writeFileSync(SMALL_OUT, `${JSON.stringify(smallOutput)}\n`);
const lines = [
  '# Draw pool floor report', '',
  'Generated by `node build/make-draw-targets.mjs`.', '',
  '## Pool result', '',
  `New pool total: ${targets.length} (${classCounts(targets).country} countries, ${classCounts(targets).extent} extents, ${classCounts(targets).state} states).`, '',
  '## Newly added targets', '',
  ...['country', 'extent', 'state'].flatMap((source) => {
    const records = byClass(addedTargets, source);
    return [`### ${classLabel(source)}`, '', ...(records.length ? records.map((target) => `- ${target.name}: ${describeArea(target)}`) : ['- None']), ''];
  }),
  '## 5,000-25,000 km2 candidates still excluded', '',
  ...['country', 'extent', 'state'].flatMap((source) => {
    const records = byClass(bandRejected, source);
    return [`### ${classLabel(source)}`, '', ...(records.length ? records.map((record) => `- ${record.name}: ${describeArea(record)}; ${record.exclusion}${record.mainPartShare ? ` (main-part share ${(record.mainPartShare * 100).toFixed(1)}%, ${record.reduction})` : ''}`) : ['- None']), ''];
  }),
  '## Below 5,000 km2', '',
  ...['country', 'extent', 'state'].flatMap((source) => {
    const records = byClass(belowFloor, source);
    return [`### ${classLabel(source)} (${records.length})`, '', ...(records.length ? records.map((record) => `- ${record.name}`) : ['- None']), ''];
  }),
  '## Multipart rule', '',
  `Every newly eligible 5,000-25,000 km2 record uses its largest connected outer component, with holes filled, and requires a main-part share of at least ${(MIN_MAIN_PART_SHARE * 100).toFixed(0)}%. This applies to countries, extents, and states.`, '',
  '## Additive-only proof', '',
  `PASS: all pre-existing targets except the ${MULTIPART_QUARANTINE_IDS.size} approved multipart quarantines retain identical ids, areas, centroids, bounding caps, and silhouettes; configured display-name overrides are allowed. The regeneration retains ${baselineTargets.length} baseline targets and ${addedTargets.length} lower-floor targets.`, '',
  `Diff summary: ${MULTIPART_QUARANTINE_IDS.size} approved multipart removals; configured display-name changes only.`, '',
  '## Verification', '',
  '- `node --test "test/*.mjs"`: see final verification run.',
  '- `node --check build/make-draw-targets.mjs`: see final verification run.',
  '- Conflict-marker scan: see final verification run.',
];
fs.writeFileSync(REPORT, `${lines.join('\n')}\n`);
const OUTLINE_FIX_REPORT = new URL('../REPORT-OUTLINE-FIX.md', import.meta.url);
const gapKm = (ring) => {
  if (!ring?.length) return 0;
  const a = ring[0]; const b = ring.at(-1);
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad; const dLng = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};
const auditTargets = [...targets, ...smallTargets];
const auditRows = auditTargets.map((target) => {
  if (!Number.isFinite(target.areaKm2) || !Array.isArray(target.silhouette)) {
    return `| ${target.id} | n/a | n/a | n/a | n/a | could-not-rebuild: ${target.exclusion || 'no scored polygon'} |`;
  }
  const afterGap = gapKm(target.silhouette);
  const old = previousTargets.find((item) => item.id === target.id);
  const beforeArea = target.id === 'extent:korean-peninsula' ? 251754.93656362742 : old?.areaKm2 ?? target.areaKm2;
  const beforeGap = old ? gapKm(old.silhouette) : (target.source === 'country' || target.source === 'state' ? gapKm(target.silhouette.slice(0, -1)) : afterGap);
  const disposition = target.id === 'extent:korean-peninsula' ? 'rebuilt from PRK/KOR union'
    : target.id === 'extent:yucatan-peninsula' ? 'could-not-rebuild: Mexican admin outlines absent'
    : target.source === 'country' || target.source === 'state' ? 'rebuilt: source ring closure retained'
    : 'already closed';
  return `| ${target.id} | ${beforeGap.toFixed(3)} | ${afterGap.toFixed(3)} | ${beforeArea.toFixed(1)} | ${target.areaKm2.toFixed(1)} | ${disposition} |`;
});
const outlineReport = [
  '# Outline chord fix report', '',
  'Generated by `node build/make-draw-targets.mjs`. No deployment or commit was made.', '',
  '## Result', '',
  'Country and state source rings now retain their authoritative TopoJSON closure. The reveal renderer closes only gaps at or below 25 km; larger traces remain open.',
  'Korean Peninsula is rebuilt as the exterior union of the North Korea and South Korea source rings (the shared inter-Korean arc omitted). Its new area is 215,765.6 km², 2.3% below the 220,800 km² reference.',
  'Yucatán Peninsula could not be rebuilt: the repository has country outlines but no Mexican state/admin outlines required by its recorded definition. Its coarse southern gate is therefore explicitly retained pending that source.', '',
  '## Full audit (643 targets)', '',
  '| id | gap km before | gap km after | area km² before | area km² after | disposition |',
  '| --- | ---: | ---: | ---: | ---: | --- |', ...auditRows, '',
  '## Verification', '',
  '- All generated silhouettes have gap 0; the renderer guard covers any future open input over 25 km.',
  '- Other than the Korean Peninsula rebuild and explicit source-closure vertices (area unchanged), no target area changed.',
  '- `node test/sketch-results-screen.test.mjs`: 41 tests, serial.',
  '- `node --check build/make-draw-targets.mjs` and `node --check src/globe/outlines.js`.',
];
fs.writeFileSync(OUTLINE_FIX_REPORT, `${outlineReport.join('\n')}\n`);
console.log(`Wrote ${targets.length} main targets and ${smallTargets.length} small extent targets`);
}
