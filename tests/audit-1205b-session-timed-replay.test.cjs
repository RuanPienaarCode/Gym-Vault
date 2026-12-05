'use strict';
/* AUDIT 5 DEC 2026 (round 2), SESSION lane: A SKIPPED INTERVAL, PLAYED AGAIN, SPENT ITS
   TIME TWICE.

   Skipping interval i early hands its unused seconds back to the schedule
   (timed-plan.giveTimeBack: the circuit grows at the far end so it still runs the time
   asked for). Pressing Previous and letting i run to the end spends that time again, so a
   10-minute circuit ended ~40 s past ten. The seconds the replay runs beyond what the skip
   had used are now taken back (timed-plan.takeTimeBack), never more than was handed back.

   The REAL controller and guided circuit (tests/live-session-harness.js, fake clock) plus
   the pure halves. Synthetic data. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const tp = require('../src/timed-plan');

const results = [];
const check = async (name, fn) => {
  H.killProcess(); H.speech.length = 0;
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};

const PLAN = '## D (any)\n\n- Push-ups | 1 x 10\n- Squats | 1 x 12\n';
const EXERCISES = [H.ex('Push-ups'), H.ex('Squats')];
const SETTINGS = { soundMode: 'silent', guideMode: 'timed', guideWarmup: false, guideCooldown: false, guideTransitions: true, guideMinutes: 10 };
async function circuit() {
  const b = await H.boot({ planBody: PLAN, exercises: EXERCISES, settings: SETTINGS });
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  { const card = H.page(b.ctx).querySelectorAll('[role=radio]').find(c => c.getAttribute('aria-label') === 'Timed circuit'); if (card && card.getAttribute('aria-checked') !== 'true') H.click(card); }
  H.click(H.page(b.ctx).querySelectorAll('button').find(x => /^Start/.test(x.textContent.trim())));
  return b;
}
const draftOf = b => b.ctx.state.logDraft;
const pos = b => b.ctx.state.session.timed;
const ivs = b => draftOf(b).timed.intervals;
const total = b => draftOf(b).timed.totalSeconds;
const skipBtn = b => H.byLabel(H.page(b.ctx), 'Skip this interval') || H.byLabel(H.page(b.ctx), 'Skip ahead');
const backBtn = b => H.byLabel(H.page(b.ctx), 'Previous interval');
const nextInterval = b => { const i = pos(b).index; for (let g = 0; g < 20000 && pos(b).index < ivs(b).length && pos(b).index === i; g++) H.advance(200); };
const toIndex = (b, n) => { while (pos(b).index < n) nextInterval(b); assert.strictEqual(pos(b).index, n, `fixture: reach interval ${n}`); };

(async () => {
  await check('#5a skip interval 3 at 0:05, Previous, let it run fully: the planned time is the chosen length again', async () => {
    const b = await circuit();
    const chosen = total(b);
    assert.ok(Math.abs(chosen - 600) <= 45, `fixture: a 10-minute circuit, planned ${chosen}`);
    toIndex(b, 3);
    assert.strictEqual(ivs(b)[3].kind, 'work', 'fixture: interval 3 is a work interval');
    H.advance(5000);
    H.click(skipBtn(b));
    const grown = total(b);
    assert.ok(grown > chosen + 30, `fixture: the skip handed time back (${chosen} -> ${grown})`);
    H.click(backBtn(b));
    assert.strictEqual(pos(b).index, 3);
    nextInterval(b);
    assert.strictEqual(pos(b).index, 4, 'the replay ran to its end');
    assert.ok(Math.abs(total(b) - chosen) <= 45, `planned ${total(b)} s, chosen ${chosen} s: the replay spent the time twice`);
    assert.strictEqual(total(b), chosen, 'the schedule is the one it started as');
  });

  await check('#5b a replay that is skipped again after 0:20 takes back only those 15 s more than the first skip used', async () => {
    const b = await circuit();
    const chosen = total(b);
    toIndex(b, 3);
    H.advance(5000);
    H.click(skipBtn(b));
    const grown = total(b);
    H.click(backBtn(b));
    H.advance(20000);
    H.click(skipBtn(b));
    const taken = grown - total(b);
    assert.ok(taken >= 14 && taken <= 16, `took back ${taken} s, wanted ~15`);
    assert.ok(total(b) > chosen, 'the rest of what the skip handed back stays');
    /* and the interval is not paid out twice: a second replay to its end takes back the rest, no more */
    H.click(backBtn(b));
    nextInterval(b);
    assert.strictEqual(total(b), chosen, `after a full replay the plan is ${total(b)}, want ${chosen}`);
  });

  await check('#5c control: a replay that runs SHORTER than the first attempt takes nothing back', async () => {
    const b = await circuit();
    toIndex(b, 3);
    H.advance(20000);
    H.click(skipBtn(b));
    const grown = total(b);
    H.click(backBtn(b));
    H.advance(5000);
    H.click(skipBtn(b));
    assert.strictEqual(total(b), grown);
  });

  await check('#5d control: skipping without a replay still keeps its time handed back (the circuit runs its full length)', async () => {
    const b = await circuit();
    const chosen = total(b);
    toIndex(b, 3);
    H.advance(5000);
    H.click(skipBtn(b));
    assert.ok(total(b) > chosen + 30);
  });

  await check('#5e takeTimeBack undoes giveTimeBack on a circuit and on a run-only day; a no-op for nothing to take', () => {
    const items = [{ exercise: 'Push-ups', target: '10', unit: null, sets: 3 }, { exercise: 'Squats', target: '12', unit: null, sets: 3 }];
    const s0 = tp.buildSchedule(items, { minutes: 10, seed: 1 });
    const s1 = tp.giveTimeBack(s0, 40, 3);
    assert.ok(s1.totalSeconds > s0.totalSeconds);
    assert.strictEqual(tp.takeTimeBack(s1, 40, 3).totalSeconds, s0.totalSeconds);
    assert.strictEqual(tp.takeTimeBack(s1, 0, 3), s1);
    assert.strictEqual(tp.takeTimeBack(s1, -5, 3), s1);

    const runs = [{ exercise: 'Easy Run', target: 'easy', unit: 'km', sets: 1 }, { exercise: 'Hill Run', target: 'easy', unit: 'km', sets: 1 }];
    const r0 = tp.buildSchedule(runs, { minutes: 30, seed: 1 });
    const firstWork = r0.intervals.findIndex(i => i.kind === 'work');
    const r1 = tp.giveTimeBack(r0, 60, firstWork);
    assert.strictEqual(r1.totalSeconds, r0.totalSeconds + 60);
    assert.strictEqual(tp.takeTimeBack(r1, 60, firstWork).totalSeconds, r0.totalSeconds);
  });

  let failed = 0;
  for (const [name, err] of results) {
    if (err) { failed++; console.error(`FAIL ${name}\n     ${err.message}`); } else console.log(`ok   ${name}`);
  }
  if (failed) { console.error(`${failed} of ${results.length} failed`); process.exit(1); }
  console.log('audit-1205b-session-timed-replay OK');
  process.exit(0);
})();
