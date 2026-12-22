'use strict';
/* Audit 22 Dec 2026, item 5, code review: A SESSION STAYS IN THE UNIT IT STARTED IN.
   The setting can change under a live session (it syncs between devices). The box label,
   the history beside it, the goal check and the saved note all keep the session's unit.
   Made-up data only. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const { addDays, todayISO } = require('../src/dates');
const U = require('../src/units');
const results = [];
const check = async (name, fn) => { H.killProcess(); try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };
const text = (b, sel) => { const n = H.page(b.ctx).querySelector(sel); return n && n.textContent; };

/* A kg note, as loadAll reads it in `unit`. */
const history = unit => [U.readWorkout(H.workout(addDays(todayISO(), -8), [{ exercise: 'Goblet Squat', set: 1, reps: '8', weight_kg: '20', seconds: '', note: '', distance_km: '' }]), 'kg', unit)];
const goal = readUnit => ({ name: 'Fifty', file: { path: 'Gym/Goals/Fifty.md' }, fm: { metric: 'exercise-weight', exercise: 'Goblet Squat', target: 50, weight_unit: 'kg' }, weightUnit: 'kg', readUnit });
const start = b => { const p = b.ctx.data.plans[0]; b.ctx.startGuided(p, p.model.days[0]); H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent))); H.advance(6000); };
/* The setting changes and everything is read again, as a refresh does. */
const switchTo = (b, unit) => { b.ctx.settings.weightUnit = unit; b.ctx.data.workouts = history(unit); b.ctx.data.goals = [goal(unit)]; b.ctx.rerender(); };

(async () => {
  await check('kg to lb under a live session: label, last weight and the saved unit stay kg', async () => {
    const b = await H.boot({ planBody: '## D (any)\n\n- Goblet Squat | 2 x 8\n', workouts: history('kg'), goals: [goal('kg')], settings: { weightUnit: 'kg', guideRestSeconds: 0, soundMode: 'silent' } });
    start(b); switchTo(b, 'lb');
    assert.strictEqual(text(b, '.gv-set-unit'), 'kg');
    b.ctx.state.session = null; b.ctx.enterGuided();
    const again = H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)); if (again) H.click(again);
    H.advance(6000);
    assert.strictEqual(text(b, '.gv-set-unit'), 'kg', 'also when guided mode is entered again');
    assert.match(H.page(b.ctx).textContent, /8 × 20 kg/, 'history is read back in kg');
    const set = b.ctx.state.logDraft.entries[0].sets[0];
    set.reps = '8'; set.weight_kg = '45'; set.done = set.touched = true;
    assert.strictEqual(b.ctx.state.logDraft.weightUnit, 'kg');
    b.ctx.state.session = null; b.ctx.nav('log');
    H.click(H.byText(H.page(b.ctx), 'Save session')); await H.flush();
    assert.strictEqual(b.saved.length, 1); assert.strictEqual(b.saved[0].weightUnit, 'kg');
  });
  await check('kg to lb: 45 kg does not meet a 50 kg goal, and 50 kg does', async () => {
    for (const [kg, met] of [['45', false], ['50', true]]) {
      const b = await H.boot({ planBody: '## D (any)\n\n- Goblet Squat | 2 x 8\n', workouts: history('kg'), goals: [goal('kg')], settings: { weightUnit: 'kg', guideRestSeconds: 0, soundMode: 'silent' } });
      start(b); switchTo(b, 'lb');
      const input = H.page(b.ctx).querySelector('.gv-session-weight'); input.value = kg; H.fire(input, 'input');
      H.tapZone(H.page(b.ctx).querySelector('.gv-session-zone')); H.advance(800);
      H.click(H.byText(H.page(b.ctx), 'Done'));
      assert.strictEqual(b.ctx.state.logDraft.entries[0].sets[0].weight_kg, kg, 'fixture: typed');
      assert.strictEqual(b.ctx.state.session.metGoals.has('Fifty'), met, kg); H.killProcess();
    }
  });
  await check('Today names a weight goal\'s unit when it is not the one in Settings', async () => {
    for (const [unit, reads] of [['lb', '20 / 50 kg'], ['kg', '20 / 50']]) {
      const b = await H.boot({ workouts: history(unit), goals: [goal(unit)], settings: { weightUnit: unit } });
      b.ctx.nav('dashboard');
      assert.strictEqual(text(b, '.gv-goal-mini-nums'), reads); H.killProcess();
    }
  });
  await check('while the new setting is still loading, history is converted from the unit it was read in', async () => {
    const b = await H.boot({ planBody: '## D (any)\n\n- Goblet Squat | 2 x 8\n', workouts: history('kg'), settings: { weightUnit: 'kg', guideRestSeconds: 0, soundMode: 'silent' } });
    b.ctx.data.weightUnit = 'kg'; start(b);
    b.ctx.settings.weightUnit = 'lb'; b.ctx.state.session = null; b.ctx.enterGuided();
    const again = H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)); if (again) H.click(again);
    H.advance(6000);
    assert.match(H.page(b.ctx).textContent, /8 × 20 kg/);
  });
  await check('the log card shows last time in the unit of the boxes beside it', async () => {
    const b = await H.boot({ planBody: '## D (any)\n\n- Goblet Squat | 2 x 8\n', workouts: history('kg'), goals: [goal('kg')], settings: { weightUnit: 'kg' } });
    const p = b.ctx.data.plans[0]; b.ctx.startLog(p, p.model.days[0]); switchTo(b, 'lb');
    assert.match(H.page(b.ctx).textContent, /8 × 20 kg/); assert.doesNotMatch(H.page(b.ctx).textContent, /44\.1/);
  });
  await check('the rewards line for a best names the session\'s unit', () => {
    const flow = require('../src/rewards-flow');
    const ctx = { data: { workouts: [], exercises: [H.ex('Goblet Squat', { unit: 'kg' })] }, settings: { weightUnit: 'lb', weekStart: 'mon' }, state: {}, daysOn: () => [] };
    const rec = { key: 'goblet squat:weight', exercise: 'Goblet Squat', kind: 'weight', val: 50, prev: 45 };
    const rows = [{ exercise: 'Goblet Squat', set: 1, reps: '8', weight_kg: '50', seconds: '', note: '', distance_km: '' }];
    const pay = draft => JSON.stringify(flow.awardsFor(ctx, { date: todayISO(), ...draft }, rows, 'Gym/Workouts/x.md', { entries: [], keys: new Set() }, { records: [rec], workouts: [] }));
    assert.match(pay({ weightUnit: 'kg' }), /50 kg/); assert.match(pay({}), /50 lb/);
  });
  for (const [n, e] of results) console.log(e ? `  FAIL ${n}\n       ${String(e.stack).split('\n').slice(0, 6).join('\n')}` : `  ok   ${n}`);
  const bad = results.filter(r => r[1]).length;
  if (bad) { console.error(`${bad} of ${results.length} FAILED`); process.exit(1); }
  console.log(`audit-1222 session unit OK (${results.length})`); process.exit(0);
})();
