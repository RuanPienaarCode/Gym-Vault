'use strict';
/* THE RANK LADDER'S NAMES MUST NOT RUN INTO EACH OTHER (refinement step 1 audit, Dec 2026).

   The Profile level card draws the five ranks as five bars with a name under each. With five EQUAL columns a 375px
   phone gives each name about 59px, and once the type scale lifted the names from 10.5px to its 12px floor,
   "Contender" and "Challenger" no longer fitted: the row read "ContenderChallengerElite". The floor stays; the
   layout gives way. Each column is now at least as wide as its own name (max-content) and shares what is left.

     L1  the ladder's columns are minmax(max-content, 1fr), so no name can be narrower than its text
     L2  a name never wraps (a wrapped name would push the row to two lines under one bar only)
     L3  the real rank names, at the floor size, fit the level card on a 360px pane with the 8px gaps between them.
         The estimate is deliberately generous (0.62em per character for a bold sans), so a new, longer rank name
         fails here before it collides on a phone.
     L4  the names are still 12px: the fix was not a smaller size */
const assert = require('node:assert');
const cx = require('./css-cascade.js');
const { RANKS } = require('../src/rewards.js');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

const rules = cx.load();
const declOf = (selector, prop) => {
  let value;
  for (const r of rules) {
    if (r.media || r.selector.trim() !== selector) continue;
    for (const d of r.decls) if (d.prop === prop) value = d.value;
  }
  assert.ok(value !== undefined, `no rule "${selector}" sets ${prop}`);
  return value;
};

check('L1 ladder columns are at least as wide as their name', () => {
  const cols = declOf('.gv-rw-ladder', 'grid-template-columns').replace(/\s+/g, ' ');
  assert.strictEqual(cols, 'repeat(5, minmax(max-content, 1fr))');
});
check('L2 a rank name never wraps', () => {
  assert.strictEqual(declOf('.gv-rw-rung span', 'white-space'), 'nowrap');
});
check('L3 the real rank names fit a 360px pane at the floor size', () => {
  assert.strictEqual(RANKS.length, 5, 'the ladder draws five columns');
  const fs = 12, perChar = 0.62 * fs, gap = 8, gutter = 16, cardPad = 16;
  const need = RANKS.reduce((n, r) => n + r.name.length * perChar, 0) + gap * (RANKS.length - 1);
  const have = 360 - 2 * gutter - 2 * cardPad;
  assert.ok(need <= have, `names need about ${need.toFixed(0)}px, the card has ${have}px`);
});
check('L5 names are held 8px apart', () => {
  assert.strictEqual(cx.pxOf(declOf('.gv-rw-ladder', 'gap')), 8);
});
check('L4 the names are still 12px', () => {
  assert.strictEqual(cx.pxOf(declOf('.gv-rw-rung span', 'font-size')), 12);
});

if (failed) { console.error(`${failed} check(s) failed`); process.exit(1); }
console.log('5 checks passed');
