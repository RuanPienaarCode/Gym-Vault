'use strict';
/* AUDIT 5 DEC 2026, SESSION lane, #6: A SESSION THAT CROSSED MIDNIGHT SAVED NO LENGTH.

   startDraft fixes draft.date when the session starts. savedMinutes read "date is not
   today" as "logged for an earlier day" and wrote no duration, so a workout begun at
   23:40 and saved at 00:20 lost its 40 minutes. A day CHOSEN on purpose (the date
   control, Running's "Log" on an earlier day) is marked `pickedDate`; only that is
   back-dated. The mark is kept by draft-store so a relaunch does not lose it.

   Pure guard plus the REAL controller and log page. Synthetic data. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const { savedMinutes } = require('../src/page-log');
const { snapshotDraft, restoreDraft } = require('../src/draft-store');
const { todayISO, addDays } = require('../src/dates');

const results = [];
const check = async (name, fn) => {
  H.killProcess(); H.notices.length = 0; H.modals.length = 0;
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};
const MIN = 60000;
const today = todayISO();
const yesterday = addDays(today, -1);
const pg = b => H.page(b.ctx);
async function log(startOpts) {
  const b = await H.boot({ planBody: '## D (any)\n\n- Push-ups | 1 x 10\n', workouts: [], settings: { skin: 'floor', soundMode: 'silent' } });
  const plan = b.ctx.activePlan(); b.ctx.startLog(plan, plan.model.days[0], startOpts);
  return b;
}

(async () => {
  await check('#6a pure: started 23:40 on day N, saved 00:20 on N+1 -> 40 minutes; a picked day with no entered time -> none', () => {
    const t0 = Date.parse('2026-12-04T23:40:00');
    const entries = [{ exercise: 'Push-ups', target: '1 x 10', sets: [{ reps: '10', done: true, touched: true }] }];
    const crossed = { date: '2026-12-04', pickedDate: false, startedAt: t0, entries };
    assert.strictEqual(savedMinutes(crossed, '2026-12-05', t0 + 40 * MIN), 40);
    const picked = { date: '2026-12-04', pickedDate: true, startedAt: t0, entries };
    assert.strictEqual(savedMinutes(picked, '2026-12-05', t0 + 40 * MIN), undefined, 'back-dated behaviour is unchanged');
  });

  await check('#6b the real log: a draft whose day rolled over before Save session saves the clock\'s 40 minutes', async () => {
    const b = await log();
    const draft = b.ctx.state.logDraft;
    assert.strictEqual(draft.pickedDate, false, 'a session that starts today was not back-dated');
    H.click(H.byLabel(pg(b), 'Mark done'));
    draft.date = yesterday;                 // midnight passes: the draft keeps the day it began on
    H.advance(40 * MIN);
    H.click(H.byText(pg(b), 'Save session'));
    await H.flush();
    assert.strictEqual(b.saved.length, 1, `notices: ${H.notices}`);
    assert.strictEqual(b.saved[0].date, yesterday);
    assert.strictEqual(b.saved[0].duration_min, 40);
  });

  await check('#6c a day picked with the date control stays back-dated: no length without entered time', async () => {
    const b = await log();
    H.click(H.byLabel(pg(b), 'Mark done'));
    const box = pg(b).querySelectorAll('input').find(i => i.getAttribute('type') === 'date');
    box.value = yesterday; H.fire(box, 'change');
    assert.strictEqual(b.ctx.state.logDraft.pickedDate, true);
    H.advance(40 * MIN);
    H.click(H.byText(pg(b), 'Save session'));
    await H.flush();
    assert.strictEqual(b.saved[0].date, yesterday);
    assert.strictEqual(b.saved[0].duration_min, undefined);
  });

  await check('#6d picking today again puts it back on the clock; an earlier day passed to startLog is picked', async () => {
    const b = await log();
    const box = () => pg(b).querySelectorAll('input').find(i => i.getAttribute('type') === 'date');
    box().value = yesterday; H.fire(box(), 'change');
    box().value = today; H.fire(box(), 'change');
    assert.strictEqual(b.ctx.state.logDraft.pickedDate, false);
    const c = await log({ date: yesterday });
    assert.strictEqual(c.ctx.state.logDraft.date, yesterday);
    assert.strictEqual(c.ctx.state.logDraft.pickedDate, true);
  });

  await check('#6e pickedDate survives the device-local copy; an ordinary draft stores nothing new', () => {
    const now = Date.now();
    const mk = extra => Object.assign({ date: yesterday, plan: '', day: '', startedAt: now, entries: [{ exercise: 'Push-ups', target: '', sets: [{ reps: '10', done: true, touched: true }] }] }, extra);
    const back = restoreDraft(JSON.parse(JSON.stringify(snapshotDraft(mk({ pickedDate: true }), now))), now);
    assert.strictEqual(back.pickedDate, true);
    const plain = restoreDraft(JSON.parse(JSON.stringify(snapshotDraft(mk({ pickedDate: false }), now))), now);
    assert.strictEqual('pickedDate' in plain, false);
  });

  let failed = 0;
  for (const [name, err] of results) {
    if (err) { failed++; console.error(`FAIL ${name}\n     ${err.message}`); } else console.log(`ok   ${name}`);
  }
  if (failed) { console.error(`${failed} of ${results.length} failed`); process.exit(1); }
  console.log('audit-1205-session-midnight OK');
})();
