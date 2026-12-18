#!/usr/bin/env node
// Bank the approved historical outlines from the staged empire build.  This is
// the source-side step: make-draw-targets.mjs derives the shipped Sketch pool.
import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const EXTENTS = new URL('../assets/extents.json', import.meta.url);
const SOURCE = new URL('../empire-src/out/', import.meta.url);

const BANKED = [
  'achaemenid-empire', 'roman-empire', 'byzantine-empire', 'inca-empire',
  'empire-of-alexander', 'soviet-union', 'yugoslavia', 'czechoslovakia',
  'east-germany', 'neo-assyrian-empire', 'mongol-empire', 'timurid-empire',
  'maurya-empire', 'mali-empire', 'songhai-empire', 'seljuk-empire',
  'umayyad-caliphate', 'mughal-empire', 'qing-empire',
  'polish-lithuanian-commonwealth', 'austro-hungarian-empire', 'ottoman-empire',
  'transylvania', 'aztec-empire', 'japanese-empire',
];
const FORBIDDEN = new Set([
  'confederate-states', 'bohemia', 'spanish-empire', 'han-dynasty', 'tang-dynasty',
  'british-empire', 'first-french-empire', 'republic-of-texas', 'holy-roman-empire',
]);
const NOTES = {
  'mongol-empire': '1279-1284 combined Mongol Empire and khanates (Yuan, Ilkhanate, Chagatai, and Golden Horde).',
  'timurid-empire': "1405 at Timur's death; the Cliopatria boundary includes the full appanage system.",
  'maurya-empire': '250 BC after Kalinga; measured area is within the accepted 10-20% published-area band.',
  'mali-empire': '1380 peak; measured area is within the accepted 10-20% published-area band.',
  'songhai-empire': 'c. 1560-1590 peak; measured area is within the accepted 10-20% published-area band.',
  'umayyad-caliphate': '732-740 peak; measured area is within the accepted 10-20% published-area band.',
  'qing-empire': '1794-1796 peak; measured area is within the accepted 10-20% published-area band.',
  'polish-lithuanian-commonwealth': '1612-1618 peak; measured area is within the accepted 10-20% published-area band.',
  'transylvania': '1622-1661 Principality of Transylvania with Partium; measured area is within the accepted 10-20% published-area band.',
  'aztec-empire': '1519-1520 Triple Alliance at contact: a tribute hegemony, not one administered territory.',
  'japanese-empire': '1942-1943 maximum extent. Multipart outline is retained but ineligible for Sketch until Draw v2.',
};

const extents = JSON.parse(readFileSync(EXTENTS));
for (const id of FORBIDDEN) {
  if (id in extents) throw new Error(`forbidden empire already present: ${id}`);
}
for (const id of BANKED) {
  const record = JSON.parse(readFileSync(new URL(`${id}.json`, SOURCE)));
  if (record.type !== 'polygon' || record.class !== 'ghost' || !Array.isArray(record.polygons)) throw new Error(`invalid staged record: ${id}`);
  extents[id] = { ...record, definitionNote: NOTES[id] || `Definition: ${record.source}.` };
}
writeFileSync(EXTENTS, `${JSON.stringify(extents)}\n`);
console.log(`Banked ${BANKED.length} approved empire extents`);
