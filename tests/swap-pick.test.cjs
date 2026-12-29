'use strict';
/* EXERCISE SWAPS, part 1: what the app knows about an exercise, what kit is there, and which
   exercises are offered (swap.js). Pure. Made-up library, except the built-in list itself. */
const assert = require('node:assert');
const S = require('../src/swap');
const { SEED_EXERCISES } = require('../src/seed');
const MAP = require('./swap-mapping');

let failed = 0, n = 0;
const check = (name, fn) => { n++; try { fn(); console.log(`  ok   ${name}`); } catch (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message || e).split('\n').join('\n       ')}`); } };

const ex = (name, pattern, difficulty, o) => ({ name, fm: { unit: 'reps', equipment: 'bodyweight', explosive: false, pattern, difficulty, ...o } });
const LIB = [
  ex('Test Squat', 'squat', 3, { equipment: 'kettlebell', muscles: ['quads'] }),
  ex('Easy Squat', 'squat', 1), ex('Even Squat', 'squat', 3), ex('Low Squat', 'squat', 2),
  ex('Hard Squat', 'squat', 4), ex('Jump Squat', 'squat', 3, { explosive: true }),
  ex('Test Lunge', 'lunge', 3, { muscles: ['quads'] }),
];
const names = o => S.offers({ name: 'Test Squat', entries: [{ exercise: 'Test Squat' }], exercises: LIB, have: [], because: 'other', held: () => false, ...o }).map(x => x.name);

check('the 68 built-in exercises of the mapping carry the pattern, difficulty and explosive of the mapping', () => {
  assert.strictEqual(MAP.length, 68); assert.strictEqual(SEED_EXERCISES.length, 74);   // four barbell lifts and two clip exercises came later: barbell-library, exercise-clips-six-library
  for (const m of MAP) {
    const e = SEED_EXERCISES.find(x => x.name === m.name);
    assert.ok(e, m.name);
    assert.deepStrictEqual([[].concat(e.pattern).join(', '), e.difficulty === undefined ? null : e.difficulty, e.explosive], [m.pattern, m.difficulty, m.explosive], m.name);
  }
});
check('a note\'s own value wins, else the built-in value of the same name, key by key', () => {
  assert.deepStrictEqual(S.traits('Goblet Squat', {}), { pattern: 'squat', difficulty: 2, explosive: false });
  assert.deepStrictEqual(S.traits('goblet squat ', { difficulty: '4' }), { pattern: 'squat', difficulty: 4, explosive: false });
  assert.deepStrictEqual(S.traits('Goblet Squat', { pattern: 'hinge, squat', explosive: 'true' }), { pattern: 'hinge', difficulty: 2, explosive: true });
  assert.strictEqual(S.traits('Goblet Squat', { pattern: 'none' }).pattern, '');
  assert.strictEqual(S.traits('Goblet Squat', { pattern: '' }).pattern, 'squat', 'a blank key is no value');
});
check('an unknown exercise has no pattern, and a value that means nothing is not guessed at', () => {
  assert.deepStrictEqual(S.traits('My Own Move', {}), { pattern: '', difficulty: null, explosive: null });
  assert.deepStrictEqual(S.traits('My Own Move', { pattern: 'sideways', difficulty: '9', explosive: 'maybe' }), { pattern: '', difficulty: null, explosive: null });
});
check('main pattern only, closest difficulty first, three at most', () => {
  assert.deepStrictEqual(names(), ['Even Squat', 'Jump Squat', 'Low Squat']);
});
check('a shared muscle with another pattern is not offered', () => { assert.ok(!names().includes('Test Lunge')); });
check('a second pattern is no match', () => {
  const two = LIB.concat(ex('Lunge And Squat', 'lunge, squat', 3));
  assert.ok(!names({ exercises: two }).includes('Lunge And Squat'));
});
check('an exercise with no known pattern is never offered, the user\'s own included', () => {
  const own = LIB.concat({ name: 'My Own Move', fm: { unit: 'reps' } }, { name: 'Half Known', fm: { pattern: 'squat' } });
  assert.ok(!names({ exercises: own }).some(x => /Own|Half/.test(x)));
});
check('nothing to match on offers nothing: no pattern, or a pattern of none', () => {
  assert.deepStrictEqual(names({ name: 'My Own Move' }), []); assert.deepStrictEqual(names({ name: 'Calf Raises' }), []);
});
check('one match shows one; no match shows none', () => {
  assert.deepStrictEqual(names({ exercises: LIB.slice(0, 2) }), ['Easy Squat']); assert.deepStrictEqual(names({ exercises: LIB.slice(0, 1) }), []);
});
check('an exercise already in today\'s session is never offered, nor the one it stands in for', () => {
  assert.ok(!names({ entries: [{ exercise: 'Test Squat' }, { exercise: 'even squat' }] }).includes('Even Squat'));
  assert.ok(!names({ entries: [{ exercise: 'Test Squat', swap: { for: 'Low Squat' } }] }).includes('Low Squat'));
});
check('because of pain: same or lower difficulty and never explosive', () => {
  assert.deepStrictEqual(names({ because: 'pain' }), ['Low Squat', 'Easy Squat', 'Even Squat']);
});
/* The built-in pulls, with every kit at hand. */
const pulls = o => {
  const all = SEED_EXERCISES.map(e => ({ name: e.name, fm: e }));
  return S.offers({ name: 'Pull-ups', entries: [{ exercise: 'Pull-ups' }], exercises: all, have: S.kitChoices(all).map(k => k.key), because: 'pain', held: () => false, ...o });
};
check('because of pain, from Pull-ups: Chin-ups and Negative Pull-ups never stand above a lower rated pull', () => {
  const got = pulls(), at = got.map(x => x.level);
  assert.ok(at.includes('easier'), at.join());
  assert.deepStrictEqual(at, at.slice().sort((a, b) => (a === 'same') - (b === 'same')), got.map(x => x.name).join());
  /* Two places taken by lower ones: the same level only fills the one that is left. */
  const lower = got.filter(x => x.level === 'easier').slice(0, 2).map(x => x.name);
  const few = pulls({ exercises: SEED_EXERCISES.filter(e => lower.concat('Pull-ups', 'Chin-ups', 'Negative Pull-ups').includes(e.name)).map(e => ({ name: e.name, fm: e })) }).map(x => x.name);
  assert.deepStrictEqual(few, lower.concat('Chin-ups'));
});
check('because of pain: lower ones first, the closest lower one at the top', () => {
  const lib = LIB.concat(ex('Four Squat', 'squat', 4), ex('Also Four', 'squat', 4));
  const got = o => names({ exercises: lib, name: 'Four Squat', entries: [{ exercise: 'Four Squat' }], because: 'pain', held: x => x === 'Test Squat', ...o });
  assert.deepStrictEqual(got(), ['Even Squat', 'Low Squat', 'Easy Squat']);
  assert.deepStrictEqual(got({ held: x => x === 'Test Squat' || x === 'Even Squat' }), ['Low Squat', 'Easy Squat', 'Also Four']);
});
check('because of pain: with no lower one, those of the same level are still offered', () => {
  assert.deepStrictEqual(names({ because: 'pain', held: x => /Low|Easy/.test(x) }), ['Even Squat']);
});
check('for another reason, from Pull-ups: the closest level still comes first', () => {
  assert.deepStrictEqual(pulls({ because: 'other' }).slice(0, 2).map(x => x.name), ['Chin-ups', 'Negative Pull-ups']);
});
check('because of pain: nothing whose explosive value is not known, and nothing when the original is not rated', () => {
  const lib = LIB.concat(ex('Not Said', 'squat', 3, { explosive: undefined }));
  assert.ok(!names({ exercises: lib, because: 'pain' }).includes('Not Said'));
  assert.deepStrictEqual(names({ exercises: lib.concat(ex('Unrated', 'squat', undefined)), name: 'Unrated', because: 'pain' }), []);
});
check('an exercise with a current score of 3 or more or a flag is not offered', () => {
  assert.deepStrictEqual(names({ because: 'pain', held: x => x === 'Even Squat' }), ['Low Squat', 'Easy Squat']);
});
check('for any other reason harder and explosive ones may come, and say so', () => {
  const list = S.offers({ name: 'Test Squat', entries: [], exercises: LIB.filter(e => !/Even|Low|Easy/.test(e.name)), have: [], because: 'other', held: () => false });
  assert.deepStrictEqual(list.map(x => [x.name, x.level, x.explosive]), [['Jump Squat', 'same', true], ['Hard Squat', 'harder', false]]);
});
check('tingling, numbness or weakness today: never a swap', () => { assert.deepStrictEqual(names({ because: 'nerve' }), []); });
check('kit the user does not have is not offered', () => {
  const lib = LIB.concat(ex('Box Squat', 'squat', 3, { equipment: 'box' }));
  assert.ok(!names({ exercises: lib, have: ['band'] }).includes('Box Squat'));
  const got = S.offers({ name: 'Test Squat', entries: [], exercises: lib, have: ['box'], because: 'other', held: () => false }).find(x => x.name === 'Box Squat');
  assert.deepStrictEqual(got.kit, ['box']);
});
check('until the setting is filled in: bodyweight plus that day\'s kit', () => {
  const day = [{ exercise: 'Test Squat' }];
  assert.deepStrictEqual(S.kitFor({ equipmentHave: [] }, LIB, day), ['kettlebell']);
  assert.deepStrictEqual(S.kitFor({}, LIB, day), ['kettlebell']);
  assert.deepStrictEqual(S.kitFor({ equipmentHave: ['box'] }, LIB, day), ['box'], 'a filled-in setting is the whole answer');
});
check('"treadmill or road" is either one', () => {
  assert.ok(S.hasKit('treadmill or road', ['road'])); assert.ok(S.hasKit('treadmill or road', ['treadmill']));
  assert.ok(!S.hasKit('treadmill or road', ['bar'])); assert.ok(S.hasKit('bar, treadmill or road', ['bar', 'road'])); assert.ok(!S.hasKit('bar, treadmill or road', ['road']));
  assert.ok(S.hasKit('bodyweight', [])); assert.ok(S.hasKit('', []));
});
check('the choices of the setting come from the library, one for each thing', () => {
  assert.deepStrictEqual(S.kitChoices([ex('A', '', 1, { equipment: 'treadmill or road' }), ex('B', '', 1, { equipment: 'sandbag, bodyweight' }), ex('C', '', 1, { equipment: 'road or track' })]).map(c => c.key),
    ['road', 'sandbag', 'track', 'treadmill']);
});
console.log(failed ? `swap-pick: ${failed} of ${n} FAILED` : `swap-pick OK (${n} cases)`);
if (failed) process.exitCode = 1;
