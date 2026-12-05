'use strict';
/* AUDIT 5 DEC 2026 (round 2), SESSION lane: THE PARKED COUNT'S THREE LOOSE ENDS.

   1. The rest screen's Finish session called finishSession straight away, so a count put
      aside with Later was saved (foldParkedSets) but could not claim a personal record:
      PR detection lives in applyCompletion (commitParkedSets). It now goes through
      commitParkedSets like the End session sheet's Save session.
   2. Closing the Gym view (controller stop()) kept the draft but did not park the live
      count first, so a half-done set was lost with the view.
   3. The pagehide path parks too and had no test.

   Drives the REAL controller and the REAL guided screen with one storage shared by two
   boots (a relaunch). Synthetic data. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');

const results = [];
const check = async (name, fn) => {
  H.killProcess(); H.speech.length = 0; H.notices.length = 0; H.modals.length = 0;
  H.document.visibilityState = 'visible';
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};

const BENCH = '## D (any)\n\n- Bench Press | 1 x 15\n- Pull-ups | 2 x 10\n';
const PUSH = '## D (any)\n\n- Push-ups | 2 x 15\n';
const EXERCISES = [H.ex('Bench Press'), H.ex('Pull-ups'), H.ex('Push-ups')];
const row = (exercise, reps) => ({ exercise, set: 1, reps, weight_kg: '', seconds: '', note: '', distance_km: '' });
const pg = b => H.page(b.ctx);
const taps = (b, n) => { const z = pg(b).querySelector('.gv-session-zone'); for (let i = 0; i < n; i++) { H.tapZone(z); H.advance(800); } };
const set0 = b => b.ctx.state.logDraft.entries[0].sets[0];
const opts = (storage, planBody, extra) => Object.assign({ storage, planBody, exercises: EXERCISES, workouts: [], settings: { skin: 'floor', soundMode: 'silent', guideRestSeconds: 0 } }, extra || {});
async function start(storage, planBody, extra) {
  const a = await H.boot(opts(storage, planBody, extra));
  const plan = a.ctx.activePlan(); a.ctx.startGuided(plan, plan.model.days[0]);
  H.click(pg(a).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  return a;
}

(async () => {
  await check('#1 count 14 (best 12), Later, Finish from the rest screen: the personal best is claimed', async () => {
    const b = await H.boot(opts(H.makeStorage(), BENCH, {
      workouts: [H.workout('2026-01-01', [row('Bench Press', '12')])],
      settings: { skin: 'floor', soundMode: 'silent', guideRestSeconds: 60 },
    }));
    const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
    H.click(pg(b).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
    const sess = b.ctx.state.session;
    H.advance(6000); taps(b, 14);
    H.click(H.byLabel(pg(b), 'Do Bench Press later'));
    H.advance(6000); taps(b, 10); H.click(H.byText(pg(b), 'Done'));
    const finish = pg(b).querySelectorAll('button').find(x => /Finish session/.test(x.textContent));
    assert.ok(finish, 'fixture: the rest screen offers Finish session');
    H.click(finish);
    await H.flush();
    assert.strictEqual(b.saved.length, 1, 'the session was not saved');
    const bench = b.saved[0].rows.filter(r => r.exercise === 'Bench Press');
    assert.deepStrictEqual(bench.map(r => r.reps), ['14']);
    const pb = (sess.records || []).filter(r => r.exercise === 'Bench Press');
    assert.ok(pb.length >= 1, `no record claimed for the parked 14: ${JSON.stringify(sess.records)}`);
    assert.ok(pb.some(r => Number(r.val) === 14 && Number(r.prev) === 12), `records: ${JSON.stringify(pb)}`);
  });

  await check('#2 count 7, the view is closed (stop), relaunch: the set resumes at 7', async () => {
    const storage = H.makeStorage();
    const a = await start(storage, PUSH);
    H.advance(6000); taps(a, 7);
    assert.strictEqual(H.countText(a.ctx), '7', 'fixture');
    a.ctl.stop();
    H.killProcess();
    const b = await H.boot(opts(storage, PUSH));
    b.ctx.resumeDraft(); b.ctx.enterGuided();
    H.advance(6000);
    assert.strictEqual(H.countText(b.ctx), '7', `the counter reads ${H.countText(b.ctx)}`);
    taps(b, 8); H.click(H.byText(pg(b), 'Done'));
    assert.strictEqual(set0(b).reps, '15');
  });

  await check('#3 count 9, pagehide, relaunch: the count is back, nothing ticked, session still open', async () => {
    const storage = H.makeStorage();
    const a = await start(storage, PUSH);
    H.advance(6000); taps(a, 9);
    const fns = (H.windowListeners.pagehide || []).slice();
    assert.ok(fns.length >= 1, 'fixture: the controller listens for pagehide');
    for (const fn of fns) fn();
    assert.deepStrictEqual(set0(a).parked, { reps: 9 }, 'pagehide did not park the count');
    assert.strictEqual(set0(a).done, false, 'pagehide must not tick the set');
    H.killProcess();
    const b = await H.boot(opts(storage, PUSH));
    b.ctx.resumeDraft(); b.ctx.enterGuided();
    H.advance(6000);
    assert.strictEqual(H.countText(b.ctx), '9', `the counter reads ${H.countText(b.ctx)}`);
  });

  let failed = 0;
  for (const [name, err] of results) {
    if (err) { failed++; console.error(`FAIL ${name}\n     ${err.message}`); } else console.log(`ok   ${name}`);
  }
  if (failed) { console.error(`${failed} of ${results.length} failed`); process.exit(1); }
  console.log('audit-1205b-session-finish-park OK');
})();
