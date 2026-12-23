'use strict';
/* "Log another session" on Today, in every look and width (Ruan, 23 Dec 2026: "Open a blank session"). After a finished workout it started
   the same workout again. It now opens the log with no exercises and no plan, through the same ctx.startLog the freestyle
   buttons use, so an open session is still asked about first. The real controller, a fake browser. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const H = require('./live-session-harness');
const { todayISO, weekdayKey } = require('../src/dates');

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
