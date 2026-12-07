import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const chrome = '/opt/meta-chromium/chrome';
const mockup = pathToFileURL(resolve(here, '../MOCKUP-CUSTOMIZE.html')).href;
mkdirSync(here, { recursive: true });
const profile = mkdtempSync(resolve(tmpdir(), 'customize-capture-'));

try {
  for (const concept of ['a', 'b']) {
    execFileSync(chrome, [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      `--user-data-dir=${profile}`, '--hide-scrollbars', '--force-device-scale-factor=2', '--window-size=390,700',
      `--screenshot=${resolve(here, `banner-${concept}.png`)}`, `${mockup}?concept=${concept}`,
    ], { stdio: 'inherit' });
  }
} finally {
  rmSync(profile, { recursive: true, force: true });
}
