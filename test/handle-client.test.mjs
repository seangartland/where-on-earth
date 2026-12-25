import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.location = { search: '' };

const src = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const { HANDLE_HELP, cooldownLine, handleAssignedLine, handleErrorView, handleLabel, invitePromptTitle, typedHandle, unavailableLine } = await import('../src/account/handle.js');
const { friendRows, popoverText, chipText } = await import('../src/game/friend-rows.js');

const answer = { id: 'x', lat: 0, lng: 0 };
const guess = { lat: 1, lng: 1 };

test('handle copy matches the design', () => {
  assert.equal(HANDLE_HELP, '3 to 20 letters, numbers or _. Friends find you by this.');
  assert.equal(unavailableLine('sean'), "@sean isn't available. Try one of these, or pick another.");
  assert.equal(unavailableLine('Sean'), "@sean isn't available. Try one of these, or pick another.");
  assert.equal(handleAssignedLine('sean2'), 'Your handle is @sean2. Friends can find you by it. You can change it in Customize.');
  assert.equal(invitePromptTitle('Sean', 'sean'), 'Add Sean (@sean) as a friend?');
  assert.equal(cooldownLine(Date.UTC(2027, 0, 21, 12)), 'You can change your handle again on 21 January.');
});

test('a payload without a handle shows no @ text anywhere', () => {
  assert.equal(handleLabel(undefined), '');
  assert.equal(handleLabel(null), '');
  assert.equal(handleAssignedLine(undefined), '');
  assert.equal(invitePromptTitle('Sean', undefined), 'Add Sean as a friend?');
  assert.doesNotMatch(popoverText(friendRows([{ friendId: 'a', displayName: 'Ana', guess }], answer)[0]), /@/);
});

test('typed handles drop the @ and spaces', () => {
  assert.equal(typedHandle('  @Ana_1 '), 'Ana_1');
});

test('server errors map to the designed messages', () => {
  const unavailable = handleErrorView({ code: 'handle_unavailable', data: { suggestions: ['sean2', 'sean23', 'seanb', 'sean9'] } }, 'sean');
  assert.equal(unavailable.message, "@sean isn't available. Try one of these, or pick another.");
  assert.deepEqual(unavailable.suggestions, ['sean2', 'sean23', 'seanb']);
  assert.match(handleErrorView({ code: 'handle_cooldown', data: { availableAt: Date.UTC(2027, 0, 21, 12) } }, 'x').message, /21 January/);
  assert.equal(handleErrorView({ code: 'INVALID_HANDLE', data: { reason: 'start_letter' } }, '1ab').message, 'Start with a letter.');
  assert.equal(handleErrorView({ code: 'INVALID_HANDLE', data: { reason: 'length' } }, 'ab').message, '3 to 20 characters.');
  assert.equal(handleErrorView({ code: 'INVALID_HANDLE', data: { reason: 'chars' } }, 'a-b').message, 'Letters, numbers and _ only.');
  assert.equal(handleErrorView({ code: 'UNAVAILABLE' }, 'x').message, 'Could not save your handle.');
  assert.deepEqual(handleErrorView({ code: 'handle_unavailable', data: {} }, 'x').suggestions, []);
});

test('tap-to-see: the handle rides in the row and the popover only', () => {
  const [row] = friendRows([{ friendId: 'u_ana', displayName: 'Ana', handle: 'ana', guess }], answer);
  assert.equal(row.handle, 'ana');
  assert.match(popoverText(row), /^Ana \(@ana\) · .+ · \d+$/);
  assert.equal(chipText(row), `Ana ${row.distance}`); // chips never carry the handle
  const [plain] = friendRows([{ friendId: 'u_bo', displayName: 'Bo', guess }], answer);
  assert.equal(plain.handle, '');
  assert.equal(popoverText(plain), `Bo · ${plain.distance} · ${plain.score}`);
});

test('Customize has its own handle section, Save, @ prefix, and no live check', () => {
  const customize = src('account/customize.js');
  assert.match(customize, /customize-handle-save/);
  assert.match(customize, /customize-handle-at/);
  assert.match(customize, /HANDLE_HELP/);
  assert.match(customize, /saveHandle\(typed\)/);
  assert.match(customize, /customize-handle-suggestion/);
  assert.doesNotMatch(customize, /customize-handle-input[^\n]*addEventListener\('input'/);
  assert.match(src('account/friends.js'), /'\/v1\/friends\/handle', \{ method: 'POST', body: \{ handle \} \}/);
});

test('invite prompt: neutral fallback name, and Add only once a name exists', () => {
  const page = src('social/friends-page.js');
  assert.doesNotMatch(page, /invitePromptHtml\('a friend'/);
  assert.match(page, /invitePromptHtml\('this player', me\)/);
  // The bare Add action is gated on a name; Not now is always offered.
  assert.match(page, /\$\{me\.displayName \? '<button class="primary account-accept" type="button">Add<\/button>' : ''\}<button class="text-button account-not-now"/);
});

test('invite prompt and accept success line use the handle, hidden when absent', () => {
  const page = src('social/friends-page.js');
  assert.match(page, /invitePromptTitle\(inviterName, inviterHandle\)/);
  assert.match(page, /preview\?\.inviterHandle/);
  assert.match(page, /response\?\.handleAssigned \? handleAssignedLine\(response\.handle\) : ''/);
});

test('Customize handle: form submit, saving state, note cleared on tab switch', () => {
  const customize = src('account/customize.js');
  assert.match(customize, /<form class="customize-handle-form"/);
  assert.match(customize, /type="submit" class="primary customize-handle-save"/);
  assert.match(customize, /addEventListener\('submit'/);
  assert.match(customize, /classList\.add\('is-saving'\)/);
  assert.match(customize, /kind = button\.dataset\.kind; handleNote = null; redraw\(\)/);
});

test('accept through the name form keeps the handle the profile save assigned', () => {
  const page = src('social/friends-page.js');
  assert.match(page, /handle: accept\?\.handle \|\| result\.me\?\.handle, handleAssigned: result\.handleAssigned \|\| accept\?\.handleAssigned/);
});

test('handle CSS: light-paper ink, 44px targets, 16px input, shrinkable track, ellipsis, wrapping popover', () => {
  const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8');
  assert.match(css, /\.customize-handle \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /\.customize-handle-input \{[^}]*width: 100%[^}]*min-height: 44px[^}]*font-size: 16px/);
  assert.match(css, /\.customize-handle-save \{[^}]*min-width: 0[^}]*min-height: 44px/);
  assert.match(css, /\.customize-handle-suggestion \{[^}]*min-height: 44px/);
  assert.match(css, /\.customize-handle label \{[^}]*var\(--mail-ink\)/);
  assert.doesNotMatch(css, /\.customize-handle[^{]*\{[^}]*(--ink-hi|rgba\(246,237,216)/);
  assert.match(css, /\.traveler-handle \{[^}]*text-overflow: ellipsis/);
  assert.match(css, /\.friend-pop \{[^}]*white-space: normal[^}]*\}/);
  assert.match(css, /#pp-invite-title \{ text-wrap: balance/);
});

test('friend profile shows an @handle line, hidden without one; own card does not opt in', () => {
  assert.match(src('social/friend-profile.js'), /handle: true/);
  const identity = src('account/identity.js');
  assert.match(identity, /tag\.hidden = !label/);
  assert.match(identity, /\$\{handle \? '<p class="traveler-handle" hidden><\/p>' : ''\}/);
});
