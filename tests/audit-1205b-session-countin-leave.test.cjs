'use strict';
/* AUDIT 5 DEC 2026 (round 2), SESSION lane: A STALE COUNT-IN CLOCK SKIPPED THE RUNWAY.

   sess.countInStartedFor / countInStartedAt are the count-in's clock, carried across a
   re-render of the SAME set. They were reset only when another set started a count-in of
   its own. Press Later during set A's count-in and land on a screen that starts none (a run
   has no count-in), then Later again back to A: the clock still held A's old start, the
   5 s were long over, and A said "Begin" at once with no runway. Leaving a set
   (resetActiveState) now clears the clock, so the next visit counts in afresh; a
   re-render on the set is unchanged (tests/countin-survives-rerender.test.cjs).

   REAL controller and guided screen. Synthetic data. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');

const results = [];
const check = async (name, fn) => {
  H.killProcess(); H.speech.length = 0; H.notices.length = 0; H.modals.length = 0;
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};

const pg = b => H.page(b.ctx);
const settings = { skin: 'floor', soundMode: 'silent', guideRestSeconds: 0 };
async function start(planBody) {
  const b = await H.boot({ planBody, exercises: [H.ex('Push-ups'), H.ex('Plank', { unit: 'seconds' }), H.ex('Easy Run', { unit: 'km' })], workouts: [], settings });
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  H.click(pg(b).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  return b;
}
const RUNWAY = /^[1-5]$/;

(async () => {
  await check('#7a reps: Later in the count-in, a run, Later back: the 5 s runway is there again, not "Begin"', async () => {
    const b = await start('## D (any)\n\n- Push-ups | 1 x 15\n- Easy Run | 1 x 20 min\n');
    H.advance(2000);
    assert.ok(RUNWAY.test(H.countText(b.ctx)), `fixture: counting in (${H.countText(b.ctx)})`);
    H.click(H.byLabel(pg(b), 'Do Push-ups later'));
    assert.ok(pg(b).querySelectorAll('input').some(i => /^Distance in kilometres/.test(i.getAttribute('aria-label') || '')), 'fixture: on the run');
    H.advance(60000);
    H.click(H.byLabel(pg(b), 'Do Easy Run later'));
    assert.strictEqual(b.ctx.state.session.pos.entryIndex, 0, 'fixture: back on Push-ups');
    H.advance(500);
    assert.ok(RUNWAY.test(H.countText(b.ctx)), `the count reads "${H.countText(b.ctx)}": the runway was skipped`);
    H.advance(5000);
    assert.strictEqual(H.countText(b.ctx), '0', `armed after the runway, reads "${H.countText(b.ctx)}"`);
  });

  await check('#7b hold: the same for a plank put off during its count-in', async () => {
    const b = await start('## D (any)\n\n- Plank | 1 x 30s\n- Easy Run | 1 x 20 min\n');
    H.advance(2000);
    assert.ok(RUNWAY.test(H.countText(b.ctx)), `fixture: counting in (${H.countText(b.ctx)})`);
    H.click(H.byLabel(pg(b), 'Do Plank later'));
    H.advance(60000);
    H.click(H.byLabel(pg(b), 'Do Easy Run later'));
    assert.strictEqual(b.ctx.state.session.pos.entryIndex, 0, 'fixture: back on Plank');
    H.advance(500);
    assert.ok(RUNWAY.test(H.countText(b.ctx)), `the hold reads "${H.countText(b.ctx)}": it began at once`);
    assert.ok(!b.ctx.state.session.hold || !b.ctx.state.session.hold.running, 'the hold started with no count-in');
  });

  await check('#7c control: a set that finished its count-in is not counted in again after Later and back', async () => {
    const b = await start('## D (any)\n\n- Push-ups | 1 x 15\n- Easy Run | 1 x 20 min\n');
    H.advance(6000);
    assert.strictEqual(H.countText(b.ctx), '0', 'fixture: counted in');
    H.click(H.byLabel(pg(b), 'Do Push-ups later'));
    H.advance(1000);
    H.click(H.byLabel(pg(b), 'Do Easy Run later'));
    H.advance(500);
    assert.strictEqual(H.countText(b.ctx), '0', `reads "${H.countText(b.ctx)}": it counted in a second time`);
  });

  await check('#7d control: a re-render in the middle of the count-in keeps its clock (the numeral does not go back to 5)', async () => {
    const b = await start('## D (any)\n\n- Push-ups | 1 x 15\n- Easy Run | 1 x 20 min\n');
    H.advance(3000);
    const before = H.countText(b.ctx);
    b.ctx.rerender();
    assert.strictEqual(H.countText(b.ctx), before, `the count went ${before} -> ${H.countText(b.ctx)} across a re-render`);
  });

  let failed = 0;
  for (const [name, err] of results) {
    if (err) { failed++; console.error(`FAIL ${name}\n     ${err.message}`); } else console.log(`ok   ${name}`);
  }
  if (failed) { console.error(`${failed} of ${results.length} failed`); process.exit(1); }
  console.log('audit-1205b-session-countin-leave OK');
  process.exit(0);
})();
