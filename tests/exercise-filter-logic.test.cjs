'use strict';
/* THE EXERCISE LIBRARY'S FILTERING RULES (refinement L3, Dec 2026). Pure: src/exercise-filter.js has no DOM.

   F1  within one group the chosen values are OR; across groups they are AND.
   F2  the badge counts the chosen values, and there is no badge at zero.
   F3  the result line says "3 of 42 exercises" when narrowed, "42 exercises" when not, and a library of one is
       singular ("1 exercise", "0 of 1 exercise").
   F4  every group reads only what the notes really hold: type, muscles, equipment and unit. Kit has the seven keys
       src/equipment.js labels plus Other; a free-text value ("trail or road"), and an empty field, are Other.
   F5  the name search is case-insensitive and AND-ed with the filters.
   F6  the apply button's wording, and the active-filter line under the search. */
const assert = require('node:assert');
const F = require('../src/exercise-filter');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

const ex = (name, fm) => ({ name, fm: fm || {}, file: { path: `Gym/Exercises/${name}.md` } });
const LIB = [
  ex('Dumbbell Bench Press', { type: 'strength', muscles: ['chest', 'triceps'], equipment: 'dumbbells', unit: 'kg' }),
  ex('Push-ups', { type: 'strength', muscles: ['chest', 'triceps', 'core'], equipment: 'bodyweight', unit: 'reps' }),
  ex('Pull-ups', { type: 'strength', muscles: ['back', 'biceps'], equipment: 'bar', unit: 'reps' }),
  ex('Dumbbell Row', { type: 'strength', muscles: 'back', equipment: ['dumbbells', 'bench'], unit: 'kg' }),
  ex('Plank', { type: 'skill', muscles: ['core'], equipment: 'bodyweight', unit: 'seconds' }),
  ex('Long Trail Run', { type: 'cardio', muscles: ['full body'], equipment: 'trail or road', unit: 'km' }),
  ex('Band Face Pulls', { type: 'mobility', muscles: ['shoulders'], equipment: 'band', unit: 'reps' }),
  ex('Mystery Move', {}),
];
const names = (list, filters, q) => list.filter(e => F.matches(e, filters, q)).map(e => e.name);
const pick = (...pairs) => pairs.reduce((f, [g, v]) => F.toggleValue(f, g, v), F.emptyFilters());

check('F1 no filters: everything matches', () => {
  assert.deepStrictEqual(names(LIB, F.emptyFilters(), ''), LIB.map(e => e.name));
});

check('F1 OR within a group: two muscles, either one', () => {
  const f = pick(['muscle', 'chest'], ['muscle', 'back']);
  assert.deepStrictEqual(names(LIB, f, ''), ['Dumbbell Bench Press', 'Push-ups', 'Pull-ups', 'Dumbbell Row']);
});

check('F1 OR within a group: two types, either one', () => {
  const f = pick(['type', 'cardio'], ['type', 'skill']);
  assert.deepStrictEqual(names(LIB, f, ''), ['Plank', 'Long Trail Run']);
});

check('F1 AND across groups: chest + dumbbells is the one chest move with dumbbells', () => {
  const f = pick(['muscle', 'chest'], ['kit', 'dumbbells']);
  assert.deepStrictEqual(names(LIB, f, ''), ['Dumbbell Bench Press']);
});

check('F1 OR inside AND: (chest or back) and (dumbbells or bar)', () => {
  const f = pick(['muscle', 'chest'], ['muscle', 'back'], ['kit', 'dumbbells'], ['kit', 'bar']);
  assert.deepStrictEqual(names(LIB, f, ''), ['Dumbbell Bench Press', 'Pull-ups', 'Dumbbell Row']);
});

check('F1 AND across all four groups', () => {
  const f = pick(['type', 'strength'], ['muscle', 'back'], ['kit', 'dumbbells'], ['unit', 'kg']);
  assert.deepStrictEqual(names(LIB, f, ''), ['Dumbbell Row']);
  const none = pick(['type', 'strength'], ['muscle', 'back'], ['kit', 'dumbbells'], ['unit', 'reps']);
  assert.deepStrictEqual(names(LIB, none, ''), []);
});

check('F1 a muscle filter matches ANY of the exercise\'s muscles, not only the main one', () => {
  assert.deepStrictEqual(names(LIB, pick(['muscle', 'triceps']), ''), ['Dumbbell Bench Press', 'Push-ups']);
  assert.deepStrictEqual(names(LIB, pick(['muscle', 'core']), ''), ['Push-ups', 'Plank']);
});

check('F1 toggling a value twice removes it, and never mutates the filters it was given', () => {
  const a = F.emptyFilters();
  const b = F.toggleValue(a, 'muscle', 'chest');
  assert.deepStrictEqual(a.muscle, []);
  assert.deepStrictEqual(b.muscle, ['chest']);
  assert.deepStrictEqual(F.toggleValue(b, 'muscle', 'chest').muscle, []);
});

check('F2 the badge counts chosen values; zero means none', () => {
  assert.strictEqual(F.activeCount(F.emptyFilters()), 0);
  assert.strictEqual(F.activeCount(pick(['type', 'strength'])), 1);
  assert.strictEqual(F.activeCount(pick(['type', 'strength'], ['muscle', 'glutes'], ['muscle', 'quads'], ['kit', 'dumbbells'])), 4);
  assert.strictEqual(F.badgeText(F.emptyFilters()), '', 'no badge at zero');
  assert.strictEqual(F.badgeText(pick(['type', 'strength'], ['kit', 'bar'])), '2');
});

check('F3 the result line: whole library, narrowed, singular', () => {
  assert.strictEqual(F.countLine(42, 42), '42 exercises');
  assert.strictEqual(F.countLine(3, 42), '3 of 42 exercises');
  assert.strictEqual(F.countLine(0, 42), '0 of 42 exercises');
  assert.strictEqual(F.countLine(1, 1), '1 exercise');
  assert.strictEqual(F.countLine(0, 1), '0 of 1 exercise');
  assert.strictEqual(F.countLine(1, 42), '1 of 42 exercises');
  assert.strictEqual(F.countLine(0, 0), '0 exercises');
});

check('F4 type, focus, kit and counted-in offer exactly what the code knows', () => {
  const { EXERCISE_TYPES, MUSCLE_GROUPS } = require('../src/constants');
  assert.deepStrictEqual(F.typeOptions().map(o => o.key), EXERCISE_TYPES);
  assert.strictEqual(F.typeOptions().length, 4);
  assert.deepStrictEqual(F.muscleOptions().map(o => o.key), MUSCLE_GROUPS);
  assert.strictEqual(F.muscleOptions().length, 12);
  assert.deepStrictEqual(F.kitOptions().map(o => o.key), ['bar', 'bodyweight', 'dumbbells', 'kettlebell', 'box', 'band', 'bench', 'other']);
  const { labelFor } = require('../src/equipment');
  for (const o of F.kitOptions()) if (o.key !== 'other') assert.strictEqual(o.label, labelFor(o.key), `kit label for ${o.key} comes from equipment.js`);
  assert.strictEqual(F.kitOptions()[F.kitOptions().length - 1].label, 'Other');
  assert.deepStrictEqual(F.unitOptions().map(o => o.key), ['reps', 'seconds', 'kg', 'km']);
});

check('F4 kit keys: list or comma string, case ignored, Other for free text and for nothing', () => {
  assert.deepStrictEqual(F.kitKeysOf(ex('a', { equipment: 'Bar' })), ['bar']);
  assert.deepStrictEqual(F.kitKeysOf(ex('a', { equipment: 'bar, kettlebell' })), ['bar', 'kettlebell']);
  assert.deepStrictEqual(F.kitKeysOf(ex('a', { equipment: ['dumbbells', 'bench'] })), ['dumbbells', 'bench']);
  assert.deepStrictEqual(F.kitKeysOf(ex('a', { equipment: 'trail or road' })), ['other']);
  assert.deepStrictEqual(F.kitKeysOf(ex('a', { equipment: 'bar, sandbag' })), ['bar', 'other']);
  assert.deepStrictEqual(F.kitKeysOf(ex('a', {})), ['other']);
  assert.deepStrictEqual(F.kitKeysOf(ex('a', { equipment: 'none' })), ['bodyweight'], '"none" is the same promise as bodyweight: nothing to carry');
});

check('F4 Other finds free-text and unset kit; a key finds only its own', () => {
  assert.deepStrictEqual(names(LIB, pick(['kit', 'other']), ''), ['Long Trail Run', 'Mystery Move']);
  assert.deepStrictEqual(names(LIB, pick(['kit', 'bodyweight']), ''), ['Push-ups', 'Plank']);
  assert.deepStrictEqual(names(LIB, pick(['kit', 'bench']), ''), ['Dumbbell Row']);
});

check('F4 type and unit defaults match the page\'s old defaults (strength, reps)', () => {
  assert.strictEqual(F.typeOf(ex('a', {})), 'strength');
  assert.strictEqual(F.unitOf(ex('a', {})), 'reps');
  assert.deepStrictEqual(names(LIB, pick(['type', 'strength']), '').includes('Mystery Move'), true);
  assert.deepStrictEqual(names(LIB, pick(['unit', 'reps']), '').includes('Mystery Move'), true);
});

check('F5 the name search ignores case, and is AND-ed with the filters', () => {
  assert.deepStrictEqual(names(LIB, F.emptyFilters(), 'DUMBBELL'), ['Dumbbell Bench Press', 'Dumbbell Row']);
  assert.deepStrictEqual(names(LIB, pick(['muscle', 'back']), 'dumbbell'), ['Dumbbell Row']);
  assert.deepStrictEqual(names(LIB, F.emptyFilters(), '  row '), ['Dumbbell Row']);
});

check('F6 the apply button and the active-filter line', () => {
  assert.strictEqual(F.applyLabel(12), 'Show 12 exercises');
  assert.strictEqual(F.applyLabel(1), 'Show 1 exercise');
  assert.strictEqual(F.applyLabel(0), 'No exercises match');
  assert.strictEqual(F.summaryText(F.emptyFilters()), '');
  assert.strictEqual(F.summaryText(pick(['type', 'strength'], ['muscle', 'back'], ['kit', 'dumbbells'], ['unit', 'kg'])), 'Strength, Back, Dumbbells, Weight');
  assert.strictEqual(F.summaryText(pick(['kit', 'other'])), 'Other');
});

check('a stored filter set with a stray or missing group is tidied, never thrown on', () => {
  assert.deepStrictEqual(F.tidy({ type: ['cardio'], junk: ['x'] }), { type: ['cardio'], muscle: [], kit: [], unit: [] });
  assert.deepStrictEqual(F.tidy(null), F.emptyFilters());
  assert.deepStrictEqual(F.tidy({ muscle: 'chest' }).muscle, ['chest']);
});

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('exercise filter logic OK');
