// The reveal choreography: stamp, draw, settle (about 1.2 s). This is the one
// place that lists the beat times; reveal.js, pin.js and the friend overlay
// read them from here instead of carrying their own timeouts.
//
//   0 ms   answer stamps in (scale 0.6 -> 1.05 -> 1.0, 300 ms) with one pulse
//          ring expanding 1.6 S -> 3.5 S and fading, once
//   300 ms guess line draws from the answer out to the own seal (400 ms)
//   700 ms distance pill fades in at the line midpoint
//   900 ms friend medallions fade in
//
// Reduced motion: every element appears at once, and the answer ring stays
// as the static cue.

export const REVEAL_BEATS = Object.freeze({
  stamp: Object.freeze({ at: 0, dur: 300 }),
  line: Object.freeze({ at: 300, dur: 400 }),
  pill: Object.freeze({ at: 700, dur: 200 }),
  friends: Object.freeze({ at: 900, dur: 300 }),
});

// Pulse ring: diameters in seal units (S), over the stamp beat window.
export const PULSE_RING = Object.freeze({ from: 1.6, to: 3.5, dur: 600 });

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

// The one pulse ring: { size (S), opacity } at `ms`, or null once it is spent.
// Reduced motion returns the static cue ring at its starting size.
export function pulseRing(ms, reduced = false) {
  if (reduced) return { size: PULSE_RING.from, opacity: 0.7 };
  if (ms < 0 || ms >= PULSE_RING.dur) return null;
  const u = ms / PULSE_RING.dur;
  const eased = 1 - (1 - u) * (1 - u);
  return { size: PULSE_RING.from + (PULSE_RING.to - PULSE_RING.from) * eased, opacity: 0.7 * (1 - u) };
}
