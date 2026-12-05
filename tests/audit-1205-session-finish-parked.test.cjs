'use strict';
/* AUDIT 5 DEC 2026, SESSION lane, #3: A COUNT PUT ASIDE WITH LATER WAS DROPPED BY
   TWO OF THE THREE WAYS TO FINISH.

   Later parks a count on its set (`set.parked`). Only the End session sheet's Save
   session took parked sets in (commitParkedSets). The rest screen's "Finish session"
   and the log page's "Save session" call page-log.finishSession directly, so the 12
   counted reps never reached the note. finishSession now folds any parked figure into
   its set itself (page-log.foldParkedSets), by session-flow's one rule.

   Drives the REAL controller, guided screen and log page. Synthetic data. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');

const results = [];
const check = async (name, fn) => {
  H.killProcess(); H.speech.length = 0; H.notices.length = 0; H.modals.length = 0;
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};

const PLAN = '## D (any)\n\n- Bench Press | 1 x 15\n- Pull-ups | 2 x 10\n';
const EXERCISES = [H.ex('Bench Press'), H.ex('Pull-ups'), H.ex('Plank', { unit: 'seconds' })];
const pg = b => H.page(b.ctx);
const taps = (b, n) => { const z = pg(b).querySelector('.gv-session-zone'); for (let i = 0; i < n; i++) { H.tapZone(z); H.advance(800); } };
const rowsOf = (b, name) => (b.saved[0] ? b.saved[0].rows : []).filter(r => r.exercise === name);

(async () => {
  await check('#3a count 12, Later, finish a set elsewhere, Finish session on the rest screen: Bench Press is saved with 12', async () => {
    const b = await H.boot({ planBody: PLAN, exercises: EXERCISES, workouts: [], settings: { skin: 'floor', soundMode: 'silent', guideRestSeconds: 60 } });
    const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
    H.click(pg(b).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
    H.advance(6000); taps(b, 12);
    H.click(H.byLabel(pg(b), 'Do Bench Press later'));
    H.advance(6000); taps(b, 10); H.click(H.byText(pg(b), 'Done'));
    const finish = pg(b).querySelectorAll('button').find(x => /Finish session/.test(x.textContent));
    assert.ok(finish, 'fixture: the rest screen offers Finish session');
    H.click(finish);
    await H.flush();
    assert.strictEqual(b.saved.length, 1, 'the session was not saved');
    assert.deepStrictEqual(rowsOf(b, 'Bench Press').map(r => r.reps), ['12'], `bench rows: ${JSON.stringify(rowsOf(b, 'Bench Press'))}`);
    assert.deepStrictEqual(rowsOf(b, 'Pull-ups').map(r => r.reps), ['10']);
  });

  await check('#3b the log page\'s Save session takes in a parked count too (no guided session behind it)', async () => {
    const b = await H.boot({ planBody: PLAN, exercises: EXERCISES, workouts: [], settings: { skin: 'floor', soundMode: 'silent' } });
    const plan = b.ctx.activePlan(); b.ctx.startLog(plan, plan.model.days[0]);
    assert.strictEqual(b.ctx.state.session, null, 'fixture: no guided session');
    const set = b.ctx.state.logDraft.entries[0].sets[0];
    set.parked = { reps: 12 };
    H.click(H.byText(pg(b), 'Save session'));
    await H.flush();
    assert.strictEqual(b.saved.length, 1, `notices: ${H.notices}`);
    assert.deepStrictEqual(rowsOf(b, 'Bench Press').map(r => r.reps), ['12']);
    assert.strictEqual(set.parked, undefined, 'a parked figure is applied once');
  });

  await check('#3c a set already typed by hand keeps its own figure; the parked one is dropped, not added', async () => {
    const b = await H.boot({ planBody: PLAN, exercises: EXERCISES, workouts: [], settings: { skin: 'floor', soundMode: 'silent' } });
    const plan = b.ctx.activePlan(); b.ctx.startLog(plan, plan.model.days[0]);
    const set = b.ctx.state.logDraft.entries[0].sets[0];
    Object.assign(set, { reps: '9', touched: true, parked: { reps: 12 } });
    H.click(H.byText(pg(b), 'Save session'));
    await H.flush();
    assert.deepStrictEqual(rowsOf(b, 'Bench Press').map(r => r.reps), ['9']);
  });

  await check('#3d a parked hold folds in as seconds; one that was away claims nothing but is still saved', async () => {
    const b = await H.boot({ planBody: '## D (any)\n\n- Plank | 2 x 60s\n', exercises: EXERCISES, workouts: [], settings: { skin: 'floor', soundMode: 'silent' } });
    const plan = b.ctx.activePlan(); b.ctx.startLog(plan, plan.model.days[0]);
    const [s1, s2] = b.ctx.state.logDraft.entries[0].sets;
    s1.parked = { seconds: 41, away: false };
    s2.parked = { seconds: 20, away: true };
    H.click(H.byText(pg(b), 'Save session'));
    await H.flush();
    assert.deepStrictEqual(rowsOf(b, 'Plank').map(r => r.seconds), ['41', '20']);
    assert.strictEqual(s1.touched, true);
    assert.strictEqual(s2.touched, false, 'an away hold is ticked, not "typed" (same as applyCompletion)');
  });

  let failed = 0;
  for (const [name, err] of results) {
    if (err) { failed++; console.error(`FAIL ${name}\n     ${err.message}`); } else console.log(`ok   ${name}`);
  }
  if (failed) { console.error(`${failed} of ${results.length} failed`); process.exit(1); }
  console.log('audit-1205-session-finish-parked OK');
})();
