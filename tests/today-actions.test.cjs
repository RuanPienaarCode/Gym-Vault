'use strict';
/* TODAY'S ACTIONS AND THE LEVEL STRIP (refinement step 1b, Dec 2026).

   Today drew four full-width buttons one under the other (284px: the Start label wrapped to two lines at 32px, then
   Log manually, Choose another workout, Log a freestyle session), and a level strip of three rows (72px). Now:

     A1  ONE primary Start (52px, its label on ONE line at 20px, an ellipsis when a day name is too long), then a PAIR of
         secondary buttons side by side (44px: "Choose another", "Log manually"), then ONE text button
         ("+ Log a freestyle session", 44px, no slab). Same order in every skin; Calm's pair are quiet text buttons.
     A2  every handler and visibility rule is as it was: the freestyle button exists on a day with nothing scheduled and
         when no plan exists (never on a training day), "Choose another" only when some plan has a day to start.
     A3  the Start label is a span of its own that cannot wrap
     A4  the level strip is ONE row: badge, "LEVEL n", rank, XP still to go; the bar is the thin line under it.

   The markup is read from the real page-dashboard.js in a fake DOM; the sizes through tests/css-cascade.js (specificity +
   source order over the real stylesheet). The browser harness is the oracle for what is laid out (one line, 52px).
   GV_DASHBOARD_JS / GV_STYLES_CSS point at broken copies (mutation testing). */
const assert = require('node:assert');
const H = require('./audit-1125-today-harness');
const cx = require('./css-cascade.js');
const { WEEKDAYS } = require('../src/constants');
const { todayISO, weekdayKey } = H.dates;

let failed = 0;
const queue = [];
const check = (name, fn) => queue.push(() => Promise.resolve().then(fn).then(
  () => console.log('  ok   ' + name),
  e => { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }));

const KEY = weekdayKey(todayISO());
const wk = n => WEEKDAYS[(WEEKDAYS.indexOf(KEY) + n) % 7];
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const classes = n => H.clsOf(n);
const label = n => H.buttonText(n);
const txt = H.txt;

/* a second plan so "Choose another" has something to offer */
const twoPlans = (todayDay, otherDay) => [
  H.mkPlan('Main', [todayDay, otherDay].filter(Boolean), { active: 'true' }),
  H.mkPlan('Lunch', [H.mkDay(wk(3), 'Lunch Circuit')], { active: 'false' }),
];
const restHero = o => H.first(H.renderToday(Object.assign({ plans: twoPlans(null, H.mkDay(wk(2), 'Legs')) }, o)).root, 'gv-hero');
const workHero = o => H.first(H.renderToday(Object.assign({ plans: twoPlans(H.mkDay(KEY, 'Push'), H.mkDay(wk(2), 'Pull')) }, o)).root, 'gv-hero');

/* the nodes under the head, in order, flattened one level (the Start slab holds the button) */
const actionKinds = hero => {
  const out = [];
  for (const c of hero.children.slice(1)) {
    const cl = classes(c);
    if (cl.includes('gv-btn-go') || cl.includes('gv-hero-action')) out.push('primary');
    else if (cl.includes('gv-hero-pair')) out.push('pair');
    else if (cl.includes('gv-hero-freestyle')) out.push('text');
  }
  return out;
};

/* ---------- A1 / A2: the markup ---------- */

check('today actions: one primary, a pair, one text button, in that order', () => {
  for (const skin of SKINS) {
    const hero = restHero({ settings: { skin } });
    assert.deepStrictEqual(actionKinds(hero), ['primary', 'pair', 'text'], `${skin}: a day with nothing scheduled`);
    assert.strictEqual(H.findAll(hero, 'gv-btn-go').length, 1, `${skin}: exactly one primary`);
    const pair = H.first(hero, 'gv-hero-pair');
    assert.deepStrictEqual(pair.children.map(label), ['Choose another', 'Log manually'], `${skin}: the pair, Choose another first`);
    assert.strictEqual(H.findAll(hero, 'gv-hero-freestyle').length, 1, `${skin}: exactly one text button`);
    assert.strictEqual(label(H.first(hero, 'gv-hero-freestyle')), 'Log a freestyle session');
    assert.ok(!H.findAll(hero, 'gv-hero-pair').some(p => p !== pair), `${skin}: one pair`);
  }
  /* a training day: Start, then the pair (the freestyle button never showed on a training day, and still does not) */
  for (const skin of SKINS) {
    const hero = workHero({ settings: { skin } });
    assert.deepStrictEqual(actionKinds(hero), ['primary', 'pair'], `${skin}: a training day`);
    assert.deepStrictEqual(H.first(hero, 'gv-hero-pair').children.map(label), ['Choose another', 'Log manually'], `${skin}: the pair`);
    assert.strictEqual(H.findAll(hero, 'gv-hero-freestyle').length, 0, `${skin}: no freestyle button on a training day (as before)`);
  }
});

check('today actions: visibility rules and handlers are unchanged', async () => {
  /* a plan with nothing to train (rest days only): no Start, no pair, only the text button */
  const restOnly = H.renderToday({ plans: [H.mkPlan('Rest only', [H.mkDay(KEY, 'Rest', []), H.mkDay(wk(2), 'Rest', [])], { active: 'true' })] });
  const rh = H.first(restOnly.root, 'gv-hero');
  assert.strictEqual(H.findAll(rh, 'gv-hero-pair').length, 0, 'nothing to start: no pair');
  assert.strictEqual(H.findAll(rh, 'gv-btn-go').length, 0, 'nothing to start: no Start');
  /* no plan at all: Go to Plans and the freestyle button, no pair */
  const none = H.renderToday({ plans: [] });
  const nh = H.first(none.root, 'gv-hero');
  assert.ok(H.hasButton(nh, /^Go to Plans$/) && H.hasButton(nh, /^Log a freestyle session$/), 'no plan: Go to Plans + freestyle');
  assert.strictEqual(H.findAll(nh, 'gv-hero-pair').length, 0, 'nothing to pair');
  /* handlers */
  const r = H.renderToday({ plans: twoPlans(null, H.mkDay(wk(2), 'Legs')) });
  await H.click(H.findButton(r.root, /^Log manually$/));
  assert.strictEqual(r.calls.startAlt.length, 1, 'Log manually still opens the other way to start');
  assert.strictEqual(r.calls.startAlt[0][1].name, 'Legs');
  await H.click(H.findButton(r.root, /^Log a freestyle session$/));
  assert.strictEqual(r.calls.startLog.length, 1, 'freestyle still starts a plain log');
  await H.click(H.findButton(r.root, /^Start Legs$/));
  assert.strictEqual(r.calls.start.length, 1, 'Start still starts the day');
  const before = H.opened.length;
  await H.click(H.findButton(r.root, /^Choose another$/));
  assert.strictEqual(H.opened.length, before + 1, 'Choose another still opens the picker');
});

/* ---------- A3: the Start label ---------- */

check('start label never wraps', () => {
  const LONG = 'The Very Long Day Name That A Person Typed Into Their Own Plan Note Today';
  const rest = H.first(H.renderToday({ plans: [H.mkPlan('Main', [H.mkDay(wk(2), LONG)], { active: 'true' })], settings: { skin: 'apex' } }).root, 'gv-hero');
  const work = H.first(H.renderToday({ plans: [H.mkPlan('Main', [H.mkDay(KEY, LONG)], { active: 'true' })], settings: { skin: 'apex' } }).root, 'gv-hero');
  const restGo = H.first(rest, 'gv-btn-go'), workGo = H.first(work, 'gv-btn-go');
  assert.strictEqual(H.first(restGo, 'gv-go-label') && txt(H.first(restGo, 'gv-go-label')), `Start ${LONG}`, 'rest day: the whole name is the label, in a span');
  assert.ok(H.first(workGo, 'gv-go-label'), 'training day: the label is in a span');
  /* the stylesheet lets that span shrink and end in an ellipsis, in every skin and both themes, and the button lays it out in a row */
  const rules = cx.load().filter(r => !/[+~]/.test(r.selector.replace(/\[[^\]]*\]/g, '')));
  for (const skin of SKINS) for (const theme of ['dark', 'light']) {
    const chain = cx.appChain({ theme, skin, narrow: true }, 'div.gv-today', 'div.gv-hero.gv-hero-today', 'button.gv-btn-go.gv-go-next', 'span.gv-go-label');
    const v = p => { const c = cx.computed(chain, p, rules); return c && c.value; };
    assert.strictEqual(v('white-space'), 'nowrap', `${skin}/${theme}: white-space`);
    assert.strictEqual(v('overflow'), 'hidden', `${skin}/${theme}: overflow`);
    assert.strictEqual(v('text-overflow'), 'ellipsis', `${skin}/${theme}: text-overflow`);
    assert.strictEqual(v('min-width'), '0', `${skin}/${theme}: min-width (a flex item may shrink below its text)`);
    const btn = chain.slice(0, -1);
    assert.strictEqual(cx.computed(btn, 'display', rules).value, 'flex', `${skin}/${theme}: the button is a flex row, so the label can shrink`);
  }
});
/* ---------- A1: the sizes ---------- */

const rules = cx.load().filter(r => !/[+~]/.test(r.selector.replace(/\[[^\]]*\]/g, '')));
const SPOTS = {
  primary: ['div.gv-today', 'div.gv-hero.gv-hero-today', 'button.gv-btn-go.gv-go-next'],
  primarySlab: ['div.gv-today', 'div.gv-hero.gv-hero-today', 'div.gv-hero-action', 'button.gv-btn-go'],
  another: ['div.gv-today', 'div.gv-hero.gv-hero-today', 'div.gv-hero-pair', 'button.gv-btn-hero-ghost.gv-hero-another'],
  manual: ['div.gv-today', 'div.gv-hero.gv-hero-today', 'div.gv-hero-pair', 'button.gv-btn-hero-ghost.gv-hero-manual'],
  text: ['div.gv-today', 'div.gv-hero.gv-hero-today', 'button.gv-btn-hero-ghost.gv-hero-freestyle'],
};
const num = (chain, prop) => {
  const c = cx.computed(chain, prop, rules);
  if (!c) return null;
  const v = cx.resolveVars(c.chain, c.value, rules);
  return /^-?\d+(\.\d+)?px$/.test(v) ? parseFloat(v) : v === '0' ? 0 : v;
};
/* a margin edge through the cascade: the winning rule may write the shorthand or the longhand */
const edge = (chain, side) => {
  const i = { top: 0, right: 1, bottom: 2, left: 3 }[side];
  const hit = cx.declarationsFor(chain, ['margin', 'margin-' + side], rules)[0];
  if (!hit) return 0;
  let v = cx.resolveVars(chain, hit.decl.value, rules);
  if (hit.decl.prop === 'margin') {
    const p = v.split(/\s+/);
    const full = p.length === 1 ? [p[0], p[0], p[0], p[0]] : p.length === 2 ? [p[0], p[1], p[0], p[1]] : p.length === 3 ? [p[0], p[1], p[2], p[1]] : p;
    v = full[i];
  }
  return v === '0' ? 0 : parseFloat(v);
};
for (const skin of SKINS) {
  for (const theme of ['dark', 'light']) {
    for (const narrow of [true, false]) {
      check(`today actions: sizes, ${skin}/${theme}/${narrow ? 'narrow' : 'wide'}`, () => {
        const at = (spot, extra) => cx.appChain({ theme, skin, narrow }, ...SPOTS[spot]);
        for (const spot of ['primary', 'primarySlab']) {
          const chain = at(spot);
          assert.strictEqual(num(chain, 'min-height'), 52, `${spot}: the primary is 52px tall`);
          const f = cx.computed(chain, 'font-size', rules);
          assert.strictEqual(cx.pxOf(f.value, 414, { chain: f.chain, rules }), 20, `${spot}: its label is 20px`);
        }
        for (const spot of ['another', 'manual']) {
          const chain = at(spot);
          assert.ok(num(chain, 'min-height') >= 44, `${spot}: at least 44px tall (${num(chain, 'min-height')})`);
          assert.strictEqual(num(chain, 'width'), 'auto', `${spot}: shares the row (width auto)`);
          assert.match(cx.computed(chain, 'flex', rules).value, /^1 1 0/, `${spot}: equal halves`);
          assert.strictEqual(edge(chain, 'top'), 0, `${spot}: the pair owns the spacing`);
        }
        const pair = cx.appChain({ theme, skin, narrow }, ...SPOTS.another.slice(0, 3));
        assert.strictEqual(cx.computed(pair, 'display', rules).value, 'flex', 'the pair is a row');
        assert.strictEqual(num(pair, 'gap'), 8, 'with 8px between the two');
        const t = at('text');
        assert.ok(num(t, 'min-height') >= 44, `the text button is at least 44px (${num(t, 'min-height')})`);
        const border = cx.computed(t, 'border', rules);
        assert.ok(border && /^(0|none)/.test(border.value), 'and draws no box');
        for (const spot of ['another', 'manual', 'text']) {
          const f = cx.computed(at(spot), 'font-size', rules);
          const px = cx.pxOf(f.value, 414, { chain: f.chain, rules });
          assert.ok([15, 17].includes(px), `${spot}: label ${px}px is on the ramp's body or row-title step`);
        }
      });
    }
  }
}

/* The text button and the pair's labels sit on the page's own colour (no flood): body-size text, so 4.5:1. The text button
   moved from the ink colour to the accent text token (Calm: its tint ink), which the contrast suite does not see by class. */
check('today actions: the text button and the pair read at 4.5:1 in every skin and theme', () => {
  for (const skin of SKINS) for (const theme of ['dark', 'light']) {
    for (const spot of ['text', 'another', 'manual']) {
      const chain = cx.appChain({ theme, skin, narrow: true, accent: skin === 'calm' ? 'olive' : 'lime' }, ...SPOTS[spot], 'span');
      const t = cx.textColor(chain, rules);
      const r = cx.ratio(t.fg, t.bg);
      /* the pair on a slab is read against the slab's own colour by textColor (--gv-slab); a quiet Calm text button against the card */
      assert.ok(r >= 4.5, `${skin}/${theme}/${spot}: ${r.toFixed(2)}:1 (${cx.hex(t.fg)} on ${cx.hex(t.bg)})`);
    }
  }
});

/* ---------- A4: the level strip ---------- */

check('level strip is one row', () => {
  for (const skin of SKINS) for (const theme of ['dark', 'light']) {
    const LV = ['div.gv-today', 'div.gv-slot-level', 'div.gv-rw-level', 'div.gv-rw-level-mid'];
    const at = (...inner) => cx.appChain({ theme, skin, narrow: true }, ...LV, ...inner);
    const disp = (...inner) => { const c = cx.computed(at(...inner), 'display', rules); return c && c.value; };
    const row = (...inner) => { const c = cx.computed(at(...inner), 'grid-row', rules); return c && c.value; };
    assert.strictEqual(disp(), 'grid', `${skin}/${theme}: the text column is a grid`);
    /* the wrappers dissolve (or, in Calm, the foot is not drawn at all), so title, rank and XP-to-go are grid items of row 1 */
    assert.strictEqual(disp('div.gv-rw-level-top'), 'contents', `${skin}/${theme}: the top wrapper dissolves into the grid`);
    assert.ok(['contents', 'none'].includes(disp('div.gv-rw-level-foot')), `${skin}/${theme}: the foot wrapper dissolves or is hidden (${disp('div.gv-rw-level-foot')})`);
    assert.strictEqual(row('div.gv-rw-level-top', 'b.gv-rw-level-title'), '1', `${skin}/${theme}: LEVEL n is on row 1`);
    assert.strictEqual(row('div.gv-rw-level-top', 'span.gv-rw-level-to'), '1', `${skin}/${theme}: XP to go is on row 1`);
    if (disp('div.gv-rw-level-foot') === 'contents') assert.strictEqual(row('div.gv-rw-level-foot', 'span.gv-rw-level-rank'), '1', `${skin}/${theme}: the rank is on row 1`);
    assert.strictEqual(disp('div.gv-rw-level-foot', 'span.gv-rw-level-into'), 'none', `${skin}/${theme}: "n / m XP" is not drawn (the bar says it)`);
    assert.strictEqual(row('div.gv-rw-bar.is-thin'), '2', `${skin}/${theme}: the bar is the line under the row`);
  }
});

check('level strip: the markup the CSS dissolves is the markup rewards-ui builds', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'rewards-ui.js'), 'utf8');
  const fn = src.slice(src.indexOf('function levelNode'), src.indexOf('function questNode'));
  for (const cls of ['gv-rw-level-mid', 'gv-rw-level-top', 'gv-rw-level-title', 'gv-rw-level-to', 'gv-rw-level-foot', 'gv-rw-level-rank', 'gv-rw-level-into', 'gv-rw-bar']) {
    assert.ok(fn.includes(cls) || cls === 'gv-rw-bar', `levelNode builds .${cls}`);
  }
  assert.ok(fn.indexOf('gv-rw-level-top') < fn.indexOf('barNode') && fn.indexOf('barNode') < fn.indexOf('gv-rw-level-foot'), 'top, bar, foot in that DOM order (the grid places them by row)');
});

(async () => {
  for (const t of queue) await t();
  if (failed) { console.error(`today-actions: ${failed} failed`); process.exit(1); }
  console.log('today-actions OK');
})();
