import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SECRET_ACHIEVEMENT_IDS,
  achievementBadgeSvg,
  achievementModalViewModel,
  isSecretHidden,
} from '../src/meta/achievement-badges.mjs';

const precisionDef = {
  id: 'sharp-eye', category: 'precision', name: 'Sharp Eye', condition: 'Earn 10 bullseyes',
  reward: 'title:sharp-eye', progress: { current: 4, target: 10, label: 'Bullseyes' },
};
const referralDef = {
  id: 'plus-one', category: 'consistency', name: 'Plus One', condition: 'Refer 1 friend',
  reward: null, progress: { current: 0, target: 1, label: 'Referrals' },
};
const secretDef = {
  id: 'perfect-itinerary', category: 'precision', name: 'Perfect Itinerary',
  condition: 'Score 5,000 on one Daily', reward: 'title:dead-reckoner',
  progress: { current: 0, target: 1, label: 'Perfect Dailies' },
};

test('the two secret ids are perfect-itinerary and around-the-world only', () => {
  assert.deepEqual([...SECRET_ACHIEVEMENT_IDS].sort(), ['around-the-world', 'perfect-itinerary']);
});

test('isSecretHidden is true only for a secret id that is not yet earned', () => {
  assert.equal(isSecretHidden('perfect-itinerary', null), true);
  assert.equal(isSecretHidden('perfect-itinerary', { earnedAt: 1 }), false);
  assert.equal(isSecretHidden('sharp-eye', null), false);
  assert.equal(isSecretHidden('sharp-eye', { earnedAt: 1 }), false);
});

test('secret plus unearned hides name, condition, and reward in the modal view model', () => {
  const view = achievementModalViewModel(secretDef, null);
  assert.equal(view.secret, true);
  assert.equal(view.name, 'Secret');
  assert.equal(view.showCondition, false);
  assert.equal(view.showProgress, false);
  assert.equal(view.showUnlocks, false);
  assert.equal(view.showEarned, false);
  assert.match(view.secretCopy, /hidden achievement/i);
});

test('secret plus earned reveals the real name, condition, and reward like any other achievement', () => {
  const view = achievementModalViewModel(secretDef, { earnedAt: 1765000000000 });
  assert.equal(view.secret, false);
  assert.equal(view.name, 'Perfect Itinerary');
  assert.equal(view.showCondition, true);
  assert.equal(view.condition, 'Score 5,000 on one Daily');
  assert.equal(view.showEarned, true);
  assert.equal(view.earnedAt, 1765000000000);
  assert.equal(view.showUnlocks, true); // its reward is non-null
  assert.equal(view.secretCopy, null);
});

test('the unlock line only shows when the definition reward is non-null, earned or not', () => {
  assert.equal(achievementModalViewModel(precisionDef, { earnedAt: 1 }).showUnlocks, true);
  assert.equal(achievementModalViewModel(precisionDef, null).showUnlocks, true);
  assert.equal(achievementModalViewModel(referralDef, { earnedAt: 1 }).showUnlocks, false);
  assert.equal(achievementModalViewModel(referralDef, null).showUnlocks, false);
});

test('the progress line only shows while unearned, and never for an earned achievement', () => {
  const unearned = achievementModalViewModel(precisionDef, null);
  assert.equal(unearned.showProgress, true);
  assert.equal(unearned.progressText, '4 of 10 Bullseyes');
  assert.equal(unearned.progressPercent, 40);
  const earned = achievementModalViewModel(precisionDef, { earnedAt: 1 });
  assert.equal(earned.showProgress, false);
  assert.equal(earned.progressText, null);
});

test('a definition with no progress target never shows a progress line', () => {
  const noProgress = { ...referralDef, progress: { current: 0, target: 0, label: 'Progress' } };
  assert.equal(achievementModalViewModel(noProgress, null).showProgress, false);
});

test('achievementBadgeSvg renders the blank silhouette for a secret, unearned badge with no glyph detail', () => {
  const svg = achievementBadgeSvg('precision', 'perfect-itinerary', false);
  assert.doesNotMatch(svg, /<path/); // every real icon glyph is drawn with a <path>; the blank silhouette is circles only
  assert.match(svg, /<svg viewBox="0 0 76 76"/);
});

test('achievementBadgeSvg renders the category frame and an icon for a secret badge once earned', () => {
  const svg = achievementBadgeSvg('precision', 'perfect-itinerary', true);
  assert.match(svg, /pp-ach-fill/);
  assert.match(svg, /<path/);
});

test('achievementBadgeSvg renders a category frame and icon for every ordinary achievement, earned or not', () => {
  for (const earned of [true, false]) {
    const svg = achievementBadgeSvg('consistency', 'first-departure', earned);
    assert.match(svg, /pp-ach-fill/);
    assert.match(svg, /pp-ach-deep/);
  }
});
