'use strict';
/* AUDIT 5 DEC 2026 (round 2), SESSION lane: TWO MORE LOOKUPS OF A PLAN LINE'S NOTE BY THE
   NAME AS WRITTEN ONLY.

   Round 1 gave the log one helper (page-log.exerciseFor: the name as written or its
   safeName form, so "Run/Walk" finds the note "Run-Walk.md") but the guided screen's
   findExercise and the log's tap-count button still used a plain name match. A plan line
   "Push/Pull" whose note is "Push-Pull" therefore lost the note's saved motion
   preference and sensitivity in the guided screen, and the tap-count sheet on the log
   page opened without its sensitivity.

   REAL controller, guided screen and log page. Synthetic data. */
const assert = require('node:assert');
const path = require('node:path');
const H = require('./live-session-harness.js');

/* Capture the options the log's tap-count button hands the sheet. Patched before the
   first boot, so page-log's own destructuring picks the subclass up. */
const sheetMod = require(path.join(H.SRC, 'rep-counter-modal'));
const OrigSheet = sheetMod.RepCounterModal;
const sheets = [];
sheetMod.RepCounterModal = class extends OrigSheet {
  constructor(app, opts) { super(app, opts); sheets.push(opts); }
  open() { /* the real sheet needs a full DOM; its options are what is under test */ }
};

const results = [];
const check = async (name, fn) => {
  H.killProcess(); H.notices.length = 0; H.modals.length = 0; sheets.length = 0; H.setMotionPermission(null);
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};

const PLAN = '## D (any)\n\n- Push/Pull | 2 x 10\n';
const NOTE = fm => [H.ex('Push-Pull', Object.assign({ motion_counting: 'true', motion_sensitivity: 'high' }, fm || {}))];
const pg = b => H.page(b.ctx);
const settings = { skin: 'floor', soundMode: 'silent', guideRestSeconds: 0 };

(async () => {
  await check('#4a guided: a "Push/Pull" line takes the motion preference of its note "Push-Pull"', async () => {
    const b = await H.boot({ planBody: PLAN, exercises: NOTE(), workouts: [], settings });
    const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
    H.click(pg(b).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
    await H.flush(); if (H.motionListeners()) H.emitMotion(9.8);
    H.advance(6000); await H.flush();
    if (!pg(b).querySelector('.gv-cs')) H.click(H.byLabel(pg(b), 'Counter settings'));
    const btn = pg(b).querySelectorAll('button').find(x => /movement|No motion sensor/.test(x.getAttribute('aria-label') || ''));
    assert.ok(btn, 'fixture: the counter settings sheet offers the motion button');
    assert.strictEqual(btn.getAttribute('aria-pressed'), 'true', 'the note\'s motion_counting was not found for "Push/Pull"');
  });

  await check('#4b the log page\'s tap-count button gives the sheet the note\'s sensitivity and preference', async () => {
    const b = await H.boot({ planBody: PLAN, exercises: NOTE(), workouts: [], settings });
    const plan = b.ctx.activePlan(); b.ctx.startLog(plan, plan.model.days[0]);
    H.click(H.byLabel(pg(b), 'Tap-count reps for Push/Pull'));
    assert.strictEqual(sheets.length, 1, 'the tap-count sheet did not open');
    assert.strictEqual(sheets[0].sensitivity, 'high', `sensitivity ${sheets[0].sensitivity}`);
    assert.strictEqual(sheets[0].motionPref, true);
  });

  await check('#4c control: a line spelled like its note finds it too, and a line with no note finds none', async () => {
    const b = await H.boot({ planBody: '## D (any)\n\n- Push-Pull | 1 x 10\n- Dips | 1 x 10\n', exercises: NOTE(), workouts: [], settings });
    const plan = b.ctx.activePlan(); b.ctx.startLog(plan, plan.model.days[0]);
    H.click(H.byLabel(pg(b), 'Tap-count reps for Push-Pull'));
    H.click(H.byLabel(pg(b), 'Tap-count reps for Dips'));
    assert.strictEqual(sheets.length, 2);
    assert.strictEqual(sheets[0].sensitivity, 'high');
    assert.strictEqual(sheets[1].sensitivity, null);
    assert.strictEqual(sheets[1].motionPref, false);
  });

  await check('#4d a "Run/Walk" line (note "Run-Walk", unit km) is a run on the guided screen: km box, no rep counter', async () => {
    const b = await H.boot({ planBody: '## D (any)\n\n- Run/Walk | 1 x 20 min\n', exercises: [H.ex('Run-Walk', { unit: 'km' })], workouts: [], settings });
    const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
    H.click(pg(b).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
    await H.flush();
    assert.ok(pg(b).querySelectorAll('input').some(i => /^Distance in kilometres/.test(i.getAttribute('aria-label') || '')), 'no km box');
    assert.strictEqual(pg(b).querySelector('.gv-session-zone'), null, 'a run has no tap zone');
  });

  let failed = 0;
  for (const [name, err] of results) {
    if (err) { failed++; console.error(`FAIL ${name}\n     ${err.message}`); } else console.log(`ok   ${name}`);
  }
  if (failed) { console.error(`${failed} of ${results.length} failed`); process.exit(1); }
  console.log('audit-1205b-session-name-lookup OK');
})();
