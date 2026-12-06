import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

// The reference battery owns the seeded tracing constructions. Keep expected
// values here so a scoring change cannot silently recalibrate them.
test('v2 calibration battery preserves Chile and Sudan component scores', () => {
  const run = spawnSync(process.execPath, ['scoring-lab-ref/battery.mjs'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const rows = new Map();
  let label;
  for (const line of run.stdout.split('\n')) {
    if (line.startsWith('Chile ') || line.startsWith('Sudan ')) label = line;
    const match = line.match(/^  prod: total\s+\d+ \| size\s+(\d+) shape\s+(\d+) loc\s+(\d+)/);
    if (label && match) rows.set(label, match.slice(1).map(Number));
  }
  const expected = {
    'Chile careful tracing (no widen/shift)': [873, 754, 997],
    'Chile Sean-like (1.6x wide, +0.8 deg, wobble)': [570, 571, 993],
    'Chile Sean-size (1.15x wide, +0.8 deg, wobble)': [770, 688, 992],
    'Chile lazy oval (3:1 ellipse, right axis)': [1000, 322, 1000],
    'Chile wrong shape (equal-area circle)': [1000, 191, 1000],
    'Sudan mediocre blob': [879, 889, 999],
    'Sudan careful tracing': [999, 971, 1000],
  };
  for (const [name, values] of Object.entries(expected)) {
    const actual = rows.get(name);
    assert.ok(actual, `missing battery row: ${name}`);
    for (let i = 0; i < values.length; i++) assert.ok(Math.abs(actual[i] - values[i]) <= 15, `${name}, component ${i}: ${actual[i]} vs ${values[i]}`);
  }
});
