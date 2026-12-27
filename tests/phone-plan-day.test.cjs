'use strict';
/* One plan's page on a phone in Apex: an opened day has room, says what it is, and is started before its exercises are
   read (design/12-roomy-screens.html's pieces). The real controller and page. */
const assert = require('node:assert/strict');
const { test, mock } = require('node:test');
const H = require('./live-session-harness');
const { parsePlanBody, serializePlanBody } = require('../src/plan-parse');
const { addDays, todayISO, weekdayKey, fmtShort } = require('../src/dates');
const { WEEKDAY_LABELS } = require('../src/constants');

const today = weekdayKey(todayISO()), next = weekdayKey(addDays(todayISO(), 1));
const bodyWith = lift => `## Before the run (any)

Ten easy minutes. Short holds only.

- Recovery Walk | 1 x 5 min (easy, getting brisker)
- Prone Press-up | 1 x 10 (slow, gentle on the shoulder)
- Glute Bridge | 1 x 10
- Not In The Library | 3 x 5 (60kg)

## Lift (${lift})

- Glute Bridge | 3 x 8

## Rest day (any)

Walk, stretch, sleep.

## Nothing yet (any)
`;
const BODY = bodyWith(next);
/* Lift is tomorrow, on each day of one week (Monday 21 to Sunday 27 December 2026). On the Sunday "tomorrow" is in the
   next week, so this week's Lift was missed and the any-day session is next (plan-week-timeline.test.cjs, "mixed"). */
async function eachDay(fn) {
  for (let d = 21; d <= 27; d++) {
    mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, d, 12) });
    try {
      const lift = weekdayKey(addDays(todayISO(), 1));
      await fn({ body: bodyWith(lift), lift, sunday: weekdayKey(todayISO()) === 'sun', on: todayISO() });
    } finally { mock.timers.reset(); }
  }
}
const ex = (name, fm) => ({ name, body: '', fm: { unit: 'reps', type: 'strength', equipment: 'bodyweight', ...fm }, file: { path: `Gym/Exercises/${name}.md` } });
const EXERCISES = [ex('Recovery Walk', { equipment: 'outdoors' }), ex('Prone Press-up'), ex('Glute Bridge', { equipment: 'bench' })];
const mk = (body, fm) => ({ name: 'Run days', fm: fm || { active: 'true' }, file: { path: 'Gym/Plans/Run days.md' }, model: parsePlanBody(body || BODY) });
const WORKOUTS = [{ name: 'w', fm: { date: '2025-12-01', day: 'Hips', plan: 'Other' }, rows: [{ exercise: 'Glute Bridge', set: 1, reps: 10 }], pain: [], file: { path: 'w' } }];

async function open(o = {}) {
  const plan = o.plan || mk(o.body, o.fm), calls = [];
  const b = await H.boot({ data: { plans: [plan], exercises: EXERCISES, workouts: o.workouts || WORKOUTS }, settings: o.settings });
  b.ctx.isNarrow = () => o.narrow !== false;
  if (o.editing) b.ctx.state.plansUi = { plan: plan.name, editing: true, open: null };
  b.ctx.nav('plans', { plan: plan.name });
  b.ctx.rerender();
  for (const k of ['start', 'startAlt']) b.ctx[k] = (p, d) => calls.push([k, d.name]);
  const page = H.page(b.ctx), heads = () => page.querySelectorAll('.gv-plan-rowhead');
  const at = name => heads().find(h => h.querySelector('.gv-plan-rowname').textContent === name);
  if (o.day) H.click(at(o.day));
  return { ...b, plan, calls, page, heads, at, panel: page.querySelectorAll('.gv-plan-daypanel').find(p => !p.hidden) };
}
const flat = root => { const out = []; const walk = n => { for (const c of n.children) { out.push(c); walk(c); } }; walk(root); return out; };
const byLabel = (root, label) => flat(root).filter(n => n.tag === 'button' && n.getAttribute('aria-label') === label);
const byText = (root, text) => flat(root).filter(n => n.tag === 'button' && n.textContent.trim() === text);

test('an exercise: its name, then the dose, then the note as words, then the small line', async () => {
  const { panel } = await open({ day: 'Before the run' });
  const lines = panel.querySelectorAll('.gv-plan-ex').map(r => r.querySelector('.gv-plan-ex-main').children.map(c => c.textContent));
  assert.deepEqual(lines, [
    ['Recovery Walk', '1 × 5 min', 'Easy, getting brisker', 'Outdoors'],
    ['Prone Press-up', '1 × 10', 'Slow, gentle on the shoulder'],
    ['Glute Bridge', '1 × 10', `Bench, last ${fmtShort('2025-12-01')}`],
    ['Not In The Library', '3 × 5 (60kg)', 'No exercise note'],
  ]);
  assert.equal(panel.querySelectorAll('.gv-plan-slot').length, 4);
});

test('a hyphenated name is kept whole, so a line breaks between words only', async () => {
  const { panel } = await open({ day: 'Before the run' });
  assert.deepEqual(panel.querySelectorAll('.gv-plan-ex')[1].querySelectorAll('.gv-home-keep').map(n => n.textContent), ['Press-up']);
});

test('opening a day leaves the plan\'s own text as it was', async () => {
  const plan = mk(), before = JSON.stringify(plan.model), text = serializePlanBody(plan.model);
  await open({ plan, day: 'Before the run' });
  assert.equal(JSON.stringify(plan.model), before);
  assert.equal(serializePlanBody(plan.model), text);
  assert.ok(text.includes('- Prone Press-up | 1 x 10 (slow, gentle on the shoulder)'));
});

test('description, Start, Log manually, exercises, then the two add actions', async () => {
  const { panel, calls } = await open({ day: 'Before the run' });
  const [start] = byLabel(panel, 'Start workout: Before the run'), [log] = byLabel(panel, 'Log manually: Before the run');
  const [add] = byText(panel, 'Add exercise'), [lib] = byLabel(panel, 'Add from library to Before the run');
  const nodes = flat(panel), seq = [panel.querySelector('.gv-day-note'), start, log, panel.querySelector('.gv-plan-ex'), add, lib].map(n => nodes.indexOf(n));
  assert.ok(seq.every(i => i >= 0), String(seq));
  assert.deepEqual(seq, [...seq].sort((a, b) => a - b));
  assert.ok(start.matches('.gv-home-go'), 'Start is the filled button');
  assert.equal(add.parentNode, lib.parentNode, 'side by side');
  assert.equal(panel.querySelectorAll('.gv-add-line').length, 0, 'no dashed boxes');
  H.click(start); H.click(log);
  assert.deepEqual(calls, [['start', 'Before the run'], ['startAlt', 'Before the run']]);
  assert.deepEqual(panel.querySelectorAll('.gv-day-kit').map(k => k.textContent), ['OutdoorsBench']);
});

test('the add actions still open their dialogs, and an exercise still opens its page', async () => {
  const { panel, ctx } = await open({ day: 'Before the run' });
  const was = H.modals.length;
  H.click(byText(panel, 'Add exercise')[0]);
  assert.equal(H.modals.length, was + 1);
  H.click(byLabel(panel, 'Add from library to Before the run')[0]);
  assert.equal(H.modals.length, was + 2);
  const went = [];
  ctx.nav = (p, q) => went.push([p, q.exercise]);
  H.click(panel.querySelectorAll('.gv-plan-ex')[0]);
  assert.deepEqual(went, [['exercise', 'Recovery Walk']]);
});

test('with "Start opens the log" the second button is Guided', async () => {
  const { panel } = await open({ day: 'Before the run', settings: { startOpens: 'log' } });
  assert.equal(byLabel(panel, 'Guided: Before the run').length, 1);
});

test('a closed day says when and how much in plain words, and which is next', async () => {
  await eachDay(async ({ body, lift, sunday, on }) => {
    const { heads } = await open({ body });
    const first = `${WEEKDAY_LABELS[lift]}, 1 exercise`, second = 'Any day, 4 exercises';
    assert.deepEqual(heads().map(h => h.querySelector('.gv-plan-rowsub').textContent),
      [...(sunday ? [first, `Up next, ${second}`] : [`Up next, ${first}`, second]), 'Any day, rest', 'Any day, no exercises yet'], on);
    assert.deepEqual(heads().map(h => h.querySelector('.gv-plan-num').textContent), ['1', '2', '', '3'], on);
  });
});

test('a done day says when and how long', async () => {
  const { heads } = await open({ body: `## Lift (${today})\n\n- Glute Bridge | 3 x 8\n`, workouts: [{ name: 'd', fm: { date: todayISO(), plan: 'Run days', day: 'Lift', duration_min: 31 }, rows: [], pain: [], file: { path: 'd' } }] });
  assert.match(heads()[0].querySelector('.gv-plan-rowsub').textContent, /^\w{3} \d{1,2} \w{3}, done, 31 min$/);
});

test('a rest day and an empty day: a quieter Start, no empty list, the add actions', async () => {
  for (const [day, empty] of [['Rest day', 0], ['Nothing yet', 1]]) {
    const { panel } = await open({ day });
    const [start] = byLabel(panel, `Start workout: ${day}`);
    assert.ok(start.matches('.gv-home-ghost'), day);
    assert.equal(byLabel(panel, `Log manually: ${day}`).length, 1, day);
    assert.equal(panel.querySelectorAll('.gv-day-items').length, 0, day);
    assert.equal(panel.querySelectorAll('.gv-empty-line').length, empty, day);
    assert.equal(byText(panel, 'Add exercise').length, 1, day);
  }
});

test('one filled Start on the screen: the bar steps back while a day is open', async () => {
  await eachDay(async ({ body, sunday, on }) => {
    const { page, at, panel } = await open({ body, day: 'Before the run' });
    const root = page.querySelector('.gv-plan-page');
    assert.ok(panel && root.matches('.has-open'));
    assert.equal(byLabel(page.querySelector('.gv-plan-bar'), `Start ${sunday ? 'Before the run' : 'Lift'}`).length, 1, `the bar and its Start stay, ${on}`);
    H.click(at('Before the run'));
    assert.ok(!root.matches('.has-open'));
    H.click(at('Rest day'));
    assert.ok(!root.matches('.has-open'), 'a rest day has no filled Start, so the bar keeps its own');
  });
});

test('the page keeps every control it had, reading and editing', async () => {
  for (const editing of [false, true]) {
    const { page } = await open({ editing });
    for (const label of ['More actions', ...(editing ? [] : ['Edit plan'])]) assert.equal(byLabel(page, label).length, 1, label);
    for (const text of ['Add day', 'Delete plan', ...(editing ? ['Done'] : [])]) assert.equal(byText(page, text).length, 1, text);
    assert.equal(page.querySelectorAll('.gv-plan-fav').length, 1);
    assert.equal(page.querySelectorAll('.gv-plan-runrow').length, 1);
    assert.equal(page.querySelectorAll('h2').map(h => h.textContent).join(), 'Run days');
  }
  const { page } = await open({ editing: true });
  assert.equal(page.querySelectorAll('.gv-day-card').length, 4);
  assert.equal(page.querySelectorAll('.gv-edititem').length, 5);
  assert.equal(page.querySelectorAll('.gv-edititem-target')[1].value, '10 (slow, gentle on the shoulder)', 'the edit box holds the line as written');
  assert.equal(byText(page, 'Add exercise').length, 4);
  assert.equal(byLabel(page, 'Start Lift').length + byText(page, 'Start').length, 4);
});

test('a wide pane and the other looks keep their page', async () => {
  for (const o of [{ narrow: false }, ...['lockin', 'calm', 'floor', 'editorial'].map(skin => ({ settings: { skin } }))]) {
    const { page, panel } = await open({ ...o, day: 'Before the run' });
    assert.equal(page.querySelectorAll('.gv-room').length, 0);
    assert.equal(panel.querySelectorAll('.gv-plan-dayactions').length, 1);
    assert.deepEqual(panel.querySelectorAll('.gv-plan-dose').map(d => d.textContent)[1], '1 × 10 (slow, gentle on the shoulder)');
  }
});

test('other looks: a long dose may take a line of its own, a short one stays the pill it was', async () => {
  const { panel } = await open({ day: 'Before the run', settings: { skin: 'lockin' } });
  assert.deepEqual(panel.querySelectorAll('.gv-plan-ex').map(r => r.matches('.is-long')), [true, true, false, true]);
});
