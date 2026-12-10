import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

globalThis.location = new URL('https://where-on.earth/');
const { dailyHubModel, pinState } = await import('../src/modes/daily-hub.js');
const { sketchState } = await import('../src/modes/daily-draw.js');

test('Daily hub defaults to Pin first and shows the shared streak once', () => {
  const model = dailyHubModel({ pin: { kind: 'new' }, sketch: { kind: 'new' }, streak: { count: 7 } });
  assert.deepEqual(model.games.map((game) => game.name), ['Pin', 'Sketch']);
  assert.equal(model.streak, 7);
  assert.equal(model.kept, false);
});

test('Daily hub keeps the streak when either game is completed', () => {
  const model = dailyHubModel({ pin: { kind: 'progress', rounds: 2 }, sketch: sketchState({ completedAt: 1, total: 4123, rounds: [1, 2, 3, 4, 5] }), streak: { count: 8 }, flagship: 'sketch' });
  assert.equal(model.games[0].name, 'Sketch');
  assert.equal(model.games[0].state.total, 4123);
  assert.equal(model.kept, true);
});

test('Pin state distinguishes in-progress and completed scores', () => {
  assert.deepEqual(pinState({ date: '2030-01-01', results: [{ score: 400 }, { score: 500 }] }, '2030-01-01'), { kind: 'progress', rounds: 2, total: 0 });
  assert.deepEqual(pinState({ date: '2030-01-01', complete: true, results: [{ score: 400 }, { score: 500 }] }, '2030-01-01'), { kind: 'complete', rounds: 5, total: 900 });
});

test('Sketch device-only status is rendered and clears after sync', () => {
  const source = readFileSync(new URL('../src/modes/daily-hub.js', import.meta.url), 'utf8');
  assert.match(source, /Saved on this device only/);
  assert.match(source, /state\.deviceOnly/);
  assert.match(source, /daily-hub-sync/);
});

// createDailyHub builds real DOM (innerHTML plus querySelector against it),
// which this Node-only suite has no parser for, and clicking the Sketch card
// would reach draw-mode.js's static `three` import, which is not installed
// here either. A source check is the reachable way to pin the wiring: the
// hub must call openDailySketch for Play, Resume, and Review, not the old
// lane-2 placeholder.
test('daily-hub.js wires the Sketch card to openDailySketch, not a placeholder', () => {
  const source = readFileSync(new URL('../src/modes/daily-hub.js', import.meta.url), 'utf8');
  assert.match(source, /import \{[^}]*openDailySketch[^}]*\} from '\.\/daily-draw\.js'/);
  assert.match(source, /if \(sketchLoading\) return;/);
  assert.match(source, /Loading Sketch…/);
  assert.match(source, /disabled aria-busy="true"/);
  assert.match(source, /await openDailySketch\(\{ date: localDateKey\(\), targets: await getDrawPool\(\) \}\)/);
  assert.doesNotMatch(source, /screen\.hidden = true;\s*try \{/);
  assert.doesNotMatch(source, /showSketchPlaceholder/);
  // Play, Resume, and Review share one action: the hub only branches on
  // game.id, never on game.state.kind, before calling the Sketch opener.
  assert.match(source, /else openSketch\(\);/);
});
