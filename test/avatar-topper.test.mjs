import assert from 'node:assert/strict';
import test from 'node:test';
import { sealConfig } from '../src/account/avatar.js';

test('removed leaf-cluster topper falls back to no topper', () => {
  assert.deepEqual(sealConfig({ v: 2, initials: 'se', disc: 'forest', motif: 'plane', ring: 'silver', topper: 'leaf-cluster' }, 'Sam Example'), { v: 2, initials: 'SE', disc: 'forest', motif: 'plane', ring: 'silver', topper: null });
});

test('santa hat and antlers toppers remain selectable', () => {
  assert.equal(sealConfig({ v: 2, topper: 'santa-hat' }).topper, 'santa-hat');
  assert.equal(sealConfig({ v: 2, topper: 'antlers' }).topper, 'antlers');
});
