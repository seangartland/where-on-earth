import assert from 'node:assert/strict';
import test from 'node:test';
import { completedSketchSessions, sketchDrawingViewport, sketchGalleryModel } from '../src/meta/daily-sketch-gallery.js';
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
  const view = sketchDrawingViewport({ silhouette: [[0, 0], [4, 4]] }, [[2, 7]]);
  assert.ok(view.minLng < 0 && view.maxLat > 7);
});

test('Passport mounts the Sketch gallery and its empty state links to Daily', () => {
  const passport = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
  const gallery = readFileSync(new URL('../src/meta/daily-sketch-gallery.js', import.meta.url), 'utf8');
  assert.match(passport, /mountSketchGallery\(ppEls\.shelfView\.querySelector\('\[data-pp="dex"\]'\)\)/);
  assert.match(gallery, /Play today\\'s Sketch in/);
  assert.match(gallery, /openDailyHub/);
});
