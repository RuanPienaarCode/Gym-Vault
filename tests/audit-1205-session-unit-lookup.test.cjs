'use strict';
/* AUDIT 5 DEC 2026, SESSION lane, #11: THE LOG LOOKED UP A PLAN LINE'S NOTE BY THE NAME
   AS WRITTEN ONLY.

   A plan line "Run/Walk" has its note saved as "Run-Walk.md" (data.safeName turns / : # [ ]
   into "-"). The setup screen's unitOf already tried both spellings
   (findMissingExercises' rule); page-log's makeEntry, setsInDraft and editDraftFrom did
   not, so the log gave the run rep sets and no distance box. One helper,
   page-log.exerciseFor, now serves all four.

   The REAL controller and log page, plus the helper's own contract. Synthetic data. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const pageLog = require('../src/page-log');

const results = [];
const check = async (name, fn) => {
  H.killProcess(); H.notices.length = 0; H.modals.length = 0;
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};
const EXERCISES = [H.ex('Push-ups'), H.ex('Run-Walk', { unit: 'km' })];
const row = (exercise, set, o) => Object.assign({ exercise, set, reps: '', weight_kg: '', seconds: '', note: '', distance_km: '' }, o);

(async () => {
  await check('#11a exerciseFor: the name as written, its safeName form, case-blind; null for none', () => {
    const ex = [{ name: 'Run-Walk' }, { name: '90-90 Hip Switch' }, { name: 'Push-ups' }];
    assert.strictEqual(pageLog.exerciseFor(ex, 'Run/Walk'), ex[0]);
    assert.strictEqual(pageLog.exerciseFor(ex, 'run-walk'), ex[0]);
    assert.strictEqual(pageLog.exerciseFor(ex, '90/90 Hip Switch'), ex[1]);
    assert.strictEqual(pageLog.exerciseFor(ex, 'push-UPS'), ex[2]);
    assert.strictEqual(pageLog.exerciseFor(ex, 'Row'), null);
    assert.strictEqual(pageLog.exerciseFor(undefined, 'Row'), null);
  });

  await check('#11b a Run/Walk plan line logs as a run: one set with a distance box, not rep sets', async () => {
    const b = await H.boot({ planBody: '## D (any)\n\n- Run/Walk | 3 x 5 min\n- Push-ups | 2 x 10\n', exercises: EXERCISES, workouts: [], settings: { skin: 'floor', soundMode: 'silent' } });
    const plan = b.ctx.activePlan(); b.ctx.startLog(plan, plan.model.days[0]);
    const [run, push] = b.ctx.state.logDraft.entries;
    assert.strictEqual(run.exercise, 'Run/Walk');
    assert.strictEqual(run.distance, true, 'no distance entry for Run/Walk');
    assert.strictEqual(run.sets.length, 1, 'a run is one set');
    assert.ok('distance_km' in run.sets[0], 'the set has no distance figure');
    assert.strictEqual(push.sets.length, 2, 'control: an ordinary exercise keeps its sets');
    assert.ok(H.page(b.ctx).querySelectorAll('input').some(i => /^Distance in kilometres/.test(i.getAttribute('aria-label') || '')), 'no km box on the page');
    assert.strictEqual(pageLog.setsInDraft(b.ctx, 'Run/Walk', 3), 1);
  });

  await check('#11c editing a saved Run/Walk session reads it as a run', () => {
    const ctx = { data: { exercises: EXERCISES } };
    const w = { name: '2026-12-01', fm: { date: '2026-12-01' }, file: { path: 'Gym/Workouts/2026-12-01.md' }, rows: [row('Run/Walk', 1, { seconds: '1500' })] };
    const d = pageLog.editDraftFrom(ctx, w);
    assert.strictEqual(d.entries[0].distance, true, 'an empty-km run row was read as something else');
  });

  let failed = 0;
  for (const [name, err] of results) {
    if (err) { failed++; console.error(`FAIL ${name}\n     ${err.message}`); } else console.log(`ok   ${name}`);
  }
  if (failed) { console.error(`${failed} of ${results.length} failed`); process.exit(1); }
  console.log('audit-1205-session-unit-lookup OK');
})();
