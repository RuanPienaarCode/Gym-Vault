'use strict';
/* History on a phone in Apex (design/12-roomy-screens.html, screen 3). The real controller and page; every other look and
   a wide pane keep the page the other history tests pin. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const H = require('./live-session-harness');
const { addDays, todayISO, monthLong } = require('../src/dates');

const row = (exercise, v) => Object.assign({ exercise, set: 1, reps: '', weight_kg: '', seconds: '', note: '', distance_km: '' }, v);
const note = (back, fm, rows) => { const date = addDays(todayISO(), -back); return { name: `${date} ${fm.day || 'note'}`, fm: { date, ...fm }, rows, pain: [], file: { path: `Gym/Workouts/${date}.md` } }; };
const RUN = H.ex('Run', { unit: 'km', type: 'cardio' });
const WORKOUTS = [
  note(9, { day: '20 push-ups challenge', kind: 'challenge' }, [row('Push-ups', { reps: '12' })]),
  note(3, { day: 'Tempo run', plan: 'Trail Base, Road to 15km', duration_min: 25 }, [row('Run', { distance_km: '4.6', seconds: '1500' })]),
  note(2, { day: 'Run' }, [row('Run', { seconds: '2160' })]),
  note(1, { day: 'Day A', plan: 'Synthetic Plan', duration_min: 41 }, [row('Push-ups', { reps: '12' }), row('Push-ups', { set: 2, reps: '9' })]),
];
async function history(o = {}) {
  const b = await H.boot({ workouts: WORKOUTS, exercises: [H.ex('Push-ups'), RUN], ...o });
  b.ctx.isNarrow = () => o.narrow !== false;
  b.ctx.nav('history', o.params || {});
  return { ...b, page: H.page(b.ctx) };
}
const texts = (root, sel) => root.querySelectorAll(sel).map(n => n.textContent);

test('title, count, streak, calendar, the two buttons, then months, in that order', async () => {
  const { page } = await history();
  assert.match(page.textContent, /^History3 sessions and 1 challenge go\d+ week streakLast 16 weeksRecordsLog past/);
  assert.equal(page.querySelectorAll('.gv-heat-col').length, 16);
  assert.equal(page.querySelectorAll('.gv-heat-cell').length, 16 * 7);
  assert.deepEqual(texts(page, '.gv-room-label'), [...new Set([1, 2, 3, 9].map(d => monthLong(addDays(todayISO(), -d))))]);
  assert.equal(page.querySelectorAll('.gv-room-session').length, 4);
});

test('Records opens records; Log past is named in full and logs a past session', async () => {
  const { page, ctx } = await history();
  const calls = [];
  ctx.startLog = (...a) => calls.push(a);
  H.click(H.byLabel(page, 'Log a past session'));
  assert.deepEqual(calls, [[null, null, { pickDate: true }]]);
  H.click(H.byText(page, 'Records'));
  assert.equal(ctx.state.page, 'records');
});

test('a row: the name, what was done, then the plan; the active plan is not repeated', async () => {
  const { page } = await history();
  const rows = page.querySelectorAll('.gv-room-session').map(r => [r.querySelector('.gv-room-row-name').textContent, ...texts(r, '.gv-room-row-sub')]);
  assert.deepEqual(rows, [
    ['Day A', '2 sets, 41 min'],
    ['Run', '36 min'],
    ['Tempo run', '25 min', 'Trail Base, Road to 15km'],
    ['20 push-ups challenge', '1 set'],
  ]);
});

test('a run with no time still says something', async () => {
  const { page } = await history({ workouts: [note(1, { day: 'Run' }, [row('Run', { distance_km: '5' })])] });
  assert.deepEqual(texts(page, '.gv-room-row-sub'), ['1 set']);
});

test('a tap opens a session with its sets and Edit, Open note and Delete, which still asks', async () => {
  const { page, ctx } = await history();
  H.click(page.querySelectorAll('.gv-room-session')[0]);
  const now = H.page(ctx);
  assert.equal(now.querySelectorAll('.gv-room-session')[0].getAttribute('aria-expanded'), 'true');
  assert.match(now.querySelector('.gv-set-table').textContent, /Push-upsset 112 repsset 29 repsEditOpen noteDelete/);
  H.click(H.byLabel(now, 'Delete session'));
  assert.equal(H.modals[H.modals.length - 1].opts.title, 'Delete session?');
});

test('nothing logged: streak 0, both buttons, and one line', async () => {
  const { page } = await history({ workouts: [] });
  assert.match(page.textContent, /^History0 sessions0 week streakLast 16 weeksRecordsLog pastNothing logged yet\./);
  assert.ok(page.querySelector('.gv-room-streak').classList.contains('is-none'));
});

test('a wide pane and the other looks keep their page', async () => {
  assert.equal((await history({ narrow: false })).page.querySelectorAll('.gv-room').length, 0);
  for (const skin of ['lockin', 'calm', 'floor', 'editorial']) assert.equal((await history({ settings: { skin } })).page.querySelectorAll('.gv-room').length, 0, skin);
});

test('a pane that turns narrow redraws the pages with a phone layout, never a plan being edited', async () => {
  const seen = [];
  let width;
  const old = global.ResizeObserver;
  global.ResizeObserver = class { constructor(fn) { width = w => fn([{ contentRect: { width: w, height: 800 } }]); } observe() {} disconnect() {} };
  try {
    const c = await H.boot({ workouts: WORKOUTS });
    for (const [page, params, redraws, editing] of [['history', {}, true], ['goals', {}, true], ['plans', {}, true], ['plans', { plan: 'Synthetic Plan' }, true], ['plans', { plan: 'Synthetic Plan' }, false, true], ['records', {}, false]]) {
      width(900); c.ctx.nav(page, params);
      if (editing) { c.ctx.state.plansUi.editing = true; c.ctx.rerender(); }
      const before = H.page(c.ctx).firstChild;
      width(390);
      seen.push([page, H.page(c.ctx).firstChild !== before, redraws]);
    }
  } finally { global.ResizeObserver = old; }
  for (const [page, did, should] of seen) assert.equal(did, should, page);
});
