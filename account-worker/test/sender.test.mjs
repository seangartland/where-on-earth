import assert from 'node:assert/strict';
import test from 'node:test';
import { createSender } from '../src/sender.js';

test('Cloudflare sender sends the expected message', async () => {
  let message;
  const sender = createSender({
    EMAIL_SENDER: 'cloudflare',
    EMAIL_FROM: 'Accounts <accounts@example.test>',
    EMAIL: { send: async (value) => { message = value; } },
  });
  await sender.send({ email: 'kamaji@muse.ai', otp: '123456' });
  assert.equal(sender.name, 'cloudflare');
  assert.deepEqual(message, {
    from: 'Accounts <accounts@example.test>',
    to: 'kamaji@muse.ai',
    subject: 'Your Where on Earth sign-in code',
    text: 'Your Where on Earth sign-in code is 123456. It expires in 10 minutes.',
  });
});

test('Cloudflare sender swallows free-plan recipient restrictions', async () => {
  const sender = createSender({
    EMAIL_SENDER: 'cloudflare',
    EMAIL: { send: async () => { throw new Error('E_RECIPIENT_PLAN_RESTRICTED: recipient is not verified'); } },
  });
  await sender.send({ email: 'public@example.test', otp: '123456' });
});

test('Cloudflare sender rethrows non-recipient errors', async () => {
  const failure = new Error('provider unavailable');
  const sender = createSender({
    EMAIL_SENDER: 'cloudflare',
    EMAIL: { send: async () => { throw failure; } },
  });
  await assert.rejects(sender.send({ email: 'kamaji@muse.ai', otp: '123456' }), failure);
});

test('Cloudflare selection without a binding falls back to the sink', async () => {
  let inserted;
  const sender = createSender({
    EMAIL_SENDER: 'cloudflare',
    DB: { prepare: () => ({ bind: (...values) => ({ run: async () => { inserted = values; } }) }) },
  });
  await sender.send({ email: 'missing@example.test', otp: '654321', type: 'sign-in' });
  assert.equal(sender.name, 'sink');
  assert.equal(inserted[1], 'missing@example.test');
  assert.equal(inserted[2], '654321');
  assert.equal(inserted[3], 'sign-in');
});
