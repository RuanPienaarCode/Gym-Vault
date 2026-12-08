'use strict';
/* A ROW OF THE EXERCISE LIBRARY (refinement L3, Dec 2026).

   R1  the row is 72px at least and its picture slot 56 x 56, read through the real stylesheet (tests/css-cascade.js) in
       every skin, both themes, narrow pane; the name is on the type scale (20 in the display skins, 17 in Calm), one line
       with an ellipsis, the grey line is 13.
   R2  there is no Edit and no Delete on a row: no pencil, no trash, no button named Edit or Delete.
   R3  the whole row is ONE control: a real <button> that opens the exercise page with its name AND path, whose hit area
       the stylesheet stretches over the row; the picture slot is a SECOND button, a sibling above it, that opens the
       preview and does not open the exercise.
   R4  the grey line is "type · main muscle · kit"; Calm's is "muscle · type".
   R5  the best figure shows only when the exercise has one, in its own unit.
   R6  the picture is the first frame of the exercise's own image, lazy; with none the slot holds the type icon; a failed
       picture is dropped so the slot shows; a first paint builds no pictures, they come as rows near the screen.
   R7  the preview sheet gets the exercise, the grey line, and an Open that goes to the same place the row goes. */
const assert = require('node:assert');
const S = require('./exercise-page-stub');
const cx = require('./css-cascade.js');
const page = require('../src/page-exercises');
const thumb = require('../src/exercise-thumb');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 5).join('\n       ')); }
};

const rules = cx.load().filter(r => !/[+~]/.test(r.selector.replace(/\[[^\]]*\]/g, '')));
const all = cx.load();
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const px = (chain, prop, rs) => {
  const c = cx.computed(chain, prop, rs || rules);
  assert.ok(c, prop + ' has no value on ' + chain[chain.length - 1].tag);
  const v = cx.resolveVars(c.chain, c.value, rs || rules).trim();
  return /^-?\d+(\.\d+)?(px)?$/.test(v) ? parseFloat(v) : v;
};
const val = (chain, prop, rs) => { const c = cx.computed(chain, prop, rs || rules); return c ? cx.resolveVars(c.chain, c.value, rs || rules).trim() : null; };

const ex = (name, fm) => S.ex(name, fm);
const PULL = ex('Pull-ups', { type: 'strength', muscles: ['back', 'biceps'], equipment: 'bar', unit: 'reps', image: 'https://example.test/pull-0.jpg' });
const RUN = ex('Long Trail Run', { type: 'cardio', muscles: ['full body'], equipment: 'trail or road', unit: 'km' });
const NOTHING = ex('Mystery', {});
const wk = (exercise, rowsOf) => ({ fm: { date: '2026-12-01' }, rows: rowsOf.map((r, i) => Object.assign({ exercise, set: i + 1, reps: '', weight_kg: '', seconds: '', distance_km: '' }, r)) });

const row = (ctx, e, opts) => page.exerciseRow(ctx, e, Object.assign({ best: () => page.bestFigure(ctx.data.workouts, e) }, opts || {}));

check('R1 row min-height 72 and picture slot 56 x 56, every skin, both themes', () => {
  for (const skin of SKINS) for (const theme of ['dark', 'light']) {
    const at = (...inner) => cx.appChain({ theme, skin, narrow: true }, 'div.gv-exl-list', 'section.gv-exl-group', 'div.gv-exl-row', ...inner);
    const r = at();
    assert.ok(px(r, 'min-height') >= 72, `${skin}/${theme}: row min-height ${px(r, 'min-height')}`);
    const pic = at('button.gv-exl-pic');
    assert.strictEqual(px(pic, 'width'), 56, `${skin}/${theme}: slot width`);
    assert.strictEqual(px(pic, 'height'), 56, `${skin}/${theme}: slot height`);
    assert.strictEqual(px(at('button.gv-exl-open', 'span.gv-exl-main', 'span.gv-exl-name'), 'font-size'), skin === 'calm' ? 17 : 20, `${skin}/${theme}: the name`);
    assert.strictEqual(px(at('button.gv-exl-open', 'span.gv-exl-main', 'span.gv-exl-meta'), 'font-size'), 13, `${skin}/${theme}: the grey line`);
    const name = at('button.gv-exl-open', 'span.gv-exl-main', 'span.gv-exl-name');
    assert.strictEqual(val(name, 'white-space'), 'nowrap', `${skin}/${theme}: the name is one line`);
    assert.strictEqual(val(name, 'text-overflow'), 'ellipsis', `${skin}/${theme}: ... with an ellipsis`);
    assert.strictEqual(val(name, 'overflow'), 'hidden');
    const meta = at('button.gv-exl-open', 'span.gv-exl-main', 'span.gv-exl-meta');
    assert.strictEqual(val(meta, 'white-space'), 'nowrap');
    assert.strictEqual(val(meta, 'text-overflow'), 'ellipsis');
  }
});

check('R2 no Edit or Delete on a row', () => {
  const ctx = S.mkCtx([PULL]);
  const r = row(ctx, PULL);
  const buttons = S.flat(r).filter(n => n.tag === 'button');
  assert.strictEqual(buttons.length, 2, 'exactly the picture button and the open button');
  for (const b of buttons) assert.doesNotMatch(String(b.attrs['aria-label'] || '') + S.text(b), /\b(edit|delete)\b/i);
  assert.strictEqual(S.all(r, 'gv-icon-btn').length, 0);
  assert.strictEqual(S.all(r, 'gv-card-actions').length, 0);
  S.icons.length = 0;
  row(ctx, ex('Fresh', { type: 'strength' }));
  assert.ok(!S.icons.includes('pencil') && !S.icons.includes('trash-2'), 'no pencil or trash icon is drawn for a row');
});

check('R3 the whole row is one real button that opens the exercise; the picture is a separate button above it', () => {
  const ctx = S.mkCtx([PULL]);
  const r = row(ctx, PULL);
  const open = S.one(r, 'gv-exl-open');
  const pic = S.one(r, 'gv-exl-pic');
  assert.strictEqual(open.tag, 'button');
  assert.strictEqual(pic.tag, 'button');
  assert.strictEqual(S.all(open, 'gv-exl-pic').length, 0, 'the picture button is not inside the open button');
  assert.strictEqual(S.all(pic, 'gv-exl-open').length, 0);
  assert.ok(r.children.includes(pic) && r.children.includes(open), 'both are direct children of the row');
  assert.strictEqual(open.attrs['aria-label'], 'Open Pull-ups');
  assert.strictEqual(pic.attrs['aria-label'], 'Preview Pull-ups');
  assert.match(S.text(open), /Pull-ups/);
  S.click(open);
  assert.deepStrictEqual(ctx.navs, [['exercise', { exercise: 'Pull-ups', path: 'Gym/Exercises/Pull-ups.md' }]], 'the name AND the path');
  ctx.navs.length = 0;
  const before = S.opened.length;
  S.click(pic);
  assert.strictEqual(S.opened.length, before + 1, 'the picture opens a sheet');
  assert.deepStrictEqual(ctx.navs, [], 'and does not open the exercise page');
});

check('R3 the stylesheet stretches the open button\'s hit area over the whole row, with the picture above it', () => {
  for (const skin of SKINS) for (const theme of ['dark', 'light']) {
    const o = { theme, skin, narrow: true };
    const chainRow = cx.appChain(o, 'div.gv-exl-list', 'section.gv-exl-group', 'div.gv-exl-row');
    assert.strictEqual(val(chainRow, 'position'), 'relative', `${skin}/${theme}: the row anchors the hit area`);
    const open = cx.appChain(o, 'div.gv-exl-list', 'section.gv-exl-group', 'div.gv-exl-row', 'button.gv-exl-open');
    assert.notStrictEqual(val(open, 'position'), 'relative', `${skin}/${theme}: the open button must not anchor its own ::before (it would stop at the text)`);
    assert.ok(!val(open, 'position') || val(open, 'position') === 'static', `${skin}/${theme}: the open button is static`);
    const before = all.filter(r => /::before\s*$/.test(r.selector)).map(r => Object.assign({}, r, { selector: r.selector.replace(/::before\s*$/, '') }));
    assert.strictEqual(px(open, 'position', before), 'absolute', `${skin}/${theme}: ::before is absolute`);
    for (const side of ['top', 'right', 'bottom', 'left']) assert.strictEqual(px(open, side, before), 0, `${skin}/${theme}: ::before ${side}`);
    const pic = cx.appChain(o, 'div.gv-exl-list', 'section.gv-exl-group', 'div.gv-exl-row', 'button.gv-exl-pic');
    assert.strictEqual(val(pic, 'position'), 'relative', `${skin}/${theme}: the picture is positioned`);
    assert.ok(Number(val(pic, 'z-index')) >= 1, `${skin}/${theme}: and stacked above the stretched hit area`);
  }
});

check('R4 the grey line: type, main muscle, kit; Calm says muscle and type only', () => {
  assert.strictEqual(page.metaLine(PULL, false), 'Strength · Back · Pull-up bar');
  assert.strictEqual(page.metaLine(PULL, true), 'Back · Strength');
  assert.strictEqual(page.metaLine(RUN, false), 'Cardio · Full body · Trail or road');
  assert.strictEqual(page.metaLine(NOTHING, false), 'Strength', 'an empty note still says its type, and nothing invented');
  assert.strictEqual(page.metaLine(ex('Two', { type: 'skill', muscles: ['core'], equipment: ['bar', 'kettlebell'] }), false), 'Skill · Core · Pull-up bar, Kettlebell');
  const ctx = S.mkCtx([PULL]);
  assert.strictEqual(S.text(S.one(row(ctx, PULL), 'gv-exl-meta')), 'Strength · Back · Pull-up bar');
  assert.strictEqual(S.text(S.one(row(ctx, PULL, { calm: true }), 'gv-exl-meta')), 'Back · Strength');
});

check('R5 the best figure only when there is one, in the exercise\'s own unit', () => {
  const lift = ex('Press', { unit: 'kg' });
  const hold = ex('Plank', { unit: 'seconds' });
  const reps = ex('Push-ups', { unit: 'reps' });
  const ctx = S.mkCtx([lift, hold, reps, RUN], {});
  ctx.data.workouts = [wk('Press', [{ reps: '5', weight_kg: '40' }, { reps: '5', weight_kg: '50' }]), wk('Plank', [{ seconds: '75' }]), wk('Push-ups', [{ reps: '12' }, { reps: '20' }]), wk('Long Trail Run', [{ distance_km: '6.5' }])];
  assert.strictEqual(S.text(S.one(row(ctx, lift), 'gv-exl-best')), '50kgbest');
  assert.strictEqual(S.text(S.one(S.one(row(ctx, reps), 'gv-exl-best'), 'gv-exl-best').children[0]), '20');
  assert.match(S.text(S.one(row(ctx, hold), 'gv-exl-best')), /^1:15best$/);
  assert.strictEqual(S.text(S.one(row(ctx, RUN), 'gv-exl-best')), '6.5kmbest');
  assert.strictEqual(S.all(row(ctx, NOTHING), 'gv-exl-best').length, 0, 'never logged: no figure, no placeholder dash');
});

check('R6 the picture: the first frame of the exercise\'s own image, lazy; else the type icon; never remote filler', () => {
  const ctx = S.mkCtx([PULL, RUN]);
  const r = row(ctx, PULL);
  const imgs = S.all(r, 'gv-exl-img');
  assert.strictEqual(imgs.length, 1);
  assert.strictEqual(imgs[0].tag, 'img');
  assert.strictEqual(imgs[0].attrs.src, 'https://example.test/pull-0.jpg');
  assert.strictEqual(imgs[0].attrs.loading, 'lazy');
  assert.strictEqual(imgs[0].attrs.alt, '', 'decorative: the button already has the name');
  S.icons.length = 0;
  const none = row(ctx, RUN);
  assert.strictEqual(S.all(none, 'gv-exl-img').length, 0, 'no image: no <img>, and no remote placeholder');
  assert.ok(S.all(none, 'gv-exl-ph').length === 1);
  assert.ok(S.icons.includes('heart-pulse'), 'the cardio icon stands in');
  for (const [type, icon] of [['strength', 'dumbbell'], ['cardio', 'heart-pulse'], ['mobility', 'activity'], ['skill', 'target']]) assert.strictEqual(thumb.typeIcon(type), icon);
  /* a picture that fails to load is dropped, the slot underneath stays */
  const failing = row(ctx, PULL);
  const img = S.one(failing, 'gv-exl-img');
  S.fire(img, 'error');
  assert.strictEqual(S.all(failing, 'gv-exl-img').length, 0);
  assert.strictEqual(S.all(failing, 'gv-exl-ph').length, 1);
});

check('R6 first paint builds no pictures: they come as rows near the screen', () => {
  const seen = [];
  global.IntersectionObserver = class {
    constructor(cb, o) { this.cb = cb; this.o = o; this.nodes = []; seen.push(this); }
    observe(n) { this.nodes.push(n); } unobserve(n) { this.nodes = this.nodes.filter(x => x !== n); } disconnect() { this.nodes = []; }
  };
  try {
    const lib = []; for (let i = 0; i < 200; i++) lib.push(ex('Move ' + i, { type: 'strength', muscles: ['chest'], image: `https://example.test/m${i}-0.jpg` }));
    const ctx = S.mkCtx(lib);
    const root = S.T.mkNode('div'); page.render(ctx, root);
    assert.strictEqual(S.all(root, 'gv-exl-row').length, 200);
    assert.strictEqual(S.all(root, 'gv-exl-img').length, 0, '200 rows, no picture built yet');
    const io = seen[seen.length - 1];
    assert.strictEqual(io.nodes.length, 200, 'every row is being watched');
    assert.match(io.o.rootMargin, /^\d+px/, 'with a margin so a picture is ready before it scrolls in');
    const near = io.nodes[3];
    io.cb([{ target: near, isIntersecting: true }]);
    assert.strictEqual(S.all(root, 'gv-exl-img').length, 1, 'one row came near: one picture');
    assert.strictEqual(io.nodes.length, 199, 'and it is no longer watched');
    io.cb([{ target: io.nodes[0], isIntersecting: false }]);
    assert.strictEqual(S.all(root, 'gv-exl-img').length, 1, 'a row leaving the zone builds nothing');
  } finally { delete global.IntersectionObserver; }
});

check('R7 the preview sheet gets the exercise and the grey line; its Open goes where the row goes', () => {
  const ctx = S.mkCtx([PULL]);
  const r = row(ctx, PULL);
  S.click(S.one(r, 'gv-exl-pic'));
  const sheet = S.opened[S.opened.length - 1];
  assert.strictEqual(sheet.o.ex, PULL);
  assert.strictEqual(sheet.o.line, 'Strength · Back · Pull-up bar');
  assert.strictEqual(sheet.modalEl.className.includes('gv-sheet'), true);
  const buttons = S.all(sheet.contentEl, 'gv-btn');
  assert.deepStrictEqual(buttons.map(S.text), ['Open exercise'], 'one button');
  S.click(buttons[0]);
  assert.strictEqual(sheet.closed, true);
  assert.deepStrictEqual(ctx.navs, [['exercise', { exercise: 'Pull-ups', path: 'Gym/Exercises/Pull-ups.md' }]]);
});

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('exercise row OK');
