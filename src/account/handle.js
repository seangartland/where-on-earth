// Handle copy and small pure helpers, shared by Customize, the invite prompt
// and the friend profile. No DOM, so node tests can check every string.
// A payload without a handle (an old worker) yields no text at all, so every
// surface hides its @ line instead of printing "@undefined".

export const HANDLE_HELP = '3 to 20 letters, numbers or _. Friends find you by this.';

const FORMAT_REASONS = {
  chars: 'Letters, numbers and _ only.',
  length: '3 to 20 characters.',
  start_letter: 'Start with a letter.',
  underscore: 'No double or trailing underscores.',
};

// '@ana' for a stored handle, '' when there is none.
export function handleLabel(handle) {
  const clean = typeof handle === 'string' ? handle.trim().replace(/^@+/, '') : '';
  return clean ? `@${clean}` : '';
}

// "Add Sean (@sean) as a friend?" and, with no handle, "Add Sean as a friend?".
export function invitePromptTitle(name, handle) {
  const tag = handleLabel(handle);
  return `Add ${name}${tag ? ` (${tag})` : ''} as a friend?`;
}

// Shown once after an accept that assigned the player a handle.
export function handleAssignedLine(handle) {
  const tag = handleLabel(handle);
  return tag ? `Your handle is ${tag}. Friends can find you by it. You can change it in Customize.` : '';
}

export function cooldownLine(availableAt) {
  const date = new Date(Number(availableAt));
  if (!Number.isFinite(date.getTime())) return 'You can change your handle again later.';
  return `You can change your handle again on ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.`;
}

export function unavailableLine(handle) {
  return `${handleLabel(handle).toLowerCase()} isn't available. Try one of these, or pick another.`;
}

// What the player typed, ready to send: no @, no spaces. The server owns the
// real canonicalisation and every rule; this only drops the typed prefix.
export function typedHandle(value) {
  return String(value || '').trim().replace(/^@+/, '');
}

// Maps a failed POST /v1/friends/handle to what the Customize section shows:
// { message, suggestions }. Anything unrecognised is a plain failure line.
export function handleErrorView(error, typed) {
  const code = error?.code;
  const data = error?.data || {};
  if (code === 'handle_unavailable') {
    const suggestions = Array.isArray(data.suggestions) ? data.suggestions.filter((s) => typeof s === 'string' && s).slice(0, 3) : [];
    return { message: unavailableLine(typed), suggestions };
  }
  if (code === 'handle_cooldown') return { message: cooldownLine(data.availableAt), suggestions: [] };
  if (code === 'INVALID_HANDLE') return { message: FORMAT_REASONS[data.reason] || FORMAT_REASONS.chars, suggestions: [] };
  return { message: 'Could not save your handle.', suggestions: [] };
}
