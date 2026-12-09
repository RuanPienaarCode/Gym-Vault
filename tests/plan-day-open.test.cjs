'use strict';
/* A DAY OPENS IN PLACE (refinement L4, Dec 2026: contract A, A4 and A5).

   The plan page's week is a numbered timeline; a row is one button that opens its day where it stands:

     - ONE day is open at a time, and the open one is announced with aria-expanded; tapping it again closes it; a reload (every write
       redraws the page) keeps the same day open;
     - a day's exercises are built when it opens and dropped when it closes (a seven-day plan does not load seven days of pictures);
     - an exercise row is a 56px picture slot, the name, a grey line (the kit it needs, "Last 7 Dec" when a workout note says so) and the
       dose as a pill whose text is the plan line's OWN words (rxLabel: "3 × 8-12", "5 × submax", "1 set", "30 s"), never recomputed;
     - the day's three actions: Start, Log manually (Guided when Settings says so), Add exercise. Start here is quiet: the page's one
       lime Start is the bar's.

   Markup: the real page-plans.js in a fake DOM (plans-dom-stub's openDay taps a row); sizes through tests/plan-css-probe.js.
   GV_STYLES_CSS points at a broken copy (mutation testing). */
const assert = require('node:assert');
const Module = require('node:module');
const { makeDocument, fire, flat, byTag, hasClass, obsidianStub, rowHeads, openDay } = require('./plans-dom-stub');
const probe = require('./plan-css-probe');

global.document = makeDocument();
const origLoad = Module._load;
Module._load = (req, ...rest) => (req === 'obsidian' ? obsidianStub : origLoad(req, ...rest));
const plansPage = require('../src/page-plans');
require('../src/page-exercise-detail');
Module._load = origLoad;
const { todayISO, weekdayKey } = require('../src/dates');
const { WEEKDAYS } = require('../src/constants');

let n = 0;
const check = (name, fn) => { fn(); n++; console.log(`  ok   ${name}`); };
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const KEY = weekdayKey(todayISO());
const wk = i => WEEKDAYS[(WEEKDAYS.indexOf(KEY) + i) % 7];
const NOW = todayISO();

const line = (exercise, sets, target) => ({ exercise, sets, target });
const mkDay = (name, weekday, items, extra) => ({ name, weekday, notes: [], ...(extra || {}), items, parts: items.map(item => ({ kind: 'item', item })) });
const mkPlan = days => ({ name: 'Get Over The Bar', file: { path: 'Gym/Plans/Get Over The Bar.md' }, fm: { active: true }, model: { intro: [], days } });
const ex = (name, fm) => ({ name, fm: { type: 'strength', ...fm }, file: { path: `Gym/Exercises/${name}.md` } });
const EXERCISES = [ex('Pull-ups', { equipment: 'bar' }), ex('Dips', { equipment: 'dumbbells' }), ex('Push-ups', { equipment: 'bodyweight' }), ex('Plank', { equipment: 'bodyweight' })];
const DAY_A = () => mkDay('A Pull', wk(0), [line('Pull-ups', 3, '8-12'), line('Dips', 5, 'submax'), line('Not In The Library', 1, '')], { notes: ['Strength for the muscle-up.'] });
const DAY_B = () => mkDay('B Push', wk(1), [line('Push-ups', null, '30 s'), line('Plank', 3, '65% max'), line('Pull-ups', 2, '')]);
const DAY_C = () => mkDay('C Legs', wk(2), [line('Dips', 4, '6')]);
const WORKOUTS = [{ name: 'earlier', fm: { date: '2026-11-30', plan: 'Get Over The Bar', day: 'A Pull', duration_min: 31 }, rows: [{ exercise: 'Pull-ups', set: 1, reps: 8, weight_kg: '', seconds: '', note: '' }] }];

function render(opts) {
  const o = opts || {};
  const plan = mkPlan([DAY_A(), DAY_B(), DAY_C()]);
  const calls = { nav: [], start: [], startAlt: [] };
  const ctx = {
    data: { plans: [plan], exercises: EXERCISES, workouts: o.workouts || WORKOUTS, goals: [] }, app: {},
    state: { params: { plan: plan.name }, ...(o.state || {}) }, settings: { weekStart: KEY, ...(o.settings || {}) },
    io: { setFavourite: async () => true },
    nav: (...a) => calls.nav.push(a), rerender: () => {}, reload: () => {}, notice: () => {},
    start: (p, d) => calls.start.push([p.name, d.name]), startAlt: (p, d) => calls.startAlt.push([p.name, d.name]), startLog: () => {}, openFile: () => {},
    backTo: f => f, back: () => {}, activePlan: () => plan, mainPlans: () => [plan],
  };
  const root = global.document.createElement('div');
  plansPage.render(ctx, root);
  return { root, calls, ctx, plan };
}
const all = (root, cls) => flat(root).filter(x => x.nodeType === 1 && hasClass(x, cls));
const expanded = root => rowHeads(root).map(h => h.attrs['aria-expanded']);
const rowsOf = root => all(root, 'gv-plan-row');
const panelOf = (root, i) => all(rowsOf(root)[i], 'gv-plan-daypanel')[0];

check('A4 the week is a numbered list of rows, each ONE button with aria-expanded=false and a panel that is hidden and empty', () => {
  const { root } = render();
  assert.strictEqual(all(root, 'gv-plan-timeline')[0].tag, 'ol');
  assert.deepStrictEqual(rowsOf(root).map(r => r.tag), ['li', 'li', 'li']);
  assert.deepStrictEqual(rowHeads(root).map(h => h.tag), ['button', 'button', 'button']);
  assert.deepStrictEqual(expanded(root), ['false', 'false', 'false']);
  rowHeads(root).forEach((h, i) => {
    const p = panelOf(root, i);
    assert.strictEqual(h.attrs['aria-controls'], p.attrs.id, 'the button names its panel');
    assert.strictEqual(p.attrs.role, 'region');
    assert.strictEqual(p.hidden, true);
    assert.strictEqual(p.children.length, 0, 'a closed day builds nothing');
  });
  assert.strictEqual(flat(root).filter(x => x.tag === 'button' && /^Start /.test(x.attrs['aria-label'] || '')).length, 1, 'only the bar\'s Start exists while every day is closed');
});

check('A5 a tap opens that day: aria-expanded=true, the row marked open, the panel built and shown', () => {
  const { root, ctx } = render();
  openDay(root, 1);
  assert.deepStrictEqual(expanded(root), ['false', 'true', 'false']);
  assert.ok(hasClass(rowsOf(root)[1], 'open') && !hasClass(rowsOf(root)[0], 'open'));
  assert.strictEqual(panelOf(root, 1).hidden, false);
  assert.ok(panelOf(root, 1).children.length > 0);
  assert.strictEqual(panelOf(root, 0).children.length, 0);
  assert.strictEqual(ctx.state.plansUi.open, 1, 'the open day is kept in the page state, so a reload keeps it');
});

check('A5 ONE day at a time: opening another closes the first (and drops its exercises); tapping the open day closes it', () => {
  const { root, ctx } = render();
  openDay(root, 0);
  openDay(root, 2);
  assert.deepStrictEqual(expanded(root), ['false', 'false', 'true']);
  assert.strictEqual(panelOf(root, 0).hidden, true);
  assert.strictEqual(panelOf(root, 0).children.length, 0, 'closed again: nothing left built');
  assert.strictEqual(rowHeads(root).filter(h => h.attrs['aria-expanded'] === 'true').length, 1);
  openDay(root, 2);
  assert.deepStrictEqual(expanded(root), ['false', 'false', 'false']);
  assert.strictEqual(ctx.state.plansUi.open, null);
});

check('A5 a reload (the page is drawn again from the same state) keeps the open day open', () => {
  const first = render();
  openDay(first.root, 1);
  const again = render({ state: { plansUi: first.ctx.state.plansUi } });
  assert.deepStrictEqual(expanded(again.root), ['false', 'true', 'false']);
  assert.ok(panelOf(again.root, 1).children.length > 0);
});

check('A5 an exercise row: the 56px slot, the name, a grey line with the kit and when it was last done, and the dose pill', () => {
  const { root } = render();
  openDay(root, 0);
  const rows = all(panelOf(root, 0), 'gv-plan-ex');
  assert.strictEqual(rows.length, 3);
  const [pull, dips, ghost] = rows;
  for (const r of rows) assert.strictEqual(all(r, 'gv-plan-slot').length, 1, 'every row has its slot');
  assert.strictEqual(all(pull, 'gv-day-item-name')[0].textContent, 'Pull-ups');
  assert.ok(/^Pull-up bar · Last \d{1,2} \w{3}/.test(all(pull, 'gv-plan-ex-sub')[0].textContent), all(pull, 'gv-plan-ex-sub')[0].textContent);
  assert.strictEqual(all(dips, 'gv-plan-ex-sub')[0].textContent, 'Dumbbells', 'no workout names it: no "Last"');
  assert.strictEqual(all(ghost, 'gv-plan-ex-sub').length, 0);
  assert.strictEqual(all(ghost, 'gv-day-item-nonote')[0].textContent, 'No exercise note', 'a line with no note says so in place');
  assert.strictEqual(pull.attrs.role, 'button', 'a real exercise opens its note');
  assert.ok(!ghost.attrs.role, 'a name with no note stays inert');
});

check('A5 the dose pill is the plan line\'s own words, verbatim: "3 × 8-12", "5 × submax", "1 set", "30 s", "3 × 65% max", "2 sets"', () => {
  const { root } = render();
  const dose = i => all(panelOf(root, i), 'gv-plan-dose').map(x => x.textContent);
  openDay(root, 0);
  assert.deepStrictEqual(dose(0), ['3 × 8-12', '5 × submax', '1 set']);
  openDay(root, 1);
  assert.deepStrictEqual(dose(1), ['30 s', '3 × 65% max', '2 sets']);
  assert.ok(all(panelOf(root, 1), 'gv-plan-dose').every(x => hasClass(x, 'gv-day-item-rx')), 'the existing dose style carries it');
});

check('A5 a line with no dose at all draws no pill (never an empty one)', () => {
  const plan = mkPlan([mkDay('A', wk(0), [{ exercise: 'Plank', sets: null, target: '' }])]);
  const calls = [];
  const ctx = { data: { plans: [plan], exercises: EXERCISES, workouts: [], goals: [] }, app: {}, state: { params: { plan: plan.name } }, settings: { weekStart: KEY }, io: { setFavourite: async () => true }, nav: (...a) => calls.push(a), rerender() {}, reload() {}, notice() {}, start() {}, startAlt() {}, startLog() {}, openFile() {}, backTo: f => f, back() {}, activePlan: () => plan, mainPlan: () => plan, mainPlans: () => [plan] };
  const root = global.document.createElement('div');
  plansPage.render(ctx, root);
  openDay(root, 0);
  assert.strictEqual(all(root, 'gv-plan-dose').length, 0);
});

check('A5 an exercise row opens the exercise (the route and path the library uses); the day\'s notes and kit chips are in the panel', () => {
  const { root, calls } = render();
  openDay(root, 0);
  const pull = all(panelOf(root, 0), 'gv-plan-ex')[0];
  fire(pull, 'click', { target: { closest: () => null } });
  assert.deepStrictEqual(calls.nav, [['exercise', { exercise: 'Pull-ups', path: 'Gym/Exercises/Pull-ups.md' }]]);
  assert.ok(/Strength for the muscle-up/.test(all(panelOf(root, 0), 'gv-day-note')[0].textContent));
  assert.deepStrictEqual(all(all(panelOf(root, 0), 'gv-day-kit')[0], 'gv-tag').map(t => t.textContent), ['Pull-up bar', 'Dumbbells']);
});

check('A5 the opened day has its three actions: Start (quiet), Log manually (Guided when Settings says so), Add exercise', () => {
  const { root, calls, plan } = render();
  openDay(root, 1);
  const actions = all(panelOf(root, 1), 'gv-plan-dayactions')[0];
  const [start, alt, addrow] = actions.children;
  /* 5d: "Add exercise" now shares a row with "Add from library" */
  assert.ok(hasClass(addrow, 'gv-wb-addrow'));
  const [add, lib] = addrow.children;
  assert.ok(hasClass(lib, 'gv-add-line') && /Add from library/.test(lib.textContent));
  assert.strictEqual(start.attrs['aria-label'], 'Start B Push');
  assert.ok(hasClass(start, 'gv-btn-ghost'), 'quiet: the page keeps ONE lime Start, the bar\'s');
  assert.strictEqual(alt.attrs['aria-label'], 'Log manually: B Push');
  assert.ok(hasClass(add, 'gv-add-line') && /Add exercise/.test(add.textContent));
  fire(start, 'click', {});
  fire(alt, 'click', {});
  assert.deepStrictEqual(calls.start, [['Get Over The Bar', 'B Push']]);
  assert.deepStrictEqual(calls.startAlt, [['Get Over The Bar', 'B Push']]);
  const g = render({ settings: { startOpens: 'log' } });
  openDay(g.root, 1);
  assert.strictEqual(all(panelOf(g.root, 1), 'gv-plan-dayactions')[0].children[1].attrs['aria-label'], 'Guided: B Push');
  assert.ok(plan);
});

check('A4 a row says what it is: the number, or a tick and the date + minutes when done this week, and "Up next" on the next one only', () => {
  const none = render({ workouts: [] });
  assert.deepStrictEqual(all(none.root, 'gv-plan-num').map(x => x.textContent), ['1', '2', '3']);
  assert.deepStrictEqual(all(none.root, 'gv-plan-nextflag').length, 1);
  assert.ok(hasClass(rowsOf(none.root)[0], 'next'));
  assert.deepStrictEqual(all(none.root, 'gv-plan-rowsub').map(x => x.textContent.replace(/^\w+ · /, '')), ['3 exercises', '3 exercises', '1 exercise']);
  const done = render({ workouts: [{ name: 'today', fm: { date: NOW, plan: 'Get Over The Bar', day: 'A Pull', duration_min: 34 }, rows: [] }] });
  assert.ok(hasClass(rowsOf(done.root)[0], 'done') && !hasClass(rowsOf(done.root)[0], 'next'));
  assert.strictEqual(all(rowsOf(done.root)[0], 'gv-plan-num')[0].textContent, '', 'a tick (an icon), not a number');
  assert.ok(/ · done · 34 min$/.test(all(rowsOf(done.root)[0], 'gv-plan-rowsub')[0].textContent), all(rowsOf(done.root)[0], 'gv-plan-rowsub')[0].textContent);
  assert.ok(hasClass(rowsOf(done.root)[1], 'next'));
  assert.strictEqual(all(done.root, 'gv-plan-nextflag').length, 1);
});

/* ---------- the stylesheet ---------- */

const day = (o, ...inner) => probe.chain(o, 'div.gv-plan-page', 'ol.gv-plan-timeline', 'li.gv-plan-row', 'div.gv-plan-daypanel', ...inner);
const PHONE = { phone: true, narrow: true };

check('A5 a closed panel is display: none; the exercise rows are 56px of picture, one line of flex, and tappable (>= 44px)', () => {
  for (const skin of SKINS) {
    const o = { skin, theme: 'dark', ...PHONE };
    const panel = probe.chain({ ...o }, 'div.gv-plan-page', 'ol.gv-plan-timeline', 'li.gv-plan-row', 'div.gv-plan-daypanel[hidden]');
    assert.strictEqual(probe.value(panel, 'display'), 'none', `${skin}: hidden`);
    const slot = day(o, 'div.gv-plan-daybody', 'div.gv-day-items', 'div.gv-day-item.gv-plan-ex', 'span.gv-plan-slot');
    assert.strictEqual(probe.len(slot, 'width'), 56, `${skin}: slot`);
    assert.strictEqual(probe.len(slot, 'height'), 56, `${skin}: slot`);
    const row = day(o, 'div.gv-plan-daybody', 'div.gv-day-items', 'div.gv-day-item.gv-plan-ex');
    assert.strictEqual(probe.value(row, 'flex-wrap'), 'nowrap', `${skin}: a row never wraps its pill under the name`);
    const pad = probe.box(row, 'padding');
    assert.ok(56 + pad[0] + pad[2] >= 44, `${skin}: the row is taller than a thumb`);
    const dose = day(o, 'div.gv-plan-daybody', 'div.gv-day-items', 'div.gv-day-item.gv-plan-ex', 'span.gv-day-item-rx.gv-plan-dose');
    assert.strictEqual(probe.value(dose, 'white-space'), 'nowrap', `${skin}: the pill is one line`);
    assert.strictEqual(probe.value(dose, 'flex'), '0 0 auto', `${skin}: and keeps its width`);
    const main = day(o, 'div.gv-plan-daybody', 'div.gv-day-items', 'div.gv-day-item.gv-plan-ex', 'span.gv-plan-ex-main');
    assert.strictEqual(probe.len(main, 'min-width'), 0, `${skin}: the name column can shrink`);
  }
});

check('A5 the day\'s buttons are 44px tall and share the row; Add exercise takes a full row of its own', () => {
  for (const skin of SKINS) {
    const o = { skin, theme: 'dark', ...PHONE };
    const actions = day(o, 'div.gv-plan-daybody', 'div.gv-plan-dayactions');
    assert.strictEqual(probe.value(actions, 'flex-wrap'), 'wrap', skin);
    const btn = day(o, 'div.gv-plan-daybody', 'div.gv-plan-dayactions', 'button.gv-btn.gv-btn-small.gv-btn-ghost');
    assert.ok(probe.len(btn, 'min-height') >= 44, `${skin}: 44px`);
    assert.strictEqual(probe.value(btn, 'flex'), '1 1 0', `${skin}: the two share the row`);
    /* 5d: "Add exercise" now shares its own full row with "Add from library" (div.gv-wb-addrow); each is 44px and grows
       to fill the row, wrapping to a row each where the two do not fit */
    const addrow = day(o, 'div.gv-plan-daybody', 'div.gv-plan-dayactions', 'div.gv-wb-addrow');
    assert.strictEqual(probe.value(addrow, 'flex'), '1 0 100%', `${skin}: its own row`);
    for (const btn of ['button.gv-add-line', 'button.gv-add-line.gv-wb-fromlib']) {
      const add = day(o, 'div.gv-plan-daybody', 'div.gv-plan-dayactions', 'div.gv-wb-addrow', btn);
      assert.strictEqual(probe.value(add, 'flex'), '1 1 auto', `${skin}: ${btn} fills the row`);
      assert.ok(probe.len(add, 'min-height') >= 44, `${skin}: ${btn} 44px`);
    }
  }
});

check('A4 the open row\'s chevron turns over', () => {
  const o = { skin: 'apex', theme: 'dark', ...PHONE };
  const chev = probe.chain(o, 'div.gv-plan-page', 'ol.gv-plan-timeline', 'li.gv-plan-row.open', 'button.gv-plan-rowhead', 'span.gv-plan-rowend', 'span.gv-plan-chev');
  assert.strictEqual(probe.value(chev, 'transform'), 'rotate(180deg)');
  const closed = probe.chain(o, 'div.gv-plan-page', 'ol.gv-plan-timeline', 'li.gv-plan-row', 'button.gv-plan-rowhead', 'span.gv-plan-rowend', 'span.gv-plan-chev');
  assert.strictEqual(probe.value(closed, 'transform'), null, 'closed: not turned');
});

console.log(`plan day open OK (${n} checks)`);
