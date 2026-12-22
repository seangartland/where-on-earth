import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { BEAT_ORDER, PULSE_RING, REVEAL_BEATS, REVEAL_TOTAL_MS, beatTiming, pulseRing, stampScale } from '../src/globe/reveal-beats.js';

test('beat times match the choreography', () => {
  assert.deepEqual(BEAT_ORDER, ['stamp', 'line', 'pill', 'friends']);
  assert.equal(REVEAL_BEATS.stamp.at, 0);
  assert.equal(REVEAL_BEATS.stamp.dur, 300);
  assert.equal(REVEAL_BEATS.line.at, 300);
  assert.equal(REVEAL_BEATS.line.dur, 400);
  assert.equal(REVEAL_BEATS.pill.at, 700);
  assert.equal(REVEAL_BEATS.friends.at, 900);
  assert.ok(REVEAL_TOTAL_MS >= 1100 && REVEAL_TOTAL_MS <= 1300);
});

test('the line starts when the stamp ends and finishes as the pill starts', () => {
  assert.equal(REVEAL_BEATS.line.at, REVEAL_BEATS.stamp.at + REVEAL_BEATS.stamp.dur);
  assert.equal(REVEAL_BEATS.line.at + REVEAL_BEATS.line.dur, REVEAL_BEATS.pill.at);
});

test('reduced motion collapses every beat to now', () => {
  for (const name of BEAT_ORDER) assert.deepEqual(beatTiming(name, true), { at: 0, dur: 0 });
  assert.deepEqual(beatTiming('line', false), { at: 300, dur: 400 });
  assert.throws(() => beatTiming('nope', false));
});

test('stamp scale runs 0.6 to 1.05 to 1.0', () => {
  assert.equal(stampScale(0), 0.6);
  assert.ok(Math.abs(stampScale(180) - 1.05) < 1e-9);
  assert.ok(Math.abs(stampScale(300) - 1) < 1e-9);
  assert.equal(stampScale(0, true), 1);
});

test('pulse ring expands 1.6 S to 3.5 S, fades, and is spent once', () => {
  assert.equal(pulseRing(0).size, PULSE_RING.from);
  assert.ok(pulseRing(PULSE_RING.dur - 1).size > 3.4);
  assert.ok(pulseRing(PULSE_RING.dur - 1).opacity < 0.01);
  assert.equal(pulseRing(PULSE_RING.dur), null);
  assert.deepEqual(pulseRing(5000, true), { size: 1.6, opacity: 0.7 });
});

test('reveal.js and pin.js read the beats instead of carrying their own times', () => {
  const reveal = readFileSync(new URL('../src/globe/reveal.js', import.meta.url), 'utf8');
  assert.match(reveal, /beatTiming\('line'/);
  assert.match(reveal, /beatTiming\('pill'/);
  assert.doesNotMatch(reveal, /setTimeout\(bringInPlayer, 300\)/);
  const pin = readFileSync(new URL('../src/globe/pin.js', import.meta.url), 'utf8');
  assert.match(pin, /stampScale/);
  assert.match(pin, /pulseRing/);
});

test('the friends beat is 900 ms in with a 300 ms fade, and collapses under reduced motion', () => {
  assert.deepEqual(beatTiming('friends', false), { at: 900, dur: 300 });
  assert.deepEqual(beatTiming('friends', true), { at: 0, dur: 0 });
});

test('friends ride the reveal beat clock instead of carrying their own numbers', () => {
  const reveal = readFileSync(new URL('../src/globe/reveal.js', import.meta.url), 'utf8');
  const friends = readFileSync(new URL('../src/modes/daily-friends.js', import.meta.url), 'utf8');
  const pin = readFileSync(new URL('../src/globe/pin.js', import.meta.url), 'utf8');
  // the clock is stamped where the line and pill beats start, and waiters read beatTiming
  assert.match(reveal, /export function startRevealBeat[\s\S]*revealBeatStartedAt = performance\.now\(\)[\s\S]*scheduleBeatWaiter/);
  assert.match(reveal, /function scheduleBeatWaiter[\s\S]*beatTiming\(waiter\.name\)\.at/);
  assert.match(reveal, /export function whenRevealBeat/);
  // a new reveal drops the old clock and any waiters
  assert.match(reveal, /export function clearReveal[\s\S]*revealBeatStartedAt = null;[\s\S]*beatWaiters = \[\]/);
  // friends wait on the beat and fade for the beat's duration
  assert.match(friends, /whenRevealBeat\('friends'/);
  assert.match(friends, /beatTiming\('friends'\)/);
  assert.match(friends, /pin\.appearDur = beatFade \? fade\.dur \/ 1000/);
  assert.doesNotMatch(friends, /\b900\b/);
  // the pin fade-in reads the per-pin duration, and 0 means at once
  assert.match(pin, /this\.appearDur > 0 \? clamp\(t \/ this\.appearDur, 0, 1\) : 1/);
});
