'use strict';
/* ISSUE #29: KILOGRAMS OR POUNDS, THE PURE HALF.

   One setting, `weightUnit` ('kg' default | 'lb'), says the unit lifted weights
   are ENTERED and SHOWN in. Logged numbers are never converted: a set logged as
   100 stays 100, and switching the setting only relabels. The one conversion in
   the plugin is a plan target written in the other unit ("@ 20kg" for a pounds
   lifter), for the weight box's prefill, and it lives in units.js alone.
   Body weight, BMI and the Body Log stay in kilograms (Ruan, 13 Dec 2026). */
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

const units = require('../src/units');
const { targetWeight, targetWeightOf, targetFirstNumber } = require('../src/plan-parse');
const { DEFAULT_SETTINGS, WORKOUT_COLUMNS } = require('../src/constants');

let n = 0;
const check = (name, fn) => { fn(); n++; console.log(`  ok   ${name}`); };

check('the setting key is weightUnit and its default is kilograms', () => {
  assert.strictEqual(DEFAULT_SETTINGS.weightUnit, 'kg');
  assert.deepStrictEqual(units.WEIGHT_UNITS.map(u => u[0]), ['kg', 'lb']);
});

check('weightUnit: lb only when the setting says lb; anything else (missing, hand-edited) is kg', () => {
  assert.strictEqual(units.weightUnit({ weightUnit: 'lb' }), 'lb');
  assert.strictEqual(units.weightUnit({ weightUnit: 'kg' }), 'kg');
  for (const s of [undefined, null, {}, { weightUnit: 'LB' }, { weightUnit: 'pounds' }, { weightUnit: 7 }]) {
    assert.strictEqual(units.weightUnit(s), 'kg', JSON.stringify(s));
  }
});

check('labels, words, steps and headers for each unit; an unknown unit reads as kg', () => {
  assert.strictEqual(units.unitLabel('kg'), 'kg');
  assert.strictEqual(units.unitLabel('lb'), 'lb');
  assert.strictEqual(units.unitLabel(undefined), 'kg');
  assert.strictEqual(units.unitWord('kg'), 'kilograms');
  assert.strictEqual(units.unitWord('lb'), 'pounds');
  assert.strictEqual(units.weightStep('kg'), 2.5);
  assert.strictEqual(units.weightStep('lb'), 5);
  assert.strictEqual(units.weightHeader('kg'), 'Weight (kg)');
  assert.strictEqual(units.weightHeader('lb'), 'Weight (lb)');
});

check('workoutColumns: kg is WORKOUT_COLUMNS itself; lb changes only the weight label, keys untouched', () => {
  assert.strictEqual(units.workoutColumns('kg'), WORKOUT_COLUMNS);
  const lb = units.workoutColumns('lb');
  assert.deepStrictEqual(lb.map(c => c.key), WORKOUT_COLUMNS.map(c => c.key));
  assert.deepStrictEqual(lb.map(c => c.label), WORKOUT_COLUMNS.map(c => (c.key === 'weight_kg' ? 'Weight (lb)' : c.label)));
  assert.strictEqual(WORKOUT_COLUMNS.find(c => c.key === 'weight_kg').label, 'Weight (kg)', 'the shared schema was mutated');
});

check('tableWeightUnit: a header row says which unit its weight column was written in', () => {
  assert.strictEqual(units.tableWeightUnit(['Exercise', 'Set', 'Reps', 'Weight (kg)', 'Time (s)', 'Note']), 'kg');
  assert.strictEqual(units.tableWeightUnit(['Exercise', 'Set', 'Reps', 'Weight (lb)', 'Time (s)', 'Note']), 'lb');
  assert.strictEqual(units.tableWeightUnit(['Exercise', 'Set', 'Reps', 'weight (LB)']), 'lb');
  assert.strictEqual(units.tableWeightUnit(['Exercise', 'Set', 'Reps', 'Load']), null);
  assert.strictEqual(units.tableWeightUnit(null), null);
});

check('target parser: kg, lb and lbs, any case, with or without a space', () => {
  assert.deepStrictEqual(targetWeightOf('8-10 @ 22.5kg'), { value: 22.5, unit: 'kg' });
  assert.deepStrictEqual(targetWeightOf('5 @ 60 KG'), { value: 60, unit: 'kg' });
  assert.deepStrictEqual(targetWeightOf('5 @ 135lb'), { value: 135, unit: 'lb' });
  assert.deepStrictEqual(targetWeightOf('5 @ 135 lbs'), { value: 135, unit: 'lb' });
  assert.deepStrictEqual(targetWeightOf('5 @ 45LBS'), { value: 45, unit: 'lb' });
  assert.strictEqual(targetWeightOf('8-12'), null);
  assert.strictEqual(targetWeightOf(''), null);
  assert.strictEqual(targetWeightOf(undefined), null);
});

check('a target with no unit behaves as before: "@ 60" is not a weight, and its first number is still the reps', () => {
  assert.strictEqual(targetWeightOf('5 @ 60'), null);
  assert.strictEqual(targetWeight('5 @ 60'), null);
  assert.strictEqual(targetFirstNumber('5 @ 60'), 5);
});

check('targetWeight keeps its old contract (the number as written) and now reads lb too', () => {
  assert.strictEqual(targetWeight('8-10 @ 22.5kg'), 22.5);
  assert.strictEqual(targetWeight('8-10'), null);
  assert.strictEqual(targetWeight('3 x 5 @ 135lb'), 135);
});

check('targetFirstNumber skips a weight in either unit', () => {
  assert.strictEqual(targetFirstNumber('@ 60kg x 5'), 5);
  assert.strictEqual(targetFirstNumber('@ 135lbs x 5'), 5);
  assert.strictEqual(targetFirstNumber('8-12 @ 20kg'), 8);
});

check('convertWeight: the named examples, rounded to the step of the unit converted INTO', () => {
  assert.strictEqual(units.convertWeight(20, 'kg', 'lb'), 45);
  assert.strictEqual(units.convertWeight(16, 'kg', 'lb'), 35);
  assert.strictEqual(units.convertWeight(60, 'kg', 'lb'), 130);
  assert.strictEqual(units.convertWeight(135, 'lb', 'kg'), 60);
  assert.strictEqual(units.convertWeight(1, 'kg', 'lb'), 2);
});

check('convertWeight: a positive target never rounds to 0 (nearest 0.5, floor 0.5)', () => {
  assert.strictEqual(units.convertWeight(0.1, 'kg', 'lb'), 0.5);
  assert.strictEqual(units.convertWeight(2, 'lb', 'kg'), 1);
  assert.strictEqual(units.convertWeight(0.2, 'lb', 'kg'), 0.5);
  assert.strictEqual(units.convertWeight(0, 'kg', 'lb'), 0);
});

check('convertWeight: the same unit is the number as written, never re-rounded', () => {
  assert.strictEqual(units.convertWeight(20, 'kg', 'kg'), 20);
  assert.strictEqual(units.convertWeight(22.5, 'kg', 'kg'), 22.5);
  assert.strictEqual(units.convertWeight(137, 'lb', 'lb'), 137);
});

check('targetWeightIn: the weight box prefill for a target, in the lifter\'s unit', () => {
  assert.strictEqual(units.targetWeightIn('3 x 8 @ 20kg', 'lb'), 45);
  assert.strictEqual(units.targetWeightIn('3 x 8 @ 16kg', 'lb'), 35);
  assert.strictEqual(units.targetWeightIn('5 @ 60kg', 'lb'), 130);
  assert.strictEqual(units.targetWeightIn('5 @ 135lb', 'kg'), 60);
  assert.strictEqual(units.targetWeightIn('10 @ 1kg', 'lb'), 2);
  assert.strictEqual(units.targetWeightIn('8-12 @ 20kg', 'kg'), 20, 'kg mode: exactly as today');
  assert.strictEqual(units.targetWeightIn('8-10 @ 22.5kg', 'kg'), 22.5);
  assert.strictEqual(units.targetWeightIn('8-12', 'lb'), null);
  assert.strictEqual(units.targetWeightIn('5 @ 60', 'lb'), null);
});

check('aimText: the target as written, plus the converted figure when the units differ', () => {
  /* "≈ 45 lb" is held together (no-break spaces): a narrow line may wrap before
     the ≈, never between the figure and its unit. */
  assert.strictEqual(units.aimText('8-12 @ 20kg', 'lb'), '8-12 @ 20kg ≈\u00a045\u00a0lb');
  assert.strictEqual(units.aimText('@ 20kg x 8', 'lb'), '@ 20kg ≈\u00a045\u00a0lb x 8');
  assert.strictEqual(units.aimText('5 @ 135 lbs', 'kg'), '5 @ 135 lbs ≈\u00a060\u00a0kg');
  assert.strictEqual(units.aimText('8-12 @ 20kg', 'kg'), '8-12 @ 20kg', 'same unit: untouched');
  assert.strictEqual(units.aimText('5 @ 135lb', 'lb'), '5 @ 135lb');
  assert.strictEqual(units.aimText('8-12', 'lb'), '8-12');
  assert.strictEqual(units.aimText('', 'lb'), '');
});

check('one constant owns the factor, and nothing else in src/ converts', () => {
  assert.strictEqual(units.LB_PER_KG, 2.2046226218);
  const SRC = path.join(__dirname, '..', 'src');
  for (const f of fs.readdirSync(SRC).filter(x => x.endsWith('.js') && x !== 'units.js')) {
    const code = fs.readFileSync(path.join(SRC, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/2\.20?46|0\.4535|LB_PER_KG/.test(code), `${f} converts weight itself — only units.js may`);
  }
});

check('the screens that print a LIFTED weight never hard-code kg: they ask units.js', () => {
  const SRC = path.join(__dirname, '..', 'src');
  const files = ['page-session.js', 'page-log.js', 'page-history.js', 'page-records.js', 'page-exercise-detail.js',
    'recap.js', 'progress.js', 'live-chrome.js', 'page-dashboard.js', 'rewards-view.js'];
  for (const f of files) {
    const code = fs.readFileSync(path.join(SRC, f), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
      .replace(/weight_kg/g, '')            // the internal key, a name and not a unit
      .replace(/unit === 'kg'/g, '');       // the exercise note's "tracked by weight" vocabulary
    const hit = code.split('\n').find(l => /\bkg\b|kilogram/i.test(l));
    assert.ok(!hit, `${f} still writes kg itself: ${hit && hit.trim()}`);
  }
});

console.log(`weight units: ${n} checks passed`);
