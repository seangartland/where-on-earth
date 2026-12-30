import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { knownCount, loadingErrorHtml, loadingSkeletonHtml } from '../src/core/loading-skeleton.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const passport = read('../src/meta/passport.js');
const friendsPage = read('../src/social/friends-page.js');
const css = read('../src/styles/game.css');

test('skeleton carries aria-live Loading copy and hidden shapes', () => {
  const html = loadingSkeletonHtml('friends');
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /Loading friends…/);
  assert.match(html, /aria-hidden="true"/);
  assert.match(loadingSkeletonHtml('achievements', 'badges'), /is-badges/);
  assert.match(loadingSkeletonHtml('x', 'nope'), /is-rows/);
  assert.match(loadingErrorHtml('friends'), /Could not load friends/);
});

test('an unknown count is a dash, a real zero stays zero', () => {
  assert.equal(knownCount(null), '-');
  assert.equal(knownCount(undefined), '-');
  assert.equal(knownCount(NaN), '-');
  assert.equal(knownCount(0), '0');
  assert.equal(knownCount(2), '2');
});

test('no Passport page container ships blank and no edge count is a hardcoded 0', () => {
  for (const key of ['identity', 'dex', 'friends', 'record', 'achievements']) {
    assert.match(passport, new RegExp(`data-pp="${key}"[^>]*>\\$\\{loadingSkeletonHtml`), key);
  }
  assert.doesNotMatch(passport, /data-pp="edge-friends">0</);
});

test('friends fetch in parallel with identity, skeleton before the await, failure is not 0', () => {
  assert.match(passport, /renderPassportIdentity\(\);\s*\n\s*renderPassportFriends\(\);/);
  const renderFriends = friendsPage.slice(friendsPage.indexOf('export async function renderFriendsPage'));
  assert.ok(renderFriends.indexOf("loadingSkeletonHtml('friends')") < renderFriends.indexOf('await listFriends()'));
  assert.match(friendsPage, /loadingErrorHtml\('friends'\)/);
  assert.match(friendsPage, /knownCount\(null\)/);
  assert.doesNotMatch(friendsPage, /catch \{ box\.innerHTML = ''; \}/);
  // identity no longer gates friends behind its own early return
  const identity = passport.slice(passport.indexOf('async function renderPassportIdentity'), passport.indexOf('async function renderPassportFriends'));
  assert.doesNotMatch(identity, /renderPassportFriends\(\)/);
});

test('loaded pages stay up on revisit: skeletons only when nothing is in hand', () => {
  assert.match(passport, /if \(!ppLoaded\.identity\) \{/);
  assert.match(friendsPage, /if \(!loaded\) box\.innerHTML = loadingSkeletonHtml/);
});

test('the friends page never fakes an empty friends list on a failed fetch', () => {
  assert.doesNotMatch(friendsPage, /state = \{ me: \{\}, friends: \[\] \}/);
  assert.doesNotMatch(friendsPage, /state = \{ me: \{ displayName: '', sharePins: true \}, friends: \[\] \}/);
  assert.match(friendsPage, /loadingSkeletonHtml\('friends'\)/);
  assert.match(friendsPage, /loadingErrorHtml\('friends'\)/);
});

test('the home cover paints the cached profile before the progression fetch', () => {
  const fn = passport.slice(passport.indexOf('function refreshHomeProgression'), passport.indexOf('export function syncPassport'));
  assert.match(fn, /paintHomeProgression\(cachedOwnProfile\(\)\)/);
  assert.ok(fn.indexOf('cachedOwnProfile()') < fn.indexOf('progression()'), 'cache first, fetch behind it');
});

test('a loaded identity page updates its card in place on progression-loadout-change', () => {
  assert.match(passport, /window\.addEventListener\('progression-loadout-change', applyCachedIdentityLoadout\)/);
  const fn = passport.slice(passport.indexOf('async function applyCachedIdentityLoadout'), passport.indexOf('async function renderPassportFriends'));
  assert.match(fn, /if \(!ppLoaded\.identity\) return;/);
  assert.match(fn, /card\.dataset\.card = bannerId\(profile\.loadout\?\.cardId\)/);
  assert.match(fn, /renderAvatar\(profile\.loadout\?\.avatar, 80/);
  assert.match(fn, /title\.textContent = titleNameFor\(profile\.loadout\)/);
});

test('skeleton reuses the profile shimmer in mail paper tones', () => {
  assert.match(css, /\.loading-skeleton i \{[^}]*var\(--mail-ink\)[^}]*var\(--mail-stamp\)[^}]*profile-loader-shimmer/);
});

test('shape-true identity skeleton mirrors the identity card plus its XP bar (PP1)', () => {
  const html = loadingSkeletonHtml('your profile', 'identity');
  assert.match(html, /is-identity/);
  assert.match(html, /sk-id-card/);
  assert.match(html, /sk-avatar/);
  assert.match(html, /sk-xp/);
  assert.match(html, /aria-live="polite"/);
  assert.match(css, /\.sk-id-card \{[^}]*height: 120px/);
  assert.match(css, /\.loading-skeleton\.is-identity \.loading-skeleton-copy \{[^}]*clip-path/);
});

test('shape-true stats skeleton is the 7-cell stat grid (PP3)', () => {
  const html = loadingSkeletonHtml('your record', 'stats');
  assert.match(html, /is-stats/);
  assert.equal((html.match(/sk-stat-value/g) || []).length, 7);
  assert.equal((html.match(/sk-stat-label/g) || []).length, 7);
  assert.match(css, /\.loading-skeleton-stats \{[^}]*grid-template-columns: repeat\(3, 1fr\)/);
});

test('badge skeleton cells carry a name bar under the medal (PP3)', () => {
  const html = loadingSkeletonHtml('achievements', 'badges');
  assert.equal((html.match(/sk-badge-medal/g) || []).length, 9);
  assert.equal((html.match(/sk-badge-name/g) || []).length, 9);
  assert.match(css, /\.loading-skeleton\.is-badges \.sk-badge-medal \{[^}]*width: 72px/);
});

test('the identity page paints the cached profile first, fetch behind it (PP2)', () => {
  const identity = passport.slice(passport.indexOf('async function renderPassportIdentity'), passport.indexOf('async function renderPassportFriends'));
  assert.match(identity, /paintIdentityPages\(cached\)/);
  assert.ok(identity.indexOf('cachedOwnProfile()') < identity.indexOf('await progression()'), 'cache first, fetch behind it');
  assert.match(identity, /loadingSkeletonHtml\('your profile', 'identity'\)/);
  assert.match(identity, /loadingSkeletonHtml\('your record', 'stats'\)/);
  assert.match(passport, /data-pp="identity">\$\{loadingSkeletonHtml\('your profile', 'identity'\)\}/);
  assert.match(passport, /data-pp="record">\$\{loadingSkeletonHtml\('your record', 'stats'\)\}/);
});

test('the Friends edge count is right-aligned like the other edges (PP4)', () => {
  assert.match(css, /\.pp-page-edges \[data-pp="edge-friends"\] \{ margin-left: auto; \}/);
});
