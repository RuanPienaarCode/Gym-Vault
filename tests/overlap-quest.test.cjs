'use strict';
/* THE SAME EXERCISE IN TWO PLANS, part 3: the weekly quest and XP. Made-up plans. */
const assert = require('node:assert');
const V = require('./gym-fake-vault.js');
const F = require('./overlap-fixtures');
const R = require('../src/rewards');
const L = require('../src/rewards-ledger');
const RF = V.loadSrc('rewards-flow.js');
const { resolveDaysOn, parallelPlansOf } = V.loadSrc('controller.js');
const { todayISO } = require('../src/dates');
const t = V.makeRunner();

const T = todayISO();
const EX = [{ name: 'Plank', fm: { unit: 'seconds' } }, { name: 'Push-ups', fm: { unit: 'reps' } }, { name: 'Goblet Squat', fm: { unit: 'kg' } }];
const daysOf = (...plans) => wk => resolveDaysOn(wk, plans.find(p => p.fm.active === 'true'), parallelPlansOf(plans));
const quest = (plans, workouts, o) => R.questFor({ daysOn: daysOf(...plans), exercises: EX, workouts, today: T, weekStart: 'mon', ...o });
const held = n => F.rows('Plank', n, { seconds: '30' });
const reps = (n, r) => F.rows('Push-ups', n, { reps: String(r) });
const PUSH = 'Example Add-on > Core > Push-ups';

t.check('quest target counts an accepted overlap once', () => {
  const plans = [F.MAIN('- Plank | 3 x 40s'), F.ADDON('- Plank | 2 x 30s')];
  assert.strictEqual(quest(plans, []).target, 5, 'two plans, before anything is accepted');
  const both = quest(plans, [F.note(T, 'Example Plan', 'Lower A', held(3))]);
  assert.deepStrictEqual([both.target, both.done], [5, 3], 'done for one plan only');
  const q = quest(plans, [F.note(T, 'Example Plan', 'Lower A', held(3), [F.LINE])]);
  assert.deepStrictEqual([q.target, q.done, q.complete], [3, 3, true]);
});
t.check('a rep quest asks for the easier reps of the two, for the most sets', () => {
  const plans = [F.MAIN('- Push-ups | 3 x 12'), F.ADDON('- Push-ups | 2 x 10')];
  assert.strictEqual(quest(plans, []).target, 56);
  const q = quest(plans, [F.note(T, 'Example Plan', 'Lower A', reps(3, 10), [PUSH])]);
  assert.deepStrictEqual([q.kind, q.target, q.done, q.complete], ['reps', 30, 30, true]);
});
t.check('it counts the same from the add-on\'s side', () => {
  const plans = [F.MAIN('- Plank | 3 x 40s'), F.ADDON('- Plank | 2 x 30s')];
  assert.strictEqual(quest(plans, [F.note(T, 'Example Add-on', 'Core', held(3), ['Example Plan > Lower A > Plank'])]).target, 3);
});
t.check('the rest of both plans is still asked for', () => {
  const plans = [F.MAIN(), F.ADDON()];
  const q = quest(plans, [F.note(T, 'Example Plan', 'Lower A', held(3), [F.LINE])]);
  assert.strictEqual(q.target, 3 + 3 + 2);
});
t.check('a line in a note with no saved set of it changes nothing', () => {
  const plans = [F.MAIN('- Plank | 3 x 40s'), F.ADDON('- Plank | 2 x 30s')];
  assert.strictEqual(quest(plans, [F.note(T, 'Example Plan', 'Lower A', reps(2, 5), [F.LINE])]).target, 5);
  assert.strictEqual(quest(plans, [F.note(T, 'Example Plan', 'Lower A', held(1), [F.LINE])]).target, 3, 'one saved set does');
});
t.check('a log from a plan that does not ask for it this week merges only what is asked for', () => {
  const plans = [F.MAIN('- Plank | 3 x 40s'), F.ADDON('- Plank | 2 x 30s')];
  const w = also => F.note(T, 'Old Plan', 'Extra', held(3), also);
  assert.strictEqual(quest(plans, [w([F.LINE])]).target, 5, 'one line: nothing to merge it with');
  assert.strictEqual(quest(plans, [w([F.LINE, 'Example Plan > Lower A > Plank'])]).target, 3, 'two lines, one log');
});

t.check('two days of one name: one log stands in for one of them', () => {
  const two = F.plan('Example Plan', `## Lower A (${F.wkToday()})\n\n- Plank | 3 x 40s\n\n## Lower A (any)\n\n- Plank | 3 x 40s\n`, { active: 'true' });
  const plans = [two, F.ADDON('- Plank | 5 x 30s')];
  assert.strictEqual(quest(plans, []).target, 11);
  assert.strictEqual(quest(plans, [F.note(T, 'Example Plan', 'Lower A', held(3), [F.LINE])]).target, 8, 'five for the pair, and the other day is still asked for');
});

t.check('two days of one name: the log stands in for the one on its own weekday', () => {
  const D = require('../src/dates'), other = D.weekdayKey(D.addDays(T, 1));
  const day = (wk, n) => `## Lower A (${wk})\n\n- Plank | ${n} x 40s\n\n`;
  const add = F.ADDON('- Plank | 5 x 30s');
  for (const body of [day(other, 3) + day(F.wkToday(), 6), day(F.wkToday(), 6) + day(other, 3)]) {
    assert.strictEqual(quest([F.plan('Example Plan', body, { active: 'true' }), add], [F.note(T, 'Example Plan', 'Lower A', held(6), [F.LINE])]).target, 9);
  }
  const yes = D.weekdayKey(D.startOfWeek(T, 'mon')), first = yes === F.wkToday() ? other : yes;
  assert.strictEqual(quest([F.plan('Example Plan', day(first, 3) + day(F.wkToday(), 6), { active: 'true' }), add], [F.note(T, 'Example Plan', 'Lower A', held(6), [F.LINE])]).target, 9);
});

/* ---- XP ---- */
const ctxOf = (plans, workouts) => {
  const lines = [];
  const ctx = {
    settings: { weekStart: 'mon' }, state: {}, daysOn: daysOf(...plans), data: { exercises: EX, workouts, plans },
    io: { readRewards: async () => L.parseLedger(''), appendRewards: async a => { lines.push(...a); return { appended: a }; } },
  };
  return { ctx, lines };
};
const draft = also => ({ date: T, plan: 'Example Plan', day: 'Lower A', startedAt: 5, entries: [], ...(also ? { overlap: [{ exercise: 'Plank', lines: [F.LINE] }] } : {}) });
const kinds = list => list.map(a => `${a.kind}:${a.xp}`);

t.check('XP is that of one log, and the quest an accepted overlap completes is paid once', async () => {
  const plans = [F.MAIN('- Plank | 3 x 40s'), F.ADDON('- Plank | 2 x 30s')];
  const plain = ctxOf(plans, []);
  await RF.awardFinished(plain.ctx, draft(false), held(3), 'a.md');
  assert.deepStrictEqual(kinds(plain.lines), ['session:100', 'sets:15']);
  const one = ctxOf(plans, []);
  await RF.awardFinished(one.ctx, draft(true), held(3), 'a.md');
  assert.deepStrictEqual(kinds(one.lines), ['session:100', 'sets:15', 'quest:120']);
  const again = R.awardsForSession({ workoutKey: 'b.md', date: T, sets: held(3), workouts: [F.note(T, 'Example Plan', 'Lower A', held(3), [F.LINE])],
    daysOn: one.ctx.daysOn, exercises: EX, weekStart: 'mon', settings: {}, ledgerState: one.lines });
  assert.deepStrictEqual(kinds(again), ['session:100', 'sets:15']);
});
t.check('what Session complete shows is what is paid', async () => {
  const plans = [F.MAIN('- Plank | 3 x 40s'), F.ADDON('- Plank | 2 x 30s')];
  const { ctx } = ctxOf(plans, []);
  const p = RF.preview(ctx, draft(true), { records: [] }, held(3));
  await p.promise;
  assert.deepStrictEqual(kinds(p.value.awards), ['session:100', 'sets:15', 'quest:120']);
});
t.check('an award that failed to save still knows what was accepted', async () => {
  const plans = [F.MAIN('- Plank | 3 x 40s'), F.ADDON('- Plank | 2 x 30s')];
  const { ctx, lines } = ctxOf(plans, []);
  const real = ctx.io.appendRewards; ctx.io.appendRewards = async () => ({ unavailable: true });
  await RF.awardFinished(ctx, draft(true), held(3), 'a.md');
  ctx.io.appendRewards = real;
  await RF.retryPending(ctx, 'start');
  assert.deepStrictEqual(kinds(lines), ['session:100', 'sets:15', 'quest:120']);
});
t.check('a quest completed by counting an earlier log is paid once, by the next session that is saved', () => {
  const plans = [F.MAIN('- Plank | 3 x 40s'), F.ADDON('- Plank | 2 x 30s')];
  const next = (workouts, ledgerState, on) => kinds(R.awardsForSession({ workoutKey: 'b.md', date: T, sets: reps(1, 5), workouts, daysOn: daysOf(...(on || plans)),
    exercises: EX, weekStart: 'mon', settings: {}, ledgerState }));
  const counted = [F.note(T, 'Example Plan', 'Lower A', held(3), [F.LINE])];
  assert.deepStrictEqual(next(counted), ['session:100', 'sets:5', 'quest:120']);
  assert.deepStrictEqual(next(counted, [{ date: T, key: 'x', kind: 'quest', xp: 120 }]), ['session:100', 'sets:5']);
  assert.deepStrictEqual(next([F.note(T, 'Example Plan', 'Lower A', held(3))], undefined, [plans[0]]), ['session:100', 'sets:5'], 'one that was complete without it stays as it was');
});
t.run('overlap-quest');
