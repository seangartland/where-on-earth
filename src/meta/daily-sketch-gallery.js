import { fetchSketchSessions } from '../modes/daily-draw.js';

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

export function sketchDrawingViewport(target, points = []) {
  const outline = target?.silhouette || target?.rings?.[0] || [];
  const all = [...outline, ...points].filter((point) => Array.isArray(point) && point.length === 2);
  if (!all.length) return { minLng: -180, maxLng: 180, minLat: -90, maxLat: 90 };
  const lngs = all.map(([lng]) => lng); const lats = all.map(([, lat]) => lat);
  const pad = Math.max(0.2, Math.max(Math.max(...lngs) - Math.min(...lngs), Math.max(...lats) - Math.min(...lats)) * 0.12);
  return { minLng: Math.min(...lngs) - pad, maxLng: Math.max(...lngs) + pad, minLat: Math.min(...lats) - pad, maxLat: Math.max(...lats) + pad };
}

function project([lng, lat], view) {
  return [((lng - view.minLng) / (view.maxLng - view.minLng || 1)) * 100, (1 - (lat - view.minLat) / (view.maxLat - view.minLat || 1)) * 70];
}

function svgPath(points, view) {
  return points.map((point, index) => {
    const [x, y] = project(point, view);
    return `${index ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(' ');
}

export function renderSketchDrawing(target, points) {
  const outline = target?.silhouette || target?.rings?.[0] || [];
  const view = sketchDrawingViewport(target, points);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.classList.add('sketch-gallery-drawing');
  svg.setAttribute('viewBox', '0 0 100 70');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Your drawing and the outline of ${target?.name || 'the target'}`);
  const truth = document.createElementNS(SVG_NS, 'path');
  truth.setAttribute('d', `${svgPath(outline, view)} Z`);
  truth.setAttribute('class', 'sketch-gallery-truth');
  const drawing = document.createElementNS(SVG_NS, 'path');
  drawing.setAttribute('d', svgPath(points || [], view));
  drawing.setAttribute('class', 'sketch-gallery-ink');
  svg.append(truth, drawing);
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
    const target = session.targets[index] || { name: 'Unknown target' };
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
  const section = document.createElement('section');
  section.className = 'sketch-gallery';
  section.setAttribute('aria-labelledby', 'sketch-gallery-title');
  section.innerHTML = '<h3 id="sketch-gallery-title">✍️ Sketch</h3>';
  const content = document.createElement('div');
  content.className = 'sketch-gallery-content';
  section.append(content);
  host.append(section);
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
    section.remove();
  }
  return section;
}
