'use strict';
/* AUDIT 22 DEC 2026, #16: THE STARTER "50 Box Jumps" GOAL ASKED FOR ONE SET OF 50.

   The starter plan trains box jumps in sets of 8-10, so five sets of 10 read as
   10 of 50 and only a single set of 50 could reach the goal.

   CONTRACT:
     constants.GOAL_METRICS has 'exercise-reps-session', right after 'exercise-reps'.
       A goal opts in by choosing it; nothing looks at a goal's name.
     stats.bestSessionReps(workouts, exercise) -> the most reps of `exercise` in ONE
       workout note, all its sets added up; null when none was logged.
     stats.goalCurrent reads it for that metric, with the same claimableKinds gate
       as exercise-reps. 'exercise-reps' keeps reading the best single set.
     A weekly challenge stays a best-set (or best-hold) thing: this metric cannot
       be one.
   Everything is synthetic. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const stats = require('../src/stats');
const { GOAL_METRICS } = require('../src/constants');
const { SEED_GOALS, SEED_PLAN } = require('../src/seed');
const goals = require('../src/page-goals');
const challenge = require('../src/challenge');
const { addDays, todayISO } = require('../src/dates');
const { buildSummary } = require('../src/export');

const M = 'exercise-reps-session';
const tests = [];
const check = (name, fn) => tests.push([name, fn]);

const sets = (exercise, ...reps) => reps.map((r, i) => ({ exercise, set: i + 1, reps: String(r), weight_kg: '', seconds: '', note: '', distance_km: '' }));
const goal = (metric, exercise, target, name) => ({ name: name || 'Fifty hops', fm: { metric, exercise, target, direction: 'increase' }, file: { path: 'Gym/Goals/g.md' } });
const HOPS = H.ex('Hops'), PLANK = H.ex('Plank', { unit: 'seconds' });
const exercises = [HOPS, PLANK, H.ex('Push-ups')];
const now = (g, workouts) => stats.goalCurrent(g, { workouts, body: [], weekStart: 'mon', today: '2026-12-22', exercises });
const FIVE_TENS = H.workout('2026-12-21', sets('Hops', 10, 10, 10, 10, 10));

check('T1 the metric is in the closed list, right after exercise-reps', () => {
  assert.strictEqual(GOAL_METRICS[GOAL_METRICS.indexOf('exercise-reps') + 1], M);
});
check('T2 five sets of 10 in one session reach 50', () => {
  const g = goal(M, 'Hops', 50);
  assert.strictEqual(now(g, [FIVE_TENS]), 50);
  assert.strictEqual(stats.goalProgress(g, 50), 1);
});
check('T3 sets from two sessions do not add up, even on one day', () => {
  const g = goal(M, 'Hops', 50);
  const a = H.workout('2026-12-21', sets('Hops', 10, 10, 10)), b = H.workout('2026-12-21', sets('Hops', 10, 10));
  assert.strictEqual(now(g, [a, b]), 30, 'the bigger session, not the sum');
  assert.strictEqual(now(g, [b, a]), 30, 'in either order');
});
check('T4 one set of 50 still counts, and a set above 10 is never thrown away', () => {
  const g = goal(M, 'Hops', 50);
  assert.strictEqual(now(g, [H.workout('2026-12-21', sets('Hops', 50))]), 50);
  assert.strictEqual(now(g, [H.workout('2026-12-21', sets('Hops', 30, 20))]), 50);
});
check('T4b the sets of one weekly-challenge go count, as they do for a best-set goal', () => {
  const go = H.workout('2026-12-21', sets('Hops', 30, 20));
  go.fm.kind = 'challenge';
  assert.strictEqual(now(goal(M, 'Hops', 50), [go]), 50);
  assert.strictEqual(now(goal('exercise-reps', 'Hops', 50), [go]), 30);
});
check('T5 only this exercise is added up; empty, zero and junk sets add nothing', () => {
  const rows = sets('hops ', 10, '', 0, 'x', 5).concat(sets('Push-ups', 40));
  assert.strictEqual(now(goal(M, 'Hops', 50), [H.workout('2026-12-21', rows)]), 15);
});
check('T6 nothing logged is "no data", not zero; a hold exercise claims no reps', () => {
  assert.strictEqual(now(goal(M, 'Hops', 50), [H.workout('2026-12-21', sets('Push-ups', 10))]), null);
  assert.strictEqual(now(goal(M, 'Plank', 50), [H.workout('2026-12-21', sets('Plank', 10))]), null);
});
check('T7 every other rep goal still reads the best single set', () => {
  assert.strictEqual(now(goal('exercise-reps', 'Hops', 50), [FIVE_TENS]), 10);
  for (const g of SEED_GOALS.filter(x => /^exercise-reps/.test(x.fm.metric) && x.name !== '50 Box Jumps')) {
    assert.strictEqual(g.fm.metric, 'exercise-reps', g.name);
    assert.strictEqual(stats.goalCurrent(g, { workouts: [H.workout('2026-12-21', sets(g.fm.exercise, 3, 4, 3))] }), 4, g.name);
  }
});
check('T8 the starter goal opts in, and its text says how to do the sets', () => {
  const g = SEED_GOALS.find(x => x.name === '50 Box Jumps');
  assert.strictEqual(g.fm.metric, M);
  assert.strictEqual(g.fm.target, 50);
  assert.match(g.note, /sets of 10 or fewer/i);
  assert.match(g.note, /rest between sets/i);
  assert.match(g.note, /stop when landings get heavy or loud/i);
  assert.match(SEED_PLAN.body, /^- Box Jumps \|/m, 'the plan still trains it');
});
check('T9 the goal form offers it by name, saves it, and refuses it as a weekly challenge', () => {
  const ctx = { data: { exercises }, settings: {} };
  const opt = goals.goalFields(ctx, null).find(f => f.key === 'metric').options.find(o => o[0] === M);
  assert.deepStrictEqual(opt, [M, 'Total reps in a session']);
  const v = { name: 'x', metric: M, exercise: 'Hops', target: '50', start_value: '', direction: 'auto', deadline: '', challenge: false };
  assert.strictEqual(goals.validateGoal(v), null);
  const fm = goals.goalFm(v, {}, []);
  assert.strictEqual(fm.metric, M);
  assert.strictEqual(fm.exercise, 'Hops');
  assert.match(goals.validateGoal({ ...v, challenge: true }), /weekly challenge/i);
  assert.strictEqual(challenge.isChallenge({ fm: { ...fm, challenge: 'weekly' } }), false);
});
check('T10 the Goals page: 50 of 50 is done; 30 of 50 is not', async () => {
  const card = async rows => {
    H.killProcess();
    const b = await H.boot({ exercises, goals: [goal(M, 'Hops', 50)], workouts: [H.workout('2026-12-21', rows)] });
    b.ctx.nav('goals');
    return H.page(b.ctx).querySelector('.gv-goal-card');
  };
  const done = await card(sets('Hops', 10, 10, 10, 10, 10));
  assert.match(done.textContent, /50 of 50/);
  assert.match(done.textContent, /Total reps in a session · Hops/);
  assert.ok(done.classList.contains('done'));
  const part = await card(sets('Hops', 10, 10, 10));
  assert.match(part.textContent, /30 of 50/);
  assert.ok(!part.classList.contains('done'));
});
check('T11 Today shows the session total while the goal is in flight', async () => {
  H.killProcess();
  const b = await H.boot({ exercises, goals: [goal(M, 'Hops', 50)], workouts: [H.workout('2026-12-21', sets('Hops', 10, 10, 10))] });
  const mini = H.page(b.ctx).querySelector('.gv-goal-mini');
  assert.ok(mini, 'the goal is on Today');
  assert.match(mini.textContent, /30 \/ 50/);
});
check('T12 the export prints the session total', () => {
  const data = { profile: { fm: {}, body: '' }, body: [], plans: [], exercises, goals: [goal(M, 'Hops', 50)], workouts: [FIVE_TENS] };
  assert.match(buildSummary(data, { today: '2026-12-22', weekStart: 'mon' }), /\| Fifty hops \| exercise-reps-session \(Hops\) \| 50 \| 50 \| 100% \|/);
});

/* A week before the harness's own clock: recent enough for a live target. */
const recent = () => addDays(todayISO(), -7);

/* The real guided session: five sets of 10, each rep tapped. */
async function train(metric, history, target) {
  H.killProcess(); H.notices.length = 0;
  const b = await H.boot({
    planBody: '## D (any)\n\n- Hops | 5 x 10-20\n', exercises, goals: [goal(metric, 'Hops', target || 50)],
    workouts: history, settings: { soundMode: 'silent', guideRestSeconds: 0 },
  });
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  const hitAt = [], pb = [];
  for (let i = 1; i <= 5; i++) {
    H.advance(6000);
    const zone = H.page(b.ctx).querySelector('.gv-session-zone');
    for (let r = 0; r < 10; r++) { H.tapZone(zone); H.advance(1000); }
    const t = H.page(b.ctx).querySelector('.gv-pb-target');
    pb.push(t ? t.textContent : null);
    const before = b.ctx.state.session.goalCount;
    const btn = H.byText(H.page(b.ctx), 'Done');
    assert.ok(btn, `set ${i} has a Done button: ${H.page(b.ctx).textContent}`);
    H.click(btn);
    if (b.ctx.state.session.goalCount > before) hitAt.push(i);
  }
  H.advance(1000);
  return { b, hitAt, pb };
}
check('T13 live: GOAL HIT comes on the fifth set of 10, once, and the finish screen counts it', async () => {
  const { b, hitAt } = await train(M, [H.workout(recent(), sets('Hops', 12, 12))]);
  assert.deepStrictEqual(hitAt, [5]);
  assert.match(H.page(b.ctx).textContent, /1 goal hit/);
});
check('T14 live: last session\'s sets do not carry into this one', async () => {
  const { hitAt } = await train(M, [H.workout(recent(), sets('Hops', 10, 10, 10, 10))]);
  assert.deepStrictEqual(hitAt, [5], 'not on the first set, where 40 + 10 would be 50');
});
check('T15 live: a best-set goal is not hit by five sets of 10', async () => {
  const { b, hitAt } = await train('exercise-reps', [H.workout(recent(), sets('Hops', 12, 12))]);
  assert.deepStrictEqual(hitAt, []);
  assert.ok(!/goal hit/.test(H.page(b.ctx).textContent));
});
check('T16 live: the "to go" line is the personal best, one set, whatever the session adds up to', async () => {
  const { pb } = await train(M, [H.workout(recent(), sets('Hops', 12, 10, 10, 10, 10))], 100);
  for (const t of pb) assert.match(String(t), /Beat 12.*3 to go/);
});
check('T17 the personal best stays one set: a 50-rep session is not a 50-rep record', () => {
  assert.strictEqual(stats.exerciseBests([FIVE_TENS], 'Hops').reps, 10);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`  ok   ${name}`); }
    catch (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e.message).split('\n').slice(0, 4).join(' ')}`); }
  }
  if (failed) { console.error(`audit-1222 session total goal: ${failed} FAILED`); process.exit(1); }
  console.log('audit-1222 session total goal OK');
  process.exit(0);
})();
