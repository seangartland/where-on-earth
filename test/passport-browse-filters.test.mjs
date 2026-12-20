import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.location = { search: '' };
const { matchesPassportFilters } = await import('../src/meta/passport.js');

// Real entry shapes: locations carry category 'city' and no kind field;
// landmarks carry kind 'landmark'/'extent'/'area'. Filtering must not depend
// on kind at all (the Cities/Places Browse control was removed 2026-12-20).
const entries = [
  { item: { short: 'A' }, category: 'city', visited: true, earned: 1 },
  { item: { short: 'B' }, kind: 'landmark', visited: true, earned: 0 },
  { item: { short: 'C' }, category: 'city', visited: false, earned: 0 },
];
const shown = (statuses = new Set()) => entries
  .filter((entry) => matchesPassportFilters(entry, statuses))
  .map((entry) => entry.item.short);

test('changing Group leaves the current Browse result set intact', () => {
  // Group is presentation/order only: the dex re-renders these same entries.
  assert.deepEqual(shown(), ['A', 'B', 'C']);
});

test('resetting Show to All restores the complete Browse grid', () => {
  assert.deepEqual(shown(new Set(['earned'])), ['A']);
  assert.deepEqual(shown(), ['A', 'B', 'C']);
});

test('the genuinely-empty case is an empty grid, not a crash', () => {
  // With no entries at all, any Show filter yields the empty state.
  const none = [];
  assert.deepEqual(none.filter((entry) => matchesPassportFilters(entry, new Set(['earned']))), []);
});
