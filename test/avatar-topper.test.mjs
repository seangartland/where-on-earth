import assert from 'node:assert/strict';
import test from 'node:test';
import { sealConfig } from '../src/account/avatar.js';

test('a stored topper is inert when the seal is rendered', () => {
  assert.deepEqual(sealConfig({ v: 2, initials: 'se', disc: 'forest', motif: 'plane', ring: 'silver', topper: 'santa-hat' }, 'Sam Example'), { v: 2, initials: 'SE', disc: 'green', ring: 'silver' });
});
