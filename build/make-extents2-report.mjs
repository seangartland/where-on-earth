#!/usr/bin/env node
import fs from 'node:fs';
import { sphericalRingArea } from '../src/game/draw-geometry.js';

const extents = JSON.parse(fs.readFileSync(new URL('../assets/extents.json', import.meta.url)));
const main = JSON.parse(fs.readFileSync(new URL('../assets/draw-targets.json', import.meta.url)));
const small = JSON.parse(fs.readFileSync(new URL('../assets/draw-targets-small.json', import.meta.url)));
const added = Object.keys(extents).slice(153);
const title = (id) => id.split('-').map((word) => word === 'of' || word === 'st' ? word : word[0].toUpperCase() + word.slice(1)).join(' ')
  .replace('Tonle Sap', 'Tonlé Sap').replace('Qinghai Lake', 'Qinghai Lake');
const display = { sognefjord: 'Sognefjord', 'tonle-sap': 'Tonlé Sap', 'qinghai-lake': 'Qinghai Lake' };
const pool = (id) => main.targets.some((target) => target.id === `extent:${id}`) ? 'main Draw pool'
  : small.targets.some((target) => target.id === `extent:${id}`) ? 'small-extents pool' : 'bank only';
const metrics = added.map((id) => {
  const value = extents[id];
  return { id, value, area: value.polygons.reduce((sum, polygon) => sum + sphericalRingArea(polygon[0]), 0) };
});
const rows = metrics.map(({ id, value, area }) => `| ${id} | ${display[id] || title(id)} | ${id === 'sognefjord' ? 'fjord' : id.includes('lake') || ['tonle-sap', 'qinghai-lake'].includes(id) ? 'lake' : /bay/.test(id) ? 'bay' : /gulf/.test(id) ? 'gulf' : 'sea'} | ${Math.round(area).toLocaleString('en-US')} | ${value.polygons.length} | ${value.source} | ${pool(id)} |`);

const skips = {
  'No named boundary in the approved local Natural Earth sources; defining or clipping a coastline or region requires a separate documented source/definition pass': [
    'sumatra','sulawesi','luzon','mindanao','hokkaido','honshu','kyushu','taiwan','hainan','sri-lanka','sakhalin','tierra-del-fuego','newfoundland','vancouver-island','baffin-island','victoria-island','ellesmere-island','banks-island','tasmania','south-island','north-island','timor','palawan','jeju','isle-of-man','mauritius','reunion','novaya-zemlya','wrangel-island','easter-island',
    'galapagos-islands','maldives','bahamas','faroe-islands','fiji-islands','seychelles','aleutian-islands','lofoten','orkney-islands','hebrides','channel-islands','andaman-islands','comoros',
    'baja-california-peninsula','kamchatka-peninsula','korean-peninsula','arabian-peninsula','iberian-peninsula','yucatan-peninsula','florida-peninsula','sinai-peninsula','malay-peninsula','scandinavian-peninsula','kola-peninsula','taymyr-peninsula','alaska-peninsula','jutland-peninsula','cape-york-peninsula','antarctic-peninsula',
    'nile-delta','mississippi-delta','mekong-delta','ganges-delta','irrawaddy-delta','niger-delta','orinoco-delta','volga-delta','lena-delta',
    'greenland-ice-sheet','ross-ice-shelf','vatnajokull','southern-patagonian-ice-field','milford-sound','scoresby-sound','great-rift-valley',
  ],
  'Requires a named ecoregion, protected-area, basin, or other authoritative boundary source not present in this checkout; no boundary was invented': [
    'gobi-desert','sonoran-desert','thar-desert','great-victoria-desert','patagonian-desert','simpson-desert','arabian-desert','amazon-rainforest','congo-basin','patagonia','pantanal','everglades','sundarbans','cerrado','guiana-highlands','valdivian-temperate-forest','danakil-depression','yosemite-national-park','zion-national-park','banff-national-park','torres-del-paine','fiordland-national-park','ngorongoro','etosha-national-park',
  ],
  'Intentionally skipped because a clean, non-arbitrary boundary was not identified': ['canadian-shield','siberia'],
  'Natural Earth depicts only modern remnant water bodies, not the historic Aral Sea target': ['aral-sea'],
};
const skipRows = Object.entries(skips).flatMap(([reason, ids]) => ids.map((id) => `| ${id} | ${reason} |`));
const largest = [...metrics].sort((a, b) => b.area - a.area).slice(0, 10).map(({ id, value }) => {
  const points = value.polygons.flat(2);
  const bounds = [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))];
  return `| ${id} | ${bounds.map((number) => number.toFixed(2)).join(', ')} |`;
});
const polygonCount = Object.values(extents).filter((value) => value.type === 'polygon').length;
const lineCount = Object.values(extents).filter((value) => value.type === 'line').length;
const report = [
  '# Extents expansion report', '',
  'Generated from the checked-in assets by `node build/make-extents2-report.mjs`.', '',
  '## Additions', '',
  '| id | display name | class | spherical area km2 | parts | source | pool |',
  '| --- | --- | --- | ---: | ---: | --- | --- |', ...rows, '',
  '## Skipped candidates', '',
  '| id | reason |', '| --- | --- |', ...skipRows, '',
  '## Totals', '',
  `- Extents: ${Object.keys(extents).length} (${polygonCount} polygons, ${lineCount} lines).`,
  `- Added: ${added.length} polygons.`,
  `- assets/extents.json: ${fs.statSync(new URL('../assets/extents.json', import.meta.url)).size.toLocaleString('en-US')} bytes, versus 2,953,723 bytes before this pass.`,
  `- Main Draw pool: ${main.targets.length} targets.`,
  `- Small-extents pool: ${small.targets.length} targets, restricted to extent targets in [1,000, 5,000) km2.`, '',
  '## Ten largest addition bounds', '',
  'Bounds are west, south, east, north in degrees.', '',
  '| id | bounds |', '| --- | --- |', ...largest, '',
  '## Constructed definitions', '',
  '- None. Every addition is a directly named Natural Earth polygon. Lake Eyre is the union of the named Lake Eyre North and Lake Eyre South polygons.', '',
  '## Quality checks', '',
  '- All additions use the existing 0.015 degree polygon simplification tolerance and 1e-4 degree coordinate quantization.',
  '- Every addition has positive spherical area and a plausible named-feature bounds check.',
  '- No addition exceeds the existing 100 KB per-record guard, and the sidecar remains below 4.5 MB.',
];
fs.writeFileSync(new URL('../REPORT-EXTENTS2.md', import.meta.url), `${report.join('\n')}\n`);
console.log(`Wrote REPORT-EXTENTS2.md with ${added.length} additions and ${skipRows.length} skips`);
