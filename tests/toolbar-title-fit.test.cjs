'use strict';
/* A PAGE TITLE STAYS ON ONE LINE (refinement 1a, src/dom.js toolbarTitleClass / fitToolbarTitles).

   Apex and Lock In draw the page title at 44px on a 44px line inside a 112px title block. A route's own words fit a
   375px pane at that size ("Training plans" 14 characters, "Running records" 15 beside the Back arrow, which is the
   tightest, to the pixel). A name the user typed (a plan, an exercise, a day) can be any length, so a longer title
   steps down a type-scale step (32, then 24) instead of wrapping, and the class that does it is chosen by character
   count, the way the Today hero's is (page-dashboard.js heroTitleClass).

   Named cases:
     T1  every literal route title written in src/page-*.js stays at 44px at 375 (no class)
     T2  a user's longer name takes is-long, then is-xlong, and the width model says each step fits the pane
     T3  the class steps map to 44, 32, 24 in the stylesheet, so the model is checked against the real sizes
     T4  fitToolbarTitles applies it to the page's h2 titles, knows a Back arrow in front of the title, and re-running it
         does not stack classes */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const cx = require('./css-cascade.js');

const origLoad = Module._load;
Module._load = (req, ...rest) => (req === 'obsidian' ? { setIcon() {} } : origLoad(req, ...rest));
const dom = require('../src/dom');
Module._load = origLoad;

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

/* Barlow Condensed 800/900 italic capitals, measured in Chromium: "RUNNING RECORDS" is 287px of text at 44px. */
const EM_PER_CHAR = 287 / 15 / 44;
const PANE = 375, GUTTER = 16, BACK = 44 + 8, LEAN = 4;
const rules = cx.load().filter(r => !/[+~]/.test(r.selector.replace(/\[[^\]]*\]/g, '')));
const sizeOf = cls => {
  const chain = cx.appChain({ theme: 'dark', skin: 'apex', narrow: true }, 'div.gv-toolbar', 'h2.gv-toolbar-title' + (cls ? '.' + cls : ''));
  const f = cx.computed(chain, 'font-size', rules);
  return cx.pxOf(f.value, 390, { chain: f.chain, rules });
};

check('T1 every literal route title in src/page-*.js stays at 44px at 375', () => {
  const dir = path.join(__dirname, '..', 'src');
  const titles = [];
  for (const f of fs.readdirSync(dir).filter(f => /^page-.*\.js$/.test(f))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const re = /el\('h2', \{ class: 'gv-toolbar-title' \}, '([^']+)'\)/g;
    let m;
    while ((m = re.exec(src))) {
      /* a Back arrow sits in front of the title where the toolbar was built with `back,` just before it */
      const before = src.slice(Math.max(0, m.index - 80), m.index);
      titles.push({ text: m[1], back: /\bback,\s*$/.test(before) || /backButton/.test(before), file: f });
    }
  }
  assert.ok(titles.length >= 10, 'found ' + titles.length + ' literal page titles; the scan is broken');
  for (const t of titles) assert.strictEqual(dom.toolbarTitleClass(t.text, t.back), '', `${t.file}: "${t.text}" (${t.back ? 'with' : 'no'} Back arrow) would be stepped down, and it is a route title`);
  assert.ok(titles.some(t => t.text === 'Training plans') && titles.some(t => t.text === 'Running records'), 'the two longest route titles are in the scan');
});

check('T2 a user name takes is-long, then is-xlong, and each step fits the pane', () => {
  const avail = back => PANE - 2 * GUTTER - (back ? BACK : 0) - LEAN;
  const width = (n, px) => n * EM_PER_CHAR * px;
  for (const back of [false, true]) {
    let lastClass = '';
    for (let n = 1; n <= 60; n++) {
      const text = 'M'.repeat(n);
      const cls = dom.toolbarTitleClass(text, back);
      const order = ['', 'is-long', 'is-xlong'];
      assert.ok(order.indexOf(cls) >= order.indexOf(lastClass), `${n} characters: the class went back from ${lastClass || 'none'} to ${cls || 'none'}`);
      lastClass = cls;
      /* what the model says the title takes, at the step it was given: must fit until the last step, which may ellipsise */
      if (cls !== 'is-xlong') assert.ok(width(n, sizeOf(cls)) <= avail(back) + 0.5, `${n} characters ${back ? 'beside Back' : 'alone'} at ${sizeOf(cls)}px is ~${width(n, sizeOf(cls)).toFixed(0)}px in ${avail(back)}px`);
    }
    assert.strictEqual(lastClass, 'is-xlong', 'a very long name ends at the smallest step');
  }
  assert.strictEqual(dom.toolbarTitleClass('Get Over The Bar', true), 'is-long', 'a 16-character plan name beside Back steps down once');
  assert.strictEqual(dom.toolbarTitleClass('  Pull-ups  ', true), '', 'surrounding space does not count');
  assert.strictEqual(dom.toolbarTitleClass(null, false), '');
});

check('T3 the classes are the 44, 32 and 24 steps in the stylesheet', () => {
  assert.strictEqual(sizeOf(''), 44);
  assert.strictEqual(sizeOf('is-long'), 32);
  assert.strictEqual(sizeOf('is-xlong'), 24);
});

check('T4 fitToolbarTitles sizes the page\'s h2 titles and is idempotent', () => {
  const mk = (text, prev) => {
    const set = new Set();
    return { textContent: text, previousElementSibling: prev || null, classList: { contains: c => set.has(c), add: (...c) => c.forEach(x => set.add(x)), remove: (...c) => c.forEach(x => set.delete(x)) }, set };
  };
  const arrow = { classList: { contains: c => c === 'gv-icon-btn' } };
  const a = mk('Get Over The Bar', arrow), b = mk('Training plans'), c = mk('A very long name for a plan that nobody should have'), d = mk('Pull-ups', arrow);
  const root = { querySelectorAll: sel => { assert.strictEqual(sel, 'h2.gv-toolbar-title'); return [a, b, c, d]; } };
  dom.fitToolbarTitles(root);
  dom.fitToolbarTitles(root);
  const cls = n => [...n.set].sort();
  assert.deepStrictEqual(cls(a), ['has-back', 'is-long'], 'a long plan name beside the Back arrow: smaller step, and it shares row 1 with the arrow');
  assert.deepStrictEqual(cls(b), [], 'a route title with no arrow stays at 44px and alone on its row');
  assert.deepStrictEqual(cls(c), ['is-xlong']);
  assert.deepStrictEqual(cls(d), ['has-back']);
  /* a title edited in place loses its old step */
  a.textContent = 'Short'; dom.fitToolbarTitles(root);
  assert.deepStrictEqual(cls(a), ['has-back']);
});

if (failed) { console.error(`\n${failed} check(s) failed`); process.exit(1); }
console.log('toolbar title fit OK');
