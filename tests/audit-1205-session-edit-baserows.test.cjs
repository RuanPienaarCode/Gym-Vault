'use strict';
/* AUDIT 5 DEC 2026, SESSION lane, #13 (page-log half): SAVING AN EDIT OVER A NOTE CHANGED
   ELSEWHERE.

   Edit opens a draft built from the note's rows. If the note changed on disk meanwhile
   (a sync from another device), Save changes wrote the stale copy over it. The edit
   draft now carries `baseRows` - a copy of the table as it was LOADED - and saveEdit
   hands it to io.updateWorkout as session.baseRows, which re-reads the note and refuses
   when the table differs (data.js, another lane). Here io.updateWorkout is faked and its
   argument and the failure path are asserted. Real controller, History and log page.
   Synthetic data. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const pageLog = require('../src/page-log');
const { ROW_EXTRA } = require('../src/markdown');

const results = [];
const check = async (name, fn) => {
  H.killProcess(); H.notices.length = 0; H.modals.length = 0;
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};
const row = (exercise, set, o) => Object.assign({ exercise, set, reps: '', weight_kg: '', seconds: '', note: '', distance_km: '' }, o);
const ROWS = [row('Push-ups', 1, { reps: '12' }), row('Push-ups', 2, { reps: '10' })];
const SESSION = { name: '2026-11-20 Upper', fm: { date: '2026-11-20', plan: 'P', day: 'Upper', duration_min: 42 }, rows: ROWS, file: { path: 'Gym/Workouts/2026-11-20 Upper.md' } };
const settle = async () => { for (let i = 0; i < 6; i++) await H.flush(); };

async function rig(updateWorkout) {
  const b = await H.boot({ workouts: [SESSION], exercises: [H.ex('Push-ups')], settings: { soundMode: 'silent' } });
  const calls = [];
  b.ctx.io.updateWorkout = async (file, session) => { calls.push(session); return updateWorkout ? updateWorkout(file, session) : file.path; };
  b.ctx.nav('history', { session: SESSION.name });
  H.click(H.byText(H.page(b.ctx), 'Edit'));
  return { b, calls };
}

(async () => {
  await check('#13a the edit draft holds a COPY of the loaded rows', async () => {
    const { b } = await rig();
    const d = b.ctx.state.editDraft;
    assert.deepStrictEqual(d.baseRows, ROWS);
    assert.notStrictEqual(d.baseRows, SESSION.rows, 'the draft shares the loaded array');
    assert.notStrictEqual(d.baseRows[0], SESSION.rows[0], 'the draft shares a loaded row');
    SESSION.rows[0].reps = '99';
    assert.strictEqual(d.baseRows[0].reps, '12', 'a change to the loaded rows moved the base');
    SESSION.rows[0].reps = '12';
  });

  await check('#13b editing a figure leaves baseRows as loaded, and Save changes passes it to updateWorkout', async () => {
    const { b, calls } = await rig();
    const reps = H.page(b.ctx).querySelectorAll('input').filter(x => /^Reps/.test(x.getAttribute('aria-label') || ''))[0];
    reps.value = '15'; H.fire(reps, 'input');
    H.click(H.byText(H.page(b.ctx), 'Save changes'));
    await settle();
    assert.strictEqual(calls.length, 1);
    assert.deepStrictEqual(calls[0].baseRows, ROWS, 'baseRows is not the table as loaded');
    assert.strictEqual(calls[0].rows[0].reps, '15', 'the edit itself is in rows');
  });

  await check('#13c hand-added columns ride on the copy (ROW_EXTRA is carried, not shared)', () => {
    const extra = ['a', 'b'];
    const r = Object.assign(row('Push-ups', 1, { reps: '12' }), { [ROW_EXTRA]: extra });
    const d = pageLog.editDraftFrom({ data: { exercises: [H.ex('Push-ups')] } }, { name: 'x', fm: { date: '2026-11-20' }, file: { path: 'p.md' }, rows: [r] });
    assert.deepStrictEqual(d.baseRows[0][ROW_EXTRA], extra);
    assert.notStrictEqual(d.baseRows[0][ROW_EXTRA], extra);
  });

  await check('#13d updateWorkout refusing (note changed outside the app): a notice, nothing saved, the edit stays open and can retry', async () => {
    const msg = '"2026-11-20 Upper" changed outside the app — reopen it and make your edit again.';
    let first = true;
    const { b, calls } = await rig(async file => { if (first) { first = false; throw new Error(msg); } return file.path; });
    const draft = b.ctx.state.editDraft;
    H.click(H.byText(H.page(b.ctx), 'Save changes'));
    await settle();
    assert.ok(H.notices.some(n => n.indexOf(msg) >= 0), `notices: ${JSON.stringify(H.notices)}`);
    assert.strictEqual(b.ctx.state.page, 'log', 'left the edit');
    assert.strictEqual(b.ctx.state.editDraft, draft, 'dropped the edit');
    assert.strictEqual(draft.finishing, false, 'the double-tap latch stayed on');
    H.click(H.byText(H.page(b.ctx), 'Save changes'));
    await settle();
    assert.strictEqual(calls.length, 2, 'a retry was not possible');
  });

  let failed = 0;
  for (const [name, err] of results) {
    if (err) { failed++; console.error(`FAIL ${name}\n     ${err.message}`); } else console.log(`ok   ${name}`);
  }
  if (failed) { console.error(`${failed} of ${results.length} failed`); process.exit(1); }
  console.log('audit-1205-session-edit-baserows OK');
})();
