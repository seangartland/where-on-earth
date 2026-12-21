import assert from 'node:assert/strict';
import test from 'node:test';
test('resolved navigator share gives the postcard button visible feedback', async () => {
  const originalLocation = globalThis.location;
  const originalNavigator = globalThis.navigator;
  const originalSetTimeout = globalThis.setTimeout;
  const entry = { item: { short: 'Lisbon' }, km: 42 };
  const button = { textContent: 'Share this postcard' };
  let shared;
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { search: '' } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { share: async (payload) => { shared = payload; } } });
  globalThis.setTimeout = (callback, delay) => {
    assert.equal(delay, 1800);
    return 1;
  };
  try {
    const { postcardShareText, sharePostcard } = await import('../src/meta/passport.js');
    await sharePostcard(button, entry);
    assert.deepEqual(shared, { text: postcardShareText(entry) });
    assert.equal(button.textContent, '✓ Copied');
  } finally {
    Object.defineProperty(globalThis, 'location', { configurable: true, value: originalLocation });
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: originalNavigator });
    globalThis.setTimeout = originalSetTimeout;
  }
});
