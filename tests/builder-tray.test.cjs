'use strict';
/* THE WORKOUT BUILDER'S TRAY (refinement 5d): what is chosen, in what order, and the totals it shows.

   T1  adding puts an exercise at the END; the same exercise (name folded, as stats.sameName does) is never added twice.
   T2  removing takes one out and leaves the order of the rest alone; removing one that is not there changes nothing.
   T3  moving swaps two neighbours; at either end it changes nothing and hands back the SAME array; moving never
       drops or duplicates an entry.
   T4  the total is exercises and the SUM of each one's sets, in words: "5 exercises · 16 sets", "1 exercise · 1 set",
       "0 exercises · 0 sets".
   T5  a new entry takes its starting dose from the exercise's own unit: reps and kg start at 3 x 8-12, seconds at
       3 x 30s, km at 1 x 1km (free text). A note with no unit is read as reps (exercise-filter.unitOf's rule).
   T6  nothing here mutates its arguments: the tray handed in is the tray it was.
   Pure module: no DOM, no vault. */
const assert = require('node:assert');
const L = require('../src/workout-builder-logic');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 5).join('\n       ')); }
};
const ex = (name, unit) => ({ name, fm: unit === undefined ? {} : { unit }, file: { path: `Gym/Exercises/${name}.md` } });
const names = tray => tray.map(e => e.name);
const build = (...n) => n.reduce((t, name) => L.addToTray(t, ex(name, 'reps')), []);

check('T1 add appends in order and never adds the same exercise twice', () => {
  const t = build('Pull-ups', 'Chin-ups', 'Inverted Row');
  assert.deepStrictEqual(names(t), ['Pull-ups', 'Chin-ups', 'Inverted Row']);
  const again = L.addToTray(t, ex('chin-ups ', 'reps'));
  assert.deepStrictEqual(names(again), ['Pull-ups', 'Chin-ups', 'Inverted Row']);
  assert.strictEqual(again, t, 'adding what is there hands back the same tray');
  assert.ok(L.inTray(t, 'PULL-UPS') && !L.inTray(t, 'Plank'));
});

check('T2 remove keeps the order of the rest; removing what is not there changes nothing', () => {
  const t = build('A', 'B', 'C', 'D');
  assert.deepStrictEqual(names(L.removeFromTray(t, 'b')), ['A', 'C', 'D']);
  assert.deepStrictEqual(names(L.removeFromTray(t, 'D')), ['A', 'B', 'C']);
  assert.deepStrictEqual(names(L.removeFromTray(t, 'Z')), ['A', 'B', 'C', 'D']);
  assert.deepStrictEqual(names(L.removeFromTray(L.removeFromTray(L.removeFromTray(L.removeFromTray(t, 'A'), 'B'), 'C'), 'D')), []);
});

check('T3 move swaps neighbours; at an end it is a no-op on the same array; nothing is lost', () => {
  const t = build('A', 'B', 'C');
  assert.deepStrictEqual(names(L.moveInTray(t, 'B', -1)), ['B', 'A', 'C']);
  assert.deepStrictEqual(names(L.moveInTray(t, 'B', 1)), ['A', 'C', 'B']);
  assert.strictEqual(L.moveInTray(t, 'A', -1), t, 'the first cannot go up');
  assert.strictEqual(L.moveInTray(t, 'C', 1), t, 'the last cannot go down');
  assert.strictEqual(L.moveInTray(t, 'Nope', 1), t);
  let x = t;
  for (let i = 0; i < 20; i++) x = L.moveInTray(x, ['A', 'B', 'C'][i % 3], i % 2 ? 1 : -1);
  assert.deepStrictEqual(names(x).slice().sort(), ['A', 'B', 'C']);
});

check('T4 the total is exercises and the sum of sets, in words', () => {
  let t = build('A', 'B', 'C', 'D', 'E');
  t = t.map((e, i) => L.setSets(e, [3, 3, 3, 4, 3][i]));
  assert.deepStrictEqual(L.trayTotals(t), { exercises: 5, sets: 16 });
  assert.strictEqual(L.totalsText(L.trayTotals(t)), '5 exercises · 16 sets');
  assert.strictEqual(L.totalsText(L.trayTotals(L.removeFromTray(t, 'D'))), '4 exercises · 12 sets');
  assert.strictEqual(L.totalsText({ exercises: 1, sets: 1 }), '1 exercise · 1 set');
  assert.strictEqual(L.totalsText(L.trayTotals([])), '0 exercises · 0 sets');
});

check('T5 a new entry starts from the exercise\'s own unit', () => {
  const line = e => L.lineOf(e);
  assert.strictEqual(line(L.newEntry(ex('Pull-ups', 'reps'))), '- Pull-ups | 3 x 8-12');
  assert.strictEqual(line(L.newEntry(ex('Bench', 'kg'))), '- Bench | 3 x 8-12');
  assert.strictEqual(line(L.newEntry(ex('Plank', 'seconds'))), '- Plank | 3 x 30s');
  assert.strictEqual(line(L.newEntry(ex('Trail Run', 'km'))), '- Trail Run | 1 x 1km');
  assert.strictEqual(line(L.newEntry(ex('No unit'))), '- No unit | 3 x 8-12');
  assert.strictEqual(L.newEntry(ex('Trail Run', 'km')).kind, 'free');
  assert.strictEqual(L.newEntry(ex('Plank', 'seconds')).kind, 'seconds');
  assert.strictEqual(L.newEntry(ex('Pull-ups', 'reps')).kind, 'reps');
});

check('T6 nothing mutates its arguments', () => {
  const t = build('A', 'B', 'C');
  const before = JSON.stringify(t);
  L.addToTray(t, ex('D', 'reps')); L.removeFromTray(t, 'A'); L.moveInTray(t, 'B', 1); L.setSets(t[0], 9); L.setKind(t[0], 'seconds'); L.stepReps(t[0], 'from', 1);
  assert.strictEqual(JSON.stringify(t), before);
});

if (failed) { console.error(`${failed} check(s) failed`); process.exit(1); }
console.log('builder tray OK');
