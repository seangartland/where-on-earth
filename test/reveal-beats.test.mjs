import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { ANSWER_PING, BEAT_ORDER, REVEAL_BEATS, REVEAL_TOTAL_MS, answerPing, beatTiming, stampScale } from '../src/globe/reveal-beats.js';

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

test('answer ping grows from the dot edge to 2.5x its diameter over 700 ms, fades 0.7 to 0, once', () => {
  assert.equal(ANSWER_PING.dur, 700);
  assert.equal(ANSWER_PING.strokePt, 2);
  assert.equal(ANSWER_PING.casingPt, 1);
  assert.deepEqual(answerPing(0), { scale: 1, opacity: 0.7 });
  assert.ok(answerPing(ANSWER_PING.dur - 1).scale > 2.49);
  assert.ok(answerPing(ANSWER_PING.dur - 1).opacity < 0.01);
  // ease-out: past halfway in size by the halfway time
  assert.ok(answerPing(350).scale > 1 + (2.5 - 1) / 2);
  assert.equal(answerPing(ANSWER_PING.dur), null, 'spent after one run, never loops');
  assert.equal(answerPing(-1), null);
});

test('the ping is skipped under reduced motion, with no static ring left behind', () => {
  assert.equal(answerPing(0, true), null);
  assert.equal(answerPing(300, true), null);
  assert.equal(answerPing(5000, true), null);
});

test('reveal.js and pin.js read the beats instead of carrying their own times', () => {
  const reveal = readFileSync(new URL('../src/globe/reveal.js', import.meta.url), 'utf8');
  assert.match(reveal, /beatTiming\('line'/);
  assert.match(reveal, /beatTiming\('pill'/);
  assert.doesNotMatch(reveal, /setTimeout\(bringInPlayer, 300\)/);
  const pin = readFileSync(new URL('../src/globe/pin.js', import.meta.url), 'utf8');
  assert.match(pin, /stampScale/);
  assert.match(pin, /answerPing/);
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
