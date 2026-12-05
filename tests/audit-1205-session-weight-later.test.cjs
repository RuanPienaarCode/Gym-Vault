'use strict';
/* AUDIT 5 DEC 2026, SESSION lane, #1: A WEIGHT NUDGE + LATER LOST THE REPS AND SAVED
   THE UN-LIFTED ONES.

   A weight write sets `touched`. Only commitLiveSet gave a weight-only touch back to
   the plan; Later did not. So after nudging the weight, counting 10 and pressing
   Later, the set read as "handled" (session-flow.isHandled = done || touched),
   takeParked dropped the 10, and Save session wrote the plan's prefilled reps at the
   nudged weight - a lift nobody did. Leaving the page (nav bar) had the same hole.

   Drives the REAL controller and the REAL guided screen. Synthetic data. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');

const results = [];
const check = async (name, fn) => {
  H.killProcess(); H.speech.length = 0; H.notices.length = 0; H.modals.length = 0;
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};

const PLAN = '## D (any)\n\n- Goblet Squat | 2 x 8 @ 20kg\n- Push-ups | 1 x 10\n';
const EXERCISES = [H.ex('Goblet Squat', { unit: 'kg' }), H.ex('Push-ups')];
async function start() {
  const b = await H.boot({ planBody: PLAN, exercises: EXERCISES, workouts: [], settings: { skin: 'floor', soundMode: 'silent', guideRestSeconds: 0 } });
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  return b;
}
const pg = b => H.page(b.ctx);
const nudge = (b, v) => { const w = pg(b).querySelector('input.gv-session-weight'); w.value = v; H.fire(w, 'input'); };
const taps = (b, n) => { const z = pg(b).querySelector('.gv-session-zone'); for (let i = 0; i < n; i++) { H.tapZone(z); H.advance(800); } };
const goblet = b => b.ctx.state.logDraft.entries[0].sets[0];
const exName = b => pg(b).querySelector('.gv-session-exname').textContent;

(async () => {
  await check('#1a nudge the weight, count 10, Later, come back: the counter holds 10 and Done saves 10 reps at the nudged weight', async () => {
    const b = await start();
    H.advance(6000); nudge(b, '25'); taps(b, 10);
    assert.strictEqual(H.countText(b.ctx), '10', 'fixture');
    H.click(H.byLabel(pg(b), 'Do Goblet Squat later'));
    assert.strictEqual(goblet(b).touched, false, 'Later left the weight-only touch on the set');
    assert.deepStrictEqual(goblet(b).parked, { reps: 10 }, 'the count was not parked');
    assert.strictEqual(exName(b), 'Push-ups', 'fixture: moved on');
    H.advance(6000); taps(b, 10); H.click(H.byText(pg(b), 'Done'));
    assert.strictEqual(exName(b), 'Goblet Squat', 'fixture: back on the put-off exercise');
    H.advance(6000);
    assert.strictEqual(H.countText(b.ctx), '10', `the counter reads ${H.countText(b.ctx)}, the parked 10 was dropped`);
    assert.strictEqual(pg(b).querySelector('input.gv-session-weight').value, '25', 'the nudged weight is still in the box');
    H.click(H.byText(pg(b), 'Done'));
    assert.strictEqual(goblet(b).reps, '10');
    assert.strictEqual(goblet(b).weight_kg, '25');
  });

  await check('#1b nudge the weight only, Later, Save session: the un-lifted set is not saved with the plan\'s 8 reps', async () => {
    const b = await start();
    H.advance(6000); nudge(b, '25');
    H.click(H.byLabel(pg(b), 'Do Goblet Squat later'));
    H.advance(6000); taps(b, 10); H.click(H.byText(pg(b), 'Done'));
    H.click(H.byLabel(pg(b), 'End session'));
    await H.modals.at(-1).opts.onSave();
    assert.strictEqual(b.saved.length, 1, 'the push-ups were saved');
    const squats = b.saved[0].rows.filter(r => r.exercise === 'Goblet Squat');
    assert.deepStrictEqual(squats, [], `saved a set nobody lifted: ${JSON.stringify(squats)}`);
  });

  await check('#1c leaving the page with only a weight nudge on the set gives it back to the plan', async () => {
    const b = await start();
    H.advance(6000); nudge(b, '25');
    assert.strictEqual(goblet(b).touched, true, 'fixture: the nudge touched the set');
    b.ctx.nav('dashboard');
    assert.strictEqual(goblet(b).touched, false, 'the nudge alone stayed a typed set');
    assert.strictEqual(goblet(b).weight_kg, '25', 'the figure itself stays in the box');
  });

  await check('#1d control: a set the user ticked is never given back', async () => {
    const b = await start();
    H.advance(6000); nudge(b, '25'); taps(b, 8); H.click(H.byText(pg(b), 'Done'));
    b.ctx.nav('dashboard');
    assert.strictEqual(goblet(b).done, true);
    assert.strictEqual(goblet(b).touched, true);
  });

  let failed = 0;
  for (const [name, err] of results) {
    if (err) { failed++; console.error(`FAIL ${name}\n     ${err.message}`); } else console.log(`ok   ${name}`);
  }
  if (failed) { console.error(`${failed} of ${results.length} failed`); process.exit(1); }
  console.log('audit-1205-session-weight-later OK');
})();
