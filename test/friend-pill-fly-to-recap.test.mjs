import test from 'node:test';
import assert from 'node:assert/strict';
import { planFriendFlight } from '../src/globe/reveal-framing.js';

const REVEAL = { safeTop: 1, safeBottom: 2 };
const RECAP = { safeTop: 10, safeBottom: 20 };
function providers() {
  const calls = { reveal: 0, recap: 0 };
  return {
    calls,
    revealStrip: () => { calls.reveal++; return REVEAL; },
    recapStrip: () => { calls.recap++; return RECAP; },
  };
}

test('reveal mode uses the reveal strip and never measures the recap', () => {
  const p = providers();
  const plan = planFriendFlight({ mode: 'reveal', centered: null, friendId: 'a', ...p });
  assert.deepEqual(plan, { centered: 'a', back: false, strip: REVEAL });
  assert.deepEqual(p.calls, { reveal: 1, recap: 0 });
});

test('recap mode uses the provided recap strip', () => {
  const p = providers();
  const plan = planFriendFlight({ mode: 'recap', centered: null, friendId: 'a', ...p });
  assert.deepEqual(plan, { centered: 'a', back: false, strip: RECAP });
  assert.deepEqual(p.calls, { reveal: 0, recap: 1 });
});

test('the toggle flips and clears per mode', () => {
  for (const [mode, strip] of [['reveal', REVEAL], ['recap', RECAP]]) {
    const p = providers();
    const first = planFriendFlight({ mode, centered: null, friendId: 'a', ...p });
    assert.equal(first.centered, 'a');
    const again = planFriendFlight({ mode, centered: first.centered, friendId: 'a', ...p });
    assert.deepEqual(again, { centered: null, back: true, strip });
    const other = planFriendFlight({ mode, centered: 'a', friendId: 'b', ...p });
    assert.deepEqual(other, { centered: 'b', back: false, strip });
  }
});

test('the strip is measured at every tap, not cached', () => {
  const p = providers();
  planFriendFlight({ mode: 'recap', centered: null, friendId: 'a', ...p });
  planFriendFlight({ mode: 'recap', centered: 'a', friendId: 'a', ...p });
  assert.equal(p.calls.recap, 2);
});

test('other modes, or a recap with no strip, do not fly', () => {
  const p = providers();
  assert.equal(planFriendFlight({ mode: 'draw', centered: null, friendId: 'a', ...p }), null);
  assert.equal(planFriendFlight({ mode: 'recap', centered: null, friendId: 'a', revealStrip: p.revealStrip, recapStrip: () => null }), null);
});
