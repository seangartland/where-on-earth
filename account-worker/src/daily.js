// The Pin Daily dealer. The server deals each date once into daily_pin_canonical_days
// and that row is final: pool edits, deploys and code changes never touch it. The
// pool comes from D1 so answer coordinates and scoring metadata never leave the worker.
function hashSeed(text) {
  let h = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    h ^= text.charCodeAt(index);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function randomFrom(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function dayNumber(date) {
  const epoch = Date.UTC(2026, 9, 1) / 86400000;
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86400000 - epoch;
}

function dailyQueue(locations) {
  const queue = locations.slice();
  const random = randomFrom(hashSeed('pool-v2'));
  for (let index = queue.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [queue[index], queue[swap]] = [queue[swap], queue[index]];
  }
  return queue;
}

function picksForDay(queue, day, recentIds) {
  if (!queue.length) return [];
  const start = ((5 * day % queue.length) + queue.length) % queue.length;
  const usedIds = new Set();
  const usedCountries = new Set();
  const result = [];
  let cursor = start;
  for (let round = 0; round < 5; round += 1) {
    let pick = null;
    for (let offset = 0; offset < queue.length; offset += 1) {
      const item = queue[(cursor + offset) % queue.length];
      if (!recentIds.has(item.location_id) && !usedIds.has(item.location_id)
        && !usedCountries.has(item.country)) {
        pick = item;
        cursor = (cursor + offset + 1) % queue.length;
        break;
      }
    }
    if (!pick) {
      for (let offset = 0; offset < queue.length; offset += 1) {
        const item = queue[(cursor + offset) % queue.length];
        if (!recentIds.has(item.location_id) && !usedIds.has(item.location_id)) {
          pick = item;
          cursor = (cursor + offset + 1) % queue.length;
          break;
        }
      }
    }
    if (!pick) break;
    result.push(pick.location_id);
    usedIds.add(pick.location_id);
    usedCountries.add(pick.country);
  }
  return result;
}

// Deal one date from the pool, skipping everything the previous 29 canonical days
// used. Pure: the caller supplies the pool and the recent ids.
export function dealPinIds(date, locations, recentIds = new Set()) {
  return picksForDay(dailyQueue(locations), dayNumber(date), recentIds);
}

function utcDateAt(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

async function readPinRow(env, date) {
  const row = await env.DB.prepare('SELECT location_ids FROM daily_pin_canonical_days WHERE local_date = ?').bind(date).first();
  return row ? JSON.parse(row.location_ids) : null;
}

// Deal-or-return. An existing row is returned untouched. A missing row for a date
// before today (UTC) is NOT dealt: it returns null, so a pool that changed since
// that date can never retroactively invent a game. Otherwise the date is dealt from
// the current pool and written with INSERT OR IGNORE, then read back, so two
// concurrent first reads agree on whichever write landed first.
export async function canonicalPinIds(env, date, now = Date.now()) {
  const found = await readPinRow(env, date);
  if (found) return found;
  if (date < utcDateAt(now)) return null;
  const recent = await env.DB.prepare(`SELECT location_ids FROM daily_pin_canonical_days
    WHERE local_date < ? ORDER BY local_date DESC LIMIT 29`).bind(date).all();
  const recentIds = new Set((recent.results || []).flatMap((row) => JSON.parse(row.location_ids)));
  const pool = (await env.DB.prepare('SELECT location_id, country FROM daily_locations ORDER BY pool_index').all()).results || [];
  const ids = dealPinIds(date, pool, recentIds);
  if (ids.length !== 5) throw new Error('pin pool cannot deal five locations');
  await env.DB.prepare(`INSERT OR IGNORE INTO daily_pin_canonical_days
    (local_date, location_ids, created_at) VALUES (?, ?, ?)`).bind(date, JSON.stringify(ids), now).run();
  return readPinRow(env, date);
}

export async function dailyManifest(env, date) {
  const ids = await canonicalPinIds(env, date);
  if (!ids) return [];
  const result = await env.DB.prepare('SELECT location_id, answer_lat, answer_lng, country, continent FROM daily_locations ORDER BY pool_index').all();
  const byId = new Map((result.results || []).map((item) => [item.location_id, item]));
  return ids.map((id) => {
    const location = byId.get(id);
    return location && { ...location, lat: location.answer_lat, lng: location.answer_lng };
  });
}

