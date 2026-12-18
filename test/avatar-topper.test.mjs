import assert from 'node:assert/strict';
import test from 'node:test';
import { sealConfig } from '../src/account/avatar.js';

test('stored motifs are a no-op and a merged disc resolves while invalid toppers fall back', () => {
  assert.deepEqual(sealConfig({ v: 2, initials: 'se', disc: 'forest', motif: 'plane', ring: 'silver', topper: 'leaf-cluster' }, 'Sam Example'), { v: 2, initials: 'SE', disc: 'green', ring: 'silver', topper: null });
});

test('santa hat and antlers toppers remain selectable', () => {
  assert.equal(sealConfig({ v: 2, topper: 'santa-hat' }).topper, 'santa-hat');
  assert.equal(sealConfig({ v: 2, topper: 'antlers' }).topper, 'antlers');
});
