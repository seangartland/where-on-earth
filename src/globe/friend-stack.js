// Data-only part of the globe friend stack.  Keeping this separate makes the
// fold count and the tap fan state testable without a WebGL scene.

// The expanded fan is capped at six ring slots.  Above six friends the first
// five fan out as discs and the sixth slot carries the "+N" chip for the rest
// (DESIGN-PIN-FAN.md section 4).
export const FAN_RING_MAX = 6;
export const FAN_DISCS_WITH_CHIP = 5;

export function friendStackState(friends, expanded = false) {
  if (!Array.isArray(friends) || friends.length < 3) return null;
  const overflow = Boolean(expanded) && friends.length > FAN_RING_MAX;
  const shown = !expanded ? friends.slice(0, 2) : overflow ? friends.slice(0, FAN_DISCS_WITH_CHIP) : friends;
  const folded = !expanded ? friends.slice(2) : overflow ? friends.slice(FAN_DISCS_WITH_CHIP) : [];
  return {
    shown,
    folded,
    chipCount: folded.length,
    expanded: Boolean(expanded),
  };
}

// The fan ring in screen points: a start angle that centres a gap (not a slot)
// on the answer's bearing, and a single radius for every slot.  `size` is the
// friend disc diameter (0.8 S), so S = size / 0.8 and the answer exclusion
// clearance (0.5 S answer + 0.4 S friend + 0.15 S gap) is 1.05 S.
//
// The radius bump is always computed, never optional: rotation alone leaves
// the nearest slot a hair inside the clearance for four to six discs.
export function friendStackFanLayout(centres, size, viewW, viewH, answerPos = null) {
  const anchor = centres.reduce((sum, centre) => ({ x: sum.x + centre.x, y: sum.y + centre.y }), { x: 0, y: 0 });
  anchor.x /= centres.length;
  anchor.y /= centres.length;
  const ring = Math.min(centres.length, FAN_RING_MAX);
  const baseRadius = size * Math.max(1.35, ring * 0.42);
  let start = -Math.PI / 2; // legacy north-first start
  let radius = baseRadius;
  if (answerPos) {
    const dx = answerPos.x - anchor.x;
    const dy = answerPos.y - anchor.y;
    const answerDist = Math.hypot(dx, dy);
    // Effectively at the anchor there is no bearing to steer away from; the
    // legacy start also keeps the angle from flapping on atan2 noise.
    if (answerDist >= 1) {
      const bearing = Math.atan2(dy, dx);
      const delta = Math.PI / ring; // nearest slot to the bearing, by construction
      start = bearing + delta;
      const minClearance = 1.05 * (size / 0.8);
      const nearest = Math.sqrt(Math.max(0,
        baseRadius * baseRadius + answerDist * answerDist - 2 * baseRadius * answerDist * Math.cos(delta)));
      if (nearest < minClearance) radius = fanRequiredRadius(answerDist, delta, minClearance);
    }
  }
  const slots = Array.from({ length: ring }, (_, k) => {
    const angle = start + k * (Math.PI * 2 / ring);
    return {
      x: Math.min(viewW - size / 2, Math.max(size / 2, anchor.x + Math.cos(angle) * radius)),
      y: Math.min(viewH - size / 2, Math.max(size / 2, anchor.y + Math.sin(angle) * radius)),
    };
  });
  return { anchor, ring, start, baseRadius, radius, slots };
}

// Larger root of dist(r) = minClearance for a slot `delta` away from the
// answer's bearing at distance `answerDist` from the anchor:
//   r_req = d cos(delta) + sqrt(minClearance^2 - d^2 sin^2(delta))
export function fanRequiredRadius(answerDist, delta, minClearance) {
  const s = answerDist * Math.sin(delta);
  return answerDist * Math.cos(delta) + Math.sqrt(Math.max(0, minClearance * minClearance - s * s));
}

// Fan targets are derived from the discs' true screen centres.  Callers must
// not pass centres that already include an earlier fan offset: doing so makes
// the layout feed its own motion back into the next frame.  Pin `index` takes
// ring slot `index`; with more than six centres every pin from the sixth on
// shares the last slot (the "+N" chip's), and the caller shows only one there.
export function friendStackFanOffsets(centres, size, viewW, viewH, answerPos = null) {
  const { slots, ring } = friendStackFanLayout(centres, size, viewW, viewH, answerPos);
  return centres.map((centre, index) => {
    const slot = slots[Math.min(index, ring - 1)];
    return { x: slot.x - centre.x, y: slot.y - centre.y };
  });
}
