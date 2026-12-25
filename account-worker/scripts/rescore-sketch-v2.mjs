#!/usr/bin/env node
// Sketch scoring v2 rescore (ANSWER-OPUS-SKETCH-SCORING.md, section 3d).
// Rescores every stored Sketch round that is not yet version 2, recomputes
// per-place bests from the v2 numbers, and keeps the v1 numbers in archival
// fields. Idempotent: version 2 rounds are never touched again.
//
// Location is a pure function of (distance, target area). Shape and Size
// are unchanged by v2, so only Location and the total move. Per round:
//   exact            distance recomputed from the stored drawing points and the
//                    target silhouette; accepted only when the v1 Location it
//                    reproduces matches the stored one within 2 points.
//   rescored_approx  no usable drawing (points were pruned): the distance is
//                    recovered from the stored v1 Location by inverting the v1
//                    curve (strictly decreasing in d for a fixed area).
//   unresolved       target id or area unknown: the round is left at v1 and
//                    counted; bests and stats stay partitioned by version.
// Best rows that no stored session round explains (their session rows were
// deleted by the pre-2026-12-11 prune) are rescored approximately from the
// best row's own Location.
//
// Usage:
//   node rescore-sketch-v2.mjs --db <sqlite-path> --targets <draw-targets.json>           (dry run, prints the report)
//   node rescore-sketch-v2.mjs --db <sqlite-path> --targets <draw-targets.json> --apply   (writes, in one transaction)
//   add --emit-sql <file> to also write the identical updates as a SQL script (for `wrangler d1 execute --file`)
// The production run is host-side, by the orchestrator, after ship and after
// migration 0020 is applied. See REPORT-SKETCH-SCORING-V2.md section 6.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { normalizeSketchRound } from '../src/place-bests.js';
import { proximityScore, totalDrawScore } from '../../src/game/draw-scoring.js';
import { EARTH_RADIUS_KM, angularDistance, areaCentroid } from '../../src/game/draw-geometry.js';

export const MAX_DISTANCE_KM = Math.PI * EARTH_RADIUS_KM;
const EXACT_TOLERANCE = 2;

const clamp1000 = (value) => Math.max(0, Math.min(1000, Math.round(value)));
const roundVersion = (round) => {
  const version = Number(round?.scoreVersion);
  return Number.isInteger(version) && version >= 1 ? version : 1;
};

// Inverts the v1 curve. proximityScore(d, area, 1) is the max of two
// decreasing functions, so it is strictly decreasing in d; bisect on it.
// Location is stored as an integer, so the answer is the midpoint of the
// distances the integer could mean: the result is approximate by design.
export function recoverDistanceKm(location, targetArea) {
  const wanted = Math.min(1, Math.max(0, location / 1000));
  if (wanted >= 1) return 0;
  let low = 0; let high = MAX_DISTANCE_KM;
  if (proximityScore(high, targetArea, 1) >= wanted) return high;
  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    if (proximityScore(mid, targetArea, 1) > wanted) low = mid; else high = mid;
  }
  return (low + high) / 2;
}

export function exactDistanceKm(points, silhouette) {
  if (!Array.isArray(points) || points.length < 3 || !Array.isArray(silhouette) || silhouette.length < 3) return null;
  const km = angularDistance(areaCentroid(points), areaCentroid(silhouette)) * EARTH_RADIUS_KM;
  return Number.isFinite(km) ? km : null;
}

// Rescores one stored round. `round` is the stored JSON; `target` is
// { areaKm2, silhouette } or null. Returns null when the round must stay v1.
export function rescoreRound(round, target) {
  if (roundVersion(round) >= 2) return null;
  const area = Number(target?.areaKm2);
  if (!(area > 0)) return null;
  const old = normalizeSketchRound(round);
  let distanceKm = null; let status = 'rescored_approx';
  const exact = exactDistanceKm(round.points, target.silhouette);
  if (exact !== null && Math.abs(clamp1000(1000 * proximityScore(exact, area, 1)) - old.location) <= EXACT_TOLERANCE) {
    distanceKm = exact; status = 'exact';
  } else {
    distanceKm = recoverDistanceKm(old.location, area);
  }
  const location = clamp1000(1000 * proximityScore(distanceKm, area, 2));
  const total = totalDrawScore(old.size / 1000, old.shape / 1000, location / 1000);
  return {
    status,
    // Locations the v1 integer could stand for, scored under v2: the
    // approximation band the report quotes. Equal to `location` when exact.
    band: status === 'exact' ? [location, location] : [
      clamp1000(1000 * proximityScore(recoverDistanceKm(Math.min(1000, old.location + 0.5), area), area, 2)),
      clamp1000(1000 * proximityScore(recoverDistanceKm(Math.max(0, old.location - 0.5), area), area, 2)),
    ],
    distanceKm: Math.round(distanceKm),
    round: {
      ...round,
      location, shape: old.shape, size: old.size, total,
      scoreVersion: 2,
      rescore: status,
      v1Location: old.location,
      v1Total: old.total,
    },
  };
}

function parseJson(text, fallback) { try { return JSON.parse(text); } catch { return fallback; } }

export function loadTargets(path) {
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  const list = Array.isArray(parsed) ? parsed : parsed.targets;
  return new Map(list.map((target) => [target.id, { areaKm2: target.areaKm2, silhouette: target.silhouette }]));
}

// Rescores the database in place (inside a transaction when apply is true)
// and returns the report. `db` is a node:sqlite DatabaseSync.
export function rescoreDatabase(db, targets, { apply = false, now = Date.now(), writes = null } = {}) {
  const report = {
    sessions: 0, sessionsChanged: 0, rounds: 0, alreadyV2: 0, exact: 0, approx: 0, unresolved: 0,
    bestsRewritten: 0, bestsFromBestRowOnly: 0, bestsUnchanged: 0, maxApproxBand: 0,
    unresolvedTargets: [],
  };
  const sessions = db.prepare(`SELECT account_id, local_date, target_ids, rounds, total, completed_at
    FROM daily_draw_sessions ORDER BY local_date, account_id`).all();
  const candidates = new Map(); // account|target -> [{ round, status, date, slot }]
  const sessionUpdates = [];
  const covered = new Set(); // account|target|source_round keys explained by a session round
  const note = (accountId, targetId, entry) => {
    const key = `${accountId}\u0000${targetId}`;
    if (!candidates.has(key)) candidates.set(key, []);
    candidates.get(key).push(entry);
  };

  for (const row of sessions) {
    report.sessions += 1;
    const targetIds = parseJson(row.target_ids, []);
    const rounds = parseJson(row.rounds, null);
    if (!Array.isArray(rounds)) continue;
    let changed = false;
    const next = rounds.map((round) => {
      report.rounds += 1;
      const targetId = targetIds[round?.slot];
      const target = targetId ? targets.get(targetId) : null;
      let current = round;
      if (roundVersion(round) >= 2) report.alreadyV2 += 1;
      else {
        const result = rescoreRound(round, target);
        if (!result) {
          report.unresolved += 1;
          if (targetId && !report.unresolvedTargets.includes(targetId)) report.unresolvedTargets.push(targetId);
        } else {
          current = result.round; changed = true;
          if (result.status === 'exact') report.exact += 1; else report.approx += 1;
          report.maxApproxBand = Math.max(report.maxApproxBand, result.band[0] - result.band[1]);
        }
      }
      if (targetId) {
        covered.add(`${row.account_id}\u0000${targetId}\u0000sketch:${row.local_date}:${round.slot}`);
        // Only rounds at version 2 (just rescored or already) join the v2 bests.
        if (roundVersion(current) >= 2) {
          note(row.account_id, targetId, { round: current, status: current.rescore || 'native', date: row.local_date, slot: round.slot });
        }
      }
      return current;
    });
    if (changed) {
      const total = next.reduce((sum, round) => sum + (Number.isFinite(round?.total) ? round.total : 0), 0);
      sessionUpdates.push({ row, rounds: next, total });
      report.sessionsChanged += 1;
    }
  }

  // Best rows no session round explains: rescore from the best row itself.
  const bestRows = db.prepare(`SELECT account_id, target_id, best_total, location_score, shape_score, size_score,
    achieved_date, source_round, score_version FROM place_bests WHERE game = 'sketch'`).all();
  const bestUpdates = [];
  for (const best of bestRows) {
    if (best.score_version >= 2) continue;
    if (!covered.has(`${best.account_id}\u0000${best.target_id}\u0000${best.source_round}`)) {
      const slot = Number(String(best.source_round).split(':')[2]);
      const pseudo = { slot, location: best.location_score, shape: best.shape_score, size: best.size_score, total: best.best_total, points: [] };
      const result = rescoreRound(pseudo, targets.get(best.target_id));
      if (result) {
        report.bestsFromBestRowOnly += 1; report.approx += 1;
        note(best.account_id, best.target_id, { round: result.round, status: 'rescored_approx', date: best.achieved_date, slot, fromBestRow: true });
      }
    }
  }
  for (const best of bestRows) {
    const list = candidates.get(`${best.account_id}\u0000${best.target_id}`);
    if (!list || best.score_version >= 2) { report.bestsUnchanged += 1; continue; }
    // Highest v2 total wins; ties go to the earliest date, then slot, then
    // an exact round over an approximate one (the same strictly-greater rule
    // the live upsert uses).
    list.sort((a, b) => b.round.total - a.round.total || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
      || a.slot - b.slot || (a.status === 'rescored_approx') - (b.status === 'rescored_approx'));
    const win = list[0];
    bestUpdates.push({ best, win });
    report.bestsRewritten += 1;
  }

  // Every write as [sql, params]: run in one transaction on apply, and
  // handed to `writes` (when given) so the same plan can be emitted as SQL.
  const plan = [];
  for (const { row, rounds, total } of sessionUpdates) {
    plan.push(['UPDATE daily_draw_sessions SET rounds = ?, total = ? WHERE account_id = ? AND local_date = ?',
      [JSON.stringify(rounds), total, row.account_id, row.local_date]]);
    plan.push(['UPDATE daily_draw_completions SET total = ? WHERE account_id = ? AND local_date = ?',
      [total, row.account_id, row.local_date]]);
  }
  for (const { best, win } of bestUpdates) {
    const source = `sketch:${win.date}:${win.slot}`;
    plan.push([`UPDATE place_bests SET best_total = ?, location_score = ?, shape_score = ?, size_score = ?,
        achieved_date = ?, source_round = ?, updated_at = ?, score_version = 2, v1_best_total = ?, rescore_status = ?,
        rescored_source = ?
        WHERE account_id = ? AND game = 'sketch' AND target_id = ?`,
    [win.round.total, win.round.location, win.round.shape, win.round.size, win.date, source, now, best.best_total,
      win.status === 'native' ? null : win.status, source, best.account_id, best.target_id]]);
  }
  if (writes) writes.push(...plan);

  if (apply) {
    db.exec('BEGIN');
    try {
      for (const [sql, params] of plan) db.prepare(sql).run(...params);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  return report;
}

const literal = (value) => value === null || value === undefined ? 'NULL'
  : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`;

// Renders the plan as one transactional SQL script for `wrangler d1 execute --file`.
export function renderSql(plan) {
  const statements = plan.map(([sql, params]) => {
    let index = 0;
    return `${sql.replace(/\?/g, () => literal(params[index++]))};`;
  });
  return `${statements.join('\n')}\n`;
}

function main(argv) {
  const flag = (name) => { const at = argv.indexOf(name); return at >= 0 ? argv[at + 1] : null; };
  const dbPath = flag('--db'); const targetsPath = flag('--targets');
  if (!dbPath || !targetsPath) {
    console.error('Usage: rescore-sketch-v2.mjs --db <sqlite-path> --targets <draw-targets.json> [--apply]');
    process.exit(2);
  }
  const apply = argv.includes('--apply');
  const emitPath = flag('--emit-sql');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON');
  const writes = [];
  const report = rescoreDatabase(db, loadTargets(targetsPath), { apply, writes });
  if (emitPath) writeFileSync(emitPath, renderSql(writes));
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'dry-run', writes: writes.length, ...report }, null, 2));
  if (!apply) console.log('Dry run only: nothing was written to the database (pass --apply).');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
