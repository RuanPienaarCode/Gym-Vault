'use strict';
/* THE PLAN PAGE (refinement L4, Dec 2026: contract A, the page itself; the opened day is tests/plan-day-open.test.cjs, the sheet
   tests/plan-run-sheet.test.cjs, the week's data tests/plan-week-timeline.test.cjs).

     A1  the title block: Back, then the star, the pencil and the three dots (each a .gv-icon-btn, 44px on a phone), the title on
         its own row. Edit mode swaps the pencil for Done; the star and the dots stay.
     A2  one compact row: the role, Active or Paused, "How this plan runs" (it opens the sheet). Nothing else of the old controls is
         on the page.
     A3  the weekly goal's circles, and "1 of 3 this week", ONLY when a `workouts-per-week` goal with a target exists.
     A6  "Trained N weeks on this plan" only when N can be counted from workout notes that name the plan.
     A7  the plan's notes are one closed disclosure.
     A8  the sticky "Up next" bar: the one Start (52px). Not drawn for a paused plan, in edit mode, or with nothing left this week.
         It is the page's LAST block and sticks flush to the bottom of the pane: its offsets are minus the page's own bottom padding,
         whichever skin / phone / floating-navbar case sets that padding.
     A9  edit mode keeps the day cards it always had.

   Markup: the real page-plans.js in a fake DOM. Sizes: tests/css-cascade.js through tests/plan-css-probe.js over the real stylesheet.
   The browser harness is the oracle for the laid-out result. GV_STYLES_CSS points at a broken copy (mutation testing). */
const assert = require('node:assert');
const Module = require('node:module');
const { makeDocument, fire, flat, byTag, hasClass, obsidianStub } = require('./plans-dom-stub');
const probe = require('./plan-css-probe');

/* A Menu that records itself: the page builds one from the three dots. */
const menus = [];
class Menu {
  constructor() { this.items = []; menus.push(this); }
  addItem(cb) {
    const it = { title: '', icon: '', fn: null };
    const api = { setTitle: t => { it.title = t; return api; }, setIcon: i => { it.icon = i; return api; }, onClick: f => { it.fn = f; return api; } };
    cb(api); this.items.push(it); return this;
  }
  showAtMouseEvent(e) { this.at = { x: e.clientX, y: e.clientY }; }
  showAtPosition(p) { this.at = p; }
}
global.document = makeDocument();
const stub = { ...obsidianStub, Menu };
const origLoad = Module._load;
Module._load = (req, ...rest) => (req === 'obsidian' ? stub : origLoad(req, ...rest));
const plansPage = require('../src/page-plans');
require('../src/page-exercise-detail');
const { todayISO, weekdayKey } = require('../src/dates');
const { WEEKDAYS } = require('../src/constants');

let n = 0;
const checks = [];
const check = (name, fn) => checks.push([name, fn]);
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const THEMES = ['light', 'dark'];

const KEY = weekdayKey(todayISO());
const wk = i => WEEKDAYS[(WEEKDAYS.indexOf(KEY) + i) % 7];
const mkDay = (name, weekday, exercises) => {
  const items = (exercises || ['Push-ups']).map(e => ({ exercise: e, sets: 3, target: '10' }));
  return { name, weekday, notes: [], items, parts: items.map(item => ({ kind: 'item', item })) };
};
const mkPlan = (name, fm, days, intro) => ({ name, file: { path: `Gym/Plans/${name}.md` }, fm: { active: true, ...fm }, model: { intro: intro || [], days } });
const workout = (date, plan, day, minutes) => ({ name: `${date} ${day}`, fm: { date, plan, day, duration_min: minutes }, rows: [] });
const NOW = todayISO();

/* three sessions: today's weekday, +1, +2. weekStart = today's weekday, so all three are "today or later" in the week. */
const PLAN = () => mkPlan('Get Over The Bar', {}, [mkDay('A Pull', wk(0)), mkDay('B Push', wk(1)), mkDay('C Legs', wk(2))], ['At-home strength, four days a week.']);

function render(opts) {
  const o = opts || {};
  const plan = o.plan || PLAN();
  const calls = { nav: [], start: [], startAlt: [], open: [], rerender: 0 };
  const state = { params: { plan: plan.name }, ...(o.state || {}) };
  const ctx = {
    data: { plans: [plan], exercises: [], workouts: o.workouts || [], goals: o.goals || [] }, app: {}, state,
    settings: { weekStart: KEY, ...(o.settings || {}) },
    io: { setFavourite: async () => true },
    nav: (...a) => calls.nav.push(a), rerender: () => { calls.rerender++; }, reload: () => {}, notice: () => {},
    start: (p, d) => calls.start.push([p.name, d.name]), startAlt: (p, d) => calls.startAlt.push([p.name, d.name]), startLog: () => {},
    openFile: f => calls.open.push(f.path), backTo: f => f, back: () => {},
    activePlan: () => (o.off ? null : plan), mainPlans: () => [plan],
  };
  const root = global.document.createElement('div');
  plansPage.render(ctx, root);
  return { root, calls, ctx, plan };
}
const all = (root, cls) => flat(root).filter(x => x.nodeType === 1 && hasClass(x, cls));
const one = (root, cls) => { const f = all(root, cls); assert.strictEqual(f.length, 1, `exactly one .${cls}, found ${f.length}`); return f[0]; };
const goal = (metric, target) => ({ name: 'Goal', fm: { metric, target }, file: { path: 'Gym/Goals/g.md' } });

/* ---------- A1: the title block ---------- */

check('A1 title block: Back, the three actions (star, pencil, dots), then the title; the page is one wrapper', () => {
  const { root } = render();
  assert.strictEqual(root.children.length, 1, 'the page is ONE wrapper in the scroller');
  assert.ok(hasClass(root.children[0], 'gv-plan-page'));
  const bar = one(root, 'gv-toolbar-plan');
  assert.ok(hasClass(bar, 'gv-toolbar'));
  assert.deepStrictEqual(bar.children.map(c => c.tag), ['button', 'div', 'h2']);
  assert.ok(/^Back to /.test(bar.children[0].attrs['aria-label']));
  assert.ok(hasClass(bar.children[1], 'gv-toolbar-actions'));
  assert.ok(hasClass(bar.children[2], 'gv-toolbar-title') && bar.children[2].textContent === 'Get Over The Bar');
  const [star, edit, more] = bar.children[1].children;
  assert.ok(hasClass(star, 'gv-plan-fav') && star.attrs['aria-label'] === 'Favourite Get Over The Bar');
  assert.ok(hasClass(edit, 'gv-plan-edit') && edit.attrs['aria-label'] === 'Edit plan' && edit.attrs['aria-pressed'] === 'false');
  assert.ok(hasClass(more, 'gv-plan-more') && more.attrs['aria-label'] === 'More actions' && more.attrs['aria-haspopup'] === 'menu');
  for (const b of [star, edit, more, bar.children[0]]) assert.ok(hasClass(b, 'gv-icon-btn'), 'each is an icon button (the 44px rule)');
});

check('A1 the pencil opens edit mode (the page redraws), Done leaves it; the star and the dots stay in both', () => {
  const { root, calls, ctx } = render();
  fire(one(root, 'gv-plan-edit'), 'click', {});
  assert.deepStrictEqual(ctx.state.plansUi, { plan: 'Get Over The Bar', editing: true, open: null });
  assert.strictEqual(calls.rerender, 1);
  const edited = render({ state: { plansUi: { plan: 'Get Over The Bar', editing: true, open: null } } });
  const actions = one(edited.root, 'gv-toolbar-actions');
  assert.deepStrictEqual(actions.children.map(c => (hasClass(c, 'gv-plan-fav') ? 'star' : hasClass(c, 'gv-plan-more') ? 'more' : c.textContent)), ['star', 'Done', 'more']);
  assert.strictEqual(actions.children[1].attrs['aria-pressed'], 'true');
  fire(actions.children[1], 'click', {});
  assert.strictEqual(edited.ctx.state.plansUi.editing, false);
});

check('A1 the three dots: Open note and the other way in to the next session; each does what it says', () => {
  const { root, calls, plan } = render();
  const more = one(root, 'gv-plan-more');
  more.getBoundingClientRect = () => ({ left: 10, bottom: 20 });
  menus.length = 0;
  fire(more, 'click', { clientX: 5, clientY: 6 });
  assert.strictEqual(menus.length, 1);
  assert.deepStrictEqual(menus[0].items.map(i => i.title), ['Open note', 'Log manually', 'Duplicate this plan']);
  assert.deepStrictEqual(menus[0].at, { x: 5, y: 6 });
  menus[0].items[0].fn();
  assert.deepStrictEqual(calls.open, [plan.file.path]);
  menus[0].items[1].fn();
  assert.deepStrictEqual(calls.startAlt, [['Get Over The Bar', 'A Pull']], 'the next session (today\'s)');
  menus.length = 0;
  const g = render({ settings: { startOpens: 'log' } });
  const m2 = one(g.root, 'gv-plan-more'); m2.getBoundingClientRect = () => ({ left: 0, bottom: 0 });
  fire(m2, 'click', {});
  assert.deepStrictEqual(menus[0].items.map(i => i.title), ['Open note', 'Guided', 'Duplicate this plan'], 'Settings -> Start opens: log makes the other way in "Guided", never the same action as Start');
});

/* ---------- A2: the compact row ---------- */

check('A2 one compact row: role, Active or Paused, "How this plan runs"; the old switch and picker are not on the page', () => {
  const on = render();
  const run = one(on.root, 'gv-plan-runrow');
  assert.strictEqual(run.tag, 'button');
  assert.strictEqual(run.attrs['aria-haspopup'], 'dialog');
  assert.deepStrictEqual(all(run, 'gv-plan-runrole').map(x => x.textContent), ['Main plan']);
  assert.deepStrictEqual(all(run, 'gv-plan-runstate').map(x => x.textContent), ['Active']);
  assert.ok(/How this plan runs/.test(run.textContent));
  assert.strictEqual(run.attrs['aria-label'], 'Main plan, active. How this plan runs');
  assert.ok(hasClass(run, 'on'));
  const off = render({ off: true });
  const r2 = one(off.root, 'gv-plan-runrow');
  assert.deepStrictEqual(all(r2, 'gv-plan-runstate').map(x => x.textContent), ['Paused']);
  assert.ok(!hasClass(r2, 'on'));
  const along = render({ plan: mkPlan('Add', { active: undefined, parallel: true, paused: true }, [mkDay('X', wk(1))]) });
  assert.deepStrictEqual(all(one(along.root, 'gv-plan-runrow'), 'gv-plan-runrole').map(x => x.textContent), ['Add-on']);
  assert.deepStrictEqual(all(one(along.root, 'gv-plan-runrow'), 'gv-plan-runstate').map(x => x.textContent), ['Paused']);
  for (const p of [on, off, along]) {
    assert.strictEqual(flat(p.root).filter(x => x.attrs && (x.attrs.role === 'switch' || x.attrs.role === 'radio' || x.attrs.role === 'radiogroup')).length, 0);
    assert.strictEqual(byTag(p.root, 'select').length, 0);
    assert.strictEqual(all(p.root, 'gv-plan-controls').length, 0, 'the controls are in the sheet, not on the page');
  }
});

/* ---------- A3: the weekly goal ---------- */

check('A3 no workouts-per-week goal: no circles, no "this week" line (nothing is made up)', () => {
  for (const goals of [[], [goal('weight', 80)], [goal('workouts-per-week', 0)], [goal('workouts-per-week', '')]]) {
    const { root } = render({ goals, workouts: [workout(NOW, 'Get Over The Bar', 'A Pull', 30)] });
    assert.strictEqual(all(root, 'gv-plan-goal').length, 0, JSON.stringify(goals.map(g => g.fm)));
    assert.strictEqual(all(root, 'gv-plan-circle').length, 0);
    assert.ok(!/this week/.test(root.textContent.replace(/All sessions done this week\./, '')), 'no "N of M this week"');
  }
});

check('A3 a goal of 3 with one workout done: three circles, the first ticked, "1 of 3 this week", "2 to go"', () => {
  const { root } = render({ goals: [goal('workouts-per-week', 3)], workouts: [workout(NOW, 'Get Over The Bar', 'A Pull', 30)] });
  const g = one(root, 'gv-plan-goal');
  const circles = all(g, 'gv-plan-circle');
  assert.deepStrictEqual(circles.map(c => hasClass(c, 'done')), [true, false, false]);
  assert.strictEqual(one(g, 'gv-plan-goalhead').textContent, '1 of 3 this week');
  assert.strictEqual(one(g, 'gv-plan-goalsub').textContent, '2 to go');
  assert.strictEqual(g.attrs.role, 'group');
  assert.strictEqual(g.attrs['aria-label'], 'Weekly goal: 1 of 3 workouts this week');
  assert.strictEqual(one(g, 'gv-plan-circles').attrs['aria-hidden'], 'true', 'the circles are a picture; the label says it');
});

check('A3 goal met and passed: all circles ticked, "+1" beyond the target, "Week done"; a target past seven circles is the line alone', () => {
  const ws = [workout(NOW, 'Get Over The Bar', 'A Pull', 30), workout(NOW, 'Other', 'X', 20), workout(NOW, 'Other', 'Y', 20), workout(NOW, 'Other', 'Z', 20)];
  const met = render({ goals: [goal('workouts-per-week', 3)], workouts: ws });
  const g = one(met.root, 'gv-plan-goal');
  assert.deepStrictEqual(all(g, 'gv-plan-circle').map(c => hasClass(c, 'done')), [true, true, true]);
  assert.strictEqual(one(g, 'gv-plan-goalhead').textContent, '3 of 3 this week +1');
  assert.strictEqual(one(g, 'gv-plan-goalsub').textContent, 'Week done');
  const big = render({ goals: [goal('workouts-per-week', 9)], workouts: ws });
  assert.strictEqual(all(big.root, 'gv-plan-circle').length, 0, 'nine circles do not fit a phone');
  assert.strictEqual(one(big.root, 'gv-plan-goalhead').textContent, '4 of 9 this week');
});

/* ---------- A6 / A7: facts and notes ---------- */

check('A6 "Trained N weeks on this plan" only when workout notes of N distinct weeks name the plan; singular for one', () => {
  const none = render();
  assert.strictEqual(all(none.root, 'gv-plan-trained').length, 0);
  const ago = n => { const d = new Date(`${NOW}T12:00:00`); d.setDate(d.getDate() - 7 * n); const p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const ws = [workout(ago(1), 'Get Over The Bar', 'A Pull', 30), workout(ago(2), 'Get Over The Bar', 'A Pull', 30), workout(ago(2), 'Get Over The Bar', 'B Push', 30), workout(ago(3), 'Another Plan', 'A', 30)];
  const two = render({ workouts: ws });
  assert.strictEqual(one(two.root, 'gv-plan-trained').textContent, 'Trained 2 weeks on this plan');
  const one1 = render({ workouts: [ws[0]] });
  assert.strictEqual(one(one1.root, 'gv-plan-trained').textContent, 'Trained 1 week on this plan');
});

check('A7 the plan\'s notes are ONE closed disclosure, "Notes"; no notes, no disclosure', () => {
  const { root } = render();
  const d = one(root, 'gv-plan-notes');
  assert.strictEqual(d.tag, 'details');
  assert.strictEqual(d.attrs.open, undefined, 'closed');
  assert.strictEqual(byTag(d, 'summary')[0].children[0].textContent, 'Notes');
  assert.ok(/At-home strength/.test(d.textContent));
  const bare = render({ plan: mkPlan('No Notes', {}, [mkDay('X', wk(1))]) });
  assert.strictEqual(all(bare.root, 'gv-plan-notes').length, 0);
});

/* ---------- A8: the sticky bar ---------- */

check('A8 the bar names the next session and its Start starts it; "Today" when the day is today\'s, the short weekday otherwise', () => {
  const { root, calls } = render();
  const bar = one(root, 'gv-plan-bar');
  assert.strictEqual(one(bar, 'gv-kicker').textContent, 'Up next · Today');
  assert.strictEqual(one(bar, 'gv-plan-barname').textContent, 'A Pull');
  const start = one(bar, 'gv-plan-barstart');
  assert.strictEqual(start.attrs['aria-label'], 'Start A Pull');
  assert.ok(hasClass(start, 'gv-btn') && !hasClass(start, 'gv-btn-ghost'), 'the one lime Start of the page');
  fire(start, 'click', {});
  assert.deepStrictEqual(calls.start, [['Get Over The Bar', 'A Pull']]);
  const next = render({ workouts: [workout(NOW, 'Get Over The Bar', 'A Pull', 30)] });
  const short = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' }[wk(1)];
  assert.strictEqual(one(one(next.root, 'gv-plan-bar'), 'gv-kicker').textContent, `Up next · ${short}`);
  assert.strictEqual(one(one(next.root, 'gv-plan-bar'), 'gv-plan-barname').textContent, 'B Push');
});

check('A8 the bar is the page\'s LAST block and there is exactly one Start on the page outside a day that is open', () => {
  const { root } = render();
  const page = root.children[0];
  assert.ok(hasClass(page.children[page.children.length - 1], 'gv-plan-bar'));
  assert.strictEqual(all(root, 'gv-plan-barstart').length, 1);
  assert.strictEqual(flat(root).filter(x => x.tag === 'button' && /^Start /.test(x.attrs['aria-label'] || '')).length, 1, 'closed days hold no Start');
});

check('A8 no bar for a paused plan, in edit mode, with every session done, or with nothing to train', () => {
  assert.strictEqual(all(render({ off: true }).root, 'gv-plan-bar').length, 0, 'paused');
  assert.strictEqual(all(render({ state: { plansUi: { plan: 'Get Over The Bar', editing: true, open: null } } }).root, 'gv-plan-bar').length, 0, 'editing');
  const done = ['A Pull', 'B Push', 'C Legs'].map(d => workout(NOW, 'Get Over The Bar', d, 30));
  const alldone = render({ workouts: done });
  assert.strictEqual(all(alldone.root, 'gv-plan-bar').length, 0, 'all done');
  assert.strictEqual(one(alldone.root, 'gv-plan-weekdone').textContent, 'All sessions done this week.');
  assert.strictEqual(all(render({ plan: mkPlan('Empty', {}, []) }).root, 'gv-plan-bar').length, 0, 'no days');
  const rest = render({ plan: mkPlan('Rest only', {}, [{ name: 'Rest', weekday: wk(1), notes: [], items: [], parts: [] }]) });
  assert.strictEqual(all(rest.root, 'gv-plan-bar').length, 0, 'only a rest day');
});

/* ---------- A9: edit mode ---------- */

check('A9 edit mode: the days are the editable cards they always were, in place of the timeline; Add day and Delete plan stay', () => {
  const { root } = render({ state: { plansUi: { plan: 'Get Over The Bar', editing: true, open: null } } });
  assert.strictEqual(all(root, 'gv-plan-timeline').length, 0);
  assert.strictEqual(all(root, 'gv-day-card').length, 3);
  assert.ok(byTag(root, 'input').length >= 6, 'sets and target are inputs again');
  const foot = one(root, 'gv-toolbar-foot');
  assert.deepStrictEqual(byTag(foot, 'button').map(b => b.textContent), ['Add day', 'Delete plan']);
});

/* ---------- the stylesheet ---------- */

const pageOf = (o, ...inner) => probe.chain(o, 'div.gv-plan-page', ...inner);
const barOf = (o, ...inner) => pageOf(o, 'div.gv-plan-bar', ...inner);
const PHONE = { phone: true, narrow: true };

check('A8 the Start is 52px; the bar is 12 + 52 + 12 + a hairline = 77px (plus the home indicator where the page itself has to clear it), in every skin and theme', () => {
  for (const skin of SKINS) for (const theme of THEMES) {
    const o = { skin, theme, ...PHONE };
    const bar = barOf(o), start = barOf(o, 'button.gv-btn.gv-plan-barstart');
    assert.strictEqual(probe.len(start, 'min-height'), 52, `${skin}/${theme}: Start`);
    const pad = probe.box(bar, 'padding');
    /* a probe stands where env(safe-area-inset-bottom) is its 0px fallback */
    assert.strictEqual(probe.border(bar, 'border-top') + pad[0] + 52 + pad[2], 77, `${skin}/${theme}: bar height`);
    assert.strictEqual(probe.value(bar, 'position'), 'sticky');
    assert.ok(probe.len(bar, 'z-index') >= 4, 'above the scrolling week, as Today\'s Start slab is');
    assert.strictEqual(probe.value(barOf(o, 'span.gv-plan-barico'), 'display'), 'flex');
  }
});

check('A8 sticky offsets are minus the page\'s own bottom padding: 24px under the poster skins\' tab bar, 32px + the home inset elsewhere, 0 above the host\'s floating navbar', () => {
  const page = o => probe.chain(o); /* the scroller itself: main.gv-page */
  for (const theme of THEMES) {
    /* poster skins on a phone: the tab bar carries the clearance, the page ends in 24px */
    for (const skin of ['apex', 'lockin']) {
      const o = { skin, theme, ...PHONE };
      const P = probe.len(page(o), 'padding-bottom');
      assert.strictEqual(P, 24, `${skin}: the page's padding`);
      const bar = barOf(o);
      assert.strictEqual(probe.len(bar, 'bottom'), -P, `${skin}: bottom is minus the page padding`);
      assert.strictEqual(probe.box(bar, 'margin')[2], -P, `${skin}: margin-bottom is minus the page padding`);
      assert.strictEqual(probe.box(bar, 'padding')[2], 12, `${skin}: nothing added for a home indicator the tab bar already clears`);
    }
    /* the other skins on a phone: 32px plus the home-indicator inset (0 in a probe) */
    for (const skin of ['floor', 'editorial', 'calm']) {
      const o = { skin, theme, ...PHONE };
      const P = probe.len(page(o), 'padding-bottom');
      assert.strictEqual(P, 32, `${skin}: the page's padding`);
      const bar = barOf(o);
      assert.strictEqual(probe.len(bar, 'bottom'), -P, `${skin}: bottom`);
      assert.strictEqual(probe.box(bar, 'margin')[2], -P, `${skin}: margin-bottom`);
      assert.ok(/env\(safe-area-inset-bottom/.test(probe.value(bar, '--gv-bar-home')), `${skin}: the bar adds the home indicator under its button`);
    }
    /* a pane on the desktop is the same as a phone for these skins */
    const d = { skin: 'floor', theme };
    assert.strictEqual(probe.len(barOf(d), 'bottom'), -probe.len(page(d), 'padding-bottom'));
    /* the host's floating navbar already clears the bottom: the bar sits on that clearance, not under it */
    for (const host of [['is-mobile', 'is-phone', 'is-floating-nav'], ['is-mobile', 'is-phone', 'auto-full-screen']]) {
      const o = { skin: 'floor', theme, host, narrow: true };
      assert.ok(probe.len(page(o), 'padding-bottom') > 32, 'the page ends in the navbar\'s clearance');
      const bar = barOf(o);
      assert.strictEqual(probe.len(bar, 'bottom'), 0, 'sticks on top of the clearance');
      assert.strictEqual(probe.box(bar, 'margin')[2], 0);
    }
  }
});

check('A8 on a short week the bar still sits on the pane\'s bottom: the page is a column at least as tall as the pane and the bar takes the slack', () => {
  const o = { skin: 'apex', theme: 'dark', ...PHONE };
  const page = pageOf(o);
  assert.strictEqual(probe.value(page, 'display'), 'flex');
  assert.strictEqual(probe.value(page, 'flex-direction'), 'column');
  assert.strictEqual(probe.value(page, 'min-height'), '100%');
  assert.strictEqual(probe.box(barOf(o), 'margin')[0], 'auto');
});

check('A1 the title is its own row on every skin; the three actions sit at the right of the Back row', () => {
  for (const skin of SKINS) {
    const title = probe.chain({ skin, theme: 'dark', ...PHONE }, 'div.gv-plan-page', 'div.gv-toolbar.gv-toolbar-plan', 'h2.gv-toolbar-title');
    assert.strictEqual(probe.value(title, 'flex'), '1 0 100%', skin);
    const actions = probe.chain({ skin, theme: 'dark', ...PHONE }, 'div.gv-plan-page', 'div.gv-toolbar.gv-toolbar-plan', 'div.gv-toolbar-actions');
    assert.strictEqual(probe.value(actions, 'margin-left'), 'auto', skin);
  }
});

check('A2/A4/A7 every tappable row of the page is at least 44px: the compact row, a day, the notes line', () => {
  for (const skin of SKINS) {
    const o = { skin, theme: 'dark', ...PHONE };
    assert.ok(probe.len(pageOf(o, 'button.gv-plan-runrow'), 'min-height') >= 44, `${skin}: run row`);
    assert.ok(probe.len(pageOf(o, 'ol.gv-plan-timeline', 'li.gv-plan-row', 'button.gv-plan-rowhead'), 'min-height') >= 44, `${skin}: day row`);
    assert.ok(probe.len(pageOf(o, 'details.gv-plan-notes', 'summary'), 'min-height') >= 44, `${skin}: notes`);
  }
});

check('Calm is sentence case and shorter: names without capitals, no weeks-trained line, the short wording on the row', () => {
  const name = skin => probe.value(probe.chain({ skin, theme: 'light', ...PHONE }, 'div.gv-plan-page', 'ol.gv-plan-timeline', 'li.gv-plan-row', 'button.gv-plan-rowhead', 'span.gv-plan-rowmain', 'span.gv-plan-rowname'), 'text-transform');
  assert.strictEqual(name('calm'), 'none');
  for (const skin of ['apex', 'lockin', 'floor', 'editorial']) assert.strictEqual(name(skin), 'uppercase', skin);
  const trained = skin => probe.value(probe.chain({ skin, theme: 'light', ...PHONE }, 'div.gv-plan-page', 'div.gv-plan-facts', 'p.gv-plan-trained'), 'display');
  assert.strictEqual(trained('calm'), 'none');
  assert.notStrictEqual(trained('apex'), 'none');
  const long = skin => probe.value(probe.chain({ skin, theme: 'light', ...PHONE }, 'div.gv-plan-page', 'button.gv-plan-runrow', 'span.gv-plan-runhow', 'span.gv-plan-runlong'), 'display');
  assert.strictEqual(long('calm'), 'none');
  assert.notStrictEqual(long('apex'), 'none');
});

(async () => {
  let failed = 0;
  for (const [name, fn] of checks) {
    try { await fn(); n++; console.log(`  ok   ${name}`); }
    catch (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message || e).split('\n').join('\n       ')}`); }
  }
  Module._load = origLoad;
  if (failed) { console.log(`plan page layout: ${failed} of ${checks.length} guard(s) FAILED`); process.exitCode = 1; }
  else console.log(`plan page layout OK (${n} checks)`);
})();
