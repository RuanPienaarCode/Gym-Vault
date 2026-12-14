'use strict';
/* THE `minutes-per-week` GOAL METRIC (refine 2026-12, lane 5b).

   CONTRACT (agreed before the code):
     constants.GOAL_METRICS               ... 'workouts-per-week', 'minutes-per-week' ... (the new one right after)
     stats.sessionTotals(workouts, startIso, endIso)  -> { sessions, minutes, untimed } over the SESSIONS dated in
        [startIso, endIso): a weekly-challenge go is no session (stats.isChallengeRun), an undated note belongs to no
        range. minutes = the sum of the saved `duration_min` of those sessions; a session with no duration (logged by
        hand, empty, 0, junk) adds nothing and is counted in `untimed`. Whole minutes.
     stats.minutesInWeek(workouts, refIso, weekStart) -> the minutes of the week holding refIso, the week through
        dates.startOfWeek (the rule sessionsInWeek uses).
     stats.goalCurrent(goal with metric minutes-per-week, ctx) -> minutesInWeek(ctx.workouts, ctx.today, ctx.weekStart)
     page-goals: the label "Minutes per week"; the metric is a "Measured by" option right after "Workouts per week"; a
        target is a whole number of 1 or more (as workouts-per-week), with its own message; goalFm writes no exercise.
     Every other reader of `workouts-per-week` is looked at in the lane report; the plan page's goal circles and Today's
     week ring keep reading only `workouts-per-week`. */
/* THE CLOCK IS PINNED (fix/test-date-pins). The fixture week below is
   written for TODAY = 2026-12-08, and the pure checks pass that date in. M10
   renders the Goals page, which reads the real clock: on 14 Dec 2026 the
   fixture's "next week" session (2026-12-14, 99 min) fell inside the current
   week and the card read "99 of 90" instead of "56 of 90". The page now sees
   the day the fixture was written for.
   Tuesday 8 Dec 2026, 10:00 local, frozen before any src module loads, the same
   way tests/profile-fixture.js pins the Profile guards. */
const RealDate = Date;
const FIXED_NOW = new RealDate(2026, 11, 8, 10, 0, 0).getTime();
global.Date = class extends RealDate {
  constructor(...a) { if (a.length === 0) super(FIXED_NOW); else super(...a); }
  static now() { return FIXED_NOW; }
};
const assert = require('node:assert');
const T = require('./f3-stub');
const { GOAL_METRICS } = require('../src/constants');
const stats = require('../src/stats');
const goals = require('../src/page-goals');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};
const w = (date, duration, extra) => ({ name: `s-${date}-${duration}`, fm: Object.assign({ date, plan: 'P', day: 'A' }, duration === undefined ? {} : { duration_min: duration }, extra || {}), rows: [] });

/* 2026-12-08 is a Tuesday: the Monday week is 7-13 Dec, the Saturday week 5-11 Dec, the Sunday week 6-12 Dec. */
const TODAY = '2026-12-08';
const week = [w('2026-12-07', 30), w('2026-12-08', 26), w('2026-12-02', 40), w('2026-12-14', 99)];

check('M1 the metric is in the closed list, right after workouts-per-week', () => {
  const i = GOAL_METRICS.indexOf('workouts-per-week');
  assert.ok(i >= 0 && GOAL_METRICS[i + 1] === 'minutes-per-week', GOAL_METRICS.join(','));
  assert.strictEqual(GOAL_METRICS.filter(m => m === 'minutes-per-week').length, 1);
});
check('M2 goalCurrent sums this week\'s saved minutes (previous and next week excluded)', () => {
  const g = { fm: { metric: 'minutes-per-week', target: 90 } };
  assert.strictEqual(stats.goalCurrent(g, { workouts: week, today: TODAY, weekStart: 'mon' }), 56);
  assert.strictEqual(stats.goalCurrent(g, { workouts: [], today: TODAY, weekStart: 'mon' }), 0);
});
check('M3 the week start is the plugin\'s: the same sessions fall in a different week under Saturday and Sunday starts', () => {
  const g = { fm: { metric: 'minutes-per-week', target: 90 } };
  const ws = [w('2026-12-05', 10), w('2026-12-06', 20), w('2026-12-07', 30), w('2026-12-13', 40)];
  assert.strictEqual(stats.goalCurrent(g, { workouts: ws, today: TODAY, weekStart: 'mon' }), 70, 'Mon 7 - Sun 13');
  assert.strictEqual(stats.goalCurrent(g, { workouts: ws, today: TODAY, weekStart: 'sat' }), 60, 'Sat 5 - Fri 11');
  assert.strictEqual(stats.goalCurrent(g, { workouts: ws, today: TODAY, weekStart: 'sun' }), 50, 'Sun 6 - Sat 12');
  assert.strictEqual(stats.minutesInWeek(ws, TODAY, 'sat'), 60);
});
check('M4 a session with no saved duration adds nothing and is counted as untimed', () => {
  const ws = [w('2026-12-07', 30), w('2026-12-08'), w('2026-12-08', ''), w('2026-12-08', 0), w('2026-12-08', 'soon')];
  const t = stats.sessionTotals(ws, '2026-12-07', '2026-12-14');
  assert.deepStrictEqual(t, { sessions: 5, minutes: 30, untimed: 4 });
  assert.strictEqual(stats.goalCurrent({ fm: { metric: 'minutes-per-week', target: 60 } }, { workouts: ws, today: TODAY, weekStart: 'mon' }), 30);
});
check('M5 a weekly-challenge go and an undated note are no session: their minutes do not count', () => {
  const ws = [w('2026-12-07', 30), w('2026-12-08', 12, { kind: 'challenge' }), { name: 'undated', fm: { duration_min: 50 }, rows: [] }];
  assert.deepStrictEqual(stats.sessionTotals(ws, '2026-12-07', '2026-12-14'), { sessions: 1, minutes: 30, untimed: 0 });
});
check('M6 minutes are whole: 0.1 + 0.2 style sums do not leak into the card', () => {
  const t = stats.sessionTotals([w('2026-12-07', 0.1), w('2026-12-08', 0.2), w('2026-12-09', '25.4')], '2026-12-07', '2026-12-14');
  assert.strictEqual(t.minutes, 26);
});
check('M7 progress is minutes over target, capped like every goal (56 of 90, then 100%)', () => {
  const g = { fm: { metric: 'minutes-per-week', target: 90 } };
  const cur = stats.goalCurrent(g, { workouts: week, today: TODAY, weekStart: 'mon' });
  assert.strictEqual(Math.round(stats.goalProgress(g, cur) * 100), 62);
  assert.strictEqual(stats.goalProgress(g, 200), 1);
  assert.strictEqual(stats.goalIssue(g, {}), null, 'a goal with a target is not "waiting for a metric"');
  assert.strictEqual(stats.goalIssue({ fm: { metric: 'minutes-per-week' } }, {}), 'this goal has no target set');
});
check('M8 workouts-per-week is untouched: still sessions, not minutes', () => {
  assert.strictEqual(stats.goalCurrent({ fm: { metric: 'workouts-per-week', target: 3 } }, { workouts: week, today: TODAY, weekStart: 'mon' }), 2);
});
check('M8b Today\'s week ring and the plan page\'s goal circles (both progress.weekProgress) never take a minutes goal as their target', () => {
  /* page-plans.weeklyGoal draws circles only when weekProgress answers source 'goal'; the Today ring reads the same object. */
  const { weekProgress } = require('../src/progress');
  const o = { workouts: week, today: TODAY, weekStart: 'mon', daysOn: () => [] };
  assert.strictEqual(weekProgress(Object.assign({ goals: [{ fm: { metric: 'minutes-per-week', target: 90 } }] }, o)), null, 'no workouts goal, no plan days: no target at all');
  const both = weekProgress(Object.assign({ goals: [{ fm: { metric: 'minutes-per-week', target: 90 } }, { fm: { metric: 'workouts-per-week', target: 3 } }] }, o));
  assert.deepStrictEqual([both.source, both.target, both.done], ['goal', 3, 2], 'the workouts goal is the target, the minutes goal is skipped');
});

/* ---- the Goals page ---- */
const ctx = {
  data: { goals: [], workouts: week, body: [], exercises: [] }, settings: { weekStart: 'mon' },
  app: {}, state: {}, notice() {}, reload() {}, io: {}, nav() {}, openFile() {},
};
check('M9 the form offers "Minutes per week" right after "Workouts per week"', () => {
  const metric = goals.goalFields(ctx, null).find(f => f.key === 'metric');
  const labels = metric.options.map(o => o[1]);
  const i = labels.indexOf('Workouts per week');
  assert.ok(i >= 0 && labels[i + 1] === 'Minutes per week', labels.join(' | '));
  assert.deepStrictEqual(metric.options[i + 1], ['minutes-per-week', 'Minutes per week']);
  assert.strictEqual(metric.options.length, GOAL_METRICS.length, 'every metric has a label');
});
check('M10 a minutes goal card shows "Minutes per week" and the figures against the target', () => {
  const g = { name: 'Ninety a week', file: { path: 'Gym/Goals/Ninety a week.md' }, fm: { metric: 'minutes-per-week', target: 90 } };
  const root = T.render(goals, Object.assign({}, ctx, { data: Object.assign({}, ctx.data, { goals: [g] }) }));
  const text = root.textContent.replace(/\s+/g, ' ');
  assert.ok(/Minutes per week/.test(text), text);
  assert.ok(/56\s*of\s*90/.test(text), text);
});
check('M11 the target is a whole number of 1 or more, with its own message', () => {
  const v = target => goals.validateGoal({ metric: 'minutes-per-week', exercise: '', target, challenge: false });
  assert.strictEqual(v('90'), null);
  assert.strictEqual(v(150), null);
  assert.strictEqual(v('1'), null);
  for (const bad of ['0', '-5', '45.5', '', 'abc', '2,5']) assert.strictEqual(v(bad), 'Minutes per week is a whole number: 1 or more.', JSON.stringify(bad));
  const other = goals.validateGoal({ metric: 'body-weight', exercise: '', target: '62.5', challenge: false });
  assert.strictEqual(other, null, 'other metrics keep their decimals');
});
check('M12 goalFm writes a minutes goal with no exercise', () => {
  const fm = goals.goalFm({ metric: 'minutes-per-week', exercise: 'Left over', target: '90', start_value: '', direction: 'auto', deadline: '', challenge: false }, {}, []);
  assert.strictEqual(fm.metric, 'minutes-per-week');
  assert.strictEqual(fm.exercise, '');
  assert.strictEqual(fm.target, 90);
});
check('M13 a challenge cannot be made of it (challenges are reps or holds)', () => {
  assert.ok(goals.validateGoal({ metric: 'minutes-per-week', exercise: '', target: '90', challenge: true }));
});

if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('goal-minutes-per-week OK');
