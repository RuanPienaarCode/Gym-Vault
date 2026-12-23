'use strict';
/* "Log another session" on Today, in every look and width (Ruan, 23 Dec 2026: "Open a blank session"). After a finished workout it started
   the same workout again. It now opens the log with no exercises and no plan, through the same ctx.startLog the freestyle
   buttons use, so an open session is still asked about first. The real controller, a fake browser. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const H = require('./live-session-harness');
const { todayISO, weekdayKey } = require('../src/dates');
const F = require('./overlap-fixtures');

const today = todayISO();
const BODY = `## Push Day (${weekdayKey(today)})\n\n- Push-ups | 3 x 10\n`;
const logged = (day, plan) => ({ name: `${today} ${day}`, fm: { type: 'workout', date: today, plan, day },
  rows: [{ exercise: 'Push-ups', set: 1, reps: 10 }], file: { path: `Gym/Workouts/${today} ${day}.md` } });
async function home(o = {}) {
  const b = await H.boot({ planBody: BODY, workouts: [], settings: { rewards: false, ...o.settings } });
  const plan = b.ctx.data.plans[0];
  b.ctx.data.workouts = o.fresh ? [] : [logged(o.day || 'Push Day', o.day ? '' : plan.name)];
  b.ctx.isNarrow = () => !o.wide;
  b.ctx.nav('dashboard');
  const button = o.fresh ? H.page(b.ctx).querySelector('.gv-btn-go') : H.byText(H.page(b.ctx), 'Log another session');
  assert.ok(button, 'Today has its button');
  return { ...b, plan, button };
}
const blank = draft => {
  assert.ok(draft, 'a session is open');
  assert.deepEqual({ plan: draft.plan, day: draft.day, entries: draft.entries, date: draft.date }, { plan: '', day: '', entries: [], date: today });
};

for (const [name, o] of [
  ['after the day\'s own workout', {}],
  ['also when Start opens the log', { settings: { startOpens: 'log' } }],
  ['after a session that is not in the plan', { day: 'Kettlebell Hour' }],
]) test(`${name}, it opens a blank session: no exercises, no plan`, async () => {
  const b = await home(o);
  H.click(b.button);
  blank(b.ctx.state.logDraft);
  assert.equal(b.ctx.state.page, 'log');
});

/* The Today every wide pane and every other look draws (page-dashboard.js), not the phone poster. */
const TODAYS = [['apex', true], ...['lockin', 'calm', 'floor', 'editorial'].flatMap(k => [[k, true], [k, false]])];
for (const [skin, wide] of TODAYS) {
  const where = `${skin}, ${wide ? 'wide' : 'narrow'}`;
  test(`${where}: a finished workout's button opens a blank session`, async () => {
    const b = await home({ wide, settings: { skin } });
    assert.ok(!H.page(b.ctx).querySelector('.gv-home-poster'), 'not the phone poster');
    H.click(b.button);
    blank(b.ctx.state.logDraft);
    assert.equal(b.ctx.state.page, 'log');
  });
  test(`${where}: before the workout is done, Start still starts it`, async () => {
    const b = await home({ wide, fresh: true, settings: { skin, startOpens: 'log' } });
    assert.doesNotMatch(b.button.textContent, /Log another/);
    H.click(b.button);
    assert.deepEqual([b.ctx.state.logDraft.plan, b.ctx.state.logDraft.day, b.ctx.state.logDraft.entries.length], [b.plan.name, 'Push Day', 1]);
  });
}

for (const wide of [false, true]) test(`${wide ? 'wide' : 'phone'}: a session already open is asked about first, and only Discard gives it up`, async () => {
  const b = await home({ wide });
  const open = { date: today, plan: 'Lunch Circuit', day: 'Core', startedAt: 1, entries: [{ exercise: 'Push-ups', sets: [{ reps: 10 }] }] };
  b.ctx.state.logDraft = open;
  const n = H.modals.length;
  H.click(b.button);
  assert.equal(H.modals.length, n + 1);
  const ask = H.modals[n];
  assert.equal(ask.opts.title, 'A session is already open');
  assert.equal(b.ctx.state.logDraft, open, 'nothing is lost by the tap');
  ask.opts.onConfirm();
  blank(b.ctx.state.logDraft);
});

/* ANOTHER SESSION DOES NOT TAKE START AWAY from a main workout that is still undone. One rule for both screens:
   page-home.workoutDone. "Lower A" is the main workout here, "Core" the add-on on the same day. */
async function twoPlans(workouts, wide, skin, main) {
  const b = await H.boot({ exercises: [H.ex('Plank', { unit: 'seconds' }), H.ex('Goblet Squat', { unit: 'kg' }), H.ex('Dead Bug'), H.ex('Run', { unit: 'km', type: 'cardio' })],
    settings: { rewards: false, skin, startOpens: 'log' }, data: { plans: [F.MAIN(main), F.ADDON('- Plank | 2 x 30s')], workouts } });
  b.ctx.isNarrow = () => !wide;
  /* What Start is asked for; what it opens (and the shared-exercise question before it) is its own tests' business. */
  b.ctx.start = (plan, day) => { b.started = [plan.name, day.name]; };
  b.ctx.nav('dashboard');
  return b;
}
const UNDONE = [
  ['a run', () => F.note(today, '', 'Run', F.rows('Run', 1, { distance_km: '5' }))],
  ['the add-on plan', () => F.note(today, 'Example Add-on', 'Core', F.rows('Plank', 2, { seconds: '30' }))],
  ['a plan that is not on today', () => F.note(today, 'Trail Base', 'Tempo run', F.rows('Run', 1, { seconds: '1500' }))],
  ['a blank session', () => F.note(today, '', '', F.rows('Dead Bug', 1, { reps: '8' }))],
];
for (const [skin, wide] of TODAYS) for (const [what, note] of UNDONE) {
  test(`${skin}, ${wide ? 'wide' : 'narrow'}: ${what} logged, the main workout undone: Start stays and starts it`, async () => {
    const b = await twoPlans([note()], wide, skin), page = H.page(b.ctx), go = page.querySelector('.gv-btn-go');
    assert.doesNotMatch(page.textContent, /Log another session/);
    assert.doesNotMatch(page.querySelector('.gv-hero').textContent, /Logged for today/);
    H.click(go);
    assert.deepEqual(b.started, ['Example Plan', 'Lower A']);
  });
}
/* Everything in the main workout was done in the add-on's session, or only some of it. */
const also = lines => F.note(today, 'Example Add-on', 'Core', F.rows('Plank', 3, { seconds: '40' }), lines);
for (const [where, skin, wide] of [['the phone home', 'apex', false], ['wide', 'apex', true], ['another look', 'calm', false]]) {
  test(`${where}: a workout another session covered whole is done, one it covered in part is not`, async () => {
    const all = await twoPlans([also(['Example Plan > Lower A > Plank'])], wide, skin, '- Plank | 3 x 40s');
    H.click(H.byText(H.page(all.ctx), 'Log another session'));
    blank(all.ctx.state.logDraft);
    const part = await twoPlans([also(['Example Plan > Lower A > Plank'])], wide, skin);
    assert.doesNotMatch(H.page(part.ctx).textContent, /Log another session/);
    H.click(H.page(part.ctx).querySelector(wide || skin !== 'apex' ? '.gv-btn-go' : '.gv-home-go'));
    assert.deepEqual(part.started, ['Example Plan', 'Lower A']);
  });
}
