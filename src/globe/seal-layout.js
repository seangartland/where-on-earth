// True-point seal layout (ANSWER-OPUS-SEAL-TRUE-POINT.md).  Pure geometry, no
// renderer dependency, so it runs in node tests.  Every seal is drawn on the
// screen projection of its own guess.  The only thing that ever moves a seal
// is the tap spread (spreadTargets), and only friends move.
//
// Units: CSS points on screen.  `S` is the shipped seal diameter
// (screenSealPixels, 26 to 34 pt), so the spec's R (the player medallion
// radius) is S / 2.  A friend is 0.8 R, or 0.65 R in a crowd.

export const FRIEND_SCALE = 0.8;
export const CROWD_SCALE = 0.65;
export const RIM_PT = 1.5;
export const SPREAD_GAP_PT = 4;
export const SPREAD_CAP_R = 5; // no seal moves more than 5 R
export const COINCIDENT_PT = 2;
export const COINCIDENT_RING_PT = 1;
export const BADGE_OFFSET_R = 0.7; // the "+N" badge sits at (0.7 R, -0.7 R)
export const SPREAD_MS = 220;
export const PULSE_MS = 300;
export const PULSE_PEAK = 1.15;

const byDistanceThenName = (a, b) => (a.dist - b.dist) || String(a.name || '').localeCompare(String(b.name || ''));

// seal: { id, role: 'player' | 'friend', x, y, dist, name }
// Returns the stacking order (bottom first), crowd shrink, clusters and
// buried counts.  `raised` is the id of a friend whose chip was tapped: it
// goes to the top of the friends, still under the player.
export function layoutSeals(seals, S, { raised = null } = {}) {
  const R = S / 2;
  const base = (seal) => (seal.role === 'player' ? R : R * FRIEND_SCALE);

  // Friends farthest first (bottom), closest on top, ties by name; the raised
  // friend is last of the friends; the player is always above every friend.
  // Nearest first by (distance, name), then reversed: the closest, and among
  // equal distances the first by name, ends on top.
  const friends = seals.filter((s) => s.role !== 'player').sort(byDistanceThenName).reverse();
  if (raised != null) {
    const at = friends.findIndex((s) => s.id === raised);
    if (at >= 0) friends.push(friends.splice(at, 1)[0]);
  }
  const players = seals.filter((s) => s.role === 'player');
  const stack = [...friends, ...players];

  const items = new Map();
  stack.forEach((seal, order) => {
    items.set(seal.id, { id: seal.id, role: seal.role, x: seal.x, y: seal.y, order, r: base(seal), crowded: false, buried: false, cluster: -1 });
  });

  // Clusters: connected groups whose discs overlap on screen (gap < ra + rb).
  const clusters = [];
  const seen = new Set();
  for (const first of stack) {
    if (seen.has(first.id)) continue;
    const members = [first];
    seen.add(first.id);
    for (let i = 0; i < members.length; i++) {
      for (const other of stack) {
        if (seen.has(other.id)) continue;
        if (Math.hypot(members[i].x - other.x, members[i].y - other.y) < base(members[i]) + base(other)) {
          seen.add(other.id);
          members.push(other);
        }
      }
    }
    if (members.length < 2) continue;
    let crowded = members.length >= 3;
    for (let i = 0; i < members.length && !crowded; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const a = members[i];
        const b = members[j];
        if (Math.hypot(a.x - b.x, a.y - b.y) < 0.5 * (base(a) + base(b))) { crowded = true; break; }
      }
    }
    const index = clusters.length;
    const ids = members.map((m) => m.id);
    members.forEach((m) => {
      const item = items.get(m.id);
      item.cluster = index;
      if (crowded && m.role !== 'player') {
        item.crowded = true;
        item.r = R * CROWD_SCALE;
      }
    });
    clusters.push({ index, ids, crowded, buriedCount: 0, top: null });
  }

  // Buried: a higher seal covers this seal's centre.  Final radii.
  for (const cluster of clusters) {
    const ordered = cluster.ids.map((id) => items.get(id)).sort((a, b) => a.order - b.order);
    cluster.top = ordered[ordered.length - 1].id;
    for (let i = 0; i < ordered.length; i++) {
      const low = ordered[i];
      low.buried = ordered.slice(i + 1).some((high) => Math.hypot(high.x - low.x, high.y - low.y) < high.r);
      if (low.buried) cluster.buriedCount += 1;
    }
  }
  const meta = new Map(seals.map((s) => [s.id, { dist: s.dist, name: s.name }]));
  return { R, items, clusters, meta, stack: stack.map((s) => s.id) };
}

// The renderOrder for a seal at stack position `order`.  Friends take
// fractions of the 8 slot, the player takes 9, so the player is always above
// every friend while the answer halo (7) is below and the answer dot (14) and
// the "+N" badge (16) are above (pin.js).
export function sealRenderOrder(item, friendCount) {
  if (item.role === 'player') return 9;
  return 8 + (item.order + 1) / (friendCount + 2) * 0.9;
}

// The "+N" badge centre, offset from the topmost seal's centre.
export function badgeCentre(item, R) {
  return { x: item.x + BADGE_OFFSET_R * R, y: item.y - BADGE_OFFSET_R * R };
}

// Spread targets for one cluster: p' = a + k (p - a).  Returns Map id ->
// { x, y } (the spread centre; the player is not in the map).  The scaling is
// uniform about one point, so the left-right and top-bottom order of every
// pair is kept.  `k` is capped uniformly so no seal moves more than 5 R.
export function spreadTargets(layout, cluster) {
  const { R, items } = layout;
  const members = cluster.ids.map((id) => items.get(id));
  const player = members.find((m) => m.role === 'player');
  const friends = members.filter((m) => m.role !== 'player');
  const targets = new Map();
  if (!friends.length) return targets;

  // Pre-place guesses within 2 pt of each other on a 1 pt circle around their
  // shared point, ordered by distance then name (layout.meta).
  const placed = new Map(members.map((m) => [m.id, { x: m.x, y: m.y }]));
  const groups = [];
  const used = new Set();
  for (const first of members) {
    if (used.has(first.id)) continue;
    const group = [first];
    used.add(first.id);
    for (let i = 0; i < group.length; i++) {
      for (const other of members) {
        if (used.has(other.id)) continue;
        if (Math.hypot(group[i].x - other.x, group[i].y - other.y) < COINCIDENT_PT) { used.add(other.id); group.push(other); }
      }
    }
    if (group.length > 1) groups.push(group);
  }
  for (const group of groups) {
    const cx = group.reduce((s, m) => s + m.x, 0) / group.length;
    const cy = group.reduce((s, m) => s + m.y, 0) / group.length;
    const movable = group.filter((m) => m.role !== 'player').sort(byMeta(layout.meta));
    const px = group.find((m) => m.role === 'player');
    const centre = px ? { x: px.x, y: px.y } : { x: cx, y: cy };
    movable.forEach((m, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / movable.length;
      placed.set(m.id, { x: centre.x + Math.cos(angle) * COINCIDENT_RING_PT, y: centre.y + Math.sin(angle) * COINCIDENT_RING_PT });
    });
  }

  const anchor = player
    ? { x: player.x, y: player.y }
    : {
      x: members.reduce((s, m) => s + placed.get(m.id).x, 0) / members.length,
      y: members.reduce((s, m) => s + placed.get(m.id).y, 0) / members.length,
    };

  // Smallest k leaving a 4 pt gap between every pair that overlaps at rest.
  let k = 1;
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const a = members[i];
      const b = members[j];
      const pa = placed.get(a.id);
      const pb = placed.get(b.id);
      const d = Math.hypot(pa.x - pb.x, pa.y - pb.y);
      if (d >= a.r + b.r) continue; // not overlapping at rest
      k = Math.max(k, (a.r + b.r + SPREAD_GAP_PT) / Math.max(d, 1e-6));
    }
  }
  // Uniform cap: the farthest-moving friend travels at most 5 R.
  for (const f of friends) {
    const p = placed.get(f.id);
    const length = Math.hypot(p.x - anchor.x, p.y - anchor.y);
    if (length > 1e-6) k = Math.min(k, 1 + (SPREAD_CAP_R * R) / length);
  }
  for (const f of friends) {
    const p = placed.get(f.id);
    targets.set(f.id, { x: anchor.x + k * (p.x - anchor.x), y: anchor.y + k * (p.y - anchor.y) });
  }
  return targets;
}

function byMeta(meta) {
  return (a, b) => byDistanceThenName(meta?.get(a.id) || a, meta?.get(b.id) || b);
}

// ease-out for the 220 ms spread motion
export const easeOut = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

// Chip-tap pulse: scale 1.0 -> 1.15 -> 1.0 over 300 ms.
export function pulseScale(elapsedMs) {
  if (elapsedMs <= 0 || elapsedMs >= PULSE_MS) return 1;
  return 1 + (PULSE_PEAK - 1) * Math.sin((elapsedMs / PULSE_MS) * Math.PI);
}

// Where a seal is drawn: its true point plus the open spread offset (eased).
// With no spread open this is exactly the true point (zero offset at rest).
export function renderedCentre(item, spreadVec = { x: 0, y: 0 }, spreadT = 0) {
  const e = easeOut(spreadT);
  return { x: item.x + spreadVec.x * e, y: item.y + spreadVec.y * e };
}

// ---------------------------------------------------------------------------
// Bullseye treatment (ANSWER-OPUS-PIN-BULLSEYE.md, as reconciled by the build
// brief).  Pure geometry again.  The scoring test itself is the game's own
// (isScoringBullseye in game/scoring.js, the check that awards max points);
// it arrives here as the boolean `scoring`, so this file invents no radius.
// ---------------------------------------------------------------------------
export const BULLSEYE_GUARD_R = 0.5; // snap only when the tap-to-answer gap is at most 0.5 R on screen
export const BULLSEYE_RING_PT = 3; // white ring stroke
export const BULLSEYE_RING_OFFSET_PT = 4; // ring radius R + 4 pt
export const BURST_MS = 450;
export const BURST_SCALE_TO = 1.6;
export const BURST_OPACITY_FROM = 0.9;
export const FRIEND_BADGE_PT = 2; // friend bullseye badge stroke
export const FRIEND_BADGE_OFFSET_PT = 2; // badge radius R_friend + 2 pt

// player / answer: { x, y } in screen points; S is the seal diameter (R = S / 2).
// mode 'snap'  : scoring bullseye and gap <= 0.5 R.  The medallion is centred
//                on the answer, the answer's white dot is hidden, the ring is
//                around the medallion.
// mode 'guard' : scoring bullseye but gap > 0.5 R.  The medallion stays at its
//                true point; the ring is drawn on the answer point.
// mode 'none'  : not a scoring bullseye.  Nothing changes (On target and
//                Ordinary are the true-point default).
export function bullseyeState({ scoring, player, answer, S }) {
  const R = S / 2;
  if (!scoring || !player || !answer) {
    return { mode: 'none', gap: 0, playerAt: player || null, ringAt: null, ringRadius: 0, ringStroke: BULLSEYE_RING_PT, hideAnswerDot: false };
  }
  const gap = Math.hypot(player.x - answer.x, player.y - answer.y);
  const snap = gap <= BULLSEYE_GUARD_R * R;
  return {
    mode: snap ? 'snap' : 'guard',
    gap,
    playerAt: snap ? { x: answer.x, y: answer.y } : { x: player.x, y: player.y },
    ringAt: { x: answer.x, y: answer.y },
    ringRadius: R + BULLSEYE_RING_OFFSET_PT,
    ringStroke: BULLSEYE_RING_PT,
    hideAnswerDot: snap,
  };
}

// Runs the bullseye test on the player seal of a seal list and returns the
// list the layout should see: a snapped player is moved onto the answer, every
// other seal (all friends, always) is passed through untouched.
export function applyBullseye(seals, { answer, scoring, S }) {
  const player = seals.find((s) => s.role === 'player');
  const bullseye = bullseyeState({ scoring, player, answer, S });
  const out = seals.map((s) => (s === player && bullseye.mode === 'snap' ? { ...s, x: bullseye.playerAt.x, y: bullseye.playerAt.y } : s));
  return { seals: out, bullseye };
}

// The distance chip: the label plus the real distance.
export const bullseyeChipText = (distanceText) => `Bullseye \u00b7 ${distanceText}`;

// One-shot burst frame, or null when it is not drawn (before, after, or under
// reduced motion, which shows the static ring only).
export function burstFrame(elapsedMs, reduced = false) {
  if (reduced || !(elapsedMs >= 0) || elapsedMs >= BURST_MS) return null;
  const e = easeOut(elapsedMs / BURST_MS);
  return { scale: 1 + (BURST_SCALE_TO - 1) * e, opacity: BURST_OPACITY_FROM * (1 - e) };
}

// A friend whose guess scored a bullseye carries a 2 pt white ring at
// R_friend + 2 pt, on the medallion at its true point, whatever scale the
// medallion is drawn at (0.8 R, or 0.65 R in a crowd).  No burst.
export function friendBadge(item, scoring) {
  if (!scoring || item.role === 'player') return null;
  return { x: item.x, y: item.y, radius: item.r + FRIEND_BADGE_OFFSET_PT, stroke: FRIEND_BADGE_PT };
}

// Sprite sizing for a ring of centreline `radiusPt` and `strokePt`.  The
// texture draws its ring at 56 px of a 64 px half-width, so the sprite is
// 2 * radius * 64 / 56 pt wide and the stroke is rounded to whole texture px.
export const RING_TEX_HALF = 64;
export const RING_TEX_RADIUS = 56;
export function ringSpriteSpec(radiusPt, strokePt) {
  const widthPt = (2 * radiusPt * RING_TEX_HALF) / RING_TEX_RADIUS;
  const strokePx = Math.max(1, Math.round((strokePt * 2 * RING_TEX_HALF) / widthPt));
  return { widthPt, strokePx };
}
