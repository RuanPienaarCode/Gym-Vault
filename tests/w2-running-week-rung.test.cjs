'use strict';
/* EVERY LONG RUN IN ONE CALENDAR WEEK SHOWS THE SAME RUNG.

   Until 22 Dec 2026 each day read the calendar rung of its own date, so a ladder
   started mid-week printed two distances in one week. The ladder now follows the
   logged runs and moves on at most once a calendar week (run-ladder.runWeek), so
   both days print the one rung the plan is on. */
const assert = require('node:assert');
const T = require('./f3-stub');
const { todayISO, startOfWeek, addDays, weekdayKey } = require('../src/dates');
const running = require('../src/page-running');

const today = todayISO();
const weekStart = startOfWeek(today, 'mon');
const wed = addDays(weekStart, 2), sat = addDays(weekStart, 5);
/* The ladder steps up on THURSDAY: start two Thursdays before this week's. */
const start = addDays(weekStart, 3 - 14);
const day = (name, iso, target) => ({ name, weekday: weekdayKey(iso), items: [{ exercise: 'Long Run', sets: 1, target }], notes: [] });
const plan = {
  name: 'Trail', fm: { parallel: 'true', start_date: start, ladder: [10, 12, 14, 16] },
  model: { days: [day('Long run A', wed, 'easy'), day('Long run B', sat, 'easy'), day('Tempo', addDays(weekStart, 1), '5 km tempo')], intro: [] },
};
const exercises = [{ name: 'Long Run', fm: { unit: 'km' } }];
/* Week 1's 10 km was run last week, so this week is week 2. */
const ran = addDays(weekStart, -2);
const workouts = [{ name: ran, fm: { date: ran }, rows: [{ exercise: 'Long Run', distance_km: '10' }] }];
const ctx = { app: {}, data: { workouts, exercises }, settings: { weekStart: 'mon' }, state: {}, nav() {}, startLog() {}, runPlan: () => plan };
const root = T.render(running, ctx);
const rx = name => {
  const d = T.findAll(root, 'gv-runday').find(n => n.textContent.indexOf(name) >= 0);
  return d ? T.findAll(d, 'gv-runday-rx').map(n => n.textContent).join('|') : null;
};
assert.strictEqual(rx('Long run A'), '12 km', `Wednesday's long run is in ladder week 2 (12 km), printed: ${rx('Long run A')}`);
assert.strictEqual(rx('Long run B'), '12 km', `Saturday's long run is in the same ladder week (12 km), printed: ${rx('Long run B')}`);
assert.strictEqual(rx('Tempo'), '5 km tempo', 'a day that is not a long run still prints the plan target');
console.log('w2 running week rung OK');
