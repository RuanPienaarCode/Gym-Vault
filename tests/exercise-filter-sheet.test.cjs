'use strict';
/* THE FILTER SHEET (refinement L3, Dec 2026).

   S1  four groups, in this order: Type (4), Focus (12), Kit (the seven equipment keys + Other, each with an icon),
       Counted in (4).
   S2  a chip or tile is a button with aria-pressed that flips on a tap, with a tick drawn while on (colour is never the
       only signal), and it changes the draft only.
   S3  the header and the Apply button carry the live count, over the library AND the page's search text.
   S4  leaving the sheet any way except Apply changes nothing: the page's filters are what they were.
   S5  Apply hands over the draft; the page narrows to it.
   S6  Clear all empties the draft (and is inert at zero); a draft never mutates the filters it started from.
   S7  every chip and tile has a 44px hit area in every skin, both themes (the stylesheet's own boxes, via the cascade).
   S8  the sheet is a bottom sheet: fixed to the bottom edge, full width, its footer clears the home indicator. */
const assert = require('node:assert');
const S = require('./exercise-page-stub');
const cx = require('./css-cascade.js');
const F = require('../src/exercise-filter');
const page = require('../src/page-exercises');
const sheetMod = require('../src/exercise-filter-sheet');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 5).join('\n       ')); }
};

const LIB = [
  S.ex('Dumbbell Bench Press', { type: 'strength', muscles: ['chest', 'triceps'], equipment: 'dumbbells', unit: 'kg' }),
  S.ex('Push-ups', { type: 'strength', muscles: ['chest', 'triceps', 'core'], equipment: 'bodyweight', unit: 'reps' }),
  S.ex('Pull-ups', { type: 'strength', muscles: ['back', 'biceps'], equipment: 'bar', unit: 'reps' }),
  S.ex('Plank', { type: 'skill', muscles: ['core'], equipment: 'bodyweight', unit: 'seconds' }),
  S.ex('Trail Run', { type: 'cardio', muscles: ['full body'], equipment: 'trail or road', unit: 'km' }),
];
const openSheet = (filters, q, onApply) => {
  const sheet = new sheetMod.ExerciseFilterSheet({}, { filters: filters || F.emptyFilters(), q: q || '', exercises: () => LIB, onApply: onApply || (() => {}) });
  sheet.open();
  return sheet;
};
const btn = (sheet, group, key) => S.all(sheet.contentEl, 'gv-chip').find(b => b.attrs['data-group'] === group && b.attrs['data-key'] === key);
const pressed = b => b.attrs['aria-pressed'];

check('S1 four groups in order, with the real options; kit tiles carry icons', () => {
  const sheet = openSheet();
  const secs = S.all(sheet.contentEl, 'gv-sheet-sec');
  assert.deepStrictEqual(secs.map(s => S.text(S.one(s, 'gv-sheet-lab'))), ['Type', 'Focus', 'Kit', 'Counted in']);
  const counts = secs.map(s => S.all(s, 'gv-chip').length);
  assert.deepStrictEqual(counts, [4, 12, 8, 4]);
  const kit = S.all(secs[2], 'gv-chip');
  assert.deepStrictEqual(kit.map(b => b.attrs['data-key']), ['bar', 'bodyweight', 'dumbbells', 'kettlebell', 'box', 'band', 'bench', 'other']);
  assert.deepStrictEqual(kit.map(b => S.text(b)), ['Pull-up bar', 'Bodyweight', 'Dumbbells', 'Kettlebell', 'Box or step', 'Resistance band', 'Bench', 'Other']);
  for (const b of kit) assert.strictEqual(S.all(b, 'gv-ico').length, 1, 'each kit tile has an icon: ' + b.attrs['data-key']);
  assert.deepStrictEqual(Object.keys(sheetMod.KIT_ICONS).sort(), F.kitOptions().map(o => o.key).sort());
  assert.ok(S.all(secs[0], 'gv-chip').every(b => b.tag === 'button'));
  assert.strictEqual(S.all(secs[1], 'gv-chip').map(S.text).join(','), 'Chest,Back,Shoulders,Biceps,Triceps,Forearms,Core,Glutes,Quads,Hamstrings,Calves,Full body');
});

check('S2 a tap flips aria-pressed and draws a tick; a second tap undoes both', () => {
  const sheet = openSheet();
  const b = btn(sheet, 'muscle', 'chest');
  assert.strictEqual(pressed(b), 'false');
  assert.strictEqual(S.all(b, 'gv-fchip-tick').length, 0);
  S.click(b);
  assert.strictEqual(pressed(b), 'true');
  assert.strictEqual(S.all(b, 'gv-fchip-tick').length, 1, 'a tick, so colour is not the only sign');
  assert.ok(S.hasClass(b, 'on'));
  S.click(b);
  assert.strictEqual(pressed(b), 'false');
  assert.strictEqual(S.all(b, 'gv-fchip-tick').length, 0);
  assert.ok(!S.hasClass(b, 'on'));
});

check('S3 the header and Apply carry the live count, with the search text counted in', () => {
  const sheet = openSheet(F.emptyFilters(), '');
  assert.strictEqual(S.text(S.one(sheet.contentEl, 'gv-sheet-name')), '5 exercises');
  assert.strictEqual(S.text(S.one(sheet.contentEl, 'gv-sheet-primary')), 'Show 5 exercises');
  S.click(btn(sheet, 'muscle', 'chest'));
  assert.strictEqual(S.text(S.one(sheet.contentEl, 'gv-sheet-primary')), 'Show 2 exercises');
  assert.strictEqual(S.text(S.one(sheet.contentEl, 'gv-sheet-name')), '2 of 5 exercises');
  assert.strictEqual(S.text(S.one(sheet.contentEl, 'gv-sheet-kicker')), 'Filters · 1 on');
  S.click(btn(sheet, 'kit', 'dumbbells'));
  assert.strictEqual(S.text(S.one(sheet.contentEl, 'gv-sheet-primary')), 'Show 1 exercise');
  S.click(btn(sheet, 'type', 'cardio'));
  assert.strictEqual(S.text(S.one(sheet.contentEl, 'gv-sheet-primary')), 'No exercises match');
  const withSearch = openSheet(F.emptyFilters(), 'ups');
  assert.strictEqual(S.text(S.one(withSearch.contentEl, 'gv-sheet-primary')), 'Show 2 exercises', 'only the two "ups"');
});

check('S4 closing without Apply changes nothing', () => {
  const ctx = S.mkCtx(LIB);
  ctx.state.exercisesUi = { q: '', filters: F.toggleValue(F.emptyFilters(), 'type', 'strength') };
  const root = S.T.mkNode('div'); page.render(ctx, root);
  const before = JSON.stringify(ctx.state.exercisesUi.filters);
  S.click(S.one(root, 'gv-exl-filters'));
  const sheet = S.opened[S.opened.length - 1];
  S.click(btn(sheet, 'muscle', 'back'));
  S.click(btn(sheet, 'kit', 'bar'));
  assert.strictEqual(S.text(S.one(sheet.contentEl, 'gv-sheet-kicker')), 'Filters · 3 on');
  S.click(S.one(sheet.contentEl, 'gv-sheet-x'));                  // the close button
  assert.strictEqual(sheet.closed, true);
  assert.strictEqual(JSON.stringify(ctx.state.exercisesUi.filters), before, 'the close button');
  S.click(S.one(root, 'gv-exl-filters'));
  const again = S.opened[S.opened.length - 1];
  S.click(btn(again, 'unit', 'kg'));
  again.close();                                                   // Escape, or a tap outside, is Modal.close()
  assert.strictEqual(JSON.stringify(ctx.state.exercisesUi.filters), before, 'Escape / scrim');
  assert.strictEqual(S.text(S.one(root, 'gv-exl-count')), '3 of 5 exercises', 'and the list still shows the old filter');
});

check('S5 Apply hands over the draft and the page narrows to it', () => {
  const ctx = S.mkCtx(LIB);
  const root = S.T.mkNode('div'); root.scrollTop = 99; page.render(ctx, root);
  S.click(S.one(root, 'gv-exl-filters'));
  const sheet = S.opened[S.opened.length - 1];
  S.click(btn(sheet, 'muscle', 'chest'));
  S.click(btn(sheet, 'kit', 'dumbbells'));
  S.click(S.one(sheet.contentEl, 'gv-sheet-primary'));
  assert.strictEqual(sheet.closed, true);
  assert.deepStrictEqual(ctx.state.exercisesUi.filters, { type: [], muscle: ['chest'], kit: ['dumbbells'], unit: [] });
  assert.deepStrictEqual(S.all(root, 'gv-exl-name').map(S.text), ['Dumbbell Bench Press']);
  assert.strictEqual(S.text(S.one(root, 'gv-exl-badge')), '2');
  assert.strictEqual(root.scrollTop, 0, 'a new result starts at the top');
  /* reopened, the sheet starts on what is applied */
  S.click(S.one(root, 'gv-exl-filters'));
  const next = S.opened[S.opened.length - 1];
  assert.strictEqual(pressed(btn(next, 'muscle', 'chest')), 'true');
  assert.strictEqual(pressed(btn(next, 'kit', 'dumbbells')), 'true');
  assert.strictEqual(pressed(btn(next, 'muscle', 'back')), 'false');
});

check('S6 Clear all empties the draft, is inert at zero, and the starting filters are never mutated', () => {
  const start = F.toggleValue(F.emptyFilters(), 'type', 'strength');
  const frozen = JSON.stringify(start);
  const got = [];
  const sheet = openSheet(start, '', f => got.push(f));
  S.click(btn(sheet, 'muscle', 'core'));
  assert.strictEqual(JSON.stringify(start), frozen, 'the caller\'s filters are not the draft');
  const clear = S.one(sheet.contentEl, 'gv-sheet-clear');
  assert.strictEqual(clear.attrs['aria-disabled'], 'false');
  S.click(clear);
  assert.strictEqual(S.all(sheet.contentEl, 'gv-chip').filter(b => pressed(b) === 'true').length, 0);
  assert.strictEqual(clear.disabled, true);
  assert.strictEqual(clear.attrs['aria-disabled'], 'true');
  assert.strictEqual(S.text(S.one(sheet.contentEl, 'gv-sheet-primary')), 'Show 5 exercises');
  S.click(S.one(sheet.contentEl, 'gv-sheet-primary'));
  assert.deepStrictEqual(got, [F.emptyFilters()], 'Apply after Clear all applies none');
});

/* ---------- the stylesheet ---------- */

const rules = cx.load().filter(r => !/::?(before|after)\s*$/.test(r.selector));
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const num = (chain, prop) => { const c = cx.computed(chain, prop, rules); if (!c) return null; const v = cx.resolveVars(c.chain, c.value, rules).trim(); return /^-?\d+(\.\d+)?(px)?$/.test(v) ? parseFloat(v) : v; };
const sheetChain = (skin, theme, ...inner) => cx.chainOf([
  'body.is-mobile.is-phone.theme-' + theme,
  `div.modal.gv-modal.gv-sheet.gv-sheet-filters.gv-app.gv-skin-${skin}.gv-accent-lime`,
  ...inner]);

check('S7 every chip and tile has a 44px hit area in every skin, both themes', () => {
  const bad = [];
  for (const skin of SKINS) for (const theme of ['dark', 'light']) {
    const chip = sheetChain(skin, theme, 'div.gv-sheet-body', 'div.gv-sheet-sec', 'div.gv-sheet-chips', 'button.gv-chip.gv-fchip');
    const tile = sheetChain(skin, theme, 'div.gv-sheet-body', 'div.gv-sheet-sec', 'div.gv-sheet-tiles', 'button.gv-chip.gv-ftile');
    for (const [n, c] of [['chip', chip], ['tile', tile]]) {
      const h = num(c, 'min-height'), hh = num(c, 'height');
      const tall = Math.max(typeof h === 'number' ? h : 0, typeof hh === 'number' ? hh : 0);
      if (tall < 44) bad.push(`${skin}/${theme} ${n}: ${tall}px`);
    }
  }
  assert.deepStrictEqual(bad, []);
});

check('S8 a bottom sheet: fixed to the bottom edge, full width, the footer clears the home indicator', () => {
  for (const skin of SKINS) for (const theme of ['dark', 'light']) {
    const m = sheetChain(skin, theme);
    assert.strictEqual(num(m, 'position'), 'fixed', `${skin}/${theme}: position`);
    assert.strictEqual(num(m, 'bottom'), 0, `${skin}/${theme}: bottom`);
    assert.strictEqual(num(m, 'left'), 0);
    assert.strictEqual(num(m, 'right'), 0);
    assert.strictEqual(num(m, 'top'), 'auto');
    assert.strictEqual(num(m, 'width'), '100%');
    const foot = cx.declarationsFor(sheetChain(skin, theme, 'div.gv-sheet-foot'), ['padding-bottom', 'padding'], rules)[0];
    assert.ok(foot && /env\(safe-area-inset-bottom/.test(foot.decl.value), `${skin}/${theme}: the footer pads by the safe-area inset (${foot && foot.decl.value})`);
    const body = sheetChain(skin, theme, 'div.gv-sheet-body');
    assert.strictEqual(num(body, 'overflow-y'), 'auto', `${skin}/${theme}: the middle scrolls`);
    assert.strictEqual(num(body, 'min-height'), 0, `${skin}/${theme}: and may shrink (flex)`);
  }
});

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('exercise filter sheet OK');
