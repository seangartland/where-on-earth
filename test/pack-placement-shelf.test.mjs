import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Regression test for the Dec 20 break: pack placement measured slots that
// were never attached to the scroller. The stub below is tree-aware (parent
// links, append, replaceChildren, replaceWith, contains, and fragments whose
// children move into the parent), the only semantics that break got wrong.

globalThis.location = { search: '' };

class StubClassList {
  constructor(el) { this.el = el; }
  _set() { return new Set(this.el.className.split(/\s+/).filter(Boolean)); }
  _write(s) { this.el.className = [...s].join(' '); }
  toggle(name, force) {
    const s = this._set();
    const on = force ?? !s.has(name);
    if (on) s.add(name); else s.delete(name);
    this._write(s);
    return on;
  }
  contains(name) { return this._set().has(name); }
  add(name) { const s = this._set(); s.add(name); this._write(s); }
  remove(name) { const s = this._set(); s.delete(name); this._write(s); }
}

class StubEl {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.className = '';
    this.children = [];
    this.parentNode = null;
    this.attributes = {};
    this.listeners = {};
    this.dataset = {};
    this.style = {};
    this.hidden = false;
    this._text = '';
    this._html = false;
    this.classList = new StubClassList(this);
  }
  get isFragment() { return this.tagName === '#FRAGMENT'; }
  set textContent(v) { this._text = String(v); this._detachAll(); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set innerHTML(v) { this._html = true; this._detachAll(); }
  get innerHTML() { return ''; }
  _detachAll() { for (const c of this.children) c.parentNode = null; this.children = []; }
  _adopt(kid) {
    if (kid.isFragment) {
      const moved = kid.children;
      kid.children = [];
      for (const c of moved) { c.parentNode = this; this.children.push(c); }
      return;
    }
    kid.parentNode?._drop(kid);
    kid.parentNode = this;
    this.children.push(kid);
  }
  _drop(kid) { this.children = this.children.filter((c) => c !== kid); kid.parentNode = null; }
  append(...kids) { for (const kid of kids) this._adopt(kid); }
  replaceChildren(...kids) { this._detachAll(); this.append(...kids); }
  replaceWith(next) {
    const parent = this.parentNode;
    if (!parent) return;
    const at = parent.children.indexOf(this);
    this.parentNode = null;
    parent.children.splice(at, 1);
    next.parentNode?._drop(next);
    next.parentNode = parent;
    parent.children.splice(at, 0, next);
  }
  remove() { this.parentNode?._drop(this); }
  contains(node) {
    for (let n = node; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  get isConnected() {
    let n = this;
    while (n.parentNode) n = n.parentNode;
    return n === rootEl;
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return k in this.attributes ? this.attributes[k] : null; }
  removeAttribute(k) { delete this.attributes[k]; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  cloneNode(deep) {
    const copy = new StubEl(this.tagName);
    copy.className = this.className;
    copy.attributes = { ...this.attributes };
    copy._text = this._text;
    if (deep) for (const c of this.children) copy.append(c.cloneNode(true));
    return copy;
  }
  _matches(selector) {
    if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
    return this.tagName === selector.toUpperCase();
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (el) => {
      for (const c of el.children) {
        if (c._matches(selector)) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    // Elements built from innerHTML in the real app carry unmodeled children.
    return this.querySelectorAll(selector)[0] ?? (this._html ? new StubEl('span') : null);
  }
  closest() { return this.parentNode ?? this; }
  getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 100 }; }
  focus() {}
  animate() { throw new Error('animate must not run under reduced motion'); }
  get clientHeight() { return 600; }
  get scrollHeight() { return 6000; }
  get offsetHeight() { return 100; }
}
const rootEl = new StubEl('body');
globalThis.document = {
  createElement: (tag) => new StubEl(tag),
  createDocumentFragment: () => new StubEl('#fragment'),
};
const winListeners = new Set();
globalThis.window = {
  matchMedia: () => ({ matches: true }), // reduced motion: every step lands synchronously
  addEventListener: (type, fn) => winListeners.add(fn),
  removeEventListener: (type, fn) => winListeners.delete(fn),
};
globalThis.requestAnimationFrame = (fn) => fn();
globalThis.IntersectionObserver = class { observe() {} };

const { placeOnShelf, bindPassportShelfForTest } = await import('../src/meta/passport.js');
const { playPackPlacement } = await import('../src/meta/pack-placement.js');

const locations = [
  { id: 'alpha', short: 'Alpha' },
  { id: 'bravo', short: 'Bravo' },
  { id: 'charlie', short: 'Charlie' },
];
const continents = { alpha: 'Europe', bravo: 'Asia', charlie: 'Africa' };
const earnedNow = { alpha: 1, bravo: 2, charlie: 0 };
bindPassportShelfForTest({
  CONTINENT_ORDER: ['Europe', 'Asia', 'Africa'],
  EARN_NAMES: { 0: 'seen', 1: 'ordinary', 2: 'bullseye' },
  EARN_PINPOINT: 3,
  EARN_BULLSEYE: 2,
  AUDIT_MODE: false,
  locations,
  passport: {
    order: ['alpha', 'bravo', 'charlie'],
    visits: { alpha: 1, bravo: 1, charlie: 1 },
    meta: Object.fromEntries(locations.map((l) => [l.id, { e: earnedNow[l.id], t: 1 }])),
  },
  flagForLocation: () => '',
  applyCardTier: () => {},
  addAuditFlagButton: () => {},
  isVisited: () => true,
  countryKey: (item) => `country-${item.id}`,
  continentOf: (item) => continents[item.id],
});

const makeDex = (grouping) => {
  const scroller = new StubEl('div');
  rootEl.append(scroller);
  const dexEl = new StubEl('div');
  scroller.append(dexEl);
  const control = (tag = 'div') => Object.assign(new StubEl(tag), { value: 'recent', hidden: false });
  const dex = {
    els: { sort: control('select'), dex: dexEl, shown: control(), empty: control(), badge: control(), filtersToggle: control('button'), status: control(), summary: control() },
    noun: 'locations',
    statuses: new Set(),
    grouping,
    sorts: new Map(),
    accordion: new Map(),
    all: locations.map((item) => ({
      item, visited: true, country: `country-${item.id}`, continent: continents[item.id], earned: earnedNow[item.id], recency: 1, tierAt: [], kind: '',
    })),
    groups: [],
    lis: [],
  };
  return { dex, scroller };
};

const makeHeld = () => new Map([
  ['alpha', { id: 'alpha', kind: 'new', fromTier: 0 }],
  ['bravo', { id: 'bravo', kind: 'upgrade', fromTier: 1 }],
]);

for (const grouping of ['continent', 'none']) {
  test(`held slots are attached, tracked and landable (${grouping} layout)`, () => {
    const { dex, scroller } = makeDex(grouping);
    const held = makeHeld();
    const steps = placeOnShelf(dex, held);
    assert.equal(steps.length, 2);
    for (const step of steps) {
      assert.ok(scroller.contains(step.slot), `${step.id} held slot is attached under the scroller`);
      assert.equal(step.record.li, step.slot, `${step.id} record points at the held slot`);
      assert.equal(dex.lis.filter((r) => r === step.record).length, 1);
    }
    const newCard = steps.find((s) => s.id === 'alpha');
    assert.ok(newCard.slot.classList.contains('is-mystery'), 'a new card holds the mystery tile');
    const upgrade = steps.find((s) => s.id === 'bravo');
    assert.ok(!upgrade.slot.classList.contains('is-mystery'));
    if (grouping === 'none') assert.equal(newCard.group, null);
    else assert.equal(newCard.group, 'Europe');
    // Held ids are pinned visible; the untouched card is not.
    assert.deepEqual([...dex.pinned].sort(), ['alpha', 'bravo']);

    const before = steps.map((s) => s.slot);
    let ended = 0;
    const landed = [];
    playPackPlacement({ scroller, steps, onLand: (step, slot) => { step.record.li = slot; landed.push(step.id); }, onEnd: () => { ended += 1; } });
    assert.equal(ended, 1, 'reduced motion lands synchronously and ends');
    assert.deepEqual(landed.sort(), ['alpha', 'bravo']);
    steps.forEach((step, i) => {
      assert.ok(scroller.contains(step.slot), `${step.id} landed node is attached`);
      assert.equal(step.record.li, step.slot, `${step.id} record points at the landed node`);
      assert.notEqual(step.slot, before[i]);
      assert.ok(!scroller.contains(before[i]), `${step.id} held node is gone`);
      assert.ok(!step.slot.classList.contains('is-mystery'));
    });
    assert.equal(scroller.querySelectorAll('.is-mystery').length, 0, 'no mystery tile is left');
  });
}

test('a held group opens at build time without saved state, others stay collapsed', () => {
  const { dex } = makeDex('continent');
  placeOnShelf(dex, makeHeld());
  const expanded = Object.fromEntries(dex.groups.map((g) => [g.name, g.head.getAttribute('aria-expanded')]));
  assert.equal(expanded.Europe, 'true');
  assert.equal(expanded.Asia, 'true');
  assert.equal(expanded.Africa, 'false');
});

test('a held slot stays shown under a status filter that would hide it', () => {
  const { dex } = makeDex('none');
  dex.statuses.add('seen');
  const steps = placeOnShelf(dex, makeHeld());
  for (const step of steps) assert.equal(step.slot.hidden, false, `${step.id} stays visible`);
  assert.ok(dex.statuses.has('seen'), 'the saved filter is untouched');
});

test('the engine reports a step whose slot is not under the scroller and still lands it', () => {
  const scroller = new StubEl('div');
  rootEl.append(scroller);
  const stray = new StubEl('li');
  let built = 0;
  const step = { id: 'stray', kind: 'new', slot: stray, build: () => { built += 1; return new StubEl('li'); } };
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args);
  try {
    playPackPlacement({ scroller, steps: [step], onEnd() {} });
  } finally {
    console.error = original;
  }
  assert.equal(errors.length, 1);
  assert.equal(built, 1);
});

test('openPackPlacement hands placeOnShelf\'s result to playPackPlacement', () => {
  const passport = readFileSync(new URL('../src/meta/passport.js', import.meta.url), 'utf8');
  const placement = passport.match(/export function openPackPlacement\([^]*?\n}\n\nfunction closePassport/)?.[0];
  assert.ok(placement, 'openPackPlacement found');
  assert.match(placement, /const live = placeOnShelf\(/);
  assert.match(placement, /playPackPlacement\(\{[^]*?steps: live,/);
});
