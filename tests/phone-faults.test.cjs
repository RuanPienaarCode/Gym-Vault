'use strict';
/* TWO FAULTS RUAN SAW ON THEIR IPHONE (23 Dec 2026), fixed for every look.

   THE SEARCH BOX WAS 160PX TALL. `.gv-app .gv-search` is `flex: 1 1 160px`, a WIDTH in every toolbar it sits in. In the
   workout picker it is a direct child of .modal-content, and Obsidian makes that a flex COLUMN on a phone
   (`.is-phone .modal-content { display: flex; flex-direction: column }`), so the 160px became its height. `display: block`
   and `width: 100%` do not touch a flex basis. A search field in a dialog therefore has no basis of its own.

   THE SLIDER'S HANDLE SAT ABOVE ITS LINE. It was centred by a sum: a 6px track and a -11px margin on a 28px handle. That is
   right only where the handle is laid out from the track's top edge. The track is now as tall as the handle and paints its
   6px line in the middle, so the two share one box and there is nothing to add up, however an engine aligns them.
   What moved it on the phone: Obsidian 1.15's app.css gives every handle `top: -9px` on mobile (-6px on a computer), and a
   larger pull and size under `:active`. 1.16 dropped those but scales the pressed handle
   (half as wide on Android). So ours says top: 0, says it again while pressed, and never scales. */
const assert = require('node:assert');
const cx = require('./css-cascade');
const { POSTER_SKINS } = require('../src/constants');

const rules = cx.load();
let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + e.message); }
};
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];

check('a search field in a dialog has no 160px basis to turn into a height', () => {
  for (const skin of SKINS) {
    const cls = `div.modal.gv-modal.gv-app.gv-skin-${skin}${POSTER_SKINS.includes(skin) ? '.gv-skin-poster' : ''}`;
    const flex = cx.computed(cx.chainOf([cls, 'div.modal-content', 'input.gv-search']), 'flex', rules).value;
    assert.match(flex, /^(none|0 0 auto)$/, `${skin}: flex is ${flex}`);
  }
});

check('in a toolbar it still shares the row', () => {
  assert.match(cx.computed(cx.chainOf(['div.gv-app.gv-skin-apex.gv-skin-poster', 'div.gv-toolbar', 'input.gv-search']), 'flex', rules).value, /^1 1 1[26]0px$/);
});

/* The cascade engine does not model ::-webkit-slider-*, so these read the declarations of every rule that names one. */
const sliderDecls = (cls, part, prop) => rules.filter(r => r.selector.includes(cls) && r.selector.endsWith('::-webkit-slider-' + part))
  .flatMap(r => r.decls.filter(d => d.prop === prop).map(d => d.value));

check('the slider: track and handle are one height, no offset, the handle\'s border inside it', () => {
  for (const cls of ['.gv-dial-range', '.gv-photo-scrub']) {
    const track = new Set(sliderDecls(cls, 'runnable-track', 'height')), thumb = new Set(sliderDecls(cls, 'thumb', 'height'));
    assert.deepStrictEqual([...track], [...thumb], `${cls}: track ${[...track]} against handle ${[...thumb]}`);
    assert.deepStrictEqual([...new Set(sliderDecls(cls, 'thumb', 'margin-top'))], ['0'], cls + ': the host\'s own margin is reset');
    assert.deepStrictEqual([...new Set(sliderDecls(cls, 'thumb', 'box-sizing'))], ['border-box'], cls);
    assert.deepStrictEqual([...new Set(sliderDecls(cls, 'thumb', '-webkit-appearance'))], ['none'], cls);
    for (const part of ['thumb', 'thumb:active']) {
      assert.deepStrictEqual([...new Set(sliderDecls(cls, part, 'top'))], ['0'], `${cls} ${part}: Obsidian 1.15 pulls it up with top`);
    }
    assert.deepStrictEqual([...new Set(sliderDecls(cls, 'thumb:active', 'height'))], [...thumb], cls + ': the same size while pressed');
    assert.deepStrictEqual([...new Set(sliderDecls(cls, 'thumb:active', 'scale'))], ['1'], cls + ': 1.16 scales it while pressed');
    const line = sliderDecls(cls, 'runnable-track', 'background');
    assert.ok(line.length && line.every(v => /center/.test(v) && /6px/.test(v)), `${cls}: the 6px line is painted in the middle: ${line}`);
  }
});

if (failed) { console.error(`phone-faults: ${failed} check(s) failed`); process.exit(1); }
console.log('phone-faults: all checks passed');
