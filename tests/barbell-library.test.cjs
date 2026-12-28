'use strict';
/* THE FOUR BARBELL LIFTS in the built-in library (their clips: exercise-clips-barbell.test.cjs).

   B5  what each one is, in the words the app already uses; no photo, no photo link
   B6  someone's own note with one of these names is never written again, wherever it is filed
   B8  what the swap rule offers because of pain, with every piece of kit: no barbell lift stands in for an easier move */
const assert = require('node:assert');
const { loadSrc, makeVault, makePlugin, makeRunner } = require('./gym-fake-vault');

const { makeIo } = loadSrc('data.js');
const { SEED_EXERCISES } = loadSrc('seed.js');
const C = loadSrc('exercise-clips.js');
const S = loadSrc('swap.js');
const { check, run } = makeRunner();

const NAMES = ['Barbell Deadlift', 'Barbell Bench Press', 'Barbell Squat', 'Barbell Floor Press'];
const seeded = name => SEED_EXERCISES.find(e => e.name === name);

check('B5 the four are in the library, with no photo and no photo link', () => {
  const want = {
    'Barbell Deadlift': [['hamstrings', 'glutes', 'back', 'forearms'], 'barbell', 'hinge', 5],
    'Barbell Bench Press': [['chest', 'triceps', 'shoulders'], 'barbell, bench', 'push', 4],
    'Barbell Squat': [['quads', 'glutes', 'hamstrings', 'core'], 'barbell', 'squat', 5],
    'Barbell Floor Press': [['chest', 'triceps'], 'barbell', 'push', 3],
  };
  for (const [name, [muscles, equipment, pattern, difficulty]] of Object.entries(want)) {
    const e = seeded(name); assert.ok(e, name);
    assert.deepStrictEqual([e.muscles, e.equipment, e.pattern, e.difficulty, e.explosive, e.type, e.unit], [muscles, equipment, pattern, difficulty, false, 'strength', 'kg'], name);
    assert.ok(/^1\. .+\n2\. .+\n3\. /.test(e.note), name + ': numbered steps');
    assert.strictEqual(e.image, undefined, name); assert.strictEqual(e.video, undefined, name);
    assert.ok(!/https?:|wger|Photo/i.test(e.note), name);
  }
});

const fresh = async (files = []) => {
  const v = makeVault(files);
  return { v, io: makeIo(makePlugin(v)) };
};
const holding = v => [...v._disk.keys()].filter(p => /^Gym\/Exercises\//.test(p) && /barbell/i.test(p)).sort();

check('B6 a new gym gets the four, and setting up again writes nothing twice', async () => {
  const { v, io } = await fresh();
  await io.scaffold(); await io.scaffold();
  assert.deepStrictEqual(holding(v), NAMES.slice().sort().map(n => `Gym/Exercises/${n}.md`));
  const got = (await io.loadAll()).exercises.find(e => e.name === 'Barbell Bench Press');
  assert.strictEqual(C.clipFor(got).key, 'bbbench', 'the note as written shows its clip');
});

check('B6 someone\'s own notes of these names: not overwritten, changed or doubled, by any starter action', async () => {
  const mine = '---\nunit: kg\nmuscles: [back]\n---\nMy own words.\n';
  const where = ['Gym/Exercises/Barbell Deadlift.md', 'Gym/Exercises/barbell bench press.md', 'Gym/Exercises/Legs/Barbell Squat.md', 'Gym/Exercises/Push/Floor/BARBELL FLOOR PRESS.md'];
  const { v, io } = await fresh(where.map(p => [p, mine]));
  await io.loadAll();
  assert.deepStrictEqual(holding(v), where.slice().sort(), 'opening the gym adds nothing');
  await io.scaffold(); await io.refreshSeedMedia(); await io.downloadMedia(); await io.scaffold();
  assert.deepStrictEqual(holding(v), where.slice().sort(), 'no second copy');
  for (const p of where) assert.strictEqual(v._disk.get(p), mine, p);
  assert.deepStrictEqual((await io.loadAll()).duplicateExercises, []);
});

check('B6 the same holds for a starter filed in a folder before these four', async () => {
  const { v, io } = await fresh([['Gym/Exercises/Pull/Pull-ups.md', 'mine\n']]);
  await io.scaffold();
  assert.strictEqual(v._disk.has('Gym/Exercises/Pull-ups.md'), false);
  assert.strictEqual(v._disk.get('Gym/Exercises/Pull/Pull-ups.md'), 'mine\n');
});

check('B8 because of pain, the swaps offered from these exercises', () => {
  const all = SEED_EXERCISES.map(e => ({ name: e.name, fm: e }));
  const have = S.kitChoices(all).map(k => k.key);
  const got = name => S.offers({ name, entries: [{ exercise: name }], exercises: all, have, because: 'pain', held: () => false }).map(x => x.name);
  const presses = ['Dumbbell Floor Press', 'Push-ups', 'Barbell Floor Press'];
  const want = {
    'Kettlebell Swing': ['Romanian Deadlift', 'Single-leg Glute Bridge'],
    'Pistol Squat Progression': ['Goblet Squat', 'Wall Sit', 'Bodyweight Squat'],
    'Pike Push-ups': presses, 'Standing Dumbbell Press': presses, 'Close-grip Push-ups': presses,
  };
  const offered = Object.fromEntries(Object.keys(want).map(n => [n, got(n)]));
  assert.deepStrictEqual(offered, want);
});

run('barbell-library');
