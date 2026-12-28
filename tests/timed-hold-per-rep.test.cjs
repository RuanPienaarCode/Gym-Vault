'use strict';
/* A HOLD PER REP IS NOT THE WHOLE SLOT (28 Dec 2026).

   `10 (5s holds)` is ten reps, each held five seconds. It was read as the first
   "Ns" anywhere in the target, so the circuit gave it 5 s and logged it as a
   time. Its slot is now reps x (hold + 2 s to move), or the general work time if
   that is longer, and it is logged as reps. Anything that is a time, or a
   bracket that is not clearly a hold, keeps its old reading. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const P = require('../src/plan-parse');
const T = require('../src/timed-plan');

const results = [];
const check = (name, fn) => {
  try { fn(); results.push([name, null]); }
  catch (e) { results.push([name, e]); }
};

const item = (target, unit) => ({ exercise: 'X', target, unit: unit || 'reps', sets: 1 });
const slot = (target, unit) => T.workSecondsFor(item(target, unit), { workSeconds: 45 });

for (const [target, seconds] of [
  ['10 (5s holds)', 70], ['5/side (10s holds)', 60], ['8-12 (5s holds)', 84], ['8 to 10 (5 sec hold)', 70],
  ['10 reps (5s)', 70], ['10 each side (hold 5s)', 70], ['10 (hold for 5 seconds)', 70], ['6 (8s hold at the top)', 60],
  ['10 @ 20kg (5s holds)', 70], ['3 (5s holds)', 45],
]) {
  check(`"${target}" gets ${seconds} s`, () => assert.strictEqual(slot(target), seconds));
  check(`"${target}" is reps, not a time`, () => {
    assert.strictEqual(P.targetIsDuration(target), false);
    assert.strictEqual(P.targetDurationSeconds(target), null);
  });
}

check('an exercise note measured in seconds does not turn the reps into seconds', () => assert.strictEqual(slot('10 (5s holds)', 'seconds'), 70));
check('Today reads it as reps too, the same as the logger', () => {
  const shape = require('../src/progress').entryShape({ fm: { unit: 'seconds' } }, '10 (5s holds)');
  assert.strictEqual(shape.duration, false);
});
check('the general work time wins when it is longer', () => assert.strictEqual(T.workSecondsFor(item('10 (5s holds)'), { workSeconds: 90 }), 90));

check('a time stays a time', () => {
  for (const [target, seconds] of [['45s', 45], ['30s/side', 30], ['10-15 min', 600], ['30-45s', 30], ['130s (5 left, 5 right, hold for 10 counts)', 130], ['20s (3s holds)', 20]]) {
    assert.strictEqual(slot(target), seconds, target);
  }
});

check('a bracket that is not clearly a hold keeps its old reading', () => {
  for (const [target, seconds] of [['10 (30s rest)', 30], ['10 (rest 30s)', 30], ['8 (3s tempo)', 5], ['8 (2s pause)', 5], ['10 (5s holds, 30s rest)', 5], ['10 (slow, gentle)', 45], ['5 min (easy)', 300]]) {
    assert.strictEqual(slot(target), seconds, target);
  }
});

check('both sides of a hold get the full slot, and 130 s with sides in brackets is one slot', () => {
  const s = T.buildSchedule([item('5/side (10s holds)'), item('130s (5 left, 5 right, hold for 10 counts)')], { rounds: 1, workSeconds: 45 });
  assert.deepStrictEqual(s.intervals.filter(i => i.kind === 'work').map(i => `${i.side || 'one'}:${i.seconds}`), ['left:60', 'right:60', 'one:130']);
});

(async () => {
  try {
    const b = await H.boot({
      planBody: '## D (any)\n\n- Bird Dog | 1 x 10 (5s holds)\n', exercises: [H.ex('Bird Dog', { unit: 'seconds' })],
      settings: { soundMode: 'silent', guideMode: 'timed', guideMinutes: 5, guideWarmup: false, guideCooldown: false, guideTransitions: true },
    });
    const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
    { const card = H.page(b.ctx).querySelectorAll('[role=radio]').find(c => c.getAttribute('aria-label') === 'Timed circuit'); if (card && card.getAttribute('aria-checked') !== 'true') H.click(card); }
    H.click(H.page(b.ctx).querySelectorAll('button').find(x => /^Start/.test(x.textContent.trim())));
    const entry = b.ctx.state.logDraft.entries[0];
    assert.strictEqual(entry.duration, false, 'logged as reps');
    assert.strictEqual(String(entry.sets[0].reps), '10');
    for (let g = 0; g < 2000 && !entry.sets[0].done; g++) H.advance(200);
    assert.strictEqual(entry.sets[0].done, true);
    assert.strictEqual(String(entry.sets[0].reps), '10', 'the finished slot keeps the reps');
    assert.ok(!entry.sets[0].seconds, `no hold time recorded, got ${entry.sets[0].seconds}`);
    results.push(['the real screen logs the set as reps', null]);
  } catch (e) { results.push(['the real screen logs the set as reps', e]); }

  const failed = results.filter(([, e]) => e);
  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n  ${e.message}` : ''}`);
  if (failed.length) process.exit(1);
  console.log(`timed hold per rep OK (${results.length} checks)`);
  process.exit(0);
})();
