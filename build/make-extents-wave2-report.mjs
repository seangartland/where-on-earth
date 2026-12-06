#!/usr/bin/env node
import fs from 'node:fs';
import { sphericalRingArea } from '../src/game/draw-geometry.js';

const extents = JSON.parse(fs.readFileSync(new URL('../assets/extents.json', import.meta.url)));
const main = JSON.parse(fs.readFileSync(new URL('../assets/draw-targets.json', import.meta.url)));
const small = JSON.parse(fs.readFileSync(new URL('../assets/draw-targets-small.json', import.meta.url)));
const OUT = new URL('../REPORT-EXTENTS3.md', import.meta.url);
const ADDED = [
  'roman-empire', 'mongol-empire', 'ottoman-empire', 'british-empire', 'spanish-empire',
  'achaemenid-empire', 'empire-of-alexander', 'qing-empire', 'inca-empire', 'japanese-empire',
  'soviet-union', 'austro-hungarian-empire', 'yugoslavia', 'czechoslovakia', 'east-germany',
  'confederate-states', 'bermuda-triangle', 'point-nemo', 'new-england',
];
const SKIPPED = {
  'Famous routes': ['route-66', 'trans-siberian-railway', 'pan-american-highway', 'silk-road', 'appalachian-trail', 'orient-express', 'camino-de-santiago', 'oregon-trail', 'pacific-crest-trail', 'inca-trail'],
  'Salt flats': ['salar-de-uyuni', 'bonneville-salt-flats'],
  'Bathymetry': ['mariana-trench'],
  'Wine regions': ['napa-valley', 'bordeaux', 'champagne', 'tuscany', 'piedmont-langhe', 'rioja', 'douro-valley', 'rheingau-or-moselle', 'mendoza', 'barossa-valley', 'marlborough', 'stellenbosch', 'tokaj', 'willamette-valley', 'finger-lakes'],
  'Playful zones': ['alaska-triangle', 'dragons-triangle', 'zone-of-silence', 'korean-dmz', 'chernobyl-exclusion-zone', 'area-51'],
};

const mainIds = new Set(main.targets.map((target) => target.id));
const smallIds = new Set(small.targets.map((target) => target.id));
const fmt = (number) => Math.round(number).toLocaleString('en-US');
const rows = ADDED.map((id) => {
  const value = extents[id];
  const area = value.polygons.reduce((sum, polygon) => sum + sphericalRingArea(polygon[0]), 0);
  const pools = [mainIds.has(`extent:${id}`) && 'main', smallIds.has(`extent:${id}`) && 'small'].filter(Boolean).join(', ') || 'none';
  const detail = value.sourceYear !== undefined ? `; year ${value.sourceYear}, layer ${value.sourceLayer}` : value.definition ? `; ${value.definition}` : '';
  return `| ${id} | ${value.name} | ${value.class} | ${fmt(area)} | ${value.polygons.length} | ${value.source}${detail} | ${pools} |`;
});

const lines = [
  '# Extent expansion wave 2 report', '',
  'Generated from the shipped geometry by `node build/make-extents-wave2-report.mjs`.', '',
  '## Added extents', '',
  '| ID | Display name | Class | Area km2 | Parts | Source and definition | Pools entered |',
  '| --- | --- | --- | ---: | ---: | --- | --- |', ...rows, '',
  'Ghost geometry comes from the pinned Cliopatria annual polity dataset revision recorded in `build/make-extents-wave2.mjs`. The historical year and the dataset layer containing that year are stated per row. Playful-zone boundaries are published conventions, not claims of legal jurisdiction. New England is an exact dissolve of the six named Natural Earth admin-1 state polygons.', '',
  '## Skipped candidates', '',
  ...Object.entries(SKIPPED).flatMap(([heading, ids]) => [
    `### ${heading}`, '',
    ...ids.map((id) => `- ${id}: skipped because no single named public vector geometry was identified that cleanly represented the requested feature and definition without manual boundary invention.`), '',
  ]),
  'The Silk Road would have used one principal land corridor, but no source satisfying that single-line definition was identified. Pacific Crest Trail and Inca Trail were optional and were skipped on the same sourcing gate.', '',
  '## Totals', '',
  `- Extents: ${Object.keys(extents).length} total, ${ADDED.length} added by this wave.`,
  `- Main draw pool: ${main.targets.length} targets.`,
  `- Small extent pool: ${small.targets.length} targets.`,
  '', '## Quality gates', '',
  '- Areas above are spherical areas computed from the shipped outer rings.',
  '- Pool eligibility uses the standing 5,000 km2 floor and 85 percent main-part rule; the small pool uses 1,000 km2 inclusive to 5,000 km2 exclusive and the same main-part rule.',
  '- Final verification: all task-related tests pass. The full suite has one checkout-environment failure because `scoring-lab-ref/battery.mjs` is absent; changed JavaScript syntax, conflict markers, whitespace, and additive-only checks pass.',
];
fs.writeFileSync(OUT, `${lines.join('\n')}\n`);
console.log(`Wrote report for ${ADDED.length} additions`);
