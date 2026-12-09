'use strict';
/* THE TIMING SHEET'S STYLES (refinement 5a, contract 3 and 8), read from the real stylesheet through the cascade
   (tests/css-cascade.js, tests/plan-css-probe.js): in every skin and both themes

     - the steppers are 44px targets and their values are at the 20 token; the quick set-ups, the rhythm row, the
       Minutes | Rounds buttons and the player's Timing button are 44px or more; the primary and Reset are 52;
     - names are 15, the line under a name 13, the caption 12 (13 and sentence case in Calm);
     - a hidden row is not drawn;
     - the block is one block under its banner, every rule in it carries a gv-tm- class of its own
       (the lesson of two lanes styling .gv-sheet), and it has no colour literal.
   GV_STYLES_CSS points at a broken copy (mutation testing). */
const assert = require('node:assert');
const fs = require('node:fs');
const cx = require('./css-cascade.js');
const probe = require('./plan-css-probe');

const checks = [];
const check = (name, fn) => checks.push([name, fn]);
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const THEMES = ['dark', 'light'];

/* `desktop`: no phone classes on the body, so the host's own touch-size rules are not in play and the sheet's rules stand alone. */
const dialog = (skin, theme, ...inner) => dialogOn(false, skin, theme, ...inner);
const dialogOn = (desktop, skin, theme, ...inner) => cx.chainOf([
  'body.theme-' + theme + (desktop ? '' : '.is-mobile.is-phone'), 'div.modal-container.gv-sheet-host',
  'div.modal.gv-modal.gv-sheet.gv-sheet-plan.gv-app.gv-skin-' + skin + '.gv-accent-lime', 'div.modal-content', 'div.gv-tm-sheet', ...inner]);
const px = (chain) => {
  const f = cx.computed(chain, 'font-size', probe.rules);
  assert.ok(f, 'no font-size');
  return cx.pxOf(f.value, 414, { chain: f.chain, rules: probe.rules });
};
const each = fn => { for (const skin of SKINS) for (const theme of THEMES) fn(skin, theme); };

check('the steppers are 44px, their values are at the 20 token, in every skin and theme', () => each((skin, theme) => {
  const btn = dialog(skin, theme, 'div.gv-tm-row', 'div.gv-tm-step', 'button.gv-icon-btn.gv-tm-btn');
  assert.strictEqual(probe.len(btn, 'width'), 44, `${skin}/${theme} width`);
  assert.strictEqual(probe.len(btn, 'height'), 44, `${skin}/${theme} height`);
  assert.strictEqual(px(dialog(skin, theme, 'div.gv-tm-row', 'div.gv-tm-step', 'div.gv-tm-val')), 20, `${skin}/${theme} value`);
}));

check('on a desktop pane (no phone rules to lean on) the steppers are still 44px', () => each((skin, theme) => {
  const btn = dialogOn(true, skin, theme, 'div.gv-tm-row', 'div.gv-tm-step', 'button.gv-icon-btn.gv-tm-btn');
  assert.strictEqual(probe.len(btn, 'width'), 44, `${skin}/${theme} width`);
  assert.strictEqual(probe.len(btn, 'height'), 44, `${skin}/${theme} height`);
}));

check('names are 15, the line under a name 13, the caption 12 (13 and sentence case in Calm)', () => each((skin, theme) => {
  assert.strictEqual(px(dialog(skin, theme, 'div.gv-tm-row', 'div.gv-tm-label', 'div.gv-tm-name')), 15, skin);
  assert.strictEqual(px(dialog(skin, theme, 'div.gv-tm-row', 'div.gv-tm-label', 'div.gv-tm-sub')), 13, skin);
  const kick = dialog(skin, theme, 'div.gv-tm-kick');
  assert.strictEqual(px(kick), skin === 'calm' ? 13 : 12, skin);
  assert.strictEqual(probe.value(kick, 'text-transform'), skin === 'calm' ? 'none' : 'uppercase', `${skin}: Calm is sentence case`);
  assert.strictEqual(px(dialog(skin, theme, 'p.gv-tm-note')), 15, `${skin}: the paused line is read mid-workout`);
}));

check('the quick set-ups are 44px high at 15, never uppercase', () => each((skin, theme) => {
  const b = dialog(skin, theme, 'div.gv-segmented.gv-tm-presets', 'button.gv-segmented-btn.gv-tm-preset');
  assert.ok(probe.len(b, 'min-height') >= 44, `${skin}/${theme}`);
  assert.strictEqual(px(b), 15, skin);
  assert.strictEqual(probe.value(b, 'text-transform'), 'none', skin);
}));

check('the footer: Reset and the primary are 52px high; the primary takes the room', () => each((skin, theme) => {
  const primary = dialog(skin, theme, 'div.gv-tm-foot', 'div.gv-tm-btnrow', 'button.gv-btn-go.gv-tm-primary');
  const reset = dialog(skin, theme, 'div.gv-tm-foot', 'div.gv-tm-btnrow', 'button.gv-btn.gv-btn-ghost.gv-tm-reset');
  assert.ok(probe.len(primary, 'min-height') >= 52, `${skin}/${theme} primary`);
  assert.ok(probe.len(reset, 'min-height') >= 52, `${skin}/${theme} reset`);
  assert.strictEqual(probe.value(primary, 'flex'), '1 1 auto', skin);
  assert.strictEqual(px(primary), skin === 'calm' ? 17 : 20, `${skin}: the primary's label`);
}));

check('a row that is hidden is not drawn; a shown one is a 56px row', () => each((skin, theme) => {
  assert.strictEqual(probe.value(dialog(skin, theme, 'div.gv-tm-row[hidden]'), 'display'), 'none', skin);
  assert.ok(probe.len(dialog(skin, theme, 'div.gv-tm-row'), 'min-height') >= 56, skin);
}));

check('the rhythm row on the pre-start screen is a 56px target with its value at 15', () => each((skin, theme) => {
  const row = cx.appChain({ theme, skin, narrow: true, host: ['is-mobile', 'is-phone'] }, 'div.gv-guidesetup', 'div.gv-card-list', 'button.gv-card.gv-optrow.gv-tm-rhythm');
  assert.ok(probe.len(row, 'min-height') >= 56, `${skin}/${theme}`);
  assert.strictEqual(probe.value(row, 'width'), '100%');
  const val = cx.appChain({ theme, skin, narrow: true, host: ['is-mobile', 'is-phone'] }, 'div.gv-guidesetup', 'div.gv-card-list', 'button.gv-card.gv-optrow.gv-tm-rhythm', 'span.gv-tm-rhythm-val');
  assert.strictEqual(px(val), 15, skin);
}));

check('the Minutes | Rounds buttons are 44px high; the player\'s Timing button is 44px square', () => each((skin, theme) => {
  const host = { theme, skin, narrow: true, host: ['is-mobile', 'is-phone'] };
  const seg = cx.appChain(host, 'div.gv-guidesetup', 'div.gv-setup-dial', 'div.gv-dial-row', 'div.gv-dial-readout', 'div.gv-segmented.gv-tm-by', 'button.gv-segmented-btn.gv-tm-by-btn');
  assert.ok(probe.len(seg, 'min-height') >= 44, `${skin}/${theme} Minutes | Rounds`);
  const open = cx.appChain(host, 'div.gv-session-page', 'div.gv-session-top', 'div.gv-session-top-row', 'button.gv-icon-btn.gv-tm-open');
  assert.strictEqual(probe.len(open, 'width'), 44, `${skin}/${theme} Timing button`);
  assert.strictEqual(probe.len(open, 'height'), 44);
}));

check('a Rest interval counts down in the same accent as the breather before it', () => each((skin, theme) => {
  const mk = kind => cx.appChain({ theme, skin, narrow: true, host: ['is-mobile', 'is-phone'] }, 'div.gv-session-page', `div.gv-session-body.gv-timed.gv-timed-${kind}`, 'div.gv-timed-count');
  assert.strictEqual(probe.value(mk('rest'), 'color'), probe.value(mk('transition'), 'color'), `${skin}/${theme}`);
}));

/* ---------- the block ---------- */
const src = fs.readFileSync(process.env.GV_STYLES_CSS || cx.SRC_CSS, 'utf8');
const BANNER = '/* ===== REFINE 2026-12 · 5a TIMING ====='; /* ===== */
const at = src.indexOf(BANNER);

check('the block has its banner, once (it is appended at the end of the file; other lanes append their own blocks after it)', () => {
  assert.ok(at > 0, 'banner present');
  assert.strictEqual(src.split(BANNER).length - 1, 1, 'once');
});

function blockOf() {
  const next = src.indexOf('/* ===== REFINE 2026-12', at + BANNER.length);
  return src.slice(at, next === -1 ? src.length : next);
}
const stripComments = t => t.replace(/\/\*[\s\S]*?\*\//g, '');

check('every { in the block is closed inside it, and a blank line separates it from what follows', () => {
  const b = stripComments(blockOf());
  assert.strictEqual((b.match(/\{/g) || []).length, (b.match(/\}/g) || []).length);
  assert.ok(/\n\n$/.test(blockOf()) || at + blockOf().length === src.length, 'blank line after (or end of file)');
});

check('every rule in the block carries a gv-tm- class of its own (or the one Rest-interval hook)', () => {
  const b = stripComments(blockOf());
  const bad = [];
  for (const m of b.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const sel of m[1].split(',').map(s => s.trim()).filter(Boolean)) {
      if (!/\.gv-tm-|\.gv-timed-rest\b/.test(sel)) bad.push(sel);
    }
  }
  assert.deepStrictEqual(bad, [], 'selectors with no class of this lane');
});

check('no colour literal and no glow in the block', () => {
  const b = stripComments(blockOf());
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(b), 'colours come from tokens');
  assert.ok(!/box-shadow|text-shadow|filter:\s*drop-shadow/.test(b), 'no shadows, no glows');
  assert.ok(!/:focus-visible|color-mix\(|:has\(|@container|@layer/.test(b), 'nothing newer than iOS 15 here');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok   ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name}\n  ${e.message}`); }
}
if (failed) { console.log(`${failed} of ${checks.length} failed`); process.exit(1); }
console.log(`timing css OK (${checks.length} checks)`);
