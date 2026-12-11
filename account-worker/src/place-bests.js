const DAY = 24 * 60 * 60 * 1000;
const IN_CHUNK = 80;

export function utcDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isLegacySketchRound(round) {
  return Number.isInteger(round?.total)
    && round.total === (round?.location ?? NaN) + (round?.shape ?? NaN) + (round?.size ?? NaN);
}

function clampScore(value) {
  const n = Number.isFinite(value) ? Math.round(value) : 0;
  return Math.max(0, Math.min(1000, n));
}

export function normalizeSketchRound(round) {
  const total = clampScore(round?.total);
  if (isLegacySketchRound(round)) {
    return {
      location: clampScore(round.location / 0.40),
      shape: clampScore(round.shape / 0.35),
      size: clampScore(round.size / 0.25),
      total,
    };
  }
  return {
    location: clampScore(round?.location),
    shape: clampScore(round?.shape),
    size: clampScore(round?.size),
    total,
  };
}

export function sketchBestStatement(env, accountId, targetId, normalizedRound, date, slot, now) {
  return env.DB.prepare(`INSERT INTO place_bests
    (account_id, game, target_id, best_total, location_score, shape_score, size_score, achieved_date, source_round, updated_at)
    VALUES (?, 'sketch', ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (account_id, game, target_id) DO UPDATE SET
      best_total = excluded.best_total,
      location_score = excluded.location_score,
      shape_score = excluded.shape_score,
      size_score = excluded.size_score,
      achieved_date = excluded.achieved_date,
      source_round = excluded.source_round,
      updated_at = excluded.updated_at
    WHERE excluded.best_total > place_bests.best_total`)
    .bind(accountId, targetId, normalizedRound.total, normalizedRound.location,
      normalizedRound.shape, normalizedRound.size, date, `sketch:${date}:${slot}`, now);
}

export function pinBestStatement(env, accountId, date, slot, now) {
  return env.DB.prepare(`INSERT INTO place_bests
    (account_id, game, target_id, best_total, distance_km, achieved_date, source_round, updated_at)
    SELECT r.account_id, 'pin', r.location_id, r.score, r.distance_km, r.daily_date,
           'pin:' || r.daily_date || ':' || r.slot, ?
    FROM canonical_daily_rounds r
    WHERE r.account_id = ? AND r.daily_date = ? AND r.slot = ?
    ON CONFLICT (account_id, game, target_id) DO UPDATE SET
      best_total = excluded.best_total,
      distance_km = excluded.distance_km,
      achieved_date = excluded.achieved_date,
      source_round = excluded.source_round,
      updated_at = excluded.updated_at
    WHERE excluded.best_total > place_bests.best_total`)
    .bind(now, accountId, date, slot);
}

export function toBestPayload(game, row) {
  if (!row) return null;
  if (game === 'pin') {
    return {
      game: 'pin',
      total: row.best_total,
      distanceKm: row.distance_km,
      achievedDate: row.achieved_date,
      sourceRound: row.source_round,
    };
  }
  return {
    game: 'sketch',
    total: row.best_total,
    location: row.location_score,
    shape: row.shape_score,
    size: row.size_score,
    achievedDate: row.achieved_date,
    sourceRound: row.source_round,
  };
}

export async function readPlaceBests(env, accountId, game, targetIds) {
  const ids = [...new Set((targetIds || []).filter((id) => typeof id === 'string' && id))];
  const bests = {};
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const chunk = ids.slice(i, i + IN_CHUNK);
    const placeholders = chunk.map(() => '?').join(', ');
    const rows = await env.DB.prepare(`SELECT target_id, best_total, distance_km, location_score, shape_score, size_score, achieved_date, source_round
      FROM place_bests WHERE account_id = ? AND game = ? AND target_id IN (${placeholders})`)
      .bind(accountId, game, ...chunk).all();
    for (const row of rows.results || []) bests[row.target_id] = toBestPayload(game, row);
  }
  return bests;
}

export async function readPlaceBest(env, accountId, game, targetId) {
  if (!targetId) return null;
  const row = await env.DB.prepare(`SELECT target_id, best_total, distance_km, location_score, shape_score, size_score, achieved_date, source_round
    FROM place_bests WHERE account_id = ? AND game = ? AND target_id = ?`).bind(accountId, game, targetId).first();
  return toBestPayload(game, row);
}

export function changedSketchBestTargets(targetIds, rounds, previousBests) {
  const changed = [];
  for (const round of rounds || []) {
    const targetId = (targetIds || [])[round.slot];
    if (!targetId) continue;
    const normalized = normalizeSketchRound(round);
    const prior = previousBests?.[targetId];
    if (!prior || normalized.total > prior.total) changed.push(targetId);
  }
  return changed;
}

// The server does not know a player's timezone, and local_date is the
// player's own date: at 03:00 UTC, yesterday's UTC date is still today
// for players far west. So points are stripped only from dates before
// UTC yesterday, which is nobody's current day. The client, which knows
// the player's date, strips its own past days at once.
export function pruneCutoffDate(nowMs) {
  return utcDate(nowMs - DAY);
}

export function stripSketchPoints(rounds) {
  return (Array.isArray(rounds) ? rounds : []).map((round) => ({ ...round, points: [] }));
}

// Past drawings are not kept (Sean, 2026-12-11: no past-day Sketch
// gallery). This used to delete old session rows outright; now the row
// stays with its scores, components, and total, and only the drawing
// points go. Bests and completions are captured first, in the same
// batch as the strip, so a pre-feature row loses nothing durable. The
// points check reads the JSON, not its text: older rows store spaced
// JSON a LIKE on the compact form would miss (found 2026-12-11).
export async function pruneDailyDrawSessions(env, nowMs = Date.now()) {
  const cutoff = pruneCutoffDate(nowMs);
  let captured = 0;
  let stripped = 0;
  for (;;) {
    const rows = await env.DB.prepare(`SELECT account_id, local_date, target_ids, rounds, total, completed_at
      FROM daily_draw_sessions WHERE local_date < ?
        AND EXISTS (SELECT 1 FROM json_each(rounds)
          WHERE json_array_length(json_extract(value, '$.points')) > 0)
      ORDER BY local_date, account_id LIMIT 50`)
      .bind(cutoff).all();
    const batch = rows.results || [];
    if (!batch.length) break;
    const statements = [];
    let progress = 0;
    for (const row of batch) {
      let targets = [];
      let rounds = null;
      try { targets = JSON.parse(row.target_ids); } catch { targets = []; }
      try { rounds = JSON.parse(row.rounds); } catch { rounds = null; }
      // Unparseable rounds are left exactly as they are: guessing here
      // could take scores with the points.
      if (!Array.isArray(rounds)) continue;
      if (row.completed_at) {
        statements.push(env.DB.prepare(`INSERT OR IGNORE INTO daily_draw_completions
          (account_id, local_date, total, completed_at) VALUES (?, ?, ?, ?)`)
          .bind(row.account_id, row.local_date, row.total ?? 0, row.completed_at));
      }
      for (const round of rounds) {
        const targetId = targets[round?.slot];
        if (!targetId) continue;
        statements.push(sketchBestStatement(env, row.account_id, targetId, normalizeSketchRound(round), row.local_date, round.slot, nowMs));
      }
      statements.push(env.DB.prepare(`UPDATE daily_draw_sessions SET rounds = ?
        WHERE account_id = ? AND local_date = ?`)
        .bind(JSON.stringify(stripSketchPoints(rounds)), row.account_id, row.local_date));
      captured += 1;
      progress += 1;
    }
    if (statements.length) await env.DB.batch(statements);
    stripped += progress;
    if (!progress || batch.length < 50) break;
  }
  return { cutoff, captured, stripped };
}
