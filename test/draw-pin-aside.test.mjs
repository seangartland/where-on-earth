import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isDotBBox, leaderSegment, needsPinAside, pinAsideFor, pinPlacement, screenBBox } from '../src/game/draw-pin-aside.js';

const square = (cx, cy, size) => [
  { x: cx - size / 2, y: cy - size / 2 }, { x: cx + size / 2, y: cy - size / 2 },
  { x: cx + size / 2, y: cy + size / 2 }, { x: cx - size / 2, y: cy + size / 2 },
];
const MAP = { left: 0, top: 0, right: 400, bottom: 800 };

test('trigger: larger bbox side against 2 x the rendered medallion diameter', () => {
  const d = 20; // friend medallion rendered diameter
  assert.equal(needsPinAside(screenBBox(square(200, 400, 39)), d), true);
  assert.equal(needsPinAside(screenBBox(square(200, 400, 40)), d), false);
  // the larger side decides, not the smaller
  assert.equal(needsPinAside(screenBBox([{ x: 0, y: 0 }, { x: 10, y: 60 }]), d), false);
  // the owner's own (larger) medallion uses its own diameter
  assert.equal(needsPinAside(screenBBox(square(200, 400, 45)), 24), true);
  assert.equal(needsPinAside(screenBBox(square(200, 400, 45)), 20), false);
});

test('pin sits centred above the bbox with an 8 px gap', () => {
  const bbox = screenBBox(square(200, 400, 12));
  const at = pinPlacement(bbox, 20, MAP, 100);
  assert.equal(at.side, 'above');
  assert.equal(at.x, 200);
  assert.equal(at.y + 10, bbox.minY - 8); // bottom edge 8 px above the top
});

test('pin falls below the bbox when above is off the map or under the top card', () => {
  const nearTop = screenBBox(square(200, 20, 12));
  const off = pinPlacement(nearTop, 20, MAP, -Infinity);
  assert.equal(off.side, 'below');
  assert.equal(off.y - 10, nearTop.maxY + 8);
  const underCard = screenBBox(square(200, 130, 12));
  assert.equal(pinPlacement(underCard, 20, MAP, 120).side, 'below');
  assert.equal(pinPlacement(underCard, 20, MAP, 60).side, 'above');
});

test('leader runs from the medallion edge to the nearest bbox point', () => {
  const bbox = screenBBox(square(200, 400, 12));
  const centre = pinPlacement(bbox, 20, MAP, 0);
  const leader = leaderSegment(bbox, centre, 20);
  assert.equal(leader.x2, 200);
  assert.equal(leader.y2, bbox.minY);
  assert.ok(Math.abs(Math.hypot(leader.x1 - centre.x, leader.y1 - centre.y) - 10) < 1e-9);
});

test('a bbox under 4 px is a dot and still gets a pin and leader', () => {
  const pin = pinAsideFor(square(200, 400, 3), 20, MAP, 0);
  assert.equal(pin.dot, true);
  assert.equal(pin.pinned, true);
  assert.ok(pin.leader);
  assert.equal(isDotBBox(screenBBox(square(0, 0, 4))), false);
});

test('pin form releases when zooming makes the outline large enough', () => {
  const d = 20;
  const sizes = [12, 30, 39, 41, 90];
  const pinned = sizes.map((size) => pinAsideFor(square(200, 400, size), d, MAP, 0).pinned);
  assert.deepEqual(pinned, [true, true, true, false, false]);
  assert.equal(pinAsideFor(square(200, 400, 12), d, MAP, 0).pinned, true);
});

test('wiring: leader in the owner colour at 60%, outline layered above, no outline scaling', () => {
  const source = readFileSync(new URL('../src/game/draw-interaction.js', import.meta.url), 'utf8');
  assert.match(source, /leader\.style\.stroke = layer\.color;[\s\S]*PIN_LEADER_WIDTH[\s\S]*PIN_LEADER_OPACITY/);
  assert.match(source, /ui\.stored\.append\(leaders, tags, paths\)/);
  assert.match(source, /pinAsideFor\(facingPoints, layer\.diameter, bounds, top\)/);
  const maths = readFileSync(new URL('../src/game/draw-pin-aside.js', import.meta.url), 'utf8');
  assert.match(maths, /PIN_LEADER_WIDTH = 1\.5/);
  assert.match(maths, /PIN_LEADER_OPACITY = 0\.6/);
});
