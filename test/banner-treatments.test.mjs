import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

async function sources() {
  const [css, sheet] = await Promise.all([
    readFile(new URL('../src/styles/game.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/account/identity.js', import.meta.url), 'utf8'),
  ]);
  const bannerBlock = sheet.match(/Banners: \[(.*?)\],\n};/s)?.[1] || '';
  const ids = [...bannerBlock.matchAll(/\['([^']+)'/g)].map((match) => match[1]);
  return { css, sheet, bannerBlock, ids };
}

test('every catalog banner has a dedicated shared card, swatch, and customize strip treatment', async () => {
  const { css, bannerBlock, ids } = await sources();
  assert.equal(ids.length, 13);
  for (const id of ids) {
    assert.match(css, new RegExp(`\\.traveler-card\\[data-card="${id}"\\][^\\n{}]*\\.banner-swatch\\[data-card="${id}"\\][^\\n{}]*\\.customize-strip\\[data-card="${id}"\\][^\\n{}]*\\{`));
  }
  assert.doesNotMatch(css, /\.traveler-card\[data-card\]:not\(/);
  assert.doesNotMatch(bannerBlock, /blue-horizon|airmail/);
  assert.match(bannerBlock, /open-field/);
  assert.match(bannerBlock, /low-tide/);
});

test('the customize strip keeps layout but paints only through the shared banner rules', async () => {
  const { css } = await sources();
  const baseRule = css.match(/^\.customize-strip \{[^}]*\}/m)?.[0] || '';
  assert.match(baseRule, /border-radius: 14px/);
  assert.doesNotMatch(baseRule, /background/);
  assert.doesNotMatch(css, /\.customize-strip-banner/);
  assert.doesNotMatch(css, /#102d4d|#0b213b/);
});
