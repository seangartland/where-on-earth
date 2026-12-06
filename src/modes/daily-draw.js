import { accountApi } from '../account/api.js';
import { readAccountSession, isSignedIn } from '../account/session.js';

export function sketchState(session) {
  const rounds = Array.isArray(session?.rounds) ? session.rounds : [];
  const completed = Boolean(session?.completedAt || session?.completed_at || session?.completed);
  const total = Number(session?.total ?? session?.totalScore ?? session?.total_score) || 0;
  if (completed) return { kind: 'complete', rounds: 5, total };
  if (rounds.length) return { kind: 'progress', rounds: Math.min(rounds.length, 5), total };
  return { kind: 'new', rounds: 0, total: 0 };
}

// Keep the lane-1 contract isolated here. Session flow and writes land in lane 3.
export async function fetchSketchSession(date) {
  if (!isSignedIn()) return null;
  const session = readAccountSession();
  const response = await accountApi(`/v1/daily-draw/session?${new URLSearchParams({ date })}`, { token: session?.sessionToken });
  return response?.session || response || null;
}
