import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.location = { search: '' };

const { formatShortDailyDate } = await import('../src/core/format.js');
const { datelineHeader, friendDatelineLine, yesterdayGroup } = await import('../src/game/dateline.js');
const { paintFriendLines, paintYesterday, yesterdayKey } = await import('../src/game/dateline-view.js');

const day = (extra = {}) => ({
  date: '2026-12-24', finished: true, you: { total: 4100 },
  friends: [{ friendId: 'ana', displayName: 'Ana', total: 4400 }, { friendId: 'bo', displayName: 'Bo', total: 3900 }],
  ...extra,
});

test('headers are the relative word, a plain hyphen and the date in the viewer locale style', () => {
  assert.equal(datelineHeader('Today', '2026-12-25'), `Today - ${formatShortDailyDate('2026-12-25')}`);
  assert.equal(datelineHeader('Yesterday', '2026-12-24'), `Yesterday - ${formatShortDailyDate('2026-12-24')}`);
  assert.doesNotMatch(datelineHeader('Yesterday', '2026-12-24'), /\u2014|\u2013|UTC|timezone/i);
});

test('the Yesterday group ranks friends and the viewer together, scores only', () => {
  const rows = yesterdayGroup(day());
  assert.deepEqual(rows.map((row) => [row.rank, row.name, row.total, row.you]), [
    [1, 'Ana', 4400, false], [2, 'You', 4100, true], [3, 'Bo', 3900, false],
  ]);
  // Scores only: no pins, chips or flights ride along on a row.
  assert.ok(rows.every((row) => !('guess' in row) && !('chips' in row) && !('seal' in row)));
});

test('ties share the better rank and the viewer sorts ahead of a friend on an exact tie', () => {
  const rows = yesterdayGroup(day({ friends: [{ friendId: 'ana', displayName: 'Ana', total: 4100 }, { friendId: 'bo', displayName: 'Bo', total: 3000 }] }));
  assert.deepEqual(rows.map((row) => [row.rank, row.name]), [[1, 'You'], [1, 'Ana'], [3, 'Bo']]);
});

test('the Yesterday group shows only when the viewer finished yesterday and a friend has a result', () => {
  assert.ok(yesterdayGroup(day()));
  assert.equal(yesterdayGroup(day({ finished: false, you: null })), null, 'viewer skipped yesterday');
  assert.equal(yesterdayGroup(day({ friends: [] })), null, 'no friend has a result');
  assert.equal(yesterdayGroup(day({ friends: [{ friendId: 'x', displayName: 'X' }] })), null, 'friend rows without a score');
  assert.equal(yesterdayGroup(null), null, 'signed out or failed fetch');
  assert.equal(yesterdayGroup(undefined), null);
  // The worker withholds friends when the viewer has not finished; even a payload
  // that carried them would not be drawn without the viewer's own score.
  assert.equal(yesterdayGroup(day({ you: null })), null);
});

test('the Friends page line is the most recent of today and yesterday that both finished', () => {
  const days = [
    { dateKey: '2026-12-25', day: { finished: true, you: { total: 1 }, friends: [{ friendId: 'ana', total: 21300 }] } },
    { dateKey: '2026-12-24', day: { finished: true, you: { total: 1 }, friends: [{ friendId: 'ana', total: 18420 }, { friendId: 'bo', total: 17900 }] } },
  ];
  const ana = friendDatelineLine('ana', days);
  assert.equal(ana.dateKey, '2026-12-25');
  assert.equal(ana.text, `${formatShortDailyDate('2026-12-25')} - ${(21300).toLocaleString()}`);
  // Bo only has yesterday, so the line falls back to it.
  assert.equal(friendDatelineLine('bo', days).dateKey, '2026-12-24');
  // No relative word on the line, and no dash characters other than the hyphen.
  assert.doesNotMatch(ana.text, /today|yesterday|\u2014|\u2013/i);
});

test('the Friends page line is absent when there is no date both finished', () => {
  const unfinishedToday = { dateKey: '2026-12-25', day: { finished: false, you: null, friends: [] } };
  const yesterday = { dateKey: '2026-12-24', day: { finished: true, you: { total: 1 }, friends: [{ friendId: 'ana', total: 100 }] } };
  assert.equal(friendDatelineLine('cy', [unfinishedToday, yesterday]), null, 'friend has no result in the window');
  assert.equal(friendDatelineLine('ana', [unfinishedToday, { dateKey: '2026-12-24', day: { finished: false, you: null, friends: [] } }]), null, 'viewer finished neither date');
  assert.equal(friendDatelineLine('ana', [{ dateKey: '2026-12-25', day: null }, yesterday]).dateKey, '2026-12-24', 'a failed fetch for one date does not hide the other');
  assert.equal(friendDatelineLine('ana', []), null);
  assert.equal(friendDatelineLine('ana', undefined), null);
});

test('yesterdayKey is the day before the viewer local today, across a month and year edge', () => {
  assert.equal(yesterdayKey('2026-12-25'), '2026-12-24');
  assert.equal(yesterdayKey('2026-03-01'), '2026-02-28');
  assert.equal(yesterdayKey('2027-01-01'), '2026-12-31');
});

// A tiny DOM stand-in: enough for the two painters, no browser needed.
function el(tag = 'div') {
  const node = {
    tag, className: '', textContent: '', hidden: false, dataset: {}, children: [],
    append(...kids) { kids.forEach((kid) => { kid.parent = this; }); this.children.push(...kids); },
    replaceChildren(...kids) { this.children = kids; },
    remove() { this.removed = true; if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this); },
    querySelector(selector) { return this.find(selector)[0] || null; },
    querySelectorAll(selector) { return this.find(selector); },
    find(selector) {
      const wanted = selector.replace(/^\./, '');
      const out = [];
      for (const child of this.children) {
        if (child.className.split(' ').includes(wanted)) out.push(child);
        out.push(...child.find(selector));
      }
      return out;
    },
  };
  return node;
}

test('paintYesterday draws a scores-only list under a dated header, or stays hidden', () => {
  globalThis.document = { createElement: (tag) => { const node = el(tag); return node; } };
  const host = el();
  const head = Object.assign(el(), { className: 'friends-yesterday-head' });
  const list = Object.assign(el('ol'), { className: 'friends-yesterday-list' });
  host.children.push(head, list);
  assert.equal(paintYesterday(host, '2026-12-24', day()), true);
  assert.equal(host.hidden, false);
  assert.equal(head.textContent, `Yesterday - ${formatShortDailyDate('2026-12-24')}`);
  assert.equal(list.children.length, 3);
  assert.deepEqual(list.children.map((row) => row.children.map((cell) => cell.textContent)), [
    ['1.', 'Ana', (4400).toLocaleString()], ['2.', 'You', (4100).toLocaleString()], ['3.', 'Bo', (3900).toLocaleString()],
  ]);
  assert.ok(list.children[1].className.includes('you'));
  // The viewer skipped yesterday: no group, and no leftover rows.
  assert.equal(paintYesterday(host, '2026-12-24', day({ finished: false, you: null, friends: [] })), false);
  assert.equal(host.hidden, true);
  assert.equal(list.children.length, 0);
  delete globalThis.document;
});

test('paintFriendLines adds one line per game only where both finished, and replaces on repaint', () => {
  globalThis.document = { createElement: (tag) => el(tag) };
  const row = (friendId) => {
    const item = Object.assign(el('li'), { className: 'friend-page-item', dataset: { friendId } });
    const identity = Object.assign(el(), { className: 'traveler-identity' });
    item.children.push(identity);
    return { item, identity };
  };
  const ana = row('ana');
  const cy = row('cy');
  const root = el();
  root.children.push(ana.item, cy.item);
  const finished = (friends) => ({ finished: true, you: { total: 1 }, friends });
  const days = {
    pin: [{ dateKey: '2026-12-25', day: finished([{ friendId: 'ana', total: 21300 }]) }, { dateKey: '2026-12-24', day: finished([]) }],
    sketch: [{ dateKey: '2026-12-25', day: { finished: false, you: null, friends: [] } }, { dateKey: '2026-12-24', day: finished([{ friendId: 'ana', total: 410 }]) }],
  };
  paintFriendLines(root, days);
  const anaLines = ana.identity.children.map((line) => [line.dataset.game, line.textContent]);
  assert.deepEqual(anaLines, [
    ['pin', `Pin ${formatShortDailyDate('2026-12-25')} - ${(21300).toLocaleString()}`],
    ['sketch', `Sketch ${formatShortDailyDate('2026-12-24')} - 410`],
  ]);
  assert.equal(cy.identity.children.length, 0, 'no line and no placeholder text when there is no shared date');
  paintFriendLines(root, days);
  assert.equal(ana.identity.children.length, 2, 'a repaint replaces the lines, it does not stack them');
  delete globalThis.document;
});

test('the Pin results carry a one-line Yesterday button after Friends; the Sketch sheet carries the same one-line button', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const pinCard = html.slice(html.indexOf('id="friends-today"'), html.indexOf('class="results-actions'));
  assert.match(pinCard, /aria-label="Friends"/);
  assert.match(pinCard, /<button id="results-yesterday" type="button" class="results-yday" data-state="none" aria-label="Open yesterday's rounds">/);
  assert.ok(pinCard.indexOf('results-yday') > pinCard.indexOf('friends-today-list'), 'yesterday sits below today');
  assert.doesNotMatch(pinCard, /friends-yesterday-list|friends-yesterday-head/, 'no Yesterday table on the Pin screen');
  const sketch = html.slice(html.indexOf('id="draw-standings"'), html.indexOf('id="draw-globe-view"'));
  assert.match(sketch, /<button id="draw-standings-yesterday" type="button" class="results-yday" data-state="none" aria-label="Open yesterday's sketches">/);
  assert.ok(sketch.indexOf('results-yday') > sketch.indexOf('draw-standings-list'), 'yesterday sits below today');
  assert.doesNotMatch(sketch, /friends-yesterday-list|friends-yesterday-head/, 'no Yesterday table on the Sketch sheet');
});

test('no em dashes or timezone wording in the new client files', () => {
  for (const path of ['../src/game/dateline.js', '../src/game/dateline-view.js', './dateline-friends.test.mjs']) {
    const text = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /\u2014/, `${path} has an em dash`);
  }
});
