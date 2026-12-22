'use strict';
/* Audit 22 Dec 2026, item 4: AN EMPTY SET IS NOT A SET, AND NEVER A BEST.
   Tick set at 0 saves nothing and says why; 0 reps or 0 seconds in a note is no
   best, no baseline and no record, and a weight nobody lifted (0 reps) is no best. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const S = require('../src/stats');
const R = require('../src/records');

const results = [];
const check = async (name, fn) => { H.killProcess(); try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };
const wo = (date, ...rows) => ({ name: date, fm: { date }, rows });
const start = async (planBody, skin) => {
  const b = await H.boot({ planBody, settings: skin ? { skin } : undefined });
  const plan = b.ctx.activePlan();
  b.ctx.startLog(plan, plan.model.days[0]);
  b.ctx.nav('session');
  return b;
};
const sets = b => b.ctx.state.logDraft.entries[0].sets;
const hint = b => H.page(b.ctx).querySelector('.gv-rc-hint').textContent;

(async () => {
  for (const skin of ['apex', 'floor']) {
    await check(`${skin}: Tick set at 0 reps saves nothing, stays on the set and says why; one rep then ticks`, async () => {
      const b = await start('## D (any)\n\n- Push-ups | 2 x 10\n', skin);
      H.advance(8000);
      const before = JSON.stringify(sets(b)[0]);
      H.click(H.byText(H.page(b.ctx), 'Done'));
      assert.strictEqual(JSON.stringify(sets(b)[0]), before, 'a 0-rep set was written');
      assert.deepStrictEqual(b.ctx.state.session.pos, { entryIndex: 0, setIndex: 0 });
      assert.match(hint(b), /No reps counted yet/);
      H.advance(1000);
      H.tapZone(H.page(b.ctx).querySelector('.gv-rc-zone'));
      assert.doesNotMatch(hint(b), /No reps counted yet/, 'the first rep clears it');
      H.advance(1000);
      H.click(H.byText(H.page(b.ctx), 'Done'));
      assert.strictEqual(sets(b)[0].done, true);
      assert.strictEqual(sets(b)[0].reps, '1');
    });
  }

  await check('a hold stopped at 0 seconds saves nothing and keeps running', async () => {
    const b = await start('## D (any)\n\n- Plank | 2 x 30s\n');
    H.advance(20000);
    const s = b.ctx.state.session;
    if (!s.hold.running) H.tapZone(H.page(b.ctx).querySelector('.gv-rc-zone'));
    s.hold.startedAt = Date.now(); s.hold.bankedSeconds = 0;
    H.tapZone(H.page(b.ctx).querySelector('.gv-rc-zone'));
    assert.strictEqual(sets(b)[0].done, false);
    assert.strictEqual(b.ctx.state.session.hold.running, true);
    H.advance(5000);
    H.tapZone(H.page(b.ctx).querySelector('.gv-rc-zone'));
    assert.strictEqual(sets(b)[0].done, true);
    assert.strictEqual(sets(b)[0].seconds, '5');
  });

  await check('bests: 0 reps and 0 seconds are no best, and nor is a weight lifted for 0 reps', () => {
    const w = [wo('2026-12-01', { exercise: 'A', reps: '0', weight_kg: '100' }, { exercise: 'A', seconds: '0' })];
    const b = S.exerciseBests(w, 'A');
    assert.deepStrictEqual([b.reps, b.seconds, b.weight], [null, null, null]);
    assert.strictEqual(b.lastDate, '2026-12-01', 'the day itself still counts');
    assert.strictEqual(S.exerciseBests([wo('2026-12-01', { exercise: 'A', weight_kg: '40' })], 'A').weight, 40, 'a weight with no reps written is still read');
  });

  await check('records: a first-ever 0 is not the starting best, so the next figure is a baseline and not a record', () => {
    for (const [kind, col] of [['reps', 'reps'], ['seconds', 'seconds']]) {
      const w = [wo('2026-12-01', { exercise: 'A', [col]: '0' }), wo('2026-12-02', { exercise: 'A', [col]: '8' }), wo('2026-12-03', { exercise: 'A', [col]: '9' })];
      assert.strictEqual(R.previousBest(w.slice(0, 1), 'A', kind), null);
      assert.strictEqual(R.isRecord(R.previousBest(w.slice(0, 1), 'A', kind), 8), false);
      assert.deepStrictEqual(R.recordHistory(w, 'A', kind), [{ value: 8, prev: null, date: '2026-12-02' }, { value: 9, prev: 8, date: '2026-12-03' }]);
    }
    const heavy = [wo('2026-12-01', { exercise: 'A', reps: '5', weight_kg: '60' }), wo('2026-12-02', { exercise: 'A', reps: '0', weight_kg: '100' })];
    assert.strictEqual(R.recordHistory(heavy, 'A', 'weight').length, 1, 'a failed 100 is not a record');
    assert.deepStrictEqual(require('../src/recap').exerciseRecap(heavy, 'A').best, { weight: 60, reps: 5 }, 'the log card agrees');
  });

  await check('the log card shows no Longest for a 0-second hold', () => {
    const r = require('../src/recap').exerciseRecap([wo('2026-12-01', { exercise: 'A', seconds: '0' })], 'A');
    assert.strictEqual(r.longest, null);
  });

  let failed = 0;
  for (const [name, e] of results) { if (e) { failed++; console.log(`  FAIL ${name}\n       ${e.message}`); } else console.log(`  ok   ${name}`); }
  if (failed) { console.log(`audit-1222 empty sets: ${failed} FAILED`); process.exitCode = 1; } else console.log(`audit-1222 empty sets OK (${results.length})`);
})();
