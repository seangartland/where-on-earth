import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.location = { search: '' };

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const html = read('index.html');
const css = read('src/styles/game.css');
const game = read('src/modes/daily-game.js');
const domJs = read('src/core/dom.js');

const { ordinal, rankText, rankLeaderboard, friendTotals } = await import('../src/game/friend-rows.js');
const { yesterdayLine, eyebrowDate } = await import('../src/game/dateline.js');
const { paintYesterdayLine } = await import('../src/game/dateline-view.js');

const slice = (source, from, to) => {
  const start = source.indexOf(from);
  assert.notEqual(start, -1, `${from} exists`);
  const end = source.indexOf(to, start + from.length);
  assert.notEqual(end, -1, `${to} follows ${from}`);
  return source.slice(start, end);
};
const resultsMarkup = slice(html, 'id="results-screen"', 'id="survival-results-screen"');

// --- The Ledger layout ------------------------------------------------------

test('the score is the peak: eyebrow, then a 46px display numeral, then the meta line', () => {
  const hero = resultsMarkup.indexOf('class="results-hero"');
  const meta = resultsMarkup.indexOf('class="results-meta"');
  const xp = resultsMarkup.indexOf('id="traveler-xp"');
  assert.ok(hero > -1 && hero < meta && meta < xp, 'hero, meta, XP in reading order');
  assert.match(resultsMarkup, /<p class="result-score"><span id="result-eyebrow">Pin<\/span><b id="total-score">0<\/b><\/p>/);
  assert.match(css, /\.results-hero \.result-score b \{[^}]*font-size: 46px/);
  assert.match(game, /gameEls\.resultEyebrow\.textContent = `Pin · \$\{eyebrowDate\(state\.daily\.date\)\}`/);
  assert.equal(eyebrowDate('2026-12-25'), 'Fri 25 Dec');
});

test('the meta line is the streak in gold and the rank in the secondary ink, in two stable columns', () => {
  assert.match(resultsMarkup, /<p class="results-meta"><span id="result-streak" class="streak"><\/span><span id="result-rank" class="result-rank"><\/span><\/p>/);
  assert.match(css, /\.results-meta \{[^}]*grid-template-columns: 1fr 1fr/);
  assert.match(css, /\.results-meta \.result-rank \{[^}]*color: var\(--ink-body\)/);
  assert.match(game, /gameEls\.resultStreak\.textContent = `\$\{streak\} day streak`/);
  assert.match(game, /gameEls\.resultRank\.textContent = rankText\(you\.rank, ranked\.length\)/);
});

test('rank wording: "4th of 4", "last of 4" when last, nothing when nobody else played', () => {
  assert.equal(rankText(4, 4), 'last of 4');
  assert.equal(rankText(3, 4), '3rd of 4');
  assert.equal(rankText(1, 4), '1st of 4');
  assert.equal(rankText(2, 2), 'last of 2');
  assert.equal(rankText(1, 1), '');
  assert.equal(ordinal(11), '11th');
  assert.equal(ordinal(12), '12th');
  assert.equal(ordinal(21), '21st');
  assert.equal(ordinal(22), '22nd');
  // A tie for last shares the better rank, so it is not "last".
  const board = rankLeaderboard(100, [{ friendId: 'a', name: 'A', initial: 'A', total: 500 }, { friendId: 'b', name: 'B', initial: 'B', total: 100 }]);
  const you = board.find((entry) => entry.you);
  assert.equal(rankText(you.rank, board.length), '2nd of 3');
  assert.doesNotMatch(game, /friends`/, 'the mockup\'s "of 4 friends" wording is not used');
});

test('friend rows are flat, one line: rank, initial disc, name, gap, total; no title, level, ring or inner card', () => {
  const rowFn = slice(game, 'function friendTotalRow(', '// Numbers only');
  assert.match(rowFn, /li\.append\(rk, identityButton, dl, sc\)/);
  assert.match(rowFn, /className: 'ft-av'/);
  assert.doesNotMatch(rowFn, /renderAvatar|ft-title|ft-level|avatarName|friendProgression/);
  assert.match(rowFn, /openFriendProfile\(entry\.friendId, identityButton\)/, 'E28: a friend\'s identity still opens their profile');
  assert.match(game, /textContent = entry\.you \? 'You' : entry\.name/, 'your row is labelled You');
  assert.match(css, /#results-screen \.friend-total-row \{[^}]*border-bottom: 1px solid rgba\(173,216,255,\.08\)/);
  assert.match(css, /\.friends-today \{ margin-top: 22px; \}/, 'no gold card container');
  assert.doesNotMatch(css, /\.friends-today-list \{[^}]*(max-height|overflow)/, 'no inner scroll');
  assert.match(resultsMarkup, /<h2 class="friends-today-head"><span class="friends-today-title">Friends<\/span><small class="friends-today-count"><\/small><\/h2>/);
  assert.match(game, /countEl\.textContent = `\$\{totals\.length\} played today`/);
});

test('the friend board ranks honestly from the payload alone (no identity fetches)', () => {
  const pins = { locations: { x: { friends: [
    { friendId: 'f1', displayName: 'Meg', guess: { lat: 10, lng: 10 }, seal: { disc: 'gold' } },
    { friendId: 'f2', displayName: 'Gabe', guess: { lat: 40, lng: 40 } },
  ] } } };
  const totals = friendTotals(pins, [{ locationId: 'x', answer: { id: 'x', lat: 10, lng: 10 } }]);
  assert.equal(totals[0].name, 'Meg');
  assert.deepEqual(totals[0].seal, { disc: 'gold' }, 'the payload\'s disc colour rides along for the flat initial disc');
  const gabe = totals.find((t) => t.name === 'Gabe').total;
  const board = rankLeaderboard(gabe + 1, totals);
  assert.deepEqual(board.map((entry) => [entry.rank, entry.name]), [[1, 'Meg'], [2, 'You'], [3, 'Gabe']]);
  assert.equal(board.find((entry) => !entry.you && entry.name === 'Meg').seal.disc, 'gold');
  assert.doesNotMatch(game, /friendProgression/);
});

// --- Yesterday: one line ----------------------------------------------------

test('Yesterday text: "you 3rd · Meg won with 4,390", or "you won with N" for a winner', () => {
  const day = { finished: true, you: { total: 4100 }, friends: [
    { friendId: 'm', displayName: 'Meg', total: 4390 }, { friendId: 'g', displayName: 'Gabe', total: 4200 }, { friendId: 't', displayName: 'Thadd', total: 3000 },
  ] };
  assert.equal(yesterdayLine(day), 'you 3rd · Meg won with 4,390');
  assert.equal(yesterdayLine({ ...day, you: { total: 5000 } }), 'you won with 5,000');
  assert.equal(yesterdayLine({ ...day, finished: false }), null, 'the spoiler rule still applies');
  assert.equal(yesterdayLine({ ...day, friends: [] }), null);
  assert.equal(yesterdayLine(null), null);
});

function el(tag = 'div') {
  const listeners = {};
  const node = {
    tag, className: '', textContent: '', hidden: false, dataset: {}, children: [], attrs: {}, listeners,
    setAttribute(name, value) { node.attrs[name] = value; },
    removeAttribute(name) { delete node.attrs[name]; },
    addEventListener(type, handler) { listeners[type] = handler; },
    after(sibling) { node.sibling = sibling; },
    async click() { await listeners.click?.({ stopPropagation() {} }); },
    querySelector(selector) { return selector === '.results-yday-text' ? text : null; },
  };
  const text = { textContent: '' };
  return node;
}

test('the Yesterday line is the whole button: it paints in place and one tap opens yesterday\'s review', async () => {
  globalThis.document = { createElement: (tag) => el(tag) };
  const host = el('button');
  host.dataset.state = 'loading';
  let opened = 0;
  const day = { finished: true, you: { total: 4100 }, friends: [{ friendId: 'm', displayName: 'Meg', total: 4390 }] };
  assert.equal(paintYesterdayLine(host, day, async () => { opened += 1; return true; }), true);
  assert.equal(host.dataset.state, 'ready');
  assert.equal(host.querySelector('.results-yday-text').textContent, 'you 2nd · Meg won with 4,390');
  paintYesterdayLine(host, day, async () => { opened += 1; return true; }); // a repaint
  await host.click();
  assert.equal(opened, 1, 'one tap opens once, through the latest opener');
  assert.equal(host.sibling, undefined, 'no failure note when it opened');
  // A failed open says so quietly.
  const failing = el('button');
  paintYesterdayLine(failing, day, async () => false);
  await failing.click();
  assert.match(failing.sibling.textContent, /Couldn't open yesterday\. Try again\./);
  // Nothing to show: the slot settles to none.
  const empty = el('button');
  empty.dataset.state = 'loading';
  assert.equal(paintYesterdayLine(empty, { finished: false }, null), false);
  assert.equal(empty.dataset.state, 'none');
  delete globalThis.document;
});

test('the Pin screen has no Yesterday table, and the line is a button after the friends and before the rounds', () => {
  const friends = resultsMarkup.indexOf('id="friends-today"');
  const yday = resultsMarkup.indexOf('id="results-yesterday"');
  const rounds = resultsMarkup.indexOf('class="round-breakdown');
  assert.ok(friends < yday && yday < rounds);
  assert.match(resultsMarkup, /<button id="results-yesterday" type="button" class="results-yday"[^>]*><span class="results-yday-label">Yesterday<\/span><b class="results-yday-text"><\/b><span class="results-yday-chevron" aria-hidden="true">›<\/span><\/button>/);
  assert.doesNotMatch(resultsMarkup, /friends-yesterday-list|friends-yesterday-head/);
  assert.match(game, /loadYesterdayLine\(host, state\.daily\.date, openYesterdayReview/);
  assert.match(game, /loadPastPinDay\(yesterdayKey\(state\.daily\.date\)\)/);
  assert.match(css, /\.results-yday \{[^}]*min-height: 44px/);
  assert.match(css, /\.results-yday\[data-state="loading"\] \{ visibility: hidden/, 'the slot is reserved while the fetch is out');
});

test('Yesterday is fetched in parallel, not behind the friends fill', () => {
  const show = slice(game, 'export function showResults()', 'function xpSlotMarkup');
  assert.ok(show.indexOf('syncYesterday(epoch)') > -1 && show.indexOf('syncYesterday(epoch)') < show.indexOf('syncFriendsToday(total, epoch)'));
  assert.doesNotMatch(slice(game, 'async function syncFriendsToday(', 'function refreshResultsInPlace'), /loadYesterday/);
});

// --- Actions: merged review, chips, sticky bar ------------------------------

test('one secondary review button replaces the three duplicates', () => {
  assert.match(resultsMarkup, /id="results-review" class="review-pill" type="button">Review rounds on the globe<\/button>/);
  assert.doesNotMatch(resultsMarkup, /results-postcards|friends-today-link|results-globe|See all pins|See your rounds on the globe/);
  assert.doesNotMatch(game, /results-globe|friends-today-link|resultsPostcards/);
  assert.doesNotMatch(domJs, /resultsPostcards/);
});

test('postcard chips on the round rows open the postcard summary', () => {
  assert.match(game, /const POSTCARD_CHIPS = \{ new: 'New postcard', upgrade: 'Upgraded', visited: 'Visited' \}/);
  const opener = slice(game, 'export function openPostcardSummaryFromResults()', 'function postcardChip');
  assert.match(opener, /showPostcardSummary\(postcardSummaryOutcomes\(\), showResults, 'Back to results', 'Today’s postcard summary\.'\)/);
  const chip = slice(game, 'function postcardChip(', '// Bumped by every showResults');
  assert.match(chip, /document\.createElement\('button'\)/);
  assert.match(chip, /chip\.addEventListener\('click', openPostcardSummaryFromResults\)/);
  assert.match(game, /if \(chip\) place\.append\(chip\)/);
  assert.match(game, /formatKm\(state\.daily\.results\.reduce\([^)]*\)[^`]*\) \} off in total`|off in total`/);
  assert.match(resultsMarkup, /Your rounds <small id="results-km-total"><\/small>/);
});

test('the action bar is sticky and holds share, share status and review; the next-game line lives in the page flow', () => {
  const dock = slice(resultsMarkup, 'class="results-actions results-dock"', '</section>');
  assert.match(dock, /id="share-button" class="primary"[^>]*>Share result</);
  assert.match(dock, /id="share-status" role="status"/, 'E40 survives in the bar');
  assert.ok(dock.indexOf('share-button') < dock.indexOf('results-review'));
  assert.match(css, /#results-screen \.results-dock \{[^}]*position: sticky; bottom: 0/);
  assert.match(css, /#results-screen \.results-dock #share-status \{ position: absolute/, 'the status line overlays above the bar instead of reserving space in it');
  const init = slice(game, 'export function initDailyCountdown()', 'export function initReview()');
  assert.match(init, /document\.createElement\('p'\)/, 'a plain line, not a panel');
  assert.match(init, /Next game in<\/span> <b class="next-game-time" role="timer">/);
  assert.match(css, /#results-screen \.next-game \{[^}]*border: 0[^}]*background: none/);
});

test('nothing is inserted above the bar after first paint: the nudge is part of the synchronous paint, below the rounds', () => {
  const nudge = slice(game, 'function syncSignedOutNudge()', 'function nudgeDismissals');
  assert.match(nudge, /querySelector\('\.round-breakdown'\)\.after\(nudge\)/);
  const show = slice(game, 'export function showResults()', 'function xpSlotMarkup');
  assert.ok(show.indexOf('syncSignedOutNudge()') > -1, 'run inside showResults, before any await');
  assert.doesNotMatch(game, /\.results-actions'\)\.after/);
});

// --- Loading behaviour ------------------------------------------------------

test('friends rows paint from cachedFriendPins synchronously; the fetch only revalidates', () => {
  const fn = slice(game, 'async function syncFriendsToday(', 'function refreshResultsInPlace');
  const cacheAt = fn.indexOf('paint(cachedFriendPins(date))');
  const fetchAt = fn.indexOf('await fetchFriendPins(date)');
  assert.ok(cacheAt > -1 && fetchAt > cacheAt, 'cache first, fetch after');
  assert.doesNotMatch(fn.slice(0, cacheAt), /await/, 'no await before the first paint');
  assert.doesNotMatch(fn, /setTimeout\(resolve, 1500\)/);
  assert.match(game, /import \{ cachedFriendPins, cachedOwnProfile, progression, progressionAwardFor \} from '\.\.\/account\/friends\.js'/, 'a static import, so the first paint needs no module fetch');
  assert.match(game, /import \{ friendTotals, rankLeaderboard, rankText \} from '\.\.\/game\/friend-rows\.js'/);
});

test('rows do not wait on identities, and a refresh updates numbers in place', () => {
  const fn = slice(game, 'async function syncFriendsToday(', 'function refreshResultsInPlace');
  assert.doesNotMatch(fn, /friendProgression|progression\(\)|renderAvatar/);
  const board = slice(game, 'function paintFriendBoard(', '// Ghost rows');
  assert.match(board, /fillFriendTotalRow\(list\.children\[i\], entry, total\)/, 'same rows: numbers only');
  assert.match(board, /classList\.add\('is-new'\)/, 'a friend who joins animates in instead of jumping');
  const refresh = slice(game, 'function refreshResultsInPlace()', 'function syncSignedOutNudge');
  assert.match(refresh, /syncYesterday\(resultsEpoch, \{ refresh: true \}\)/);
  assert.match(game, /keepOnMiss: true/);
});

test('the XP slot is reserved at its final size and never swaps to a shorter plain line', () => {
  const markup = slice(game, 'function xpSlotMarkup(', 'function paintXpSlot');
  assert.match(markup, /class="xp-award-toggle\$\{profile \? '' : ' is-ghost'\}"/, 'the same toggle shape with or without a profile');
  assert.match(markup, /Level \$\{profile\.level\} · \$\{profile\.xpToNext\} to Level \$\{profile\.level \+ 1\}/);
  assert.match(markup, /seal: false/, 'E9: no seal on the bar');
  assert.match(markup, /awarded: award/, 'E11: the earned-today segment is restored');
  assert.doesNotMatch(game, /XP to next level/, 'the plain-text variant is gone');
  const sync = slice(game, 'async function syncTravelerXp(', '// Yesterday, collapsed');
  const paintAt = sync.indexOf('paintXpSlot(line, cachedOwnProfile(), progressionAwardFor(date))');
  assert.ok(paintAt > -1 && paintAt < sync.indexOf('await progression()'), 'painted from cache before the refresh');
  assert.match(css, /#results-screen \.xp-award-toggle \{[^}]*min-height: 40px[^}]*background: transparent/);
  assert.match(css, /#results-screen \.xp-award-toggle > strong \{ min-width: 4\.4em; \}/);
});

test('the level-up overlay is queued until the screen has settled and is not yanked by a re-sync', () => {
  assert.match(game, /const RESULTS_SETTLE_MS = 600/);
  const queue = slice(game, 'function queueLevelUp(', 'async function syncTravelerXp');
  assert.match(queue, /setTimeout\(open, Math\.max\(0, resultsSettledAt - performance\.now\(\)\)\)/);
  const sync = slice(game, 'async function syncTravelerXp(', '// Yesterday, collapsed');
  assert.doesNotMatch(sync, /level-up-overlay/, 'the re-sync path no longer removes the overlay');
  assert.doesNotMatch(sync, /showLevelUp/, 'it is only opened from the queue');
  const show = slice(game, 'export function showResults()', 'function xpSlotMarkup');
  assert.match(show, /querySelector\('\.level-up-overlay'\)\?\.remove\(\)/, 'a fresh visit clears a stale one');
});

test('conditional states keep today\'s behaviour', () => {
  assert.match(game, /Friends can't see this score until you sign in/);
  assert.match(game, /You played signed out, so these pins were not saved\./);
  assert.match(game, /Add friends to compare guesses/);
  assert.match(game, /No friends on \$\{formatShortDailyDate\(date\)\} yet\./);
  assert.match(game, /ready \? 'Play today’s game →'/);
  assert.match(game, /nextGame\.addEventListener\('click', \(\) => \{ if \(nextGame\.classList\.contains\('ready'\)\) openNewDaily\(\); \}\)/);
  assert.match(game, /showLevelUp\(\{ award, profile, mode: 'pin'/);
});

test('no em dashes in what this build added', () => {
  for (const [name, source] of [['test', read('test/pin-results-ledger.test.mjs')], ['dateline.js', read('src/game/dateline.js')], ['dateline-view.js', read('src/game/dateline-view.js')]]) {
    assert.doesNotMatch(source, /\u2014/, `${name} has an em dash`);
  }
});

test('dock is opaque and the countdown lives in the page flow (Opus fix, 2026-12-25)', () => {
  const dockRule = css.slice(css.indexOf('#results-screen .results-dock {'), css.indexOf('#results-screen .results-dock::before'));
  assert.match(dockRule, /background: rgb\(5,12,29\)/);
  assert.doesNotMatch(dockRule, /linear-gradient/);
  assert.match(css, /#results-screen \.results-dock::before/);
  const countdown = game.slice(game.indexOf('export function initDailyCountdown()'), game.indexOf('export function initReview()'));
  assert.match(countdown, /querySelector\('\.round-breakdown'\)/);
  assert.match(countdown, /breakdown\.after\(nextGame\)/);
});

test('progression award persists per day and is read back after a reload', () => {
  const friends = read('src/account/friends.js');
  assert.match(friends, /localStorage\.setItem\('woe-progression-award-v1', JSON\.stringify\(\{ date, award: response\.progressionAward \}\)\)/);
  assert.match(friends, /stored\.date === date && stored\.award/);
  assert.match(css, /xp-award-toggle\[data-award="0"\] > strong \{ min-width: 0; \}/);
});
