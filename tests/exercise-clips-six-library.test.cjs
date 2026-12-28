'use strict';
/* THE TWO EXERCISES ADDED TO THE LIBRARY so that their clips can be met (the clips themselves: exercise-clips-six.test.cjs).

   C7  what Seated Cable Row and Kettlebell Push Press are, and which swaps they are offered as
   C8  someone's own notes of the six names are never written */
const assert = require('node:assert');
const { loadSrc, makeVault, makePlugin, makeRunner } = require('./gym-fake-vault');

const { makeIo } = loadSrc('data.js');
const { SEED_EXERCISES } = loadSrc('seed.js');
const C = loadSrc('exercise-clips.js');
const S = loadSrc('swap.js');
const { check, run } = makeRunner();

const NAMES = ['Pull-ups', 'Push-ups', 'Kettlebell Swing', 'Kettlebell Push Press', 'Seated Cable Row', 'Turkish Get-Up'];

/* ---- the library ---- */
const seeded = n => SEED_EXERCISES.find(e => e.name === n);

check('C7 the two new exercises, with no photo and no photo link', () => {
  const want = {
    'Seated Cable Row': [['back', 'shoulders', 'biceps', 'forearms'], 'cable machine', 'pull', 2, false],
    'Kettlebell Push Press': [['shoulders', 'quads', 'glutes', 'triceps'], 'kettlebell', 'push', 2, true],
  };
  assert.strictEqual(SEED_EXERCISES.length, 74);
  for (const [name, [muscles, equipment, pattern, difficulty, explosive]] of Object.entries(want)) {
    const e = seeded(name); assert.ok(e, name);
    assert.deepStrictEqual([e.muscles, e.equipment, e.pattern, e.difficulty, e.explosive, e.type, e.unit], [muscles, equipment, pattern, difficulty, explosive, 'strength', 'kg'], name);
    assert.ok(/^1\. .+\n2\. .+\n3\. /.test(e.note), name);
    assert.strictEqual(e.image, undefined, name); assert.strictEqual(e.video, undefined, name);
    assert.ok(!/https?:|wger|Photo/i.test(e.note), name);
  }
  assert.ok(/start light/i.test(seeded('Seated Cable Row').note) && /stop if your back or shoulder hurts/i.test(seeded('Seated Cable Row').note));
  assert.ok(/light kettlebell/i.test(seeded('Kettlebell Push Press').note) && /more skill than its difficulty rating suggests/i.test(seeded('Kettlebell Push Press').note));
  assert.ok(/both sides/i.test(seeded('Kettlebell Push Press').note));
});

const all = SEED_EXERCISES.map(e => ({ name: e.name, fm: e }));
const offered = (name, because, have) => S.offers({ name, entries: [{ exercise: name }], exercises: all, have, because, held: () => false }).map(x => x.name);
const everyKit = () => S.kitChoices(all).map(k => k.key);

check('C7 cable machine is kit nobody is assumed to have: not for a new user, not for saved choices without it', () => {
  const session = [{ exercise: 'Pull-ups' }];
  for (const settings of [{}, { equipmentHave: [] }, { equipmentHave: ['bar', 'band', 'dumbbells', 'kettlebell'] }]) {
    const saved = JSON.stringify(settings);
    const have = S.kitFor(settings, all, session);
    for (const because of ['pain', 'other']) assert.ok(!offered('Pull-ups', because, have).includes('Seated Cable Row'), saved + because);
    assert.strictEqual(JSON.stringify(settings), saved, 'saved choices are not touched');
  }
  assert.ok(offered('Pull-ups', 'other', S.kitFor({ equipmentHave: ['cable machine'] }, all, session)).includes('Seated Cable Row'), 'ticked, it is offered');
  assert.ok(S.kitChoices(all).some(k => k.key === 'cable machine' && k.label === 'Cable machine'));
});

check('C7 the push press is never offered to someone in pain, and offers them no overhead press', () => {
  for (const e of all) assert.ok(!offered(e.name, 'pain', everyKit()).includes('Kettlebell Push Press'), e.name);
  const kit = everyKit();
  for (let mask = 0; mask < 1 << kit.length; mask++) {
    const got = offered('Kettlebell Push Press', 'pain', kit.filter((_, i) => mask & (1 << i)));
    assert.ok(!got.some(n => /Standing Dumbbell Press|Pike|Handstand/.test(n)), got.join());
  }
  assert.deepStrictEqual(offered('Kettlebell Push Press', 'pain', kit), ['Dumbbell Floor Press', 'Push-ups']);
  assert.deepStrictEqual(offered('Seated Cable Row', 'pain', kit), ['Band Face Pulls', 'Band Pull-Aparts', 'Inverted Rows']);
});

/* ---- people's own notes ---- */


/* The two new exercises' notes are left alone by everything. The other four were in the library already: opening and setting
   up leave them alone, while "Refresh starter media" may add the starter photos to a note with no picture, as it did before
   these clips. Their words stay. */
check('C8 someone\'s own notes of these names: not overwritten or doubled; the two new names never touched at all', async () => {
  const mine = '---\nunit: kg\nmuscles: [back]\n---\nMy own words.\n';
  const where = ['Gym/Exercises/Seated Cable Row.md', 'Gym/Exercises/kettlebell push press.md', 'Gym/Exercises/Pull/Pull-ups.md', 'Gym/Exercises/Push/PUSH-UPS.md', 'Gym/Exercises/Kettlebell Swing.md', 'Gym/Exercises/Skill/Turkish Get-Up.md'];
  const v = makeVault(where.map(p => [p, mine])), io = makeIo(makePlugin(v));
  const holding = () => [...v._disk.keys()].filter(p => NAMES.some(n => p.toLowerCase().endsWith(`/${n.toLowerCase()}.md`))).sort();
  await io.loadAll(); await io.scaffold(); await io.scaffold();
  assert.deepStrictEqual(holding(), where.slice().sort(), 'no second copy');
  for (const p of where) assert.strictEqual(v._disk.get(p), mine, p);
  await io.refreshSeedMedia(); await io.downloadMedia(); await io.scaffold();
  assert.deepStrictEqual(holding(), where.slice().sort(), 'no second copy');
  for (const p of where.slice(0, 2)) assert.strictEqual(v._disk.get(p), mine, p);
  for (const p of where.slice(2)) assert.ok(v._disk.get(p).includes('My own words.'), p);
  assert.deepStrictEqual((await io.loadAll()).duplicateExercises, []);
});

check('C8 a new gym gets the two new notes once', async () => {
  const v = makeVault(), io = makeIo(makePlugin(v));
  await io.scaffold(); await io.scaffold();
  for (const n of ['Seated Cable Row', 'Kettlebell Push Press']) assert.ok(v._disk.get(`Gym/Exercises/${n}.md`), n);
  const got = (await io.loadAll()).exercises;
  for (const n of ['Seated Cable Row', 'Kettlebell Push Press']) assert.ok(C.clipFor(got.find(e => e.name === n)), n + ': the note as written shows its clip');
});

run('exercise clips six library');
