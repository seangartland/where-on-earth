// Pin-aside for sketch medallions (Opus spec, Sean approved 2026-12-23).
// When a drawing is small on screen its own medallion would cover the whole
// outline, so the medallion moves aside as a pin with a short leader. The
// outline itself is never scaled or restyled. Pure maths, no DOM.

export const PIN_TRIGGER_FACTOR = 2; // larger bbox side < 2 x rendered medallion diameter
export const PIN_GAP = 8; // px between the pinned medallion and the bbox
export const PIN_LEADER_WIDTH = 1.5; // px
export const PIN_LEADER_OPACITY = 0.6;
export const DOT_BBOX_PX = 4; // a bbox smaller than this is a dot, shown as is

// Screen-space bounding box of projected points ({ x, y }), or null.
export function screenBBox(points) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const p of points || []) {
    if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) continue;
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
  }
  if (minX === Infinity) return null;
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

// True when the outline is small enough that its medallion would cover it.
export function needsPinAside(bbox, diameter) {
  if (!bbox || !(diameter > 0)) return false;
  return Math.max(bbox.width, bbox.height) < PIN_TRIGGER_FACTOR * diameter;
}

export function isDotBBox(bbox) {
  return Boolean(bbox) && bbox.width < DOT_BBOX_PX && bbox.height < DOT_BBOX_PX;
}

// Where the pinned medallion centre goes. `bounds` is the visible map
// { left, top, right, bottom }; `top` is where the top round card ends, so the
// medallion's top edge may not rise above max(bounds.top, top).
// Above the bbox by default; below it if the above spot leaves the visible map
// or sits under the top card.
export function pinPlacement(bbox, diameter, bounds = null, top = -Infinity) {
  const r = diameter / 2;
  const x = bbox.cx;
  const aboveY = bbox.minY - PIN_GAP - r;
  const belowY = bbox.maxY + PIN_GAP + r;
  const limit = Math.max(top, bounds ? bounds.top : -Infinity);
  const aboveOk = aboveY - r >= limit && (!bounds || (x - r >= bounds.left && x + r <= bounds.right));
  return { x, y: aboveOk ? aboveY : belowY, side: aboveOk ? 'above' : 'below' };
}

// Leader endpoints: from the medallion's edge to the nearest point of the bbox.
export function leaderSegment(bbox, centre, diameter) {
  const nx = Math.min(Math.max(centre.x, bbox.minX), bbox.maxX);
  const ny = Math.min(Math.max(centre.y, bbox.minY), bbox.maxY);
  const dx = nx - centre.x; const dy = ny - centre.y;
  const dist = Math.hypot(dx, dy) || 1;
  const r = diameter / 2;
  return { x1: centre.x + (dx / dist) * r, y1: centre.y + (dy / dist) * r, x2: nx, y2: ny };
}

// One call for the render loop: the pin state of a drawing for this frame.
// Returns { pinned: false } when the medallion stays centred as normal.
export function pinAsideFor(points, diameter, bounds = null, top = -Infinity) {
  const bbox = screenBBox(points);
  if (!needsPinAside(bbox, diameter)) return { pinned: false, bbox };
  const centre = pinPlacement(bbox, diameter, bounds, top);
  return { pinned: true, bbox, dot: isDotBBox(bbox), centre, leader: leaderSegment(bbox, centre, diameter) };
}
