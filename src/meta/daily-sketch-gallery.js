import { fetchSketchSessions } from '../modes/daily-draw.js';
import { loadingErrorHtml, loadingSkeletonHtml } from '../core/loading-skeleton.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DRAW_TARGETS_URL = 'assets/draw-targets.json';

export function completedSketchSessions(sessions = []) {
  return sessions.filter((session) => session?.completedAt || session?.completed_at)
    .sort((a, b) => String(b.date || b.localDate || '').localeCompare(String(a.date || a.localDate || '')));
}

export function sketchGalleryModel(sessions = [], targets = []) {
  const byId = new Map(targets.map((target) => [target.id, target]));
  return completedSketchSessions(sessions).map((session) => ({
    ...session,
    date: session.date || session.localDate,
    rounds: Array.isArray(session.rounds) ? session.rounds : [],
    targets: (session.targetIds || []).map((id) => byId.get(id) || { id, name: id }),
  }));
}

// Tiles are 100x70 local maps: longitude scaled by cos(latitude) so shapes
// keep their proportions. Below LEGIBLE_SHARE of a shared frame a shape is a
// speck, so a far (or wildly mis-sized) drawing gets its own dashed panel on
// the side it landed, at the truth's scale unless that would shrink either
// shape under MIN_PANEL_FIT of its own panel.
const TILE_W = 100;
const TILE_H = 70;
const PAD = 4;
const LEGIBLE_SHARE = 0.2;
const MIN_PANEL_FIT = 0.6;
const MIN_EXTENT_DEG = 0.05;

function cleanPoints(points) {
  return (Array.isArray(points) ? points : [])
    .filter((point) => Array.isArray(point) && point.length === 2 && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])))
    .map(([lng, lat]) => [Number(lng), Number(lat)]);
}

// Consecutive longitudes never jump the antimeridian.
function unwrap(points) {
  let previous = null;
  return points.map(([lng, lat]) => {
    const next = previous === null ? lng : lng + Math.round((previous - lng) / 360) * 360;
    previous = next;
    return [next, lat];
  });
}

function bounds(points) {
  const lngs = points.map(([lng]) => lng); const lats = points.map(([, lat]) => lat);
  return { minLng: Math.min(...lngs), maxLng: Math.max(...lngs), minLat: Math.min(...lats), maxLat: Math.max(...lats) };
}

function center(box) { return [(box.minLng + box.maxLng) / 2, (box.minLat + box.maxLat) / 2]; }

function extent(box, k) {
  return { w: Math.max((box.maxLng - box.minLng) * k, MIN_EXTENT_DEG), h: Math.max(box.maxLat - box.minLat, MIN_EXTENT_DEG) };
}

function fitScale(box, k, frame) {
  const size = extent(box, k);
  return Math.min(frame.w / size.w, frame.h / size.h);
}

function placer(box, k, scale, frame) {
  const [lng0, lat0] = center(box);
  return ([lng, lat]) => [frame.x + frame.w / 2 + (lng - lng0) * k * scale, frame.y + frame.h / 2 - (lat - lat0) * scale];
}

function distanceKm([lng1, lat1], [lng2, lat2]) {
  const rad = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lng2 - lng1) * rad / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function sketchTileLayout(target, points = []) {
  const truth = unwrap(cleanPoints(target?.silhouette || target?.rings?.[0]));
  let ink = unwrap(cleanPoints(points));
  if (!truth.length && !ink.length) return { kind: 'empty', truth: [], ink: [], panel: null };
  if (truth.length && ink.length) {
    const turns = Math.round((center(bounds(truth))[0] - center(bounds(ink))[0]) / 360);
    if (turns) ink = ink.map(([lng, lat]) => [lng + turns * 360, lat]);
  }
  const k = Math.max(0.2, Math.cos(center(bounds(truth.length ? truth : ink))[1] * Math.PI / 180));
  const whole = bounds([...truth, ...ink]);
  const frame = { x: PAD, y: PAD, w: TILE_W - 2 * PAD, h: TILE_H - 2 * PAD };
  const scale = fitScale(whole, k, frame);
  // A shape's share of the tile once both are fitted into one frame.
  const share = (shape) => {
    const size = extent(bounds(shape), k);
    return Math.max(size.w * scale / frame.w, size.h * scale / frame.h);
  };
  if (!truth.length || !ink.length || (share(truth) >= LEGIBLE_SHARE && share(ink) >= LEGIBLE_SHARE)) {
    const place = placer(whole, k, scale, frame);
    return { kind: 'overlay', truth: truth.map(place), ink: ink.map(place), panel: null };
  }
  const truthBox = bounds(truth); const inkBox = bounds(ink);
  const east = center(inkBox)[0] >= center(truthBox)[0];
  const truthFrame = { x: east ? PAD : 40, y: PAD, w: 56, h: TILE_H - 2 * PAD };
  const panel = { x: east ? 64 : PAD, y: 12, w: 32, h: 46 };
  const inkFrame = { x: panel.x + 3, y: panel.y + 3, w: panel.w - 6, h: panel.h - 6 };
  const truthFit = fitScale(truthBox, k, truthFrame); const inkFit = fitScale(inkBox, k, inkFrame);
  const shared = Math.min(truthFit, inkFit);
  return {
    kind: 'apart',
    truth: truth.map(placer(truthBox, k, Math.max(shared, MIN_PANEL_FIT * truthFit), truthFrame)),
    ink: ink.map(placer(inkBox, k, Math.max(shared, MIN_PANEL_FIT * inkFit), inkFrame)),
    panel,
    overlaps: inkBox.minLng <= truthBox.maxLng && inkBox.maxLng >= truthBox.minLng && inkBox.minLat <= truthBox.maxLat && inkBox.maxLat >= truthBox.minLat,
    distanceKm: Math.round(distanceKm(center(truthBox), center(inkBox))),
  };
}

function svgPath(points) {
  return points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
}

function tileLabel(name, layout) {
  if (layout.kind !== 'apart') return `Your drawing and the outline of ${name}`;
  return !layout.overlaps
    ? `The outline of ${name}, and your drawing, which landed about ${layout.distanceKm.toLocaleString()} km away`
    : `The outline of ${name}, and your drawing at a very different size`;
}

export function renderSketchDrawing(target, points) {
  const layout = sketchTileLayout(target, points);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.classList.add('sketch-gallery-drawing');
  svg.setAttribute('viewBox', `0 0 ${TILE_W} ${TILE_H}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', tileLabel(target?.name || 'the target', layout));
  const truth = document.createElementNS(SVG_NS, 'path');
  truth.setAttribute('d', layout.truth.length ? `${svgPath(layout.truth)} Z` : '');
  truth.setAttribute('class', 'sketch-gallery-truth');
  svg.append(truth);
  if (layout.panel) {
    const panel = document.createElementNS(SVG_NS, 'rect');
    for (const [key, value] of Object.entries({ x: layout.panel.x, y: layout.panel.y, width: layout.panel.w, height: layout.panel.h, rx: 3 })) panel.setAttribute(key, value);
    panel.setAttribute('class', 'sketch-gallery-apart');
    svg.append(panel);
  }
  const drawing = document.createElementNS(SVG_NS, 'path');
  drawing.setAttribute('d', svgPath(layout.ink));
  drawing.setAttribute('class', 'sketch-gallery-ink');
  svg.append(drawing);
  return svg;
}

async function drawTargets() {
  const response = await fetch(DRAW_TARGETS_URL);
  const data = await response.json();
  return data.targets || [];
}

function formatDate(date) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${date}T12:00:00`));
}

function galleryEntry(session) {
  const entry = document.createElement('article');
  entry.className = 'sketch-gallery-entry';
  const head = document.createElement('div');
  head.className = 'sketch-gallery-head';
  const date = document.createElement('time');
  date.dateTime = session.date;
  date.textContent = formatDate(session.date);
  const total = document.createElement('strong');
  total.textContent = `${Number(session.total || 0).toLocaleString()} / 5,000`;
  head.append(date, total);
  const rounds = document.createElement('ol');
  rounds.className = 'sketch-gallery-rounds';
  session.rounds.forEach((round, index) => {
    const target = session.targets[Number(round?.slot ?? index)] || { name: 'Unknown target' };
    const item = document.createElement('li');
    const label = document.createElement('p');
    label.textContent = `${target.name} · ${Number(round?.total || 0).toLocaleString()} / 1,000`;
    item.append(label, renderSketchDrawing(target, round?.points || []));
    rounds.append(item);
  });
  entry.append(head, rounds);
  return entry;
}

export async function mountSketchGallery(host) {
  // Loaded gallery stays up while a reopen refreshes behind it; only a
  // first load paints the skeleton, and it does so before any await.
  const hadGallery = Boolean(host.querySelector('.sketch-gallery'));
  if (!hadGallery) host.innerHTML = loadingSkeletonHtml('your sketches', 'cards');
  const section = document.createElement('section');
  section.className = 'sketch-gallery';
  section.setAttribute('aria-labelledby', 'sketch-gallery-title');
  section.innerHTML = '<h3 id="sketch-gallery-title">✍️ Sketch</h3>';
  const content = document.createElement('div');
  content.className = 'sketch-gallery-content';
  section.append(content);
  try {
    const [sessions, targets] = await Promise.all([fetchSketchSessions(), drawTargets()]);
    const entries = sketchGalleryModel(sessions, targets);
    if (entries.length) content.append(...entries.map(galleryEntry));
    else {
      const empty = document.createElement('p');
      empty.className = 'sketch-gallery-empty';
      empty.textContent = 'Play today\'s Sketch in ';
      const link = document.createElement('button');
      link.type = 'button'; link.className = 'sketch-gallery-link'; link.textContent = 'Daily';
      link.addEventListener('click', () => import('../modes/daily-game.js').then(({ openDailyHub }) => openDailyHub()));
      empty.append(link, '.'); content.append(empty);
    }
  } catch {
    if (!hadGallery) host.innerHTML = loadingErrorHtml('your sketches');
    return null;
  }
  host.replaceChildren(section);
  return section;
}
