#!/usr/bin/env node
// Phase 1 extent postcards: render the approved twelve polygons from the
// s2gm2025 mosaic into transparent WebP card and thumbnail assets.
//
// Run: node scripts/extent-postcards/render.mjs [--only=id]
// The renderer is deliberately build-time only. The client loads the emitted
// manifest and static images; it never assembles tiles or clips geometry.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const TILE = 256;
const MERCATOR_LIMIT = 85.05112878;
const DEG = Math.PI / 180;
const ORIGIN = 'https://where-on.earth';
const CARD = { width: 720, height: 420 };
const THUMB = { width: 240, height: 140 };
const SUPERSAMPLE = 2;
const KEYLINE = [255, 245, 214];

// Deliberately varied Phase 1 polygons. Every id is a polygon extent with
// complete s2gm2025 coverage at its prescribed zoom (probed with the same
// Origin header this renderer sends).
export const PHASE1_IDS = [
  'namib',              // desert, long coastal silhouette with holes
  'kalahari',           // desert, multipart
  'mojave-desert',      // desert, holes
  'lake-victoria',      // lake, multipart with holes
  'lake-titicaca',      // lake, multipart
  'lake-erie',          // lake, medium
  'bering-strait',      // strait, multipart
  'bosphorus',          // strait, very small
  'socotra',            // island, small
  'great-britain',      // island, large with holes
  'santorini-caldera',  // island, tiny multipart
  'alps',               // range, large
];

const A = 6378137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const E = Math.sqrt(E2);
const R_AUTHALIC = 6371007.180918475;
let QP;
const authalicSin = (lat) => {
  const s = Math.sin(lat * DEG);
  const q = (1 - E2) * (s / (1 - E2 * s * s) - (1 / (2 * E)) * Math.log((1 - E * s) / (1 + E * s)));
  if (QP == null) QP = (1 - E2) * (1 / (1 - E2) - (1 / (2 * E)) * Math.log((1 - E) / (1 + E)));
  return q / QP;
};

export const mercatorY = (lat) => {
  const clamped = Math.max(-MERCATOR_LIMIT, Math.min(MERCATOR_LIMIT, lat));
  return (1 - Math.asinh(Math.tan(clamped * DEG)) / Math.PI) / 2;
};

export const unwrapPolygons = (polygons) => {
  const lons = polygons.flatMap((rings) => rings[0] || []).map(([lon]) => lon).sort((a, b) => a - b);
  if (!lons.length) return [];
  let gap = -1;
  let cut = lons[0];
  for (let i = 0; i < lons.length; i++) {
    const next = lons[(i + 1) % lons.length] + (i === lons.length - 1 ? 360 : 0);
    if (next - lons[i] > gap) {
      gap = next - lons[i];
      cut = lons[(i + 1) % lons.length];
    }
  }
  return polygons.map((rings) => rings.map((ring) => ring.map(([lon, lat]) => [lon < cut ? lon + 360 : lon, lat])));
};

export const boundsOf = (polygons) => {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (const rings of polygons) for (const ring of rings) for (const [lon, lat] of ring) {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return { west, east, south, north };
};

export const ringAreaM2 = (ring) => {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += (b[0] - a[0]) * DEG * (2 + authalicSin(a[1]) + authalicSin(b[1]));
  }
  return Math.abs(sum / 2) * R_AUTHALIC * R_AUTHALIC;
};

export const polygonAreaM2 = (polygons) => {
  let total = 0;
  for (const rings of polygons) {
    rings.forEach((ring, index) => {
      total += (index === 0 ? 1 : -1) * ringAreaM2(ring);
    });
  }
  return total;
};

export const formatArea = (m2) => {
  const km2 = m2 / 1e6;
  if (km2 >= 1e6) return `${(km2 / 1e6).toFixed(1)}m km²`;
  if (km2 >= 1e4) return `${Math.round(km2 / 1e3).toLocaleString('en-US')},000 km²`;
  return `${(Math.round(km2 / 10) * 10).toLocaleString('en-US')} km²`;
};

export const statLineFor = (m2) => `Extent · ${formatArea(m2)}`;

export const chooseZoom = (polygons) => {
  const { west, east, south, north } = boundsOf(polygons);
  const padX = (east - west) * 0.08;
  const padY = (north - south) * 0.08;
  const widthPx = ((east - west + 2 * padX) / 360) * TILE * 256;
  const heightPx = ((mercatorY(south - padY) - mercatorY(north + padY))) * TILE * 256;
  if (Math.max(widthPx, heightPx) > 1536) return 7;
  if (Math.min(widthPx, heightPx) < 180) return 9;
  return 8;
};

export const largestPartFraction = (polygons) => {
  const areas = polygons.map((rings) => rings.reduce((sum, ring, index) => sum + (index === 0 ? 1 : -1) * ringAreaM2(ring), 0));
  const total = areas.reduce((sum, area) => sum + Math.max(0, area), 0);
  return total ? Math.max(...areas) / total : 1;
};

export const simplifyRing = (ring, tolerance) => {
  if (ring.length <= 4) return ring;
  const sqTolerance = tolerance * tolerance;
  const sqDist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const sqSegDist = (p, a, b) => {
    let x = a[0], y = a[1];
    let dx = b[0] - x, dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) { x = b[0]; y = b[1]; } else if (t > 0) { x += dx * t; y += dy * t; }
    }
    dx = p[0] - x; dy = p[1] - y;
    return dx * dx + dy * dy;
  };
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let maxDist = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const dist = sqSegDist(ring[i], ring[first], ring[last]);
      if (dist > maxDist) { maxDist = dist; index = i; }
    }
    if (maxDist > sqTolerance) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return ring.filter((_, index) => keep[index]);
};

const roundCoord = (value) => Math.round(value * 1e5) / 1e5;

export const simplifiedPolygons = (polygons) => {
  const { west, east, south, north } = boundsOf(polygons);
  const tolerance = Math.max(east - west, north - south) * 0.002;
  return polygons.map((rings) => rings.map((ring) => simplifyRing(ring, tolerance).map(([lon, lat]) => [roundCoord(lon), roundCoord(lat)])));
};

export const readProvider = async () => {
  const text = await readFile(resolve(root, 'src/globe/surface.js'), 'utf8');
  const block = text.match(/id:\s*'s2gm2025',[\s\S]*?tiles:\s*'([^']+)'/);
  if (!block) throw new Error('Could not find the s2gm2025 provider declaration in src/globe/surface.js');
  const template = block[1];
  const version = Number(template.match(/[?&]v=(\d+)/)?.[1] || 0);
  return { id: 's2gm2025', version, template };
};

const providerUrl = (template, z, x, y) => template
  .replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));

const fetchTile = async (template, z, x, y) => {
  const cacheFile = resolve(here, '.cache/tiles', String(z), String(x), `${y}.jpg`);
  if (existsSync(cacheFile)) return readFile(cacheFile);
  const url = providerUrl(template, z, x, y);
  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, { headers: { Origin: ORIGIN, 'User-Agent': 'where-on-earth-postcard-build/1' } });
      if (!response.ok) throw new Error(`${z}/${x}/${y} returned ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length < 100) throw new Error(`${z}/${x}/${y} returned an empty tile`);
      await mkdir(dirname(cacheFile), { recursive: true });
      await writeFile(cacheFile, bytes);
      return bytes;
    } catch (error) {
      lastError = error;
      await new Promise((resolveSleep) => setTimeout(resolveSleep, 250 * (attempt + 1)));
    }
  }
  throw new Error(`Tile ${z}/${x}/${y} failed: ${lastError?.message || 'unknown error'}`);
};

const decodeJpeg = (bytes) => {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { input: bytes, maxBuffer: TILE * TILE * 4 });
  if (result.status !== 0) throw new Error(`Could not decode tile: ${result.stderr.toString().trim()}`);
  if (result.stdout.length !== TILE * TILE * 3) throw new Error('Decoded tile has unexpected dimensions');
  return result.stdout;
};

const encodeWebp = (rgba, width, height, quality) => {
  const result = spawnSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-video_size', `${width}x${height}`, '-i', 'pipe:0',
    '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '0', '-q:v', String(quality),
    '-compression_level', '6', '-pix_fmt', 'yuva420p', '-f', 'webp', 'pipe:1',
  ], { input: rgba, maxBuffer: 32 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`Could not encode WebP: ${result.stderr.toString().trim()}`);
  return result.stdout;
};

const buildMosaic = async (zoom, expanded, template) => {
  const worldSize = TILE * 2 ** zoom;
  const world = (lon, lat) => [((lon + 180) / 360) * worldSize, mercatorY(lat) * worldSize];
  const [x0, y0] = world(expanded.west, expanded.north);
  const [x1, y1] = world(expanded.east, expanded.south);
  const tx0 = Math.floor(x0 / TILE), tx1 = Math.floor((x1 - 1e-9) / TILE);
  const ty0 = Math.floor(y0 / TILE), ty1 = Math.floor((y1 - 1e-9) / TILE);
  const columns = tx1 - tx0 + 1;
  const rows = ty1 - ty0 + 1;
  const mosaic = Buffer.alloc(columns * TILE * rows * TILE * 3);
  const n = 2 ** zoom;
  const jobs = [];
  for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
    const tx = tx0 + col;
    const wrapped = ((tx % n) + n) % n;
    jobs.push({ row, col, tx, ty: ty0 + row, wrapped });
  }
  const queue = [...jobs];
  const worker = async () => {
    while (queue.length) {
      const job = queue.shift();
      const bytes = await fetchTile(template, zoom, job.wrapped, job.ty);
      const rgb = decodeJpeg(bytes);
      for (let y = 0; y < TILE; y++) {
        const source = y * TILE * 3;
        const target = ((job.row * TILE + y) * columns * TILE + job.col * TILE) * 3;
        rgb.copy(mosaic, target, source, source + TILE * 3);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return { mosaic, width: columns * TILE, height: rows * TILE, x0: tx0 * TILE, y0: ty0 * TILE, zoom, tiles: jobs.length };
};

const sample = (mosaic, width, height, x, y) => {
  const cx = Math.max(0, Math.min(width - 1, x));
  const cy = Math.max(0, Math.min(height - 1, y));
  const x0 = Math.max(0, Math.min(width - 1, Math.floor(cx)));
  const y0 = Math.max(0, Math.min(height - 1, Math.floor(cy)));
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const fx = cx - x0;
  const fy = cy - y0;
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const a = mosaic[(y0 * width + x0) * 3 + c];
    const b = mosaic[(y0 * width + x1) * 3 + c];
    const d = mosaic[(y1 * width + x0) * 3 + c];
    const e = mosaic[(y1 * width + x1) * 3 + c];
    out[c] = Math.round((a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy);
  }
  return out;
};

const renderSize = (polygons, mosaic, crop, size) => {
  const width = size.width * SUPERSAMPLE;
  const height = size.height * SUPERSAMPLE;
  const cropW = crop.east - crop.west;
  const cropH = crop.south - crop.north;
  let scale = Math.min(width / cropW, height / cropH);
  const aspect = cropW / cropH;
  if (aspect > 3.2) scale = Math.min(scale, (width * 0.96) / cropW);
  if (aspect < 1 / 2.6) scale = Math.min(scale, (height * 0.92) / cropH);
  const contentW = cropW * scale;
  const contentH = cropH * scale;
  const offsetX = (width - contentW) / 2;
  const offsetY = (height - contentH) / 2;
  const worldToOutput = ([lon, lat]) => {
    const wx = ((lon + 180) / 360) * (TILE * 2 ** crop.zoom);
    const wy = mercatorY(lat) * (TILE * 2 ** crop.zoom);
    return [offsetX + (wx - crop.west) * scale, offsetY + (wy - crop.north) * scale];
  };
  const rings = polygons.flatMap((poly) => poly).map((ring) => ring.map(worldToOutput));
  const mask = new Uint8Array(width * height);
  const edges = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (a[1] !== b[1]) edges.push([a[0], a[1], b[0], b[1]]);
    }
  }
  for (let y = 0; y < height; y++) {
    const scan = y + 0.5;
    const crossings = [];
    for (const [x1, y1, x2, y2] of edges) {
      if ((y1 <= scan && y2 > scan) || (y2 <= scan && y1 > scan)) {
        crossings.push(x1 + (scan - y1) * (x2 - x1) / (y2 - y1));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const start = Math.max(0, Math.ceil(crossings[i] - 0.5));
      const end = Math.min(width - 1, Math.floor(crossings[i + 1] - 0.5));
      for (let x = start; x <= end; x++) mask[y * width + x] = 1;
    }
  }
  const outW = size.width;
  const outH = size.height;
  const rgba = Buffer.alloc(outW * outH * 4);
  let maskedSamples = 0;
  let imagerySamples = 0;
  for (let y = 0; y < outH; y++) for (let x = 0; x < outW; x++) {
    let alpha = 0;
    let r = 0, g = 0, b = 0;
    for (let sy = 0; sy < SUPERSAMPLE; sy++) for (let sx = 0; sx < SUPERSAMPLE; sx++) {
      const px = x * SUPERSAMPLE + sx;
      const py = y * SUPERSAMPLE + sy;
      const wx = crop.west + (px + 0.5 - offsetX) / scale;
      const wy = crop.north + (py + 0.5 - offsetY) / scale;
      const mx = wx - mosaic.x0;
      const my = wy - mosaic.y0;
      const color = sample(mosaic.mosaic, mosaic.width, mosaic.height, mx, my);
      r += color[0]; g += color[1]; b += color[2];
      if (mask[py * width + px]) {
        maskedSamples++;
        if (mx >= 0 && mx < mosaic.width && my >= 0 && my < mosaic.height) imagerySamples++;
        alpha++;
      }
    }
    const index = (y * outW + x) * 4;
    rgba[index] = Math.round(r / 4);
    rgba[index + 1] = Math.round(g / 4);
    rgba[index + 2] = Math.round(b / 4);
    rgba[index + 3] = Math.round((alpha / 4) * 255);
  }
  const keyed = Buffer.from(rgba);
  for (let y = 0; y < outH; y++) for (let x = 0; x < outW; x++) {
    const index = (y * outW + x) * 4;
    if (keyed[index + 3]) continue;
    const neighbours = [
      x > 0 ? (y * outW + x - 1) * 4 : -1,
      x < outW - 1 ? (y * outW + x + 1) * 4 : -1,
      y > 0 ? ((y - 1) * outW + x) * 4 : -1,
      y < outH - 1 ? ((y + 1) * outW + x) * 4 : -1,
    ];
    if (neighbours.some((neighbour) => neighbour >= 0 && rgba[neighbour + 3] > 0)) {
      keyed[index] = KEYLINE[0];
      keyed[index + 1] = KEYLINE[1];
      keyed[index + 2] = KEYLINE[2];
      keyed[index + 3] = 255;
    }
  }
  // Coverage is imagery presence, not edge antialiasing. Thin extents are
  // valid silhouettes whose boundary pixels are intentionally partial alpha.
  const coverage = maskedSamples ? imagerySamples / maskedSamples : 0;
  return { rgba: keyed, coverage };
};

const renderExtent = async (id, polygons, name, template) => {
  const unwrapped = unwrapPolygons(polygons);
  const baseBounds = boundsOf(unwrapped);
  const partFraction = largestPartFraction(unwrapped);
  const padding = partFraction < 0.55 ? 0.05 : 0.08;
  const padX = (baseBounds.east - baseBounds.west) * padding;
  const padY = (baseBounds.north - baseBounds.south) * padding;
  const expandedLonLat = {
    west: baseBounds.west - padX,
    east: baseBounds.east + padX,
    north: baseBounds.north + padY,
    south: baseBounds.south - padY,
  };
  const zoom = chooseZoom(unwrapped);
  const worldSize = TILE * 2 ** zoom;
  const crop = {
    zoom,
    west: ((expandedLonLat.west + 180) / 360) * worldSize,
    east: ((expandedLonLat.east + 180) / 360) * worldSize,
    north: mercatorY(expandedLonLat.north) * worldSize,
    south: mercatorY(expandedLonLat.south) * worldSize,
  };
  const mosaic = await buildMosaic(zoom, expandedLonLat, template);
  const fullArt = renderSize(unwrapped, mosaic, crop, CARD);
  const thumbArt = renderSize(unwrapped, mosaic, crop, THUMB);
  if (fullArt.coverage < 0.98) throw new Error(`${id}: full card opaque coverage ${(fullArt.coverage * 100).toFixed(2)}% below 98%`);
  if (thumbArt.coverage < 0.98) throw new Error(`${id}: thumbnail opaque coverage ${(thumbArt.coverage * 100).toFixed(2)}% below 98%`);
  const fullBytes = encodeWebp(fullArt.rgba, CARD.width, CARD.height, 82);
  const thumbBytes = encodeWebp(thumbArt.rgba, THUMB.width, THUMB.height, 76);
  const fullRel = `assets/extent-postcards/cards/${id}.webp`;
  const thumbRel = `assets/extent-postcards/thumbs/${id}.webp`;
  await mkdir(resolve(root, dirname(fullRel)), { recursive: true });
  await mkdir(resolve(root, dirname(thumbRel)), { recursive: true });
  await writeFile(resolve(root, fullRel), fullBytes);
  await writeFile(resolve(root, thumbRel), thumbBytes);
  const areaM2 = polygonAreaM2(unwrapped);
  return {
    id,
    name,
    full: fullRel,
    thumbnail: thumbRel,
    typeLabel: 'Extent',
    statLine: statLineFor(areaM2),
    areaM2: Math.round(areaM2),
    crop: {
      zoom,
      world: {
        west: Math.round(crop.west), east: Math.round(crop.east),
        north: Math.round(crop.north), south: Math.round(crop.south),
      },
      source: { width: mosaic.width, height: mosaic.height },
      output: { full: CARD, thumbnail: THUMB },
    },
    projectedBounds: {
      west: roundCoord(expandedLonLat.west),
      east: roundCoord(expandedLonLat.east),
      south: roundCoord(expandedLonLat.south),
      north: roundCoord(expandedLonLat.north),
    },
    padding,
    largestPartFraction: Math.round(partFraction * 1000) / 1000,
    coverage: { status: 'complete', tiles: mosaic.tiles },
    displayPolygons: simplifiedPolygons(unwrapped),
    bytes: { full: fullBytes.length, thumbnail: thumbBytes.length },
  };
};

export const renderPhase1 = async (only) => {
  const extents = JSON.parse(await readFile(resolve(root, 'assets/extents.json'), 'utf8'));
  const bank = JSON.parse(await readFile(resolve(root, 'assets/locations-bank.json'), 'utf8'));
  const names = new Map(bank.filter((item) => item.kind === 'extent').map((item) => [item.id, item.short]));
  const provider = await readProvider();
  const ids = only ? [only] : PHASE1_IDS;
  const cards = {};
  for (const id of ids) {
    const extent = extents[id];
    if (!extent || extent.type !== 'polygon') throw new Error(`${id}: not a polygon extent in assets/extents.json`);
    const card = await renderExtent(id, extent.polygons, names.get(id) || id, provider.template);
    cards[id] = card;
    console.log(`${id}: ${card.statLine}; z${card.crop.zoom}; ${Math.round(card.bytes.full / 1024)} KB + ${Math.round(card.bytes.thumbnail / 1024)} KB`);
  }
  if (only) return cards;
  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    phase: 1,
    selection: PHASE1_IDS,
    imagery: {
      id: provider.id,
      version: provider.version,
      url: provider.template,
    },
    card: { full: CARD, thumbnail: THUMB },
    cards,
  };
  const output = resolve(root, 'assets/extent-postcards/manifest.json');
  await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`);
  const full = Object.values(cards).reduce((sum, card) => sum + card.bytes.full, 0);
  const thumb = Object.values(cards).reduce((sum, card) => sum + card.bytes.thumbnail, 0);
  console.log(`Wrote ${Object.keys(cards).length} cards to ${output}`);
  console.log(`Assets: ${(full / 1024).toFixed(1)} KB full, ${(thumb / 1024).toFixed(1)} KB thumbnails, ${((full + thumb) / 1024).toFixed(1)} KB total`);
  return cards;
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const onlyArg = process.argv.find((arg) => arg.startsWith('--only='));
  renderPhase1(onlyArg ? onlyArg.slice('--only='.length) : null).catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}
