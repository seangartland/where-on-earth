import assert from 'node:assert/strict';
import test from 'node:test';
import { completedSketchSessions, sketchGalleryModel, sketchTileLayout } from '../src/meta/daily-sketch-gallery.js';
import { readFileSync } from 'node:fs';

const completed = { date: '2026-12-05', completedAt: 1, total: 4200, targetIds: ['country:test'], rounds: [{ total: 840, points: [[1, 2]] }] };

test('Sketch gallery renders completed sessions newest first with their target and scores', () => {
  const model = sketchGalleryModel([completed, { ...completed, date: '2026-12-06' }, { date: '2026-12-07', rounds: [] }], [{ id: 'country:test', name: 'Testland' }]);
  assert.deepEqual(model.map((session) => session.date), ['2026-12-06', '2026-12-05']);
  assert.equal(model[0].targets[0].name, 'Testland');
  assert.equal(model[0].rounds[0].total, 840);
});

test('Sketch gallery has an empty model and frames ink with the true outline', () => {
  assert.deepEqual(completedSketchSessions([]), []);
  const layout = sketchTileLayout({ silhouette: [[0, 0], [4, 0], [4, 4], [0, 4]] }, [[1, 1], [5, 1], [5, 5], [1, 5]]);
  assert.equal(layout.kind, 'overlay');
  assert.ok(inTile(layout.truth) && inTile(layout.ink));
});

const drawTargets = JSON.parse(readFileSync(new URL('../assets/draw-targets.json', import.meta.url))).targets;
const afghanistan = drawTargets.find((target) => target.name === 'Afghanistan');
const box = (points) => ({ w: Math.max(...points.map(([x]) => x)) - Math.min(...points.map(([x]) => x)), h: Math.max(...points.map(([, y]) => y)) - Math.min(...points.map(([, y]) => y)), x: (Math.max(...points.map(([x]) => x)) + Math.min(...points.map(([x]) => x))) / 2 });
const inTile = (points) => points.every(([x, y]) => x >= 0 && x <= 100 && y >= 0 && y <= 70);
const square = (lng, lat, size) => [[lng, lat], [lng + size, lat], [lng + size, lat + size], [lng, lat + size], [lng, lat]];

test('a near drawing overlays the true outline at a readable scale', () => {
  const layout = sketchTileLayout(afghanistan, square(63, 31, 6));
  assert.equal(layout.kind, 'overlay');
  assert.ok(box(layout.truth).w > 40 && box(layout.ink).w > 20, 'both shapes fill a good share of the tile');
  assert.ok(inTile(layout.truth) && inTile(layout.ink));
});

test('a drawing on another continent stays legible in its own panel on the side it landed', () => {
  const layout = sketchTileLayout(afghanistan, square(-100, 35, 5)); // drawn over the United States
  assert.equal(layout.kind, 'apart');
  assert.equal(layout.overlaps, false);
  assert.ok(layout.distanceKm > 10000, `distance ${layout.distanceKm}`);
  assert.ok(layout.panel.x < 50, 'a drawing far to the west sits in a west-side panel');
  assert.ok(box(layout.truth).w > 30 && box(layout.ink).w > 10, 'neither shape shrinks to a speck');
  assert.ok(box(layout.ink).x > layout.panel.x && box(layout.ink).x < layout.panel.x + layout.panel.w, 'ink sits inside its panel');
  assert.ok(inTile(layout.truth) && inTile(layout.ink));
  const east = sketchTileLayout(afghanistan, square(120, 30, 5));
  assert.equal(east.kind, 'apart');
  assert.ok(east.panel.x > 50, 'a drawing far to the east sits in an east-side panel');
});

test('an oversized drawing over the target is split as a size mismatch, not a distance', () => {
  const layout = sketchTileLayout(afghanistan, square(30, 0, 70));
  assert.equal(layout.kind, 'apart');
  assert.equal(layout.overlaps, true);
});

test('tiles keep shapes in proportion and never span the antimeridian the long way', () => {
  const layout = sketchTileLayout({ silhouette: square(0, -1, 2) }, square(0.5, -0.5, 1));
  const truth = box(layout.truth);
  assert.ok(Math.abs(truth.w - truth.h) < 0.5, `an equatorial square stays square (${truth.w} x ${truth.h})`);
  const fiji = sketchTileLayout({ silhouette: [[177, -19], [179.9, -19], [-179.9, -16], [177, -16]] }, [[178, -18], [-179, -18], [-179, -17], [178, -17], [178, -18]]);
  assert.equal(fiji.kind, 'overlay', 'an antimeridian drawing beside its target overlays it');
  assert.ok(box(fiji.truth).w > 30);
});

test('gallery tiles look targets up by round slot, not list position', () => {
  const gallery = readFileSync(new URL('../src/meta/daily-sketch-gallery.js', import.meta.url), 'utf8');
  assert.match(gallery, /session\.targets\[Number\(round\?\.slot \?\? index\)\]/);
});

test('Passport mounts the Sketch gallery and its empty state links to Daily', () => {
  const passport = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
  const gallery = readFileSync(new URL('../src/meta/daily-sketch-gallery.js', import.meta.url), 'utf8');
  assert.match(passport, /mountSketchGallery\(ppEls\.sketch\)/);
  assert.match(gallery, /Play today\\'s Sketch in/);
  assert.match(gallery, /openDailyHub/);
});
