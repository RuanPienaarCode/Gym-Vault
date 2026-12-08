'use strict';
/* css-cascade.js pxOf() READS A SIZE TOKEN.

   Once a font-size is `var(--gv-fs-15)` (src/styles.css, the size system), every guard that reads a size through
   pxOf() (contrast.test.cjs classes a text "large" by it; audit-1116, apex-review-notes and lockin-skin read title
   sizes) would throw on it. pxOf() resolves --gv-fs-* / --gv-sp-* through the cascade first, from the element the
   declaration sits on, and refuses a token nobody declared. This is written against a synthetic sheet so it holds
   whatever the real one says, plus one probe of the real sheet. */
const assert = require('node:assert');
const cx = require('./css-cascade.js');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

check('pxOf resolves a var() font size', () => {
  /* a synthetic sheet, so this holds whatever the real one says */
  const sheet = cx.parseStylesheet('.gv-app { --gv-fs-15: 15px; --gv-sp-8: 8px; } .gv-app .x { font-size: var(--gv-fs-15); } .gv-app .y { font-size: clamp(20px, 6vw, 30px); }');
  const chain = cx.appChain({ theme: 'dark', skin: 'apex' }, 'div.x');
  const found = cx.computed(chain, 'font-size', sheet);
  assert.strictEqual(cx.pxOf(found.value, 390, { chain: found.chain, rules: sheet }), 15, 'var(--gv-fs-15) is 15px');
  assert.strictEqual(cx.pxOf('var(--gv-sp-8)', 390, { chain, rules: sheet }), 8, 'a spacing token resolves too');
  /* the older forms still answer as before, with or without a context */
  assert.strictEqual(cx.pxOf('13px'), 13);
  assert.strictEqual(cx.pxOf('clamp(20px, 6vw, 30px)', 390), 23.4);
  /* a token nobody declared is an error, not a guess */
  assert.throws(() => cx.pxOf('var(--gv-fs-99)', 390, { chain, rules: sheet }), /not defined/);
  /* without a context the real stylesheet answers, through a bare .gv-app */
  assert.strictEqual(cx.pxOf('var(--gv-fs-44)'), 44, 'the real sheet declares --gv-fs-44 as 44px');
});


if (failed) { console.error(`\n${failed} check(s) failed`); process.exit(1); }
console.log('css-cascade var OK');
