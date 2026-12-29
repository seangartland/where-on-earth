import { canonicalPinIds, dailyManifest } from './daily.js';
import { scoreGuess } from './daily-score.js';
import { DEFAULT_SEAL, identitySeal, levelForXp, normalizeBannerId, normalizeOutlineId, ownsIdentity, PACK_OPEN_XP, processCompletion, processDrawCompletion, processPackOpen, processReferralPayout, progressionProfile, validateSeal } from './progression.js';
import { acceptableDisplayName } from './handle-rules.js';
import { claimHandle, ensureHandle, nextHandleChange } from './handles.js';
import { FRIEND_LIMIT, handleRequestRoutes, readRequestsOpen, requestsPayload } from './friend-requests.js';
import { changedSketchBestTargets, normalizeSketchRound, pinBestStatement, pruneCutoffDate, readPlaceBest, readPlaceBests, roundScoreVersion, sketchBestStatement, stripSketchPoints } from './place-bests.js';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const TOP_FRIENDS_LIMIT = 5;
const INVITE_LIMIT = 10;
const INVITE_LIFETIME = 7 * DAY;
const ATTEMPT_LIMIT = 30;
const LOCATION_PATTERN = /^[a-z0-9-]{1,80}$/;
const DRAW_TARGET_PATTERN = /^(country|state|extent):[^\u0000-\u001f\u007f]{1,80}$/;
const DEVICE_PATTERN = /^dev_[A-Za-z0-9_-]+$/;
const PACK_ID_PATTERN = /^pk_[A-Za-z0-9_-]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DRAW_TARGETS_URL = 'https://where-on.earth/assets/draw-targets.json';
const DRAW_POOL_CACHE_MS = 5 * 60 * 1000;
let drawPoolCache = null;

const SHARE_CARD_IMAGE = 'https://where-on.earth/assets/og-v4.jpg';
const GAME_URL = 'https://where-on.earth/';

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json' },
});

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

async function accountId(auth, request) {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id || null;
}

async function body(request) {
  try { return await request.json(); } catch { return null; }
}

function utcDateAt(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function validDate(value, now) {
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  return DATE_PATTERN.test(value || '')
    && Number.isFinite(parsed)
    && utcDateAt(parsed) === value
    && value >= utcDateAt(now - 36 * HOUR)
    && value <= utcDateAt(now + 14 * HOUR);
}

function drawState(target) { return target?.source === 'state' || /^state:US[-:]/.test(target?.id || ''); }

function drawRandom(seed) {
  let value = 2166136261;
  for (const char of seed) { value ^= char.charCodeAt(0); value = Math.imul(value, 16777619); }
  return () => {
    value |= 0; value = (value + 0x6d2b79f5) | 0;
    let next = Math.imul(value ^ (value >>> 15), 1 | value);
    next = (next + Math.imul(next ^ (next >>> 7), 61 | next)) ^ next;
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

async function currentDrawPool(env) {
  const now = Date.now();
  if (drawPoolCache && now - drawPoolCache.at < DRAW_POOL_CACHE_MS) return drawPoolCache.targets;
  const response = await fetch(env.DRAW_TARGETS_URL || DRAW_TARGETS_URL);
  if (!response.ok) throw new Error('draw pool unavailable');
  const payload = await response.json();
  const targets = (Array.isArray(payload?.targets) ? payload.targets : []).filter((target) =>
    typeof target?.id === 'string' && target.eligible !== false);
  if (targets.length < 5) throw new Error('draw pool is too small');
  drawPoolCache = { at: now, targets };
  return targets;
}

function dealDrawTargets(date, targets, recentIds) {
  const queue = targets.slice(); const random = drawRandom(`sketch:${date}`);
  for (let index = queue.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1)); [queue[index], queue[swap]] = [queue[swap], queue[index]];
  }
  const ids = []; let stateUsed = false;
  for (const target of queue) {
    if (recentIds.has(target.id) || ids.includes(target.id) || (stateUsed && drawState(target))) continue;
    ids.push(target.id); stateUsed ||= drawState(target);
    if (ids.length === 5) return ids;
  }
  throw new Error('draw pool cannot satisfy constraints');
}

async function canonicalDrawTargets(env, date, now = Date.now()) {
  const found = await env.DB.prepare('SELECT target_ids FROM daily_draw_canonical_days WHERE local_date = ?').bind(date).first();
  if (found) return JSON.parse(found.target_ids);
  // A missing old row is deliberately not recreated from a newer pool.
  if (date < utcDateAt(now)) return null;
  const rows = await env.DB.prepare(`SELECT target_ids FROM daily_draw_canonical_days
    WHERE local_date < ? ORDER BY local_date DESC LIMIT 29`).bind(date).all();
  const recentIds = new Set((rows.results || []).flatMap((row) => JSON.parse(row.target_ids)));
  const ids = dealDrawTargets(date, await currentDrawPool(env), recentIds);
  await env.DB.prepare(`INSERT OR IGNORE INTO daily_draw_canonical_days
    (local_date, target_ids, created_at) VALUES (?, ?, ?)`).bind(date, JSON.stringify(ids), now).run();
  const winner = await env.DB.prepare('SELECT target_ids FROM daily_draw_canonical_days WHERE local_date = ?').bind(date).first();
  return JSON.parse(winner.target_ids);
}

function finiteInteger(value, min, max) {
  return Number.isFinite(value) && Number.isInteger(value) && value >= min && value <= max;
}

function validGuessCoordinates(value) {
  return finiteInteger(value?.slot, 0, 4)
    && LOCATION_PATTERN.test(value?.locationId || '')
    && Number.isFinite(value?.guess?.lat) && value.guess.lat >= -90 && value.guess.lat <= 90
    && Number.isFinite(value?.guess?.lng) && value.guess.lng >= -180 && value.guess.lng <= 180
    && DEVICE_PATTERN.test(value?.deviceId || '');
}

function validLegacyGuess(value) {
  return validGuessCoordinates(value)
    && finiteInteger(value?.distanceKm, 0, 20040)
    && finiteInteger(value?.score, 0, 1000);
}

function defaultName(user) {
  if (!user?.has_google) return null;
  const candidate = user?.name?.trim();
  if (!candidate || candidate.toLowerCase() === user?.email?.trim().toLowerCase()) return null;
  const first = candidate.split(/\s+/)[0];
  return acceptableDisplayName(first);
}

async function profile(env, id) {
  let row = await env.DB.prepare(
    'SELECT display_name, share_pins, top_friends, handle, handle_changed_at FROM profiles WHERE account_id = ?',
  ).bind(id).first();
  if (row) return row;
  const user = await env.DB.prepare(`SELECT u.name, u.email,
    EXISTS (SELECT 1 FROM account a WHERE a.userId = u.id AND a.providerId = 'google') AS has_google
    FROM "user" u WHERE u.id = ?`).bind(id).first();
  const name = defaultName(user);
  await env.DB.prepare(`INSERT OR IGNORE INTO profiles
    (account_id, display_name, share_pins, updated_at) VALUES (?, ?, 1, ?)`)
    .bind(id, name, Date.now()).run();
  row = await env.DB.prepare(
    'SELECT display_name, share_pins, top_friends, handle, handle_changed_at FROM profiles WHERE account_id = ?',
  ).bind(id).first();
  return row;
}

// The stored pin list is one ordered JSON array of friend IDs. It is capped on
// read as well as on write, and every read surface filters it against the
// player's current friendships so a removed friend never renders or takes a
// slot.
function topFriendIds(row, friendIds = null) {
  let ids;
  try { ids = JSON.parse(row?.top_friends || '[]'); } catch { ids = []; }
  if (!Array.isArray(ids)) ids = [];
  const unique = [...new Set(ids.filter((id) => typeof id === 'string' && id))].slice(0, TOP_FRIENDS_LIMIT);
  return friendIds ? unique.filter((id) => friendIds.has(id)) : unique;
}

// handle is additive: null until the account has one, and an old client
// ignores the fields it does not know. handleChangeableAt is set only while the
// 30-day cooldown is running.
function meShape(row, pinned = topFriendIds(row), now = Date.now()) {
  const ends = nextHandleChange(row?.handle_changed_at);
  return {
    displayName: row?.display_name || null, sharePins: row?.share_pins === 1, topFriendIds: pinned,
    handle: row?.handle || null, ...(ends && ends > now ? { handleChangeableAt: ends } : {}),
  };
}

// Silent auto-assign. A handle must never block the call it rides on, so any
// failure here is swallowed and the next write path tries again.
async function assignHandle(env, id, displayName) {
  try { return await ensureHandle(env, id, displayName); } catch { return null; }
}

function tokenBytes() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function tokenHash(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(token)) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Personal tokens are derived from the account, its current token version,
// and the worker secret. This lets get-or-create return the same opaque token
// without ever storing a recoverable token alongside its hash.
async function personalToken(env, id, version) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.BETTER_AUTH_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key,
    new TextEncoder().encode(`personal-invite:${id}:${version}`)));
  let binary = '';
  for (const byte of signature.slice(0, 16)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function reserveAttempt(env, id, now) {
  const result = await env.DB.prepare(`INSERT INTO friend_attempt_events (account_id, created_at)
    SELECT ?, ? WHERE (SELECT COUNT(*) FROM friend_attempt_events
      WHERE account_id = ? AND created_at > ?) < ?`)
    .bind(id, now, id, now - HOUR, ATTEMPT_LIMIT).run();
  return result.meta.changes === 1;
}

async function validInvite(env, token, now) {
  const hash = await tokenHash(token);
  if (!hash) return null;
  const oneUse = await env.DB.prepare(`SELECT i.token_hash, i.inviter_id, p.display_name, p.handle
    FROM friend_invites i JOIN profiles p ON p.account_id = i.inviter_id
    WHERE i.token_hash = ? AND i.used_at IS NULL AND i.expires_at > ?`)
    .bind(hash, now).first();
  if (oneUse) return { ...oneUse, kind: 'one_use' };
  const personal = await env.DB.prepare(`SELECT i.token_hash, i.account_id AS inviter_id, p.display_name, p.handle
    FROM personal_invites i JOIN profiles p ON p.account_id = i.account_id
    WHERE i.token_hash = ?`).bind(hash).first();
  return personal ? { ...personal, kind: 'personal' } : null;
}

function inviteLandingHtml({ inviterName, gameUrl }) {
  const title = 'Friend invite · Where on Earth';
  const description = inviterName
    ? `${inviterName} invited you to be friends on Where on Earth. Play the Daily and compare pins.`
    : 'This invite link is no longer valid.';
  const heading = inviterName
    ? `${escapeHtml(inviterName)} invited you to play Where on Earth`
    : 'This invite link is no longer valid';
  const copy = inviterName
    ? 'Play the Daily and compare your pins with friends.'
    : 'Open the game to keep playing the Daily.';
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const safeGameUrl = escapeHtml(gameUrl);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<meta property="og:title" content="${safeTitle}">
<meta property="og:description" content="${safeDescription}">
<meta property="og:image" content="${SHARE_CARD_IMAGE}">
<meta property="og:url" content="${safeGameUrl}">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${safeTitle}">
<meta name="twitter:description" content="${safeDescription}">
<meta name="twitter:image" content="${SHARE_CARD_IMAGE}">
<meta http-equiv="refresh" content="1;url=${safeGameUrl}">
<script>setTimeout(function () { window.location.replace(${JSON.stringify(gameUrl)}); }, 600);</script>
<style>
body { background: #03060f; color: #fff; font-family: -apple-system, system-ui, sans-serif;
  display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0;
  text-align: center; padding: 24px; box-sizing: border-box; }
a.button { display: inline-block; margin-top: 20px; padding: 12px 24px; background: #2d7dff;
  color: #fff; border-radius: 999px; text-decoration: none; font-weight: 600; }
</style>
</head>
<body>
<div>
<h1>${heading}</h1>
<p>${escapeHtml(copy)}</p>
<a class="button" href="${safeGameUrl}">Open Where on Earth</a>
</div>
</body>
</html>`;
}

export async function inviteLandingPage(env, token) {
  const invite = await validInvite(env, token, Date.now());
  const gameUrl = invite
    ? `${GAME_URL}?accounts=1&friend=${encodeURIComponent(token)}`
    : GAME_URL;
  const html = inviteLandingHtml({ inviterName: invite?.display_name || null, gameUrl });
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

const PINS_SQL = `SELECT mine.location_id, mine.lat AS mine_lat, mine.lng AS mine_lng,
  g.account_id AS friend_id,
  p.display_name, p.handle, g.lat, g.lng, g.submitted_at, l.avatar_json, l.outline_id,
  (SELECT GROUP_CONCAT(achievement_id) FROM user_achievements a WHERE a.account_id = g.account_id) AS achievement_ids
FROM daily_guesses mine
LEFT JOIN friendships f ON f.account_id = mine.account_id
  AND EXISTS (SELECT 1 FROM profiles own
    WHERE own.account_id = mine.account_id AND own.share_pins = 1)
LEFT JOIN daily_guesses g ON g.account_id = f.friend_id
  AND g.date = mine.date AND g.location_id = mine.location_id
LEFT JOIN profiles p ON p.account_id = g.account_id AND p.share_pins = 1
LEFT JOIN profile_loadouts l ON l.account_id = g.account_id
WHERE mine.account_id = ? AND mine.date = ?
  AND (? IS NULL OR mine.location_id = ?)
ORDER BY mine.slot, g.submitted_at, g.account_id`;

async function pins(env, id, date, locationId = null) {
  const rows = await env.DB.prepare(PINS_SQL).bind(id, date, locationId, locationId).all();
  const locations = {};
  for (const row of rows.results || []) {
    if (!locations[row.location_id]) locations[row.location_id] = {
      mine: { lat: row.mine_lat, lng: row.mine_lng }, friends: [],
    };
    if (row.friend_id && row.display_name) {
      const seal = identitySeal(row.friend_id, row.avatar_json, row.outline_id, new Set((row.achievement_ids || '').split(',').filter(Boolean)));
      locations[row.location_id].friends.push({
        friendId: row.friend_id,
        displayName: row.display_name,
        ...(row.handle ? { handle: row.handle } : {}),
        guess: { lat: row.lat, lng: row.lng },
        submittedAt: row.submitted_at,
        seal: { disc: seal.disc, initials: seal.initials },
      });
    }
  }
  return locations;
}

function storedShape(row) {
  return {
    date: row.date, slot: row.slot, locationId: row.location_id,
    guess: { lat: row.lat, lng: row.lng }, submittedAt: row.submitted_at,
  };
}

function drawSessionShape(row) {
  return {
    date: row.local_date,
    seedVersion: row.seed_version,
    targetIds: JSON.parse(row.target_ids),
    rounds: JSON.parse(row.rounds),
    total: row.total,
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
}

function validDrawTargets(value) {
  return Array.isArray(value) && value.length === 5
    && new Set(value).size === 5 && value.every((id) => typeof id === 'string' && (LOCATION_PATTERN.test(id) || DRAW_TARGET_PATTERN.test(id)));
}

// This is deliberately public: the response is only a date and five target
// ids, so signed-out players can join the same day without account data.
export async function getCanonicalDrawTargets(request, env) {
  const date = new URL(request.url).searchParams.get('date');
  if (!validDate(date, Date.now())) return json({ code: 'INVALID_DAILY_DATE' }, 400);
  try { return json({ date, targetIds: await canonicalDrawTargets(env, date) }); }
  catch { return json({ code: 'DRAW_UNAVAILABLE' }, 503); }
}

// Public like the Sketch route: five location ids are not account data, and guests
// must play the same day. Answer coordinates never leave the worker. A past date
// with no stored row answers 404 (it is never dealt retroactively).
export async function getCanonicalPinTargets(request, env) {
  const date = new URL(request.url).searchParams.get('date');
  if (!validDate(date, Date.now())) return json({ code: 'INVALID_DAILY_DATE' }, 400);
  try {
    const locationIds = await canonicalPinIds(env, date);
    if (!locationIds) return json({ code: 'PIN_DAY_NOT_DEALT' }, 404);
    return json({ date, locationIds });
  } catch { return json({ code: 'PIN_UNAVAILABLE' }, 503); }
}

function normalizeDrawRound(value) {
  if (!value || !Number.isInteger(value.slot) || value.slot < 0 || value.slot > 4
    || !Array.isArray(value.points)) return null;
  const scores = ['location', 'shape', 'size', 'total'];
  if (!scores.every((key) => Number.isInteger(value[key]) && value[key] >= 0 && value[key] <= 1000)) return null;
  // The total is either the plain sum of pre-scaled legacy components, or
  // within two points of the current (Location 50, Shape 30, Size 20) or
  // previous (Location 40, Shape 35, Size 25) weighted total.
  const currentWeightedTotal = Math.round(0.50 * value.location + 0.30 * value.shape + 0.20 * value.size);
  const oldWeightedTotal = Math.round(0.40 * value.location + 0.35 * value.shape + 0.25 * value.size);
  if (value.total !== value.location + value.shape + value.size
    && Math.abs(value.total - currentWeightedTotal) > 2
    && Math.abs(value.total - oldWeightedTotal) > 2) return null;
  const points = [];
  for (const point of value.points) {
    if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)
      || point[0] < -180 || point[0] > 180 || point[1] < -90 || point[1] > 90) return null;
    points.push([Math.round(point[0] * 100) / 100, Math.round(point[1] * 100) / 100]);
  }
  // The Sketch score version is kept when the client stamped one; an
  // unstamped round reads as version 1 and stays unstamped.
  const scoreVersion = Number(value.scoreVersion);
  const stamp = Number.isInteger(scoreVersion) && scoreVersion >= 1 && scoreVersion <= 2 ? { scoreVersion } : {};
  return { slot: value.slot, points, location: value.location, shape: value.shape, size: value.size, total: value.total, ...stamp };
}

async function writeDrawSession(request, env, id) {
  const input = await body(request);
  const now = Date.now();
  if (!validDate(input?.date, now) || !Number.isInteger(input?.seedVersion) || !validDrawTargets(input?.targetIds)
    || !Array.isArray(input?.rounds)) return json({ code: 'INVALID_DRAW_SESSION' }, 400);
  const incoming = input.rounds.map(normalizeDrawRound);
  if (incoming.some((round) => !round) || new Set(incoming.map((round) => round.slot)).size !== incoming.length) {
    return json({ code: 'INVALID_DRAW_SESSION' }, 400);
  }
  const existing = await env.DB.prepare(`SELECT local_date, seed_version, target_ids, rounds, total, started_at, completed_at
    FROM daily_draw_sessions WHERE account_id = ? AND local_date = ?`).bind(id, input.date).first();
  const canonicalIds = await canonicalDrawTargets(env, input.date, now);
  if (!canonicalIds || JSON.stringify(canonicalIds) !== JSON.stringify(input.targetIds)) {
    return json({ code: 'DRAW_SESSION_LOCKED', session: {
      date: input.date, targetIds: canonicalIds || [], rounds: [], startedAt: now,
    } }, 409);
  }
  await profile(env, id);
  if (existing && (existing.seed_version !== input.seedVersion || existing.target_ids !== JSON.stringify(input.targetIds))) {
    return json({ code: 'DRAW_SESSION_LOCKED', session: drawSessionShape(existing) }, 409);
  }
  const merged = new Map((existing ? JSON.parse(existing.rounds) : []).map((round) => [round.slot, round]));
  // A stored round of a newer score version (a rescored v2 round) is never
  // replaced by an older-version round from a device still holding its v1
  // copy; otherwise a late sync would undo the rescore.
  for (const round of incoming) {
    const held = merged.get(round.slot);
    if (held && roundScoreVersion(held) > roundScoreVersion(round)) continue;
    merged.set(round.slot, round);
  }
  // A late sync of a day that is nobody's today keeps its scores but
  // cannot put the drawings back (see pruneDailyDrawSessions).
  const mergedRounds = [...merged.values()].sort((a, b) => a.slot - b.slot);
  const rounds = input.date < pruneCutoffDate(now) ? stripSketchPoints(mergedRounds) : mergedRounds;
  const total = rounds.reduce((sum, round) => sum + round.total, 0);
  const completedAt = rounds.length === 5 ? (existing?.completed_at || now) : null;
  const targets = input.targetIds;
  const previousBests = await readPlaceBests(env, id, 'sketch', targets);
  const newBestTargets = changedSketchBestTargets(targets, incoming, previousBests);
  const statements = [
    env.DB.prepare(`INSERT INTO daily_draw_sessions
      (account_id, local_date, seed_version, target_ids, rounds, total, started_at, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(account_id, local_date) DO UPDATE SET rounds = excluded.rounds, total = excluded.total,
        completed_at = excluded.completed_at`)
      .bind(id, input.date, input.seedVersion, JSON.stringify(targets), JSON.stringify(rounds), total,
        existing?.started_at || now, completedAt),
  ];
  if (completedAt && !existing?.completed_at) {
    statements.push(env.DB.prepare(`INSERT OR IGNORE INTO daily_draw_completions
      (account_id, local_date, total, completed_at) VALUES (?, ?, ?, ?)`)
      .bind(id, input.date, total, completedAt));
  }
  for (const round of rounds) {
    const targetId = targets[round.slot];
    if (!targetId) continue;
    statements.push(sketchBestStatement(env, id, targetId, normalizeSketchRound(round), input.date, round.slot, now));
  }
  await env.DB.batch(statements);
  const stored = await env.DB.prepare(`SELECT local_date, seed_version, target_ids, rounds, total, started_at, completed_at
    FROM daily_draw_sessions WHERE account_id = ? AND local_date = ?`).bind(id, input.date).first();
  const progressionAward = !existing?.completed_at && stored.completed_at
    ? await processDrawCompletion(env, id, input.date, stored.total, now)
    : null;
  const bests = await readPlaceBests(env, id, 'sketch', targets);
  return json({ session: drawSessionShape(stored), bests, newBestTargets, ...(progressionAward ? { progressionAward } : {}) });
}

async function getDrawSession(request, env, id) {
  const date = new URL(request.url).searchParams.get('date');
  if (!validDate(date, Date.now())) return json({ code: 'INVALID_DAILY_DATE' }, 400);
  const row = await env.DB.prepare(`SELECT local_date, seed_version, target_ids, rounds, total, started_at, completed_at
    FROM daily_draw_sessions WHERE account_id = ? AND local_date = ?`).bind(id, date).first();
  const session = row ? drawSessionShape(row) : null;
  const bests = session ? await readPlaceBests(env, id, 'sketch', session.targetIds) : {};
  return json({ session, bests });
}

async function listDrawSessions(env, id) {
  const rows = await env.DB.prepare(`SELECT local_date, seed_version, target_ids, rounds, total, started_at, completed_at
    FROM daily_draw_sessions WHERE account_id = ? AND completed_at IS NOT NULL
    ORDER BY local_date DESC`).bind(id).all();
  const sessions = [];
  for (const row of rows.results) {
    const session = drawSessionShape(row);
    sessions.push({ ...session, bests: await readPlaceBests(env, id, 'sketch', session.targetIds) });
  }
  return json({ sessions });
}

async function getFriendDrawRound(request, env, id) {
  const url = new URL(request.url);
  const date = url.searchParams.get('date');
  const friendId = url.searchParams.get('friendId') || '';
  const slot = Number(url.searchParams.get('slot'));
  if (!validDate(date, Date.now()) || !Number.isInteger(slot) || slot < 0 || slot > 4) {
    return json({ code: 'INVALID_DRAW_ROUND' }, 400);
  }
  const relation = await env.DB.prepare('SELECT 1 FROM friendships WHERE account_id = ? AND friend_id = ?')
    .bind(id, friendId).first();
  if (!relation) return json({ code: 'NOT_FOUND' }, 404);
  const target = url.searchParams.get('target');
  const own = await env.DB.prepare('SELECT target_ids, rounds FROM daily_draw_sessions WHERE account_id = ? AND local_date = ?')
    .bind(id, date).first();
  if (!own) return json({ code: 'NOT_FOUND' }, 404);
  // With a target, the caller proves comparability by having been dealt
  // that target; without one, the legacy slot gate applies.
  if (target) {
    if (!JSON.parse(own.target_ids).includes(target)) return json({ code: 'NOT_FOUND' }, 404);
  } else if (!JSON.parse(own.rounds).some((item) => item.slot === slot)) {
    return json({ code: 'NOT_FOUND' }, 404);
  }
  const row = await env.DB.prepare(`SELECT target_ids, rounds, total, completed_at FROM daily_draw_sessions
    WHERE account_id = ? AND local_date = ?`).bind(friendId, date).first();
  if (!row) return json({ code: 'NOT_FOUND' }, 404);
  // Pairing is by target: a friend whose day was dealt in a different
  // order drew the same target at another slot, and that round is the
  // comparable one. Without a target, the slot is used as before.
  const friendTargets = JSON.parse(row.target_ids);
  const friendSlot = target ? friendTargets.indexOf(target) : slot;
  if (friendSlot < 0) return json({ code: 'NOT_FOUND' }, 404);
  const round = JSON.parse(row.rounds).find((item) => item.slot === friendSlot);
  if (!round) return json({ code: 'NOT_FOUND' }, 404);
  const targetId = friendTargets[friendSlot] ?? null;
  return json({ date, friendId, slot: friendSlot, targetId, round, total: row.total, completedAt: row.completed_at, seal: await friendSeal(env, friendId) });
}

// The friend's identity seal (disc and initials) from one loadout row, the
// same migration every other friend surface applies.
async function friendSeal(env, friendId) {
  const row = await env.DB.prepare(`SELECT l.avatar_json, l.outline_id,
    (SELECT GROUP_CONCAT(achievement_id) FROM user_achievements a WHERE a.account_id = ?) AS achievement_ids
    FROM profiles p LEFT JOIN profile_loadouts l ON l.account_id = p.account_id WHERE p.account_id = ?`).bind(friendId, friendId).first();
  const seal = identitySeal(friendId, row?.avatar_json, row?.outline_id, new Set((row?.achievement_ids || '').split(',').filter(Boolean)));
  return { disc: seal.disc, initials: seal.initials };
}

function hasSavedRounds(rounds) {
  try { return Array.isArray(JSON.parse(rounds || 'null')) && JSON.parse(rounds).length > 0; } catch { return false; }
}

const DRAW_FRIENDS_SQL = `SELECT f.friend_id, p.display_name, p.handle, s.target_ids, s.rounds, s.total, s.completed_at,
  l.avatar_json, l.outline_id,
  (SELECT GROUP_CONCAT(achievement_id) FROM user_achievements a WHERE a.account_id = f.friend_id) AS achievement_ids
FROM friendships f
LEFT JOIN daily_draw_sessions s ON s.account_id = f.friend_id AND s.local_date = ?
JOIN profiles p ON p.account_id = f.friend_id
LEFT JOIN profile_loadouts l ON l.account_id = f.friend_id
WHERE f.account_id = ?
ORDER BY s.completed_at IS NULL, s.total DESC, s.completed_at, f.friend_id`;

// A friend mid-day (one to four rounds saved) is listed with played:false and
// no completedAt. The per-round reveal strip pairs by round, so a friend who
// has played this round must show there; the standings and the summary rank
// only played:true (completed) friends, as before. Filtering on completed_at
// here hid every friend who had not finished all five rounds.
// The viewer's own session for the date. A friend's Sketch result for D is
// returned only when the viewer has played D: at least one saved round for the
// round-by-round reveal strip (the default), and a completed session for the
// whole-day totals (`scope=day`). No session for D means no friends for D, so a
// client cannot pull a date it has not played by asking for it.
async function viewerDrawSession(env, id, date) {
  return env.DB.prepare(`SELECT total, rounds, completed_at FROM daily_draw_sessions
    WHERE account_id = ? AND local_date = ?`).bind(id, date).first();
}

async function getDailyDrawFriends(request, env, id) {
  const params = new URL(request.url).searchParams;
  const date = params.get('date');
  if (!validDate(date, Date.now())) return json({ code: 'INVALID_DAILY_DATE' }, 400);
  const dayScope = params.get('scope') === 'day';
  const own = await viewerDrawSession(env, id, date);
  const allowed = dayScope ? Boolean(own?.completed_at) : hasSavedRounds(own?.rounds);
  if (!allowed) return json(dayScope ? { date, finished: false, you: null, friends: [] } : { date, friends: [] });
  const rows = await env.DB.prepare(DRAW_FRIENDS_SQL).bind(date, id).all();
  if (dayScope) {
    return json({
      date, finished: true, you: { total: own.total || 0, completedAt: own.completed_at },
      friends: (rows.results || []).filter((row) => row.completed_at).map((row) => ({
        friendId: row.friend_id, displayName: row.display_name,
        ...(row.handle ? { handle: row.handle } : {}),
        total: row.total || 0, completedAt: row.completed_at,
      })),
    });
  }
  const friends = await Promise.all((rows.results || []).filter((row) => hasSavedRounds(row.rounds)).map(async (row) => {
    const achievements = new Set((row.achievement_ids || '').split(',').filter(Boolean));
    const seal = identitySeal(row.friend_id, row.avatar_json, row.outline_id, achievements);
    const targetIds = row.target_ids ? JSON.parse(row.target_ids) : [];
    const rounds = row.rounds ? JSON.parse(row.rounds).map((round) => ({ slot: round.slot, targetId: targetIds[round.slot] ?? null, total: round.total })) : [];
    return {
      friendId: row.friend_id,
      displayName: row.display_name,
      ...(row.handle ? { handle: row.handle } : {}),
      played: Boolean(row.completed_at),
      completedAt: row.completed_at,
      total: row.total || 0,
      rounds,
      seal: { disc: seal.disc, initials: seal.initials },
    };
  }));
  return json({ date, friends });
}

async function listFriends(request, env, id) {
  const own = await profile(env, id);
  const rows = await env.DB.prepare(`SELECT f.friend_id, p.display_name, p.handle, f.created_at,
    l.title_id, l.card_id, l.avatar_json, l.outline_id, COALESCE(x.xp, 0) AS xp,
    a.achievement_ids
    FROM friendships f JOIN profiles p ON p.account_id = f.friend_id
    LEFT JOIN profile_loadouts l ON l.account_id = f.friend_id
    LEFT JOIN (SELECT account_id, SUM(amount) AS xp FROM xp_ledger GROUP BY account_id) x
      ON x.account_id = f.friend_id
    LEFT JOIN (SELECT account_id, GROUP_CONCAT(achievement_id) AS achievement_ids
      FROM user_achievements GROUP BY account_id) a ON a.account_id = f.friend_id
    WHERE f.account_id = ? ORDER BY p.display_name, f.friend_id`).bind(id).all();
  const inviteCount = await env.DB.prepare(`SELECT COUNT(*) AS count FROM friend_invites
    WHERE inviter_id = ? AND used_at IS NULL AND expires_at > ?`).bind(id, Date.now()).first();
  const listed = rows.results || [];
  // Additive: absent until the friend_requests schema exists, so an old
  // client ignores it and a new client shows nothing without it.
  const requests = await requestsPayload(env, id);
  const requestsOpen = requests ? await readRequestsOpen(env, id) : undefined;
  return json({
    me: { ...meShape(own, topFriendIds(own, new Set(listed.map((row) => row.friend_id)))),
      ...(requestsOpen === undefined ? {} : { requestsOpen }) },
    ...(requests ? { requests } : {}),
    friends: listed.map((row) => {
      const achievements = new Set((row.achievement_ids || '').split(',').filter(Boolean)); const level = levelForXp(Number(row.xp) || 0);
      return {
        friendId: row.friend_id, displayName: row.display_name, ...(row.handle ? { handle: row.handle } : {}), since: row.created_at,
        level,
        loadout: {
          titleId: row.title_id || 'traveler', cardId: normalizeBannerId(row.card_id),
          avatar: identitySeal(row.friend_id, row.avatar_json, row.outline_id, achievements, level),
        },
      };
    }),
    openInvites: Number(inviteCount?.count) || 0,
  });
}

async function updateProfile(request, env, id) {
  const input = await body(request);
  if (!input || (!Object.hasOwn(input, 'displayName') && !Object.hasOwn(input, 'sharePins')
    && !Object.hasOwn(input, 'topFriendIds') && !Object.hasOwn(input, 'requestsOpen'))) {
    return json({ code: 'INVALID_BODY' }, 400);
  }
  if (Object.hasOwn(input, 'requestsOpen') && typeof input.requestsOpen !== 'boolean') {
    return json({ code: 'INVALID_BODY' }, 400);
  }
  const current = await profile(env, id);
  let name = current.display_name;
  let sharing = current.share_pins;
  let pinned = current.top_friends;
  if (Object.hasOwn(input, 'displayName')) {
    name = acceptableDisplayName(input.displayName);
    if (!name) return json({ code: 'INVALID_NAME' }, 400);
  }
  if (Object.hasOwn(input, 'sharePins')) {
    if (typeof input.sharePins !== 'boolean') return json({ code: 'INVALID_BODY' }, 400);
    sharing = input.sharePins ? 1 : 0;
  }
  if (Object.hasOwn(input, 'topFriendIds')) {
    const ids = input.topFriendIds;
    if (!Array.isArray(ids) || ids.some((friendId) => typeof friendId !== 'string' || !friendId)
      || new Set(ids).size !== ids.length) {
      return json({ code: 'INVALID_TOP_FRIENDS' }, 400);
    }
    if (ids.length > TOP_FRIENDS_LIMIT) return json({ code: 'TOP_FRIENDS_LIMIT' }, 409);
    pinned = JSON.stringify(ids);
  }
  // Every profile write reads the pins back against the current friendships,
  // so a removed friend is dropped rather than returned to the client.
  const rows = await env.DB.prepare('SELECT friend_id FROM friendships WHERE account_id = ?').bind(id).all();
  pinned = JSON.stringify(topFriendIds({ top_friends: pinned }, new Set((rows.results || []).map((row) => row.friend_id))));
  await env.DB.prepare(`UPDATE profiles SET display_name = ?, share_pins = ?, top_friends = ?, updated_at = ?
    WHERE account_id = ?`).bind(name, sharing, pinned, Date.now(), id).run();
  if (Object.hasOwn(input, 'requestsOpen')) {
    await env.DB.prepare('UPDATE profiles SET requests_open = ? WHERE account_id = ?')
      .bind(input.requestsOpen ? 1 : 0, id).run();
  }
  // A name arrives, a handle follows: silently, and never as a reason to fail.
  const assigned = name ? await assignHandle(env, id, name) : null;
  const fresh = await profile(env, id);
  const requestsOpen = await readRequestsOpen(env, id);
  return json({ me: { ...meShape({ ...fresh, display_name: name, share_pins: sharing, top_friends: pinned }),
    ...(requestsOpen === undefined ? {} : { requestsOpen }) },
    ...(assigned?.assigned ? { handleAssigned: true } : {}) });
}

// The handle set endpoint: one conditional claim (see claimHandle). 400
// INVALID_HANDLE with a reason, 409 handle_unavailable with up to 3 free
// suggestions, 429 handle_cooldown with the date the cooldown ends. Taken,
// reserved, barred and held all answer 409 identically.
async function setHandle(request, env, id) {
  const input = await body(request);
  if (!input || typeof input.handle !== 'string') return json({ code: 'INVALID_BODY' }, 400);
  const own = await profile(env, id);
  const result = await claimHandle(env, id, input.handle, own.display_name);
  if (!result.ok) return json(result.body, result.status);
  const fresh = await profile(env, id);
  return json({ me: meShape(fresh), handle: result.handle });
}

async function createInvite(request, env, id) {
  const own = await profile(env, id);
  if (!own.display_name) return json({ code: 'NAME_REQUIRED' }, 409);
  await assignHandle(env, id, own.display_name);
  const now = Date.now();
  const token = tokenBytes();
  const hash = await tokenHash(token);
  const expiresAt = now + INVITE_LIFETIME;
  const inserted = await env.DB.prepare(`INSERT INTO friend_invites
    (token_hash, inviter_id, created_at, expires_at)
    SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM friend_invites
      WHERE inviter_id = ? AND used_at IS NULL AND expires_at > ?) < ?`)
    .bind(hash, id, now, expiresAt, id, now, INVITE_LIMIT).run();
  if (inserted.meta.changes !== 1) return json({ code: 'INVITE_LIMIT' }, 429);
  return json({ token, expiresAt });
}

async function personalInvite(env, id, { reset = false } = {}) {
  const own = await profile(env, id);
  if (!own.display_name) return json({ code: 'NAME_REQUIRED' }, 409);
  await assignHandle(env, id, own.display_name);
  const now = Date.now();
  if (reset) {
    const existing = await env.DB.prepare('SELECT updated_at FROM personal_invites WHERE account_id = ?').bind(id).first();
    if (!existing) return json({ code: 'PERSONAL_INVITE_NOT_FOUND' }, 404);
    // Keep a reset fresh even if two requests happen within one millisecond.
    const version = Math.max(now, Number(existing.updated_at) + 1);
    const token = await personalToken(env, id, version);
    const hash = await tokenHash(token);
    const changed = await env.DB.prepare(`UPDATE personal_invites SET token_hash = ?, updated_at = ?
      WHERE account_id = ?`).bind(hash, version, id).run();
    if (changed.meta.changes !== 1) return json({ code: 'PERSONAL_INVITE_NOT_FOUND' }, 404);
    return json({ token });
  }
  const existing = await env.DB.prepare('SELECT updated_at FROM personal_invites WHERE account_id = ?').bind(id).first();
  if (existing) return json({ token: await personalToken(env, id, existing.updated_at) });
  const token = await personalToken(env, id, now);
  const hash = await tokenHash(token);
  await env.DB.prepare(`INSERT OR IGNORE INTO personal_invites
    (account_id, token_hash, created_at, updated_at) VALUES (?, ?, ?, ?)`)
    .bind(id, hash, now, now).run();
  const row = await env.DB.prepare('SELECT updated_at FROM personal_invites WHERE account_id = ?').bind(id).first();
  return json({ token: await personalToken(env, id, row.updated_at) });
}

async function getPersonalInvite(request, env, id) { return personalInvite(env, id); }
async function resetPersonalInvite(request, env, id) { return personalInvite(env, id, { reset: true }); }

async function previewInvite(request, env, id) {
  const now = Date.now();
  if (!(await reserveAttempt(env, id, now))) return json({ code: 'RATE_LIMITED' }, 429);
  const input = await body(request);
  const invite = await validInvite(env, input?.token, now);
  if (!invite) return json({ code: 'INVITE_INVALID' }, 404);
  return json({ inviterName: invite.display_name, ...(invite.handle ? { inviterHandle: invite.handle } : {}) });
}

async function acceptInvite(request, env, id) {
  const now = Date.now();
  if (!(await reserveAttempt(env, id, now))) return json({ code: 'RATE_LIMITED' }, 429);
  const input = await body(request);
  const invite = await validInvite(env, input?.token, now);
  if (!invite) return json({ code: 'INVITE_INVALID' }, 404);
  if (invite.inviter_id === id) return json({ code: 'SELF_INVITE' }, 400);
  const own = await profile(env, id);
  if (!own.display_name) return json({ code: 'NAME_REQUIRED' }, 409);
  // Silent auto-assign: always succeeds, never blocks the accept.
  const assigned = await assignHandle(env, id, own.display_name);
  const handleFields = assigned?.handle ? { handle: assigned.handle, ...(assigned.assigned ? { handleAssigned: true } : {}) } : {};
  const existing = await env.DB.prepare(`SELECT created_at FROM friendships
    WHERE account_id = ? AND friend_id = ?`).bind(id, invite.inviter_id).first();
  if (existing) {
    if (invite.kind === 'personal') return json({ code: 'ALREADY_FRIENDS' }, 409);
    if (invite.kind === 'one_use') await env.DB.prepare(`UPDATE friend_invites SET used_by = ?, used_at = ?
      WHERE token_hash = ? AND used_at IS NULL`).bind(id, now, invite.token_hash).run();
    return json({ friend: {
      friendId: invite.inviter_id, displayName: invite.display_name, ...(invite.handle ? { handle: invite.handle } : {}), since: existing.created_at,
    }, ...handleFields });
  }
  const validSource = invite.kind === 'personal'
    ? 'SELECT 1 FROM personal_invites WHERE token_hash = ?'
    : 'SELECT 1 FROM friend_invites WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?';
  const sourceBinds = invite.kind === 'personal' ? [invite.token_hash] : [invite.token_hash, now];
  const statements = [
    env.DB.prepare(`INSERT INTO friendships (account_id, friend_id, created_at)
      SELECT ?, ?, ? WHERE EXISTS (${validSource})
      AND (SELECT COUNT(*) FROM friendships WHERE account_id = ?) < ?
      AND (SELECT COUNT(*) FROM friendships WHERE account_id = ?) < ?`)
      .bind(id, invite.inviter_id, now, ...sourceBinds,
        id, FRIEND_LIMIT, invite.inviter_id, FRIEND_LIMIT),
    env.DB.prepare(`INSERT INTO friendships (account_id, friend_id, created_at)
      SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM friendships
        WHERE account_id = ? AND friend_id = ? AND created_at = ?)`)
      .bind(invite.inviter_id, id, now, id, invite.inviter_id, now),
  ];
  if (invite.kind === 'one_use') statements.push(env.DB.prepare(`UPDATE friend_invites SET used_by = ?, used_at = ?
      WHERE token_hash = ? AND used_at IS NULL AND EXISTS
        (SELECT 1 FROM friendships WHERE account_id = ? AND friend_id = ? AND created_at = ?)`)
      .bind(id, now, invite.token_hash, id, invite.inviter_id, now),
  );
  statements.push(
    env.DB.prepare(`INSERT OR IGNORE INTO referral_credits (invitee_id, inviter_id, status, created_at)
      SELECT ?, ?, 'pending', ? WHERE EXISTS
        (SELECT 1 FROM friendships WHERE account_id = ? AND friend_id = ? AND created_at = ?)`)
      .bind(id, invite.inviter_id, now, id, invite.inviter_id, now),
  );
  const results = await env.DB.batch(statements);
  const created = results[0].meta.changes === 1;
  if (!created) {
    const stillValid = await validInvite(env, input.token, now);
    return stillValid
      ? json({ code: 'FRIEND_LIMIT' }, 409)
      : json({ code: 'INVITE_INVALID' }, 404);
  }
  return json({ friend: {
    friendId: invite.inviter_id, displayName: invite.display_name, ...(invite.handle ? { handle: invite.handle } : {}), since: now,
  }, ...handleFields });
}

async function removeFriend(request, env, id) {
  const input = await body(request);
  const friendId = typeof input?.friendId === 'string' ? input.friendId : '';
  await env.DB.batch([
    env.DB.prepare('DELETE FROM friendships WHERE account_id = ? AND friend_id = ?').bind(id, friendId),
    env.DB.prepare('DELETE FROM friendships WHERE account_id = ? AND friend_id = ?').bind(friendId, id),
  ]);
  return new Response(null, { status: 204 });
}

// A pack opening, submitted by the client at the tear with the pack's own
// minted id. The ledger insert is the whole award: exactly-once per pack
// id, 5 XP, totals and levels keep deriving from the ledger sum.
async function submitPackOpen(request, env, id) {
  const input = await body(request);
  if (typeof input?.packId !== 'string' || input.packId.length > 80 || !PACK_ID_PATTERN.test(input.packId)) {
    return json({ code: 'INVALID_PACK_ID' }, 400);
  }
  await profile(env, id);
  const awarded = await processPackOpen(env, id, input.packId);
  return json({ awarded, amount: awarded ? PACK_OPEN_XP : 0 });
}

async function submitGuess(request, env, id) {
  const input = await body(request);
  const now = Date.now();
  if (!validDate(input?.date, now)) return json({ code: 'INVALID_DAILY_DATE' }, 400);
  if (!validGuessCoordinates(input)) return json({ code: 'INVALID_GUESS' }, 400);
  const lat = Math.round(input.guess.lat * 10000) / 10000;
  const lng = Math.round(input.guess.lng * 10000) / 10000;
  await profile(env, id);
  const manifest = await dailyManifest(env, input.date);
  const answer = manifest[input.slot];
  const canonical = answer?.location_id === input.locationId ? scoreGuess(input.guess, answer, input.date) : null;
  const statements = [];
  if (validLegacyGuess(input)) {
    statements.push(env.DB.prepare(`INSERT INTO daily_guesses
      (account_id, date, slot, location_id, lat, lng, distance_km, score, device_id, submitted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
      .bind(id, input.date, input.slot, input.locationId, lat, lng,
        input.distanceKm, input.score, input.deviceId, now));
  }
  if (canonical) {
    statements.push(env.DB.prepare(`INSERT OR IGNORE INTO canonical_daily_rounds
      (account_id, daily_date, slot, location_id, guess_lat, guess_lng, distance_km, score,
       country, continent, submitted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, input.date, input.slot, answer.location_id, input.guess.lat, input.guess.lng,
        canonical.distance, canonical.score, answer.country, answer.continent, now));
    statements.push(env.DB.prepare(`INSERT OR IGNORE INTO canonical_daily_completions
      (account_id, daily_date, total_score, completed_at)
      SELECT account_id, daily_date, SUM(score), ? FROM canonical_daily_rounds
      WHERE account_id = ? AND daily_date = ?
      GROUP BY account_id, daily_date HAVING COUNT(*) = 5 AND COUNT(DISTINCT slot) = 5`)
      .bind(now, id, input.date));
    statements.push(pinBestStatement(env, id, input.date, input.slot, now));
  }
  if (statements.length) await env.DB.batch(statements);
  // This is intentionally after the canonical completion insert.  Every write
  // below is keyed by account/date, so retries and a second device are safe.
  const progressionAward = canonical ? await processCompletion(env, id, input.date, now) : null;
  if (canonical) await processReferralPayout(env, id, now);
  const best = await readPlaceBest(env, id, 'pin', answer?.location_id || input.locationId);
  if (!validLegacyGuess(input)) return json({ canonical: Boolean(canonical), ...(best ? { best } : {}) });
  const stored = await env.DB.prepare(`SELECT date, slot, location_id, lat, lng, submitted_at
    FROM daily_guesses WHERE account_id = ? AND date = ? AND location_id = ?`)
    .bind(id, input.date, input.locationId).first();
  if (!stored) return json({ code: 'SLOT_CONFLICT' }, 409);
  const location = (await pins(env, id, input.date, input.locationId))[input.locationId];
  const friends = location?.friends || [];
  const output = { stored: storedShape(stored), friends, ...(best ? { best } : {}), ...(progressionAward ? { progressionAward } : {}) };
  if (stored.slot !== input.slot || stored.lat !== lat || stored.lng !== lng) {
    return json({ code: 'GUESS_LOCKED', ...output }, 409);
  }
  return json(output);
}

async function getProgression(request, env, id) {
  return json(await progressionProfile(env, id));
}

async function getFriendProgression(request, env, id) {
  const friendId = new URL(request.url).searchParams.get('friendId') || '';
  const relation = await env.DB.prepare('SELECT 1 FROM friendships WHERE account_id = ? AND friend_id = ?')
    .bind(id, friendId).first();
  if (!relation) return json({ code: 'NOT_FOUND' }, 404);
  const profile = await progressionProfile(env, friendId);
  const earned = new Set(profile.achievements.map(({ id: achievementId }) => achievementId));
  return json({
    displayName: profile.displayName, ...(profile.handle ? { handle: profile.handle } : {}), level: profile.level, stats: profile.stats,
    loadout: profile.loadout,
    achievements: profile.achievements,
    achievementDefinitions: profile.achievementDefinitions.filter(({ id: achievementId }) => earned.has(achievementId)).map(({ id: achievementId, category, name, reward, communityPercentage }) => ({ id: achievementId, category, name, reward, ...(communityPercentage ? { communityPercentage } : {}) })),
  });
}

async function updateLoadout(request, env, id) {
  const input = await body(request);
  if (!input || typeof input !== 'object') return json({ code: 'INVALID_LOADOUT' }, 400);
  const profile = await progressionProfile(env, id);
  const earned = new Set(profile.achievements.flatMap(({ id }) => {
    const definition = profile.achievementDefinitions.find((item) => item.id === id);
    return definition?.reward ? [definition.reward] : [];
  }));
  if (profile.achievements.some(({ id: achievementId }) => achievementId === 'sharp-eye')) earned.add('outline:ink-lime');
  if (profile.achievements.some(({ id: achievementId }) => achievementId === 'around-the-world')) earned.add('outline:ink-red');
  const titleId = input.titleId || profile.loadout.titleId;
  const cardId = normalizeBannerId(input.cardId || profile.loadout.cardId);
  const outlineId = normalizeOutlineId(input.outlineId || profile.loadout.outlineId);
  const earnedIds = new Set(profile.achievements.map(({ id }) => id));
  const avatar = validateSeal(input.avatar || profile.loadout.avatar, earnedIds, profile.level);
  const levelTwoTitle = profile.loadout.levelTwoTitle || (profile.level >= 2 && ['window-seat', 'aisle-seat'].includes(titleId) ? titleId : null);
  if (typeof titleId !== 'string' || typeof cardId !== 'string' || !avatar
    || !ownsIdentity('title', titleId, profile.level, earned, levelTwoTitle)
    || !ownsIdentity('card', cardId, profile.level, earned) || !ownsIdentity('outline', outlineId, profile.level, earned)) return json({ code: 'UNOWNED_COSMETIC' }, 403);
  await env.DB.prepare(`INSERT INTO profile_loadouts (account_id, title_id, card_id, outline_id, avatar_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET title_id = excluded.title_id,
    card_id = excluded.card_id, outline_id = excluded.outline_id, avatar_json = excluded.avatar_json, updated_at = excluded.updated_at`)
    .bind(id, titleId, cardId, outlineId, JSON.stringify(avatar || DEFAULT_SEAL), Date.now()).run();
  if (levelTwoTitle) await env.DB.prepare('INSERT OR IGNORE INTO level_two_title_choices (account_id, title_id) VALUES (?, ?)').bind(id, levelTwoTitle).run();
  return json({ loadout: { titleId, cardId, outlineId, avatar } });
}

// The day-level spoiler rule, enforced here and not only in the client: a
// friend's result for date D is returned only when the requesting viewer has
// a finished result for D themselves. `scope=day` asks for whole-day totals
// (the results card's yesterday group and the Friends page line); without it
// the route keeps its round-by-round reveal behaviour, which is already gated
// per location on the viewer's own guess (PINS_SQL starts from the viewer's rows).
const PIN_DAY_FRIENDS_SQL = `SELECT f.friend_id, p.display_name, p.handle, c.total_score, c.completed_at
FROM friendships f
JOIN profiles p ON p.account_id = f.friend_id AND p.share_pins = 1
JOIN canonical_daily_completions c ON c.account_id = f.friend_id AND c.daily_date = ?
WHERE f.account_id = ?
  AND EXISTS (SELECT 1 FROM profiles own WHERE own.account_id = f.account_id AND own.share_pins = 1)
ORDER BY c.total_score DESC, c.completed_at, f.friend_id`;

async function pinDay(env, id, date) {
  const mine = await env.DB.prepare(`SELECT total_score, completed_at FROM canonical_daily_completions
    WHERE account_id = ? AND daily_date = ?`).bind(id, date).first();
  if (!mine) return { date, finished: false, you: null, friends: [] };
  const rows = await env.DB.prepare(PIN_DAY_FRIENDS_SQL).bind(date, id).all();
  return {
    date, finished: true,
    you: { total: mine.total_score, completedAt: mine.completed_at },
    friends: (rows.results || []).map((row) => ({
      friendId: row.friend_id, displayName: row.display_name,
      ...(row.handle ? { handle: row.handle } : {}),
      total: row.total_score, completedAt: row.completed_at,
    })),
  };
}

async function getDailyFriends(request, env, id) {
  const params = new URL(request.url).searchParams;
  const date = params.get('date');
  if (!validDate(date, Date.now())) return json({ code: 'INVALID_DAILY_DATE' }, 400);
  if (params.get('scope') === 'day') return json({ day: await pinDay(env, id, date) });
  const locations = await pins(env, id, date);
  const locationIds = (await dailyManifest(env, date)).map((entry) => entry.location_id);
  const bests = await readPlaceBests(env, id, 'pin', locationIds);
  return json({ date, locations, bests });
}

export async function handleFriends(request, env, auth) {
  const id = await accountId(auth, request);
  if (!id) return json({ code: 'UNAUTHORIZED' }, 401);
  const { pathname } = new URL(request.url);
  if (pathname === '/v1/friends' && request.method === 'GET') return listFriends(request, env, id);
  if (pathname === '/v1/friends/profile' && request.method === 'POST') return updateProfile(request, env, id);
  if (pathname === '/v1/friends/handle' && request.method === 'POST') return setHandle(request, env, id);
  if (pathname === '/v1/friends/invites' && request.method === 'POST') return createInvite(request, env, id);
  if (pathname === '/v1/friends/personal-invite' && request.method === 'POST') return getPersonalInvite(request, env, id);
  if (pathname === '/v1/friends/personal-invite/reset' && request.method === 'POST') return resetPersonalInvite(request, env, id);
  if (pathname === '/v1/friends/invites/preview' && request.method === 'POST') return previewInvite(request, env, id);
  if (pathname === '/v1/friends/invites/accept' && request.method === 'POST') return acceptInvite(request, env, id);
  if (pathname === '/v1/friends/remove' && request.method === 'POST') return removeFriend(request, env, id);
  const requestRoute = handleRequestRoutes(pathname, request.method, request, env, id);
  if (requestRoute) return requestRoute;
  if (pathname === '/v1/daily/guesses' && request.method === 'POST') return submitGuess(request, env, id);
  if (pathname === '/v1/pack/open' && request.method === 'POST') return submitPackOpen(request, env, id);
  if (pathname === '/v1/daily/friends' && request.method === 'GET') return getDailyFriends(request, env, id);
  if (pathname === '/v1/daily/draw/session' && request.method === 'POST') return writeDrawSession(request, env, id);
  if (pathname === '/v1/daily/draw/session' && request.method === 'GET') return getDrawSession(request, env, id);
  if (pathname === '/v1/daily/draw/sessions' && request.method === 'GET') return listDrawSessions(env, id);
  if (pathname === '/v1/daily/draw/friend-round' && request.method === 'GET') return getFriendDrawRound(request, env, id);
  if (pathname === '/v1/daily/draw/friends' && request.method === 'GET') return getDailyDrawFriends(request, env, id);
  if (pathname === '/v1/progression' && request.method === 'GET') return getProgression(request, env, id);
  if (pathname === '/v1/progression/friend' && request.method === 'GET') return getFriendProgression(request, env, id);
  if (pathname === '/v1/progression/loadout' && request.method === 'POST') return updateLoadout(request, env, id);
  return json({ code: 'NOT_FOUND' }, 404);
}
