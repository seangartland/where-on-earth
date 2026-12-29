import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.location = { search: '' };

const { buildPastPinDay, loadPastPinDay, pastPinRound } = await import('../src/game/past-pin-day.js');
const { paintYesterday } = await import('../src/game/dateline-view.js');
const { distanceScore, scoreGuess, scoringDistanceKm } = await import('../src/game/scoring.js');
const { displayedKm } = await import('../src/core/format.js');
const { pastSketchHooks } = await import('../src/modes/daily-draw.js');

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const IDS = ['a', 'b', 'c', 'd', 'e'];
const LOCATIONS = IDS.map((id, i) => ({ id, lat: 10 * i, lng: 20 * i, clue: `Clue ${id}`, fact: `Fact ${id}` }));
const mineAt = (offset) => Object.fromEntries(IDS.map((id, i) => [id, { mine: { lat: 10 * i + offset, lng: 20 * i }, friends: [] }]));

test('a past day is rebuilt in the shape the live review reads, scored the way revealGuess scores', () => {
  const day = buildPastPinDay({ date: '2026-12-24', ids: IDS, pins: { locations: mineAt(1) }, locations: LOCATIONS });
  assert.equal(day.date, '2026-12-24');
  assert.deepEqual(day.ids, IDS);
  assert.deepEqual(day.selected.map((item) => item.id), IDS);
  assert.equal(day.results.length, 5);
  day.results.forEach((result, i) => {
    const guess = { lat: 10 * i + 1, lng: 20 * i };
    const kmExact = scoringDistanceKm(guess, LOCATIONS[i]);
    assert.deepEqual(result, {
      guess, distance: displayedKm(kmExact), score: scoreGuess(kmExact), base: Math.round(distanceScore(kmExact)), distanceExact: kmExact,
    });
  });
  assert.equal(day.total, day.results.reduce((sum, result) => sum + result.score, 0));
  assert.deepEqual(pastPinRound({ lat: 1, lng: 0 }, LOCATIONS[0]), day.results[0]);
});

test('a past day re-scores under the rules of its own date', () => {
  // Guesses ~20 km north of each answer: bullseye range, not pinpoint range.
  const pins = { locations: Object.fromEntries(IDS.map((id, i) => [id, { mine: { lat: 10 * i + 0.18, lng: 20 * i }, friends: [] }])) };
  const before = buildPastPinDay({ date: '2026-12-29', ids: IDS, pins, locations: LOCATIONS });
  const after = buildPastPinDay({ date: '2026-12-30', ids: IDS, pins, locations: LOCATIONS });
  assert.ok(before.results.every((r) => r.score === 1000), 'the old bullseye award governs 2026-12-29');
  assert.ok(after.results.every((r) => r.score === Math.round(distanceScore(r.distanceExact)) && r.score < 1000), 'the pinpoint award governs 2026-12-30');
});

test('a half day is never shown: any missing id, location or guess yields null', () => {
  const pins = { locations: mineAt(1) };
  assert.equal(buildPastPinDay({ date: 'd', ids: IDS.slice(0, 4), pins, locations: LOCATIONS }), null, 'four ids');
  assert.equal(buildPastPinDay({ date: 'd', ids: null, pins, locations: LOCATIONS }), null, 'no ids (never dealt)');
  assert.equal(buildPastPinDay({ date: 'd', ids: IDS, pins, locations: LOCATIONS.slice(1) }), null, 'a location the pool no longer has');
  const missing = mineAt(1);
  delete missing.c;
  assert.equal(buildPastPinDay({ date: 'd', ids: IDS, pins: { locations: missing }, locations: LOCATIONS }), null, 'one round has no stored guess');
  assert.equal(buildPastPinDay({ date: 'd', ids: IDS, pins: null, locations: LOCATIONS }), null, 'viewer has no stored guesses for the date');
  const bad = mineAt(1);
  bad.a.mine.lat = null;
  assert.equal(buildPastPinDay({ date: 'd', ids: IDS, pins: { locations: bad }, locations: LOCATIONS }), null, 'null coordinate');
});

test('loadPastPinDay asks the per-date routes for the date it was given and never throws', async () => {
  const asked = [];
  const day = await loadPastPinDay('2026-12-24', {
    fetchIds: async (date) => { asked.push(['ids', date]); return IDS; },
    fetchPins: async (date) => { asked.push(['pins', date]); return { locations: mineAt(2) }; },
    locations: LOCATIONS,
  });
  assert.deepEqual(asked.sort(), [['ids', '2026-12-24'], ['pins', '2026-12-24']]);
  assert.equal(day.results.length, 5);
  assert.equal(await loadPastPinDay('2026-12-24', { fetchIds: async () => { throw new Error('offline'); }, fetchPins: async () => null, locations: LOCATIONS }), null);
  assert.equal(await loadPastPinDay('2026-12-24', { fetchIds: async () => null, fetchPins: async () => ({ locations: mineAt(2) }), locations: LOCATIONS }), null, 'day was never dealt');
});

// A tiny DOM stand-in, enough for the Yesterday group's affordance.
function el(tag = 'div') {
  const listeners = {};
  const node = {
    tag, className: '', textContent: '', hidden: false, dataset: {}, children: [], attrs: {},
    classList: { add(name) { node.className = `${node.className} ${name}`.trim(); }, contains(name) { return node.className.split(' ').includes(name); } },
    append(...kids) { kids.forEach((kid) => { kid.parent = node; }); node.children.push(...kids); },
    replaceChildren(...kids) { node.children = kids; },
    remove() { if (node.parent) node.parent.children = node.parent.children.filter((child) => child !== node); },
    setAttribute(name, value) { node.attrs[name] = value; },
    removeAttribute(name) { delete node.attrs[name]; },
    addEventListener(type, handler) { listeners[type] = handler; },
    async click() { await listeners.click?.({ stopPropagation() {} }); },
    querySelector(selector) { return node.find(selector)[0] || null; },
    find(selector) {
      const wanted = selector.replace(/^\./, '');
      return node.children.flatMap((child) => [...(child.className.split(' ').includes(wanted) ? [child] : []), ...child.find(selector)]);
    },
  };
  return node;
}

const day = () => ({
  date: '2026-12-24', finished: true, you: { total: 4100 },
  friends: [{ friendId: 'ana', displayName: 'Ana', total: 4400 }],
});

function group() {
  const host = el();
  host.children.push(Object.assign(el(), { className: 'friends-yesterday-head' }), Object.assign(el('ol'), { className: 'friends-yesterday-list' }));
  return host;
}

test('the Yesterday group becomes tappable only when an opener is given, with a visible View button', async () => {
  globalThis.document = { createElement: (tag) => el(tag) };
  const plain = group();
  paintYesterday(plain, '2026-12-24', day());
  assert.equal(plain.querySelector('.friends-yesterday-open'), null, 'scores-only callers are unchanged');
  assert.equal(plain.classList.contains('is-openable'), false);

  let opened = 0;
  const host = group();
  paintYesterday(host, '2026-12-24', day(), async () => { opened += 1; return true; });
  paintYesterday(host, '2026-12-24', day(), async () => { opened += 1; return true; }); // a repaint
  assert.ok(host.classList.contains('is-openable'));
  assert.equal(host.children.filter((child) => child.className === 'friends-yesterday-open').length, 1, 'a repaint does not stack buttons');
  assert.equal(host.querySelector('.friends-yesterday-open').attrs['aria-label'], "Open yesterday's rounds");
  await host.click();
  assert.equal(opened, 1, 'one tap opens once, through the latest opener');
  assert.equal(host.querySelector('.friends-yesterday-note'), null);
  delete globalThis.document;
});

test('when yesterday cannot be opened the group says so quietly and stays usable', async () => {
  globalThis.document = { createElement: (tag) => el(tag) };
  const host = group();
  let allow = false;
  paintYesterday(host, '2026-12-24', day(), async () => allow);
  await host.click();
  const note = host.querySelector('.friends-yesterday-note');
  assert.ok(note);
  assert.doesNotMatch(note.textContent, /\u2014|UTC|timezone/i);
  allow = true;
  await host.click();
  assert.equal(host.querySelector('.friends-yesterday-note'), null, 'a later successful tap clears the note');
  assert.equal(host.dataset.busy, undefined, 'the busy latch is released');
  delete globalThis.document;
});

test('a past Sketch review is read-only: results and friends loaders, never the writers', async () => {
  const rounds = [{ slot: 1, points: [[1, 2]], location: 1, shape: 2, size: 3, total: 6 }, { slot: 0, points: [], location: 4, shape: 5, size: 6, total: 15 }];
  const selected = ['t0', 't1', 't2', 't3', 't4'].map((id) => ({ id }));
  let fetched = 0;
  const hooks = pastSketchHooks({ date: '2026-12-24', session: { rounds }, bests: { t0: { best: 1 } }, selected, onLeave: () => 'left', friends: async () => { fetched += 1; return [{ friendId: 'ana' }]; } });
  assert.equal(hooks.onRound, undefined, 'nothing saves');
  assert.equal(hooks.onResults, undefined, 'completion never refires');
  assert.equal(hooks.date, '2026-12-24');
  assert.equal(hooks.dateWord, 'Yesterday');
  assert.equal(hooks.onLeave(), 'left');
  assert.deepEqual(hooks.results.map((round) => [round.slot, round.target.id]), [[0, 't0'], [1, 't1']], 'ordered by slot, paired with the stored targets');
  assert.deepEqual(hooks.bestFor('t0'), { best: 1 });
  assert.equal(hooks.isNewBest('t0'), false);
  await hooks.friendDaySummaries();
  await hooks.friendRoundSummaries();
  assert.equal(fetched, 1, 'one friends fetch feeds standings and globe view');
});

test('the review reads its day through one source, so today and a prior day share the recap code', () => {
  const shared = read('../src/game/review-shared.js');
  assert.match(shared, /export function reviewDay\(\)/);
  assert.match(shared, /pastDay \|\| \{ date: state\.daily\.date, ids: state\.daily\.ids, results: state\.daily\.results, selected: state\.selected \}/);
  const game = read('../src/modes/daily-game.js');
  // The recap functions themselves must read the day only through reviewDay().
  const fn = (from, to) => game.slice(game.indexOf(from), game.indexOf(to));
  for (const body of [
    fn('function showRoundVisuals', 'export function hideReviewVisuals'),
    fn('function syncRecapFriends', 'function toggleRecapFriends'),
    fn('export function openRecap', 'export function segmentDist'),
  ]) {
    assert.match(body, /reviewDay\(\)/);
    assert.doesNotMatch(body, /state\.daily\.(results|ids|date)|state\.selected/, 'recap code reads reviewDay(), not the live Daily');
  }
  const friends = read('../src/modes/daily-friends.js');
  const recap = friends.slice(friends.indexOf('function frameRecapAll'), friends.indexOf('// A chip tap'));
  assert.match(recap, /reviewDay\(\)\.results/);
  assert.match(friends.slice(friends.indexOf('export function showFriendRecap')), /reviewDay\(\)/);
});

test('every way out of a review drops a prior day, and today keeps its own flow', () => {
  const game = read('../src/modes/daily-game.js');
  const hide = game.slice(game.indexOf('export function hideReviewVisuals'), game.indexOf('// Per-frame review update'));
  assert.match(hide, /setReviewDay\(null\)/);
  assert.match(hide, /pastReturn = null/);
  // Today's entry is unchanged apart from retitling and reading the day through reviewDay.
  const today = game.slice(game.indexOf('export function enterReview'), game.indexOf('// A prior day'));
  assert.match(today, /if \(state\.daily\.results\.length !== 5\) return;/);
  assert.match(today, /off today/);
  assert.match(today, /Today's rounds/);
  assert.doesNotMatch(today, /setReviewDay|pastReturn/);
  // The past entry parks its day after clearReveal (which clears any earlier one).
  const past = game.slice(game.indexOf('export function enterPastReview'), game.indexOf('async function openYesterdayReview'));
  assert.ok(past.indexOf('clearReveal()') < past.indexOf('setReviewDay(day)'));
  assert.match(past, /openRecap\(0\)/);
  assert.match(past, /enterFriendReview\(day\.date/);
  // Close and Results go through leaveReview, which falls back to showResults.
  assert.match(game, /if \(e\.target\.closest\('\.icon-close'\)\) leaveReview\(\);/);
  assert.match(game, /act\.dataset\.act === 'results'\) leaveReview\(\);/);
  assert.match(game, /\(back \|\| showResults\)\(\)/);
});

test('the Pin and Sketch Yesterday groups are wired to their reviews', () => {
  const game = read('../src/modes/daily-game.js');
  assert.match(game, /loadYesterdayLine\(host, state\.daily\.date, openYesterdayReview/);
  assert.match(game, /loadPastPinDay\(yesterdayKey\(state\.daily\.date\)\)/);
  const draw = read('../src/modes/draw-mode.js');
  assert.match(draw, /loadYesterdayLine\(host, date, openYesterdaySketch, \{ keepOnMiss: true, game: 'sketch' \}\)/);
  assert.match(draw, /yesterdaySketchImpl\(\{ date: yesterdayKey\(date\), targets: await getDrawPool\(\) \}\)/);
  const split = read('../src/modes/daily-split.js');
  assert.match(split, /setYesterdaySketchImpl\(\(\{ date, targets \}\) => openPastDailySketch\(\{ date, targets, onLeave: launchDailySketch \}\), prefetchPastSketch\)/);
  assert.match(draw, /ui\.standingsBack\.hidden = !\(past && \(todaySnapshot \|\| dailySession\?\.onLeave\)\)/);
  const html = read('../index.html');
  assert.match(html, /id="draw-standings-back"[^>]*hidden/);
});

test('no em dashes and no timezone wording in what this build added', () => {
  for (const path of ['../src/game/past-pin-day.js', '../src/game/dateline-view.js', '../src/game/review-shared.js', './past-day-viewing.test.mjs']) {
    assert.doesNotMatch(read(path), /\u2014/, `${path} has an em dash`);
  }
  const added = [read('../src/game/dateline-view.js'), read('../index.html')].join('\n');
  assert.doesNotMatch(added.match(/Couldn't open yesterday[^'"]*/)?.[0] || '', /UTC|time ?zone/i);
});
