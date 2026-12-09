'use strict';
/* PROFILE "<MONTH> SO FAR" CARD (refine 2026-12, lane 5b).

   CONTRACT (agreed before the code):
     progress.monthSoFar({ workouts, exercises, today }) -> { first, name, label: 'December so far', sessions, minutes, pbs }
        sessions / minutes: stats.sessionTotals from the 1st of today's month up to today (a challenge go and an undated
        note are no session; a session with no saved time adds no minutes).
        pbs: the PBs BROKEN in the month - progress.pbEvents dated in it. pbEvents is the Personal Best Hunter medal's own
        rule (an exercise once, each kind it may claim, recordHistory entries that have a `prev`; the baseline is not a
        record), so the sum of every month equals the medal's count and the Level card's "PBs".
     Records carry the day they were set (records.recordHistory -> date), so the third figure exists: three figures.
     The card (.gv-pg-month): the label, then sessions / minutes / PBs, each a number and a word. */
const assert = require('node:assert');
const F = require('./profile-fixture');
const { monthSoFar, pbEvents } = require('../src/progress');
const rewards = require('../src/rewards');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};
const { wk, text, all, one } = F;
const reps = (ex, n) => [{ exercise: ex, set: 1, reps: n }];
const pull = { name: 'Pull-ups', fm: { unit: 'reps', type: 'strength' }, file: { path: 'Gym/Exercises/Pull-ups.md' } };
const dips = { name: 'Dips', fm: { unit: 'reps', type: 'strength' }, file: { path: 'Gym/Exercises/Dips.md' } };
const plank = { name: 'Plank', fm: { unit: 'seconds', type: 'strength' }, file: { path: 'Gym/Exercises/Plank.md' } };

/* November: Pull-ups 8 (baseline) and 9 (a PB, Nov 27). December: 10 (PB, 2 Dec), 11 (PB, 7 Dec); Dips first logged 3 Dec
   (a baseline: not a PB); Plank 60 s on 1 Dec (baseline) and 75 s on 7 Dec (a PB). */
const workouts = [
  wk('2026-11-20', 40, reps('Pull-ups', 8)),
  wk('2026-11-27', 35, reps('Pull-ups', 9)),
  wk('2026-12-01', 30, [{ exercise: 'Plank', set: 1, seconds: 60 }]),
  wk('2026-12-02', 40, reps('Pull-ups', 10)),
  wk('2026-12-03', undefined, reps('Dips', 12)),
  wk('2026-12-07', 25, [{ exercise: 'Pull-ups', set: 1, reps: 11 }, { exercise: 'Plank', set: 1, seconds: 75 }]),
  wk('2026-12-08', 15, [], { kind: 'challenge' }),
];
const exercises = [pull, dips, plank];

check('S1 three figures from the fixture: 4 sessions, 95 minutes (the untimed one adds nothing), 3 PBs in December', () => {
  const m = monthSoFar({ workouts, exercises, today: F.TODAY });
  assert.deepStrictEqual({ sessions: m.sessions, minutes: m.minutes, pbs: m.pbs }, { sessions: 4, minutes: 95, pbs: 3 });
  assert.strictEqual(m.label, 'December so far');
  assert.strictEqual(m.first, '2026-12-01');
});
check('S2 November\'s PB and baselines are not December\'s: a baseline (Dips, first Plank, first Pull-ups) is no record', () => {
  const nov = monthSoFar({ workouts, exercises, today: '2026-11-30' });
  assert.deepStrictEqual({ sessions: nov.sessions, minutes: nov.minutes, pbs: nov.pbs }, { sessions: 2, minutes: 75, pbs: 1 });
  assert.strictEqual(monthSoFar({ workouts, exercises, today: '2026-10-31' }).pbs, 0);
});
check('S3 up to today only: nothing after today is in the month, and an empty month is zeros', () => {
  const early = monthSoFar({ workouts, exercises, today: '2026-12-02' });
  assert.deepStrictEqual({ s: early.sessions, m: early.minutes, p: early.pbs }, { s: 2, m: 70, p: 1 });
  const none = monthSoFar({ workouts: [], exercises, today: F.TODAY });
  assert.deepStrictEqual({ s: none.sessions, m: none.minutes, p: none.pbs }, { s: 0, m: 0, p: 0 });
});
check('S4 pbEvents equals the Personal Best Hunter medal\'s own count (one rule, no second one)', () => {
  const medal = rewards.medals({ workouts, exercises, weekStart: 'mon' }).find(m => m.key === 'pb-hunter');
  assert.strictEqual(pbEvents(workouts, exercises).length, medal.progress.value);
  assert.strictEqual(medal.progress.value, 4);
  /* a duplicate exercise note does not double its PBs, as the medal's own dedupe */
  assert.strictEqual(pbEvents(workouts, exercises.concat([Object.assign({}, pull)])).length, 4);
  /* an exercise that cannot claim a kind (a run) claims no PB */
  assert.strictEqual(pbEvents([wk('2026-12-01', 30, [{ exercise: 'Run', set: 1, distance_km: 5 }]), wk('2026-12-02', 30, [{ exercise: 'Run', set: 1, distance_km: 6 }])], [{ name: 'Run', fm: { unit: 'km' } }]).length, 0);
});
check('S5 the card shows the label and three figures, each with its word', () => {
  const r = F.render({ workouts, exercises, goals: [] });
  const card = one(r.root, 'gv-pg-month');
  assert.strictEqual(text(one(card, 'gv-pg-label')), 'December so far');
  const figs = all(card, 'gv-pg-fig').map(f => [text(one(f, 'gv-pg-figval')), text(one(f, 'gv-pg-figname'))]);
  assert.deepStrictEqual(figs, [['4', 'Sessions'], ['95', 'Minutes'], ['3', 'PBs']]);
});
check('S6 one session reads "Session" and one PB "PB"; the word is never plural on a figure of 1', () => {
  const r = F.render({ workouts: [wk('2026-12-07', 20)], exercises: [], goals: [] });
  const names = all(one(r.root, 'gv-pg-month'), 'gv-pg-figname').map(text);
  assert.deepStrictEqual(names, ['Session', 'Minutes', 'PBs']);
  const r1 = F.render({ workouts: [wk('2026-12-01', 20, reps('Pull-ups', 8)), wk('2026-12-02', 20, reps('Pull-ups', 9))], exercises: [pull], goals: [] });
  assert.deepStrictEqual(all(one(r1.root, 'gv-pg-month'), 'gv-pg-figname').map(text), ['Sessions', 'Minutes', 'PB']);
});

if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('profile-month-so-far OK');
