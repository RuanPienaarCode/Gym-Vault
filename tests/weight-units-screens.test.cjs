'use strict';
/* ISSUE #29: KILOGRAMS OR POUNDS, ON THE SCREENS (drives the REAL controller
   through tests/live-session-harness.js).

   With the setting on pounds every lifted weight is entered and shown in lb:
   the weight box, its stepper (5 lb a step), the aim text, the recap, History,
   Records and the exercise page. A plan target written in kg pre-fills the box
   converted (20 kg -> 45 lb), and the aim text beside it shows both figures.
   The screens print the rows they are given with the setting's label; reading a
   note of the other unit is loadAll's job (audit-1222-mixed-units). Kilograms is exactly what it always was. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');

const results = [];
const check = async (name, fn) => { H.killProcess(); try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };

const PLAN = '## D (any)\n\n- Goblet Squat | 1 x 8 @ 20kg\n';
const BENCH = H.ex('Bench Press', { unit: 'kg', equipment: 'bar' });
const HISTORY = [H.workout('2026-12-01', [
  { exercise: 'Bench Press', set: 1, reps: '5', weight_kg: '100', seconds: '', note: '', distance_km: '' },
  { exercise: 'Bench Press', set: 2, reps: '8', weight_kg: '90', seconds: '', note: '', distance_km: '' },
])];

async function guided(skin, unit, planBody) {
  const b = await H.boot({ planBody: planBody || PLAN, settings: { skin, guideRestSeconds: 90, weightUnit: unit, soundMode: 'silent' } });
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  H.advance(6000);
  return b;
}
async function logPage(unit, planBody) {
  const b = await H.boot({ planBody: planBody || PLAN, settings: { weightUnit: unit, soundMode: 'silent' } });
  const plan = b.ctx.activePlan(); b.ctx.startLog(plan, plan.model.days[0]);
  return b;
}
const q = (b, sel) => H.page(b.ctx).querySelector(sel);
const inside = (b, outer, inner) => { const o = q(b, outer); return o ? o.querySelector(inner) : null; };
const inputs = (b, re) => H.page(b.ctx).querySelectorAll('input').filter(x => re.test(x.getAttribute('aria-label') || ''));
const text = b => H.page(b.ctx).textContent;

(async () => {
  await check('lb, poster skin: a 20 kg target pre-fills 45, the aim shows both, the stepper moves 5 lb', async () => {
    const b = await guided('apex', 'lb');
    const input = inside(b, '.gv-live-weightval', 'input');
    assert.strictEqual(input.value, '45');
    assert.strictEqual(inside(b, '.gv-live-weightval', '.gv-set-unit').textContent, 'lb');
    assert.strictEqual(input.getAttribute('placeholder'), 'lb');
    assert.ok(/^Weight in pounds/.test(input.getAttribute('aria-label')), input.getAttribute('aria-label'));
    assert.strictEqual(q(b, '.gv-live-sub').textContent, 'Aim 8 @ 20kg ≈\u00a045\u00a0lb');
    H.click(H.byLabel(H.page(b.ctx), 'Weight plus 5 pounds'));
    assert.strictEqual(b.ctx.state.logDraft.entries[0].sets[0].weight_kg, '50');
    H.click(H.byLabel(H.page(b.ctx), 'Weight minus 5 pounds'));
    assert.strictEqual(b.ctx.state.logDraft.entries[0].sets[0].weight_kg, '45');
  });

  await check('kg, poster skin: exactly as before (20, kg, 2.5 kilograms, "Aim 8 @ 20kg")', async () => {
    const b = await guided('apex', 'kg');
    assert.strictEqual(inside(b, '.gv-live-weightval', 'input').value, '20');
    assert.strictEqual(inside(b, '.gv-live-weightval', '.gv-set-unit').textContent, 'kg');
    assert.strictEqual(q(b, '.gv-live-sub').textContent, 'Aim 8 @ 20kg');
    assert.ok(H.byLabel(H.page(b.ctx), 'Weight plus 2.5 kilograms'));
  });

  await check('lb, plain skin: the target line and the weight row say lb', async () => {
    const b = await guided('floor', 'lb');
    assert.strictEqual(q(b, '.gv-session-target').textContent, '8 @ 20kg ≈\u00a045\u00a0lb');
    const row = q(b, '.gv-session-weightrow');
    assert.strictEqual(row.querySelector('input').value, '45');
    assert.strictEqual(row.querySelector('.gv-set-unit').textContent, 'lb');
  });

  await check('lb: a target written in lb pre-fills as written; in kg mode it converts the other way', async () => {
    const lb = await logPage('lb', '## D (any)\n\n- Goblet Squat | 1 x 5 @ 135lb\n');
    assert.strictEqual(inputs(lb, /^Weight/)[0].value, '135');
    assert.ok(/target 5 @ 135lb(?! ≈)/.test(text(lb)), 'a same-unit target is not annotated');
    const kg = await logPage('kg', '## D (any)\n\n- Goblet Squat | 1 x 5 @ 135lb\n');
    assert.strictEqual(inputs(kg, /^Weight/)[0].value, '60');
    assert.ok(text(kg).includes('target 5 @ 135lb ≈\u00a060\u00a0kg'), text(kg));
  });

  await check('lb, log page: box 45, unit lb, aria "Weight in pounds", target shows both figures', async () => {
    const b = await logPage('lb');
    const w = inputs(b, /^Weight/)[0];
    assert.strictEqual(w.value, '45');
    assert.strictEqual(w.getAttribute('placeholder'), 'lb');
    assert.ok(/^Weight in pounds — Goblet Squat, set 1/.test(w.getAttribute('aria-label')), w.getAttribute('aria-label'));
    assert.ok(text(b).includes('target 8 @ 20kg ≈\u00a045\u00a0lb'), text(b));
  });

  await check('lb, log page: a converted target keeps "not logged yet" on a line of its own (one nowrap line ran out of the card at 375px)', async () => {
    const b = await logPage('lb');
    const lines = H.page(b.ctx).querySelectorAll('.gv-log-ex-target').map(n => n.textContent);
    assert.deepStrictEqual(lines.slice(0, 2), ['target 8 @ 20kg ≈\u00a045\u00a0lb', 'not logged yet']);
  });

  await check('kg, log page: one target line, exactly as before', async () => {
    const b = await logPage('kg');
    const lines = H.page(b.ctx).querySelectorAll('.gv-log-ex-target').map(n => n.textContent);
    assert.deepStrictEqual(lines.slice(0, 1), ['target 8 @ 20kg · not logged yet']);
    assert.strictEqual(lines.length, 1);
  });

  await check('kg, log page: exactly as before', async () => {
    const b = await logPage('kg');
    const w = inputs(b, /^Weight/)[0];
    assert.strictEqual(w.value, '20');
    assert.strictEqual(w.getAttribute('placeholder'), 'kg');
    assert.ok(/^Weight in kilograms — Goblet Squat, set 1/.test(w.getAttribute('aria-label')));
    assert.ok(text(b).includes('target 8 @ 20kg') && !text(b).includes('≈'));
  });

  await check('lb, a guided set saved: the row holds the number in the box (stepped 45 -> 50), unconverted', async () => {
    const b = await H.boot({ planBody: PLAN, settings: { skin: 'apex', weightUnit: 'lb', soundMode: 'silent', guideRestSeconds: 0 } });
    const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
    H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
    H.advance(6000);
    H.click(H.byLabel(H.page(b.ctx), 'Weight plus 5 pounds'));
    const z = q(b, '.gv-session-zone');
    for (let i = 0; i < 8; i++) { H.tapZone(z); H.advance(800); }
    H.click(H.byText(H.page(b.ctx), 'Done'));
    H.click(H.byText(H.page(b.ctx), 'Finish & save'));
    await H.flush();
    assert.strictEqual(b.saved.length, 1, 'nothing was saved');
    const row = b.saved[0].rows.find(r => r.exercise === 'Goblet Squat');
    assert.strictEqual(row.weight_kg, '50');
    assert.strictEqual(String(row.reps), '8');
  });

  await check('rows already in the unit of the setting are printed as they are, with its label', async () => {
    const seen = {};
    for (const unit of ['kg', 'lb']) {
      const b = await H.boot({ exercises: [BENCH], workouts: HISTORY, settings: { weightUnit: unit } });
      b.ctx.nav('history');
      const h = text(b);
      seen[unit] = h;
      assert.ok(h.includes(`1220${unit} volume`), `history volume in ${unit}: ${h.slice(0, 400)}`);
      b.ctx.nav('exercise', { exercise: 'Bench Press', path: BENCH.file.path });
      const d = text(b);
      assert.ok(d.includes(`100 ${unit}`), `exercise page best in ${unit}`);
      assert.ok(d.includes(`5 × 100 ${unit}`), `exercise page recent sets in ${unit}`);
    }
    assert.ok(!seen.lb.includes('kg volume') && !seen.kg.includes('lb volume'));
  });

  await check('the live recap on a weighted set reads in the lifter\'s unit', async () => {
    const b = await guided('floor', 'lb', '## D (any)\n\n- Bench Press | 1 x 5 @ 100lb\n');
    b.ctx.data.exercises.push(BENCH);
    b.ctx.data.workouts.splice(0, b.ctx.data.workouts.length, ...HISTORY);
    b.ctx.state.session.workoutsAtStart = HISTORY;
    b.ctx.rerender();
    const recap = q(b, '.gv-session-recap');
    assert.ok(recap && /100 lb/.test(recap.textContent) && !/kg/.test(recap.textContent), recap ? recap.textContent : 'no recap');
  });

  let failed = 0;
  for (const [name, e] of results) {
    if (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message || e).split('\n').join('\n       ')}`); }
    else console.log(`  ok   ${name}`);
  }
  if (failed) { console.log(`weight units on screen: ${failed} of ${results.length} FAILED`); process.exitCode = 1; }
  else console.log(`weight units on screen OK (${results.length} checks)`);
})();
