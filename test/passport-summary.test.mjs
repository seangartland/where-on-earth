import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
const summarySource = source.match(/function passportSummary\(\) \{[\s\S]*?\n\}\n\nlet passportBox;/)?.[0]
  .replace(/\n\nlet passportBox;$/, '');
assert.ok(summarySource, 'passportSummary source found');

function summarize({ cities, landmarks, visits, order, meta = {} }) {
  const byId = new Map([...cities, ...landmarks].map((item) => [item.id, item]));
  const host = {
    locations: cities,
    landmarks,
    passport: { visits, order, meta },
    findLocation: (id) => byId.get(id),
    passportLocation: (id) => cities.find((item) => item.id === id),
  };
  return Function('host', 'PASSPORT_STAMPS', `${summarySource}; return passportSummary();`)(host, 5);
}

const city = { id: 'city-1', image: 'city.jpg' };
const landmark = { id: 'landmark-1', image: 'landmark.jpg' };

test('landmark-only passport is non-empty and includes the landmark stamp', () => {
  const summary = summarize({
    cities: [city],
    landmarks: [landmark],
    visits: { 'landmark-1': 800 },
    order: ['landmark-1'],
    meta: { 'landmark-1': { e: 1 } },
  });

  assert.equal(summary.found, 1);
  assert.equal(summary.earned, 1);
  assert.equal(summary.total, 2);
  assert.deepEqual(summary.recent.map(({ item }) => item.id), ['landmark-1']);
});

test('mixed passport counts each city and landmark once', () => {
  const summary = summarize({
    cities: [city],
    landmarks: [landmark],
    visits: { 'city-1': 500, 'landmark-1': 700 },
    order: ['city-1', 'landmark-1'],
  });

  assert.equal(summary.found, 2);
  assert.equal(summary.total, 2);
  assert.deepEqual(summary.recent.map(({ item }) => item.id), ['landmark-1', 'city-1']);
});

test('recommended home still forces the shared summary card visible', () => {
  assert.match(source, /if \(isRecsHome\) \{\s*passportEls\.box\.hidden = false;/);
  assert.match(source, /passportEls\.found\.textContent = summary\.found\.toLocaleString\(\);/);
  assert.match(source, /<b data-passport="found">0<\/b> places</);
  assert.doesNotMatch(source, /passportEls\.total|data-passport="total"/);
});

test('home card marks its passport and profile tap targets with one chevron each, no text cues', () => {
  const markup = source.match(/passportBox\.innerHTML = `([\s\S]*?)`;/)?.[1];
  assert.ok(markup, 'passport home markup found');
  assert.doesNotMatch(markup, /Passport ›|Profile ›|passport-cue/);
  assert.ok(markup.indexOf('passport-chevron') > markup.indexOf('passport-count'));
  assert.match(markup, /class="passport-wordmark">Passport</);
  assert.doesNotMatch(markup, /data-passport="xp"/);
  // Stamp row removed from the home card (Sean, 2026-12-06): the cover and
  // counts line are the whole card now.
  assert.doesNotMatch(markup, /passport-stamps/);
});

test('home has no identity block; the folded profile heads the Passport screen', () => {
  assert.doesNotMatch(source, /home-id|homeId/);
  assert.match(source, /data-pp="identity"/);
  assert.match(source, /data-pp="friends"/);
  assert.match(source, /renderPassportIdentity\(\)/);
  assert.match(source, /renderPassportFriends\(\)/);
  assert.match(source, /addEventListener\('woe-open-passport', \(\) => openPassport\(\)\)/);
});

test('home passport cover replaces its fallback globe with the player seal', () => {
  const markup = source.match(/passportBox\.innerHTML = `([\s\S]*?)`;/)?.[1];
  assert.match(markup, /class="passport-seal" data-passport="cover-seal"/);
  assert.match(source, /passportEls\.coverSeal\.replaceChildren\(renderAvatar\(profile\.loadout\?\.avatar, PASSPORT_COVER_SEAL_SIZE/);
  assert.match(source, /PASSPORT_COVER_SEAL_SIZE = 40/);
});
