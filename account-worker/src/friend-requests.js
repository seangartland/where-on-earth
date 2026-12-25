// Friend search and friend requests. friendships stays the only source of
// truth for being friends; friend_requests only holds the asking. Search is an
// exact match through the folded handle key (see handles.js lookupKey), and
// every hidden case answers the same bytes, in the same time.
import { identitySeal } from './progression.js';
import { lookupKey } from './handles.js';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
export const FRIEND_LIMIT = 50;
export const REQUEST_LIFETIME = 30 * DAY;
export const REQUEST_COOLDOWN = 30 * DAY;
export const OUTGOING_LIMIT = 20;
const INCOMING_SHOWN = 50;
const LOOKUP_HOUR_LIMIT = 20;
const LOOKUP_DAY_LIMIT = 60;
const LOOKUP_IP_HOUR_LIMIT = 120;
const LOOKUP_FLOOR_MS = 250;
const TARGET_LIFETIME = 15 * 60 * 1000;
const LOOKUP_PRUNE_AGE = 2 * DAY;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json' },
});
const NOT_FOUND_BODY = '{"result":null}';
const hiddenResponse = () => new Response(NOT_FOUND_BODY, { status: 200, headers: { 'content-type': 'application/json' } });

async function body(request) {
  try { return await request.json(); } catch { return null; }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const pairKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);

function b64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(text) {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function requestId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return b64url(bytes);
}

async function derivedKey(env, purpose, usage, algorithm) {
  const secret = new TextEncoder().encode(`${purpose}:${env.BETTER_AUTH_SECRET}`);
  const material = await crypto.subtle.digest('SHA-256', secret);
  return crypto.subtle.importKey('raw', material, algorithm, false, usage);
}

// The opaque signed target: AES-GCM over { caller, target, expiry }, so a
// stranger's account id never reaches the client in the clear, the token is
// useless to anyone but the caller, and it dies in 15 minutes.
async function mintTarget(env, callerId, targetId, now) {
  const key = await derivedKey(env, 'lookup-target', ['encrypt'], { name: 'AES-GCM' });
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plain = new TextEncoder().encode(JSON.stringify([callerId, targetId, now + TARGET_LIFETIME]));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv); out.set(sealed, iv.length);
  return b64url(out);
}

async function openTarget(env, callerId, token, now) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,400}$/.test(token)) return null;
  try {
    const bytes = unb64url(token);
    const key = await derivedKey(env, 'lookup-target', ['decrypt'], { name: 'AES-GCM' });
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
    const [caller, target, expires] = JSON.parse(new TextDecoder().decode(plain));
    if (caller !== callerId || typeof target !== 'string' || !(expires > now)) return null;
    return target;
  } catch { return null; }
}

async function ipBucket(env, request) {
  const ip = request.headers.get('cf-connecting-ip');
  if (!ip) return null;
  const key = await derivedKey(env, 'lookup-ip', ['sign'], { name: 'HMAC', hash: 'SHA-256' });
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ip)));
  return `ip:${[...signature.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

// Conditional insert, the same pattern reserveAttempt uses. Every lookup writes
// before it reads, on every path, hits and misses alike.
async function reserveLookup(env, bucket, now, windows) {
  const checks = windows.map(() => '(SELECT COUNT(*) FROM lookup_events WHERE bucket = ? AND created_at > ?) < ?').join(' AND ');
  const binds = windows.flatMap(([span, limit]) => [bucket, now - span, limit]);
  const result = await env.DB.prepare(`INSERT INTO lookup_events (bucket, created_at)
    SELECT ?, ? WHERE ${checks}`).bind(bucket, now, ...binds).run();
  if (result.meta.changes === 1) return null;
  // Full window: the slot frees when the oldest event in it ages out.
  let retryAt = now;
  for (const [span, limit] of windows) {
    const row = await env.DB.prepare(`SELECT MIN(created_at) AS oldest, COUNT(*) AS count FROM lookup_events
      WHERE bucket = ? AND created_at > ?`).bind(bucket, now - span).first();
    if (Number(row?.count) >= limit && row.oldest != null) retryAt = Math.max(retryAt, Number(row.oldest) + span);
  }
  return retryAt;
}

function seal(accountId, row) {
  const earned = new Set((row.achievement_ids || '').split(',').filter(Boolean));
  const built = identitySeal(accountId, row.avatar_json, row.outline_id, earned);
  return { disc: built.disc, initials: built.initials };
}

// One statement, the same shape for every input. Every relation is computed in
// scalar subqueries; whether to show the result is decided in JS afterwards.
const LOOKUP_SQL = `SELECT p.account_id, p.display_name, p.handle, p.requests_open,
  l.avatar_json, l.outline_id,
  (SELECT GROUP_CONCAT(achievement_id) FROM user_achievements a WHERE a.account_id = p.account_id) AS achievement_ids,
  EXISTS (SELECT 1 FROM friendships f WHERE f.account_id = ? AND f.friend_id = p.account_id) AS is_friend,
  EXISTS (SELECT 1 FROM friend_requests r WHERE r.from_id = p.account_id AND r.to_id = ?
    AND r.status = 'pending' AND r.expires_at > ?) AS incoming,
  EXISTS (SELECT 1 FROM friend_requests r WHERE r.from_id = ? AND r.to_id = p.account_id
    AND r.status IN ('pending', 'declined') AND r.expires_at > ?) AS outgoing,
  (SELECT MAX(r.expires_at) FROM friend_requests r WHERE r.from_id = ? AND r.to_id = p.account_id
    AND r.status != 'accepted') AS last_expiry,
  (SELECT COUNT(*) FROM friend_requests r WHERE r.from_id = ?
    AND r.status IN ('pending', 'declined') AND r.expires_at > ?) AS out_count,
  (SELECT COUNT(*) FROM friendships f WHERE f.account_id = ?) AS friend_count
FROM handle_claims c
JOIN profiles p ON p.account_id = c.account_id AND p.handle_key = c.handle_key
LEFT JOIN profile_loadouts l ON l.account_id = p.account_id
WHERE c.handle_key = ? AND c.kind = 'active'`;

async function lookupRow(env, me, key, now) {
  return env.DB.prepare(LOOKUP_SQL).bind(me, me, now, me, now, me, me, now, me, key).first();
}

async function lookup(request, env, me) {
  const started = Date.now();
  const floor = async (response) => {
    const wait = LOOKUP_FLOOR_MS - (Date.now() - started);
    if (wait > 0) await sleep(wait);
    return response;
  };
  const input = await body(request);
  if (!input || typeof input.handle !== 'string') return json({ code: 'INVALID_BODY' }, 400);
  const now = Date.now();
  const limited = await reserveLookup(env, `a:${me}`, now, [[HOUR, LOOKUP_HOUR_LIMIT], [DAY, LOOKUP_DAY_LIMIT]]);
  if (limited !== null) return floor(json({ code: 'LOOKUP_LIMIT', retryAt: limited }, 429));
  const bucket = await ipBucket(env, request);
  if (bucket) {
    const ipLimited = await reserveLookup(env, bucket, now, [[HOUR, LOOKUP_IP_HOUR_LIMIT]]);
    if (ipLimited !== null) return floor(json({ code: 'LOOKUP_LIMIT', retryAt: ipLimited }, 429));
  }
  const row = await lookupRow(env, me, lookupKey(input.handle), now);
  if (!row || !row.display_name || !row.handle) return floor(hiddenResponse());
  const base = { displayName: row.display_name, handle: row.handle, seal: seal(row.account_id, row) };
  if (row.account_id === me) return floor(json({ result: { ...base, relation: 'self' } }));
  if (row.is_friend) return floor(json({ result: { ...base, relation: 'friend', friendId: row.account_id } }));
  if (row.requests_open !== 1) return floor(hiddenResponse());
  const target = async () => ({ target: await mintTarget(env, me, row.account_id, now) });
  if (row.incoming) return floor(json({ result: { ...base, relation: 'incoming', ...(await target()) } }));
  if (row.outgoing) return floor(json({ result: { ...base, relation: 'outgoing' } }));
  const cooldownEnds = row.last_expiry == null ? 0 : Number(row.last_expiry) + REQUEST_COOLDOWN;
  if (cooldownEnds > now) return floor(json({ result: { ...base, relation: 'cooldown', retryAt: cooldownEnds } }));
  if (Number(row.friend_count) >= FRIEND_LIMIT) return floor(json({ result: { ...base, relation: 'friend_cap' } }));
  if (Number(row.out_count) >= OUTGOING_LIMIT) return floor(json({ result: { ...base, relation: 'outgoing_cap' } }));
  return floor(json({ result: { ...base, relation: 'none', ...(await target()) } }));
}

const isConstraintError = (error) => /UNIQUE|constraint/i.test(String(error?.message || error));

const PROFILE_SEAL_SQL = `SELECT p.account_id, p.display_name, p.handle, l.avatar_json, l.outline_id,
  (SELECT GROUP_CONCAT(achievement_id) FROM user_achievements a WHERE a.account_id = p.account_id) AS achievement_ids`;

function rowShape(row) {
  return {
    requestId: row.id, displayName: row.display_name, handle: row.handle,
    seal: seal(row.account_id, row), sentAt: row.created_at,
  };
}

// One batch, the same shape as acceptInvite. A declined row can still be
// accepted until it expires: the sender's ask still stands. No referral credit
// is ever written here.
async function acceptRow(env, row, now) {
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE friend_requests SET status = 'accepted', responded_at = ?
      WHERE id = ? AND to_id = ? AND status IN ('pending', 'declined') AND expires_at > ?
      AND (SELECT COUNT(*) FROM friendships WHERE account_id = ?) < ?
      AND (SELECT COUNT(*) FROM friendships WHERE account_id = ?) < ?`)
      .bind(now, row.id, row.to_id, now, row.to_id, FRIEND_LIMIT, row.from_id, FRIEND_LIMIT),
    env.DB.prepare(`INSERT OR IGNORE INTO friendships (account_id, friend_id, created_at)
      SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM friend_requests
        WHERE id = ? AND status = 'accepted' AND responded_at = ?)`)
      .bind(row.to_id, row.from_id, now, row.id, now),
    env.DB.prepare(`INSERT OR IGNORE INTO friendships (account_id, friend_id, created_at)
      SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM friend_requests
        WHERE id = ? AND status = 'accepted' AND responded_at = ?)`)
      .bind(row.from_id, row.to_id, now, row.id, now),
  ]);
  if (results[0].meta.changes === 1) return 'accepted';
  const fresh = await env.DB.prepare(`SELECT status, expires_at FROM friend_requests WHERE id = ?`).bind(row.id).first();
  if (fresh && ['pending', 'declined'].includes(fresh.status) && fresh.expires_at > now) return 'limit';
  return 'gone';
}

async function acceptedFriend(env, me, otherId, now) {
  const row = await env.DB.prepare(`SELECT p.display_name, p.handle, f.created_at FROM profiles p
    JOIN friendships f ON f.account_id = ? AND f.friend_id = p.account_id WHERE p.account_id = ?`)
    .bind(me, otherId).first();
  return { friendId: otherId, displayName: row?.display_name || null,
    ...(row?.handle ? { handle: row.handle } : {}), since: row?.created_at || now };
}

async function sendRequest(request, env, me) {
  const input = await body(request);
  const now = Date.now();
  const targetId = await openTarget(env, me, input?.target, now);
  if (!targetId) return json({ code: 'TARGET_INVALID' }, 404);
  if (targetId === me) return json({ code: 'SELF_REQUEST' }, 400);
  const target = await env.DB.prepare(`${PROFILE_SEAL_SQL}, p.requests_open
    FROM profiles p LEFT JOIN profile_loadouts l ON l.account_id = p.account_id
    WHERE p.account_id = ?`).bind(targetId).first();
  if (!target || !target.display_name || !target.handle) return json({ code: 'TARGET_INVALID' }, 404);
  const pair = pairKey(me, targetId);
  const friends = await env.DB.prepare('SELECT 1 FROM friendships WHERE account_id = ? AND friend_id = ?')
    .bind(me, targetId).first();
  if (friends) {
    // Became friends another way while a request was open: it is moot now.
    await env.DB.prepare(`UPDATE friend_requests SET status = 'accepted', responded_at = ?
      WHERE pair_key = ? AND status = 'pending'`).bind(now, pair).run();
    return json({ code: 'ALREADY_FRIENDS' }, 409);
  }
  if (target.requests_open !== 1) return json({ code: 'TARGET_INVALID' }, 404);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    // Lazy expiry: a stale pending row never blocks the unique index.
    await env.DB.prepare(`UPDATE friend_requests SET status = 'expired'
      WHERE pair_key = ? AND status = 'pending' AND expires_at <= ?`).bind(pair, now).run();
    const incoming = await env.DB.prepare(`SELECT id, from_id, to_id FROM friend_requests
      WHERE from_id = ? AND to_id = ? AND status IN ('pending', 'declined') AND expires_at > ?
      ORDER BY created_at DESC LIMIT 1`).bind(targetId, me, now).first();
    if (incoming) {
      const outcome = await acceptRow(env, incoming, now);
      if (outcome === 'accepted') return json({ status: 'friends', friend: await acceptedFriend(env, me, targetId, now) });
      return outcome === 'limit' ? json({ code: 'FRIEND_LIMIT' }, 409) : json({ code: 'TARGET_INVALID' }, 404);
    }
    const outgoing = await env.DB.prepare(`SELECT id, created_at FROM friend_requests
      WHERE from_id = ? AND to_id = ? AND status IN ('pending', 'declined') AND expires_at > ?
      ORDER BY created_at DESC LIMIT 1`).bind(me, targetId, now).first();
    if (outgoing) {
      return json({ status: 'sent', request: rowShape({ ...outgoing, ...target }) });
    }
    const last = await env.DB.prepare(`SELECT MAX(expires_at) AS expiry FROM friend_requests
      WHERE from_id = ? AND to_id = ? AND status != 'accepted'`).bind(me, targetId).first();
    const cooldownEnds = last?.expiry == null ? 0 : Number(last.expiry) + REQUEST_COOLDOWN;
    if (cooldownEnds > now) return json({ code: 'REQUEST_COOLDOWN', retryAt: cooldownEnds }, 429);
    const counts = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM friendships WHERE account_id = ?) AS friends,
      (SELECT COUNT(*) FROM friend_requests WHERE from_id = ?
        AND status IN ('pending', 'declined') AND expires_at > ?) AS outgoing`).bind(me, me, now).first();
    if (Number(counts.friends) >= FRIEND_LIMIT) return json({ code: 'FRIEND_LIMIT' }, 409);
    if (Number(counts.outgoing) >= OUTGOING_LIMIT) return json({ code: 'REQUEST_LIMIT' }, 409);
    const id = requestId();
    try {
      const inserted = await env.DB.prepare(`INSERT INTO friend_requests
        (id, from_id, to_id, pair_key, status, source, created_at, expires_at)
        SELECT ?, ?, ?, ?, 'pending', 'handle', ?, ?
        WHERE (SELECT COUNT(*) FROM friend_requests WHERE from_id = ?
          AND status IN ('pending', 'declined') AND expires_at > ?) < ?
        AND (SELECT COUNT(*) FROM friendships WHERE account_id = ?) < ?`)
        .bind(id, me, targetId, pair, now, now + REQUEST_LIFETIME, me, now, OUTGOING_LIMIT, me, FRIEND_LIMIT).run();
      if (inserted.meta.changes === 1) {
        return json({ status: 'sent', request: rowShape({ id, created_at: now, ...target }) });
      }
      return json({ code: 'REQUEST_LIMIT' }, 409);
    } catch (error) {
      // Two players requesting each other in the same instant: the other row
      // won the pair's unique slot, so go round again down the mutual path.
      if (!isConstraintError(error)) throw error;
    }
  }
  return json({ code: 'TARGET_INVALID' }, 404);
}

async function ownedRequest(env, id, requestIdValue, column) {
  if (typeof requestIdValue !== 'string' || !requestIdValue) return null;
  return env.DB.prepare(`SELECT id, from_id, to_id FROM friend_requests WHERE id = ? AND ${column} = ?`)
    .bind(requestIdValue, id).first();
}

async function acceptRequest(request, env, me) {
  const input = await body(request);
  const now = Date.now();
  const row = await ownedRequest(env, me, input?.requestId, 'to_id');
  if (!row) return json({ code: 'REQUEST_GONE' }, 404);
  const outcome = await acceptRow(env, row, now);
  if (outcome === 'limit') return json({ code: 'FRIEND_LIMIT' }, 409);
  if (outcome !== 'accepted') return json({ code: 'REQUEST_GONE' }, 404);
  return json({ friend: await acceptedFriend(env, me, row.from_id, now) });
}

// Silent: the sender's view does not change until the normal expiry.
async function declineRequest(request, env, me) {
  const input = await body(request);
  const now = Date.now();
  if (typeof input?.requestId !== 'string') return json({ code: 'REQUEST_GONE' }, 404);
  const result = await env.DB.prepare(`UPDATE friend_requests SET status = 'declined', responded_at = ?
    WHERE id = ? AND to_id = ? AND status = 'pending' AND expires_at > ?`)
    .bind(now, input.requestId, me, now).run();
  return result.meta.changes === 1 ? new Response(null, { status: 204 }) : json({ code: 'REQUEST_GONE' }, 404);
}

// Works on pending and silently declined rows alike, so the sender learns
// nothing. The cooldown that follows is the same date as for any other ending.
async function cancelRequest(request, env, me) {
  const input = await body(request);
  const now = Date.now();
  if (typeof input?.requestId !== 'string') return json({ code: 'REQUEST_GONE' }, 404);
  const result = await env.DB.prepare(`UPDATE friend_requests SET status = 'cancelled', responded_at = ?
    WHERE id = ? AND from_id = ? AND status IN ('pending', 'declined') AND expires_at > ?`)
    .bind(now, input.requestId, me, now).run();
  return result.meta.changes === 1 ? new Response(null, { status: 204 }) : json({ code: 'REQUEST_GONE' }, 404);
}

async function markSeen(request, env, me) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(`UPDATE friend_requests SET seen_at = ? WHERE to_id = ? AND status = 'pending'
      AND seen_at IS NULL AND expires_at > ?`).bind(now, me, now),
    env.DB.prepare(`UPDATE friend_requests SET accept_seen_at = ? WHERE from_id = ? AND status = 'accepted'
      AND accept_seen_at IS NULL`).bind(now, me),
  ]);
  return new Response(null, { status: 204 });
}

const UNSEEN_SQL = `SELECT
  (SELECT COUNT(*) FROM friend_requests r WHERE r.to_id = ? AND r.status = 'pending' AND r.seen_at IS NULL
    AND r.expires_at > ?
    AND NOT EXISTS (SELECT 1 FROM friendships f WHERE f.account_id = r.to_id AND f.friend_id = r.from_id)) AS incoming,
  (SELECT COUNT(*) FROM friend_requests r WHERE r.from_id = ? AND r.status = 'accepted'
    AND r.accept_seen_at IS NULL) AS accepted`;

async function summary(request, env, me) {
  const row = await env.DB.prepare(UNSEEN_SQL).bind(me, Date.now(), me).first();
  return json({ unseen: (Number(row?.incoming) || 0) + (Number(row?.accepted) || 0) });
}

// The additive part of GET /v1/friends. Returns null when the 0019 tables are
// not there yet, so the worker can be deployed before the schema is applied.
export async function requestsPayload(env, me, now = Date.now()) {
  try {
    const listed = (rows) => (rows.results || []).filter((row) => row.handle && row.display_name);
    const incoming = await env.DB.prepare(`SELECT r.id, r.created_at, p.account_id, p.display_name, p.handle,
      l.avatar_json, l.outline_id,
      (SELECT GROUP_CONCAT(achievement_id) FROM user_achievements a WHERE a.account_id = p.account_id) AS achievement_ids
      FROM friend_requests r JOIN profiles p ON p.account_id = r.from_id
      LEFT JOIN profile_loadouts l ON l.account_id = p.account_id
      WHERE r.to_id = ? AND r.status = 'pending' AND r.expires_at > ?
        AND NOT EXISTS (SELECT 1 FROM friendships f WHERE f.account_id = r.to_id AND f.friend_id = r.from_id)
      ORDER BY r.created_at DESC, r.id LIMIT ?`).bind(me, now, INCOMING_SHOWN).all();
    // Pending and silently declined rows are one list, in one shape.
    const outgoing = await env.DB.prepare(`SELECT r.id, r.created_at, p.account_id, p.display_name, p.handle,
      l.avatar_json, l.outline_id,
      (SELECT GROUP_CONCAT(achievement_id) FROM user_achievements a WHERE a.account_id = p.account_id) AS achievement_ids
      FROM friend_requests r JOIN profiles p ON p.account_id = r.to_id
      LEFT JOIN profile_loadouts l ON l.account_id = p.account_id
      WHERE r.from_id = ? AND r.status IN ('pending', 'declined') AND r.expires_at > ?
        AND NOT EXISTS (SELECT 1 FROM friendships f WHERE f.account_id = r.from_id AND f.friend_id = r.to_id)
      ORDER BY r.created_at DESC, r.id`).bind(me, now).all();
    const accepted = await env.DB.prepare(`SELECT p.account_id, p.display_name, p.handle
      FROM friend_requests r JOIN profiles p ON p.account_id = r.to_id
      WHERE r.from_id = ? AND r.status = 'accepted' AND r.accept_seen_at IS NULL
      ORDER BY r.responded_at DESC`).bind(me).all();
    const unseen = await env.DB.prepare(UNSEEN_SQL).bind(me, now, me).first();
    return {
      incoming: listed(incoming).map(rowShape),
      outgoing: listed(outgoing).map(rowShape),
      accepted: listed(accepted).map((row) => ({ friendId: row.account_id, displayName: row.display_name, handle: row.handle })),
      unseen: (Number(unseen?.incoming) || 0) + (Number(unseen?.accepted) || 0),
    };
  } catch (error) {
    if (/no such (table|column)/i.test(String(error?.message || error))) return null;
    throw error;
  }
}

// undefined when the column is not there yet (schema not applied).
export async function readRequestsOpen(env, me) {
  try {
    const row = await env.DB.prepare('SELECT requests_open FROM profiles WHERE account_id = ?').bind(me).first();
    return row ? row.requests_open === 1 : undefined;
  } catch (error) {
    if (/no such column/i.test(String(error?.message || error))) return undefined;
    throw error;
  }
}

export async function pruneFriendRequests(env, nowMs = Date.now()) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM lookup_events WHERE created_at < ?').bind(nowMs - LOOKUP_PRUNE_AGE),
    env.DB.prepare('DELETE FROM friend_requests WHERE expires_at < ?').bind(nowMs - REQUEST_COOLDOWN),
  ]);
}

export function handleRequestRoutes(pathname, method, request, env, me) {
  if (pathname === '/v1/friends/lookup' && method === 'POST') return lookup(request, env, me);
  if (pathname === '/v1/friends/requests' && method === 'POST') return sendRequest(request, env, me);
  if (pathname === '/v1/friends/requests/accept' && method === 'POST') return acceptRequest(request, env, me);
  if (pathname === '/v1/friends/requests/decline' && method === 'POST') return declineRequest(request, env, me);
  if (pathname === '/v1/friends/requests/cancel' && method === 'POST') return cancelRequest(request, env, me);
  if (pathname === '/v1/friends/requests/seen' && method === 'POST') return markSeen(request, env, me);
  if (pathname === '/v1/friends/requests/summary' && method === 'GET') return summary(request, env, me);
  return null;
}
