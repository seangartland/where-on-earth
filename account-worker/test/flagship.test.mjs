import assert from 'node:assert/strict';
import test from 'node:test';

import { computeFlagshipMetric, decideFlagship, evaluateFlagshipWeekly, readFlagshipConfig, trailingWindow } from '../src/flagship.js';

function fakeEnv({ completions = [], sessions = [], configRow = null } = {}) {
  const writes = [];
  return {
    writes,
    DB: {
      prepare(sql) {
        if (sql.includes('FROM canonical_daily_completions')) {
          return { bind: (start, end) => ({
            first: async () => ({ n: completions.filter((date) => date >= start && date < end).length }),
          }) };
        }
        if (sql.includes('SELECT COUNT(*) AS n FROM daily_draw_sessions')) {
          return { bind: (start, end) => ({
            first: async () => ({
              n: sessions.filter((s) => s.completed && s.date >= start && s.date < end).length,
            }),
          }) };
        }
        if (sql.includes('SELECT MIN(local_date)')) {
          return { first: async () => ({ first: sessions.length ? sessions.map((s) => s.date).sort()[0] : null }) };
        }
        if (sql.startsWith('SELECT flagship, evaluated_date')) {
          return { first: async () => configRow };
        }
        if (sql.startsWith('INSERT INTO flagship_config')) {
          return { bind: (...args) => ({ run: async () => { writes.push(args); } }) };
        }
        throw new Error(`unexpected query: ${sql}`);
      },
    },
  };
}

test('trailing window is the 14 full days before the evaluation date', () => {
  assert.deepEqual(trailingWindow('2026-12-15'), { start: '2026-12-01', end: '2026-12-15' });
});

test('Pin stays flagship under 14 days of Sketch history, even if Sketch leads heavily', () => {
  assert.equal(decideFlagship({ pinSessions: 5, sketchSessions: 1000, historyDays: 13 }, 'pin'), 'pin');
  assert.equal(decideFlagship({ pinSessions: 5, sketchSessions: 1000, historyDays: 13 }, 'sketch'), 'pin');
});

test('the order flips only once the trailing game clears a 10 percent lead', () => {
  // 9% lead: inside the hysteresis band, current order holds.
  assert.equal(decideFlagship({ pinSessions: 100, sketchSessions: 109, historyDays: 30 }, 'pin'), 'pin');
  // Exactly 10%: clears the band, flips.
  assert.equal(decideFlagship({ pinSessions: 100, sketchSessions: 110, historyDays: 30 }, 'pin'), 'sketch');
  // Symmetric: once Sketch is flagship, Pin must clear the same 10% to take it back.
  assert.equal(decideFlagship({ pinSessions: 109, sketchSessions: 100, historyDays: 30 }, 'sketch'), 'sketch');
  assert.equal(decideFlagship({ pinSessions: 110, sketchSessions: 100, historyDays: 30 }, 'sketch'), 'pin');
});

test('no flip inside the hysteresis band holds the current order even when the incumbent trails', () => {
  assert.equal(decideFlagship({ pinSessions: 100, sketchSessions: 105, historyDays: 30 }, 'pin'), 'pin');
  assert.equal(decideFlagship({ pinSessions: 100, sketchSessions: 100, historyDays: 30 }, 'pin'), 'pin');
});

test('zero incumbent sessions flips to any positive challenger; zero-zero holds', () => {
  assert.equal(decideFlagship({ pinSessions: 0, sketchSessions: 1, historyDays: 30 }, 'pin'), 'sketch');
  assert.equal(decideFlagship({ pinSessions: 0, sketchSessions: 0, historyDays: 30 }, 'pin'), 'pin');
});

test('missing config falls back to Pin', async () => {
  const env = fakeEnv({ configRow: null });
  assert.deepEqual(await readFlagshipConfig(env), {
    flagship: 'pin', evaluatedDate: null, pinSessions: 0, sketchSessions: 0, updatedAt: null,
  });
});

test('computeFlagshipMetric counts only completed Sketch sessions and completions within the window', async () => {
  const env = fakeEnv({
    completions: ['2026-12-01', '2026-12-10', '2026-11-20'],
    sessions: [
      { date: '2026-12-02', completed: true },
      { date: '2026-12-03', completed: false },
      { date: '2026-11-01', completed: true },
    ],
  });
  const now = Date.parse('2026-12-15T12:00:00.000Z');
  const metric = await computeFlagshipMetric(env, now);
  assert.equal(metric.evaluatedDate, '2026-12-15');
  assert.equal(metric.pinSessions, 2);
  assert.equal(metric.sketchSessions, 1);
  assert.equal(metric.historyDays, 44);
});

test('the weekly job only evaluates and writes on Monday UTC; other days are a no-op', async () => {
  const configRow = { flagship: 'pin', evaluated_date: '2026-12-07', pin_sessions: 50, sketch_sessions: 10, updated_at: 1 };
  const env = fakeEnv({ configRow, sessions: [{ date: '2026-10-01', completed: true }] });
  // 2026-12-08 is a Tuesday UTC.
  const tuesday = Date.parse('2026-12-08T09:00:00.000Z');
  const unchanged = await evaluateFlagshipWeekly(env, tuesday);
  assert.deepEqual(unchanged, {
    flagship: 'pin', evaluatedDate: '2026-12-07', pinSessions: 50, sketchSessions: 10, updatedAt: 1,
  });
  assert.equal(env.writes.length, 0);

  // 2026-12-14 is a Monday UTC.
  const monday = Date.parse('2026-12-14T09:00:00.000Z');
  const result = await evaluateFlagshipWeekly(env, monday);
  assert.equal(result.flagship, 'pin');
  assert.equal(result.evaluatedDate, '2026-12-14');
  assert.equal(env.writes.length, 1);
});
