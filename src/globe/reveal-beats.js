// The reveal choreography: stamp, draw, settle (about 1.2 s). This is the one
// place that lists the beat times; reveal.js, pin.js and the friend overlay
// read them from here instead of carrying their own timeouts.
//
//   0 ms   answer stamps in (scale 0.6 -> 1.05 -> 1.0, 300 ms) with one ping
//          ring (plain reveal only) growing to 2.5x the dot over 700 ms
//   300 ms guess line draws from the answer out to the own seal (400 ms)
//   700 ms distance pill fades in at the line midpoint
//   900 ms friend medallions fade in
//
// Reduced motion: every element appears at once and the ping is skipped.

export const REVEAL_BEATS = Object.freeze({
  stamp: Object.freeze({ at: 0, dur: 300 }),
  line: Object.freeze({ at: 300, dur: 400 }),
  pill: Object.freeze({ at: 700, dur: 200 }),
  friends: Object.freeze({ at: 900, dur: 300 }),
});

// Answer ping (plain, non-bullseye reveal only): one white ring that starts at
// the answer dot's edge and grows to 2.5 times the dot's diameter. `from` and
// `to` are multiples of the dot diameter; opacity fades 0.7 to 0, ease-out.
export const ANSWER_PING = Object.freeze({ from: 1, to: 2.5, dur: 700, opacity: 0.7, strokePt: 2, casingPt: 1 });

export const BEAT_ORDER = Object.freeze(Object.keys(REVEAL_BEATS).sort((a, b) => REVEAL_BEATS[a].at - REVEAL_BEATS[b].at));
export const REVEAL_TOTAL_MS = Math.max(...Object.values(REVEAL_BEATS).map((b) => b.at + b.dur));

export function prefersReducedMotion() {
  return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

// When a beat starts and how long it runs. Reduced motion collapses every
// beat to "now" with no duration.
export function beatTiming(name, reduced = prefersReducedMotion()) {
  const beat = REVEAL_BEATS[name];
  if (!beat) throw new Error(`unknown reveal beat: ${name}`);
  return reduced ? { at: 0, dur: 0 } : { at: beat.at, dur: beat.dur };
}

// Answer stamp scale at `ms` after the stamp begins: 0.6 -> 1.05 (at 60% of
// the beat) -> 1.0. Reduced motion is the settled scale at once.
export function stampScale(ms, reduced = false) {
  if (reduced) return 1;
  const { dur } = REVEAL_BEATS.stamp;
  const u = Math.min(Math.max(ms / dur, 0), 1);
  const peak = 0.6;
  if (u < peak) {
    const k = u / peak;
    return 0.6 + (1.05 - 0.6) * (1 - (1 - k) * (1 - k));
  }
  const k = (u - peak) / (1 - peak);
  return 1.05 - 0.05 * k * k * (3 - 2 * k);
}

// The one ping: { scale (x dot diameter), opacity } at `ms`, or null once it is
// spent. Reduced motion skips it entirely (the dark ring alone carries the
// answer), and it never loops.
export function answerPing(ms, reduced = false) {
  if (reduced || ms < 0 || ms >= ANSWER_PING.dur) return null;
  const u = ms / ANSWER_PING.dur;
  const eased = 1 - (1 - u) * (1 - u);
  return { scale: ANSWER_PING.from + (ANSWER_PING.to - ANSWER_PING.from) * eased, opacity: ANSWER_PING.opacity * (1 - u) };
}
