'use strict';
/* THE LIBRARY LIST'S ORDER IS STATED AND STABLE (refinement L3, Dec 2026). Pure: src/exercise-filter.js listModel().

   G1  groups follow the muscle order in constants.js (chest, back, shoulders ... full body), not the order the notes
       happened to be read in; an exercise sits in the group of its FIRST muscle only.
   G2  an exercise with no muscle, or a first muscle that is not one of the twelve, goes in a last group named Other.
   G3  rows inside a group are A-Z by name, case ignored, numbers by value ("Squat 2" before "Squat 10"); equal names
       keep a stable order by path. The same input in any order gives the same list.
   G4  a group with no rows is not drawn; each group carries its row count.
   G5  while a search is typed the result is ONE flat A-Z list with no group headers.
   G6  the total is the whole library, shown is what matches, so the count line has both. */
const assert = require('node:assert');
const F = require('../src/exercise-filter');
const { MUSCLE_GROUPS } = require('../src/constants');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

const ex = (name, muscles, extra) => ({ name, fm: Object.assign({ type: 'strength', muscles }, extra || {}), file: { path: `Gym/Exercises/${name}.md` } });
const LIB = [
  ex('Plank', ['core']),
  ex('Lat Pulldown', ['back', 'biceps']),
  ex('Bench Press', ['chest', 'triceps']),
  ex('Mystery', []),
  ex('arnold press', ['shoulders']),
  ex('Abs Wheel', ['abs']),
  ex('Pull-ups', 'back'),
  ex('Squat 10', ['quads']),
  ex('Squat 2', ['quads']),
  ex('Burpees', ['full body']),
  ex('No Field At All', undefined),
];
const none = F.emptyFilters();

check('G1 groups come in the constants.js muscle order, one group per first muscle', () => {
  const m = F.listModel(LIB, none, '');
  assert.deepStrictEqual(m.groups.map(g => g.key), ['chest', 'back', 'shoulders', 'core', 'quads', 'full body', 'other']);
  const order = m.groups.map(g => g.key).filter(k => k !== 'other').map(k => MUSCLE_GROUPS.indexOf(k));
  assert.deepStrictEqual(order, order.slice().sort((a, b) => a - b), 'ascending in MUSCLE_GROUPS');
  const everywhere = m.groups.reduce((n, g) => n + g.rows.length, 0);
  assert.strictEqual(everywhere, LIB.length, 'every exercise appears exactly once');
});

check('G1 an exercise sits under its first muscle only', () => {
  const m = F.listModel(LIB, none, '');
  const back = m.groups.find(g => g.key === 'back').rows.map(r => r.name);
  assert.deepStrictEqual(back, ['Lat Pulldown', 'Pull-ups']);
  assert.ok(!m.groups.find(g => g.key === 'chest').rows.some(r => r.name === 'Lat Pulldown'));
});

check('G2 no muscle, or an unknown first muscle, lands in a last group named Other', () => {
  const m = F.listModel(LIB, none, '');
  const last = m.groups[m.groups.length - 1];
  assert.strictEqual(last.key, 'other');
  assert.strictEqual(last.label, 'Other');
  assert.deepStrictEqual(last.rows.map(r => r.name), ['Abs Wheel', 'Mystery', 'No Field At All']);
});

check('G3 rows are A-Z, case ignored, numbers by value', () => {
  const m = F.listModel(LIB, none, '');
  assert.deepStrictEqual(m.groups.find(g => g.key === 'quads').rows.map(r => r.name), ['Squat 2', 'Squat 10']);
  const mixed = [ex('b thing', ['chest']), ex('A thing', ['chest']), ex('C thing', ['chest'])];
  assert.deepStrictEqual(F.listModel(mixed, none, '').groups[0].rows.map(r => r.name), ['A thing', 'b thing', 'C thing']);
});

check('G3 the same library in any order draws the same list; equal names fall back to path', () => {
  const a = F.listModel(LIB, none, '');
  const b = F.listModel(LIB.slice().reverse(), none, '');
  assert.deepStrictEqual(a.groups.map(g => [g.key, g.rows.map(r => r.file.path)]), b.groups.map(g => [g.key, g.rows.map(r => r.file.path)]));
  const twin1 = Object.assign(ex('Twin', ['core']), { file: { path: 'Gym/Exercises/A/Twin.md' } });
  const twin2 = Object.assign(ex('Twin', ['core']), { file: { path: 'Gym/Exercises/B/Twin.md' } });
  assert.deepStrictEqual(F.listModel([twin2, twin1], none, '').groups[0].rows.map(r => r.file.path), ['Gym/Exercises/A/Twin.md', 'Gym/Exercises/B/Twin.md']);
});

check('G4 empty groups are not drawn and each group knows its count', () => {
  const m = F.listModel(LIB, F.toggleValue(none, 'muscle', 'quads'), '');
  assert.deepStrictEqual(m.groups.map(g => g.key), ['quads']);
  assert.strictEqual(m.groups[0].count, 2);
  assert.strictEqual(m.groups[0].count, m.groups[0].rows.length);
});

check('G5 a typed search gives one flat A-Z list with no headers', () => {
  const m = F.listModel(LIB, none, 'press');
  assert.strictEqual(m.flat, true);
  assert.strictEqual(m.groups.length, 1);
  assert.strictEqual(m.groups[0].label, '');
  assert.deepStrictEqual(m.groups[0].rows.map(r => r.name), ['arnold press', 'Bench Press']);
  assert.strictEqual(F.listModel(LIB, none, '').flat, false);
  assert.strictEqual(F.listModel(LIB, none, '   ').flat, false, 'blanks are not a search');
});

check('G6 total is the library, shown is what matches', () => {
  const m = F.listModel(LIB, F.toggleValue(none, 'muscle', 'back'), '');
  assert.strictEqual(m.total, LIB.length);
  assert.strictEqual(m.shown, 2);
  assert.strictEqual(F.listModel([], none, '').groups.length, 0);
  assert.strictEqual(F.listModel([], none, '').shown, 0);
});

check('a muscle written in capitals or with spaces is still the chest group', () => {
  const m = F.listModel([ex('Fly', [' Chest '])], none, '');
  assert.deepStrictEqual(m.groups.map(g => g.key), ['chest']);
});

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('exercise group order OK');
