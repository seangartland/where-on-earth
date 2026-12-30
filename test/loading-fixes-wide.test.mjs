import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Source-level checks for the wider loading fixes (REPORT-LOADING-FIXES-WIDE.md).
// These modules sit behind the globe and the DOM, so like the other suites
// for them (passport-loading, reveal-stale) the contracts are pinned at the
// source: the named mechanism must be present in the named place.
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const dailyGame = read('../src/modes/daily-game.js');
const dailyFriends = read('../src/modes/daily-friends.js');
const css = read('../src/styles/game.css');

const slice = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to));

test('P1: the filing animation is gated on decoded photos, 350 ms race', () => {
  const fn = slice(dailyGame, 'function filePostcardsAway', '// A postcard outcome chip');
  assert.match(fn, /img\.decode\(\)/);
  assert.match(fn, /setTimeout\(\(\) => resolve\(false\), 350\)/);
  // a card whose photo misses the gate flies without its photo frame
  assert.match(fn, /if \(!decoded\) flight\.img\.remove\(\)/);
  // the cards are built before the gate, the flights start after it
  assert.ok(fn.indexOf('document.body.append(card)') < fn.indexOf('Promise.all'));
  assert.ok(fn.indexOf('Promise.all') < fn.indexOf('card.animate('));
});

test('R2: the recap photo fades in after decode, over a tone', () => {
  const fn = slice(dailyGame, 'function setRecapThumb', '// Opens round i');
  assert.match(fn, /setThumb\(img, item\.image\)/);
  assert.match(fn, /img\.decode\(\)\.then\(show, show\)/);
  assert.match(fn, /img\.classList\.add\('is-in'\)/);
  // a decode that loses a paging race never fades in the wrong photo
  assert.match(fn, /if \(img\.src === src\)/);
  assert.match(dailyGame, /setRecapThumb\(item\);/);
  assert.match(css, /\.recap-thumb \{[^}]*opacity: 0; transition: opacity \.15s/);
  assert.match(css, /\.recap-thumb\.is-in \{ opacity: 1; \}/);
  assert.match(css, /\.recap-band \{[^}]*background: linear-gradient/);
});

test('R1: an unfetched day reserves the recap strip before framing', () => {
  const sync = slice(dailyGame, 'function syncRecapFriends', 'function toggleRecapFriends');
  // unknown (null) day pins hand the round to the friend layer; a fetched
  // day with no friends on the round still clears
  assert.match(sync, /!dayPins && state\.recapFriendPins/);
  assert.match(sync, /getFriendLayer\(\)\?\.recap\(i\)/);
  assert.match(sync, /getFriendLayer\(\)\?\.clear\(\)/);

  const show = slice(dailyFriends, 'export function showFriendRecap', '// The strip');
  assert.match(show, /else if \(!cachedFriendPins\(date\)\) reserveRecapStrip\(v\);/);

  const reserve = slice(dailyFriends, 'function reserveRecapStrip', 'setFriendLayer(');
  assert.match(reserve, /friends-strip friends-strip-reserved/);
  assert.match(reserve, /v\.reservedStrip = true;/);

  // the real strip reuses the reserved element; the flag clears on fill
  const mount = slice(dailyFriends, 'function mountStrip', '// The reveal sheet');
  assert.match(mount, /const strip = v\.strip \|\| document\.createElement\('div'\);/);
  assert.match(mount, /v\.reservedStrip = false;/);

  // a fetch that lands with no pins for the day gives the height back
  const enter = slice(dailyFriends, 'export function enterFriendReview', 'export function showFriendRecap');
  assert.match(enter, /else if \(view\.reservedStrip\)/);
  assert.match(enter, /view\.strip\?\.remove\(\);/);

  // one strip row: 10 px pad plus the 34 px chip row
  assert.match(css, /\.recap-card \.friends-strip-reserved \{[^}]*min-height: 44px/);
});
