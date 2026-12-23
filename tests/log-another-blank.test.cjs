'use strict';
/* "Log another session" on the phone home (Ruan, 23 Dec 2026: "Open a blank session"). After a finished workout it started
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
  b.ctx.data.workouts = [logged(o.day || 'Push Day', o.day ? '' : plan.name)];
  b.ctx.isNarrow = () => true;
  b.ctx.nav('dashboard');
  const button = H.byText(H.page(b.ctx), 'Log another session');
  assert.ok(button, 'the finished-workout poster has its button');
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

test('a session already open is asked about first, and only Discard gives it up', async () => {
  const b = await home();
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
