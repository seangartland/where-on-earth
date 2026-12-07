import fs from 'node:fs';

const EXTENTS = new URL('../assets/extents.json', import.meta.url);
const QUARANTINE = new URL('../assets/extents-quarantine.json', import.meta.url);
const expectedIds = [
  'achaemenid-empire', 'austro-hungarian-empire', 'aztec-empire', 'bohemia', 'british-empire', 'byzantine-empire',
  'confederate-states', 'czechoslovakia', 'east-germany', 'empire-of-alexander', 'first-french-empire', 'han-dynasty',
  'holy-roman-empire', 'inca-empire', 'japanese-empire', 'mali-empire', 'maurya-empire', 'mongol-empire', 'mughal-empire',
  'neo-assyrian-empire', 'ottoman-empire', 'polish-lithuanian-commonwealth', 'qing-empire', 'republic-of-texas',
  'roman-empire', 'seljuk-empire', 'songhai-empire', 'soviet-union', 'spanish-empire', 'tang-dynasty', 'timurid-empire',
  'transylvania', 'umayyad-caliphate', 'yugoslavia',
].sort();

const extents = JSON.parse(fs.readFileSync(EXTENTS, 'utf8'));
const quarantine = JSON.parse(fs.readFileSync(QUARANTINE, 'utf8'));
const cliopatriaIds = Object.entries(extents)
  .filter(([, extent]) => extent.source?.includes('Cliopatria'))
  .map(([id]) => id)
  .sort();
const missing = expectedIds.filter((id) => !cliopatriaIds.includes(id));
const unexpected = cliopatriaIds.filter((id) => !expectedIds.includes(id));

if (missing.length || unexpected.length) {
  throw new Error(`Cliopatria census differs from the approved list. Missing: ${missing.join(', ') || 'none'}. Unexpected: ${unexpected.join(', ') || 'none'}.`);
}

for (const id of cliopatriaIds) {
  if (quarantine[id]) throw new Error(`${id} is already quarantined`);
  quarantine[id] = extents[id];
  delete extents[id];
}

fs.writeFileSync(EXTENTS, `${JSON.stringify(extents)}\n`);
fs.writeFileSync(QUARANTINE, `${JSON.stringify(quarantine)}\n`);
console.log(`Quarantined ${cliopatriaIds.length} Cliopatria extents; quarantine now holds ${Object.keys(quarantine).length} entries.`);
