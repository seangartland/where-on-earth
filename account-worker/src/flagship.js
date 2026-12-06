// Flagship metric: which Daily game (Pin or Sketch) fronts the hub. The rule
// (DESIGN-DAILY.md section 2): completed sessions per game, summed over the
// trailing 14 days, all players; evaluated once a week at the Monday Daily
// reset; the order flips only on a lead of at least 10 percent (hysteresis);
// Pin is flagship until 14 days of Sketch history exist.
const WINDOW_DAYS = 14;
const HYSTERESIS = 0.10;
const DEFAULT_FLAGSHIP = 'pin';

function isoDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function shiftIsoDate(date, days) {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * 86400000).toISOString().slice(0, 10);
}

// The 14 full calendar days immediately before the evaluation date. The
// evaluation date itself (a partial day when the job runs) is excluded.
export function trailingWindow(evaluatedDate, days = WINDOW_DAYS) {
  return { start: shiftIsoDate(evaluatedDate, -days), end: evaluatedDate };
}

async function countPinSessions(env, start, end) {
  const row = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM canonical_daily_completions WHERE daily_date >= ? AND daily_date < ?',
  ).bind(start, end).first();
  return Number(row?.n) || 0;
}

async function countSketchSessions(env, start, end) {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM daily_draw_sessions
     WHERE local_date >= ? AND local_date < ? AND completed_at IS NOT NULL`,
  ).bind(start, end).first();
  return Number(row?.n) || 0;
}

// Days since Sketch first has any recorded session (started or completed).
// This is the "14 days of data" clock, independent of the trailing window.
async function sketchHistoryDays(env, evaluatedDate) {
  const row = await env.DB.prepare('SELECT MIN(local_date) AS first FROM daily_draw_sessions').first();
  if (!row?.first) return 0;
  const days = (Date.parse(`${evaluatedDate}T00:00:00.000Z`) - Date.parse(`${row.first}T00:00:00.000Z`)) / 86400000;
  return Math.max(0, Math.floor(days));
}

export async function computeFlagshipMetric(env, now = Date.now()) {
  const evaluatedDate = isoDate(now);
  const { start, end } = trailingWindow(evaluatedDate);
  const [pinSessions, sketchSessions, historyDays] = await Promise.all([
    countPinSessions(env, start, end),
    countSketchSessions(env, start, end),
    sketchHistoryDays(env, evaluatedDate),
  ]);
  return { evaluatedDate, windowStart: start, windowEnd: end, pinSessions, sketchSessions, historyDays };
}

// Pure decision: no DB access, so the hysteresis and 14-day rules are
// directly testable. currentFlagship is whatever is already stored
// ('pin' or 'sketch'); it is the incumbent that holds the slot unless the
// trailing game clears the lead required to flip.
export function decideFlagship({ pinSessions, sketchSessions, historyDays }, currentFlagship) {
  if (historyDays < WINDOW_DAYS) return DEFAULT_FLAGSHIP;
  const sessions = { pin: pinSessions, sketch: sketchSessions };
  const incumbent = currentFlagship === 'sketch' ? 'sketch' : 'pin';
  const challenger = incumbent === 'pin' ? 'sketch' : 'pin';
  const incumbentSessions = sessions[incumbent];
  const challengerSessions = sessions[challenger];
  const leads = incumbentSessions === 0
    ? challengerSessions > 0
    : (challengerSessions - incumbentSessions) / incumbentSessions >= HYSTERESIS;
  return leads ? challenger : incumbent;
}

function isMondayUtc(ms) {
  return new Date(ms).getUTCDay() === 1;
}

function configShape(row) {
  return row ? {
    flagship: row.flagship,
    evaluatedDate: row.evaluated_date,
    pinSessions: row.pin_sessions,
    sketchSessions: row.sketch_sessions,
    updatedAt: row.updated_at,
  } : { flagship: DEFAULT_FLAGSHIP, evaluatedDate: null, pinSessions: 0, sketchSessions: 0, updatedAt: null };
}

// What the hub reads. Missing data (no row yet, e.g. before the first
// Monday evaluation) falls back to Pin, same as a read failure does on
// the client.
export async function readFlagshipConfig(env) {
  const row = await env.DB.prepare(
    "SELECT flagship, evaluated_date, pin_sessions, sketch_sessions, updated_at FROM flagship_config WHERE id = 'current'",
  ).first();
  return configShape(row);
}

// The weekly job. Only a Monday (UTC) call evaluates and writes; any other
// day is a no-op that returns the current config unchanged, so the order
// cannot flip more than once a week no matter how often a trigger calls
// this (the hysteresis guarantee lives here, not in the caller).
export async function evaluateFlagshipWeekly(env, now = Date.now()) {
  const current = await readFlagshipConfig(env);
  if (!isMondayUtc(now)) return current;
  const metric = await computeFlagshipMetric(env, now);
  const flagship = decideFlagship(metric, current.flagship);
  const updatedAt = now;
  await env.DB.prepare(`INSERT INTO flagship_config
      (id, flagship, evaluated_date, pin_sessions, sketch_sessions, updated_at)
      VALUES ('current', ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET flagship = excluded.flagship, evaluated_date = excluded.evaluated_date,
        pin_sessions = excluded.pin_sessions, sketch_sessions = excluded.sketch_sessions,
        updated_at = excluded.updated_at`)
    .bind(flagship, metric.evaluatedDate, metric.pinSessions, metric.sketchSessions, updatedAt).run();
  return {
    flagship, evaluatedDate: metric.evaluatedDate, pinSessions: metric.pinSessions,
    sketchSessions: metric.sketchSessions, updatedAt,
  };
}
