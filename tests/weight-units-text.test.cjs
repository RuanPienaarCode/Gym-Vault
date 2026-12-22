'use strict';
/* ISSUE #29: KILOGRAMS OR POUNDS, THE WORDS.

   Every shared formatter that prints a LIFTED weight takes the unit, and with
   no unit (or 'kg') prints exactly what it always did. Nothing here converts:
   the number shown is the number logged. Body weight stays kg. */
const assert = require('node:assert');
const Module = require('node:module');

const stub = { setIcon: () => {}, Notice: class {}, normalizePath: p => p, Platform: { isMobile: false } };
const origLoad = Module._load;
Module._load = (req, ...rest) => (req === 'obsidian' ? stub : origLoad(req, ...rest));
const progress = require('../src/progress');
const recap = require('../src/recap');
const rewards = require('../src/rewards');
const exp = require('../src/export');
Module._load = origLoad;

let n = 0;
const check = (name, fn) => { fn(); n++; console.log(`  ok   ${name}`); };

const bench = { name: 'Bench', fm: { unit: 'kg' } };
const workout = (date, rows) => ({ name: date, fm: { date, plan: 'P', day: 'Upper' }, rows });
const history = [
  workout('2026-12-01', [{ exercise: 'Bench', set: '1', reps: '5', weight_kg: '100' }, { exercise: 'Bench', set: '2', reps: '8', weight_kg: '90' }]),
];

check('progress.marginText: "+5 lb" in pounds, "+2.5 kg" as before', () => {
  assert.strictEqual(progress.marginText('weight', 5, 'lb'), '+5 lb');
  assert.strictEqual(progress.marginText('weight', 2.5, 'kg'), '+2.5 kg');
  assert.strictEqual(progress.marginText('weight', 2.5), '+2.5 kg');
  assert.strictEqual(progress.marginText('reps', 2, 'lb'), '+2 reps');
});

check('progress PB in reach: the weight step is the unit\'s (5 lb, 2.5 kg) and the text says the unit', () => {
  const items = [{ exercise: 'Bench', sets: 3, target: '5' }];
  const o = { plan: { name: 'P', fm: { active: true } }, workouts: [workout('2026-12-01', [1, 2, 3].map(set => ({ exercise: 'Bench', set, reps: '5', weight_kg: '100' })))], exercises: [bench], today: '2026-12-05' };
  const lb = progress.pbInReach(items, { ...o, unit: 'lb' });
  assert.strictEqual(lb.kind, 'weight');
  assert.strictEqual(lb.best, 100);
  assert.strictEqual(lb.target, 105);
  assert.strictEqual(progress.reachText(lb, 'lb'), 'PB in reach if it feels good · best 100 lb, next 105 lb');
  const kg = progress.pbInReach(items, o);
  assert.strictEqual(kg.target, 102.5);
  assert.strictEqual(progress.reachText(kg), 'PB in reach if it feels good · best 100 kg, next 102.5 kg');
});

check('recap: a set reads "8 × 90 lb" in pounds and "8 × 90 kg" as before', () => {
  assert.strictEqual(recap.rowSummary({ reps: '8', weight_kg: '90' }, 'lb'), '8 × 90 lb');
  assert.strictEqual(recap.rowSummary({ reps: '8', weight_kg: '90' }), '8 × 90 kg');
  assert.strictEqual(recap.rowSummary({ weight_kg: '90' }, 'lb'), '90 lb');
  assert.strictEqual(recap.rowSummary({ distance_km: '5' }, 'lb'), '5 km', 'a run is untouched');
  const lines = recap.recapLines(recap.exerciseRecap(history, 'Bench'), 'reps', { unit: 'lb' });
  assert.deepStrictEqual(lines.map(l => l.text), ['5 × 100 lb · 8 × 90 lb', '5 × 100 lb', '8 × 90 lb']);
  const kgLines = recap.recapLines(recap.exerciseRecap(history, 'Bench'), 'reps');
  assert.deepStrictEqual(kgLines.map(l => l.text), ['5 × 100 kg · 8 × 90 kg', '5 × 100 kg', '8 × 90 kg']);
});

check('rewards: a weight PB\'s ledger line says lb for a pounds lifter, kg as before', () => {
  const o = unit => ({
    workoutKey: 'Gym/Workouts/2026-12-13 Upper.md', date: '2026-12-13',
    sets: [{ exercise: 'Bench', set: '1', reps: '5', weight_kg: '110', done: true, touched: true }],
    records: [{ exercise: 'Bench', kind: 'weight', val: 110 }], workouts: history, exercises: [bench],
    settings: unit ? { rewards: true, weightUnit: unit } : { rewards: true },
  });
  const note = a => a.find(x => x.kind === 'pb').note;
  assert.strictEqual(note(rewards.awardsForSession(o('lb'))), 'New best: Bench 110 lb');
  assert.strictEqual(note(rewards.awardsForSession(o(null))), 'New best: Bench 110 kg');
});

check('rewards: the 10K Club keeps 10,000 / 50,000 / 100,000 and only relabels', () => {
  const club = unit => rewards.medals({ workouts: history, exercises: [bench], unit }).find(m => m.key === '10k-club');
  const lb = club('lb'), kg = club(undefined);
  assert.strictEqual(lb.unit, 'lb');
  assert.strictEqual(lb.desc, 'Total weight lifted, reps x lb.');
  assert.deepStrictEqual(lb.tiers.map(t => t.at), [10000, 50000, 100000]);
  assert.strictEqual(lb.progress.value, kg.progress.value, 'the volume was converted');
  assert.strictEqual(kg.unit, 'kg');
  assert.strictEqual(kg.desc, 'Total weight lifted, reps x kg.');
});

const data = {
  profile: { fm: { name: 'A', height_cm: 180 } },
  body: [{ date: '2026-12-01', weight_kg: '82' }],
  exercises: [bench], plans: [], goals: [],
  workouts: history.map(w => ({ ...w, fm: { ...w.fm, duration_min: 30 } })),
};
const opts = unit => ({ today: '2026-12-13', days: null, includeBody: true, includeHealth: false, weekStart: 'mon', ...(unit ? { unit } : {}) });

check('export summary: lifted weights in lb, body weight still kg', () => {
  const lb = exp.buildSummary(data, opts('lb'));
  assert.ok(lb.includes('5×100lb'), lb);
  assert.ok(lb.includes('100 lb'), 'best weight not in lb');
  assert.ok(lb.includes('82 kg'), 'body weight must stay kg');
  const kg = exp.buildSummary(data, opts());
  assert.ok(kg.includes('5×100kg') && !kg.includes(' lb'), kg);
  assert.strictEqual(exp.buildSummary(data, opts('kg')), kg, 'kg is exactly the old output');
});

check('export CSV: the weight column is named weight_lb in pounds; kg output unchanged', () => {
  const lb = exp.buildCsv(data, opts('lb'));
  assert.ok(lb.split('\n')[0].split(',').includes('weight_lb'), lb.split('\n')[0]);
  assert.ok(!lb.split('\n')[0].includes('weight_kg'));
  assert.ok(lb.includes(',100,'), 'the number changed');
  assert.strictEqual(exp.buildCsv(data, opts('kg')), exp.buildCsv(data, opts()));
  assert.ok(exp.buildCsv(data, opts()).startsWith('date,plan,day,exercise,set,reps,weight_kg,'));
});

check('export JSON: pounds says weight_unit "lb"; kg output unchanged', () => {
  assert.strictEqual(JSON.parse(exp.buildJson(data, opts('lb'))).weight_unit, 'lb');
  assert.strictEqual(exp.buildJson(data, opts('kg')), exp.buildJson(data, opts()));
  assert.ok(!('weight_unit' in JSON.parse(exp.buildJson(data, opts()))));
});

console.log(`weight unit text: ${n} checks passed`);
