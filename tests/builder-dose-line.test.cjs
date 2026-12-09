'use strict';
/* THE DOSE CONTROLS AND THE LINE THEY WRITE (refinement 5d).

   L1  Sets is 1 to 10 and cannot leave it.
   L2  Reps: a from-to pair of steppers (1 to 99). `to` never goes under `from` and `from` never over `to` (the other one is
       carried along); equal values are ONE number: 8 and 8 write `8`, 8 and 12 write `8-12`.
   L3  Seconds: from-to in steps of 5 (5 to 600), written with the `s` suffix the grammar already uses: `30s`, `30-45s`.
   L4  Free text is written verbatim, trimmed. A newline or a `|` is refused (it would end the line or the cell), and so
       is nothing at all; the message says why.
   L5  switching Reps / Seconds / Free text keeps what was set in each; Free starts from the text the dose had.
   L6  the line is the plan editor's own: `- <name> | <sets> x <target>`, written by plan-parse.serializeItem, for every
       target kind and for names the parser treats specially (a pipe, a backslash, a leading number, a marker, brackets).
   L7  the label on the dose button: "3 × 8–12 reps", "3 × 30–45 s", "3 × 10 @ 16kg", a lone rep is "rep".
   Pure module. */
const assert = require('node:assert');
const L = require('../src/workout-builder-logic');
const { parsePrescription } = require('../src/plan-parse');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 5).join('\n       ')); }
};
const mk = (name, unit) => L.newEntry({ name, fm: { unit: unit || 'reps' } });
const rep = (from, to, sets) => { let e = mk('X'); e = L.setSets(e, sets === undefined ? 3 : sets); e = { ...e, reps: { from, to } }; return e; };

check('L1 sets stay 1..10', () => {
  let e = mk('X');
  for (let i = 0; i < 20; i++) e = L.setSets(e, e.sets + 1);
  assert.strictEqual(e.sets, 10);
  for (let i = 0; i < 20; i++) e = L.setSets(e, e.sets - 1);
  assert.strictEqual(e.sets, 1);
  assert.strictEqual(L.setSets(e, 'abc').sets, 1, 'a non-number leaves it');
  assert.strictEqual(L.setSets(e, 4.9).sets, 4);
});

check('L2 reps: from-to, `to` never under `from`, equal is one number', () => {
  let e = mk('X');
  assert.strictEqual(L.targetOf(e), '8-12');
  e = L.stepReps(e, 'to', -1); assert.strictEqual(L.targetOf(e), '8-11');
  for (let i = 0; i < 3; i++) e = L.stepReps(e, 'to', -1);
  assert.strictEqual(L.targetOf(e), '8', 'to may equal from, and then it is a single number');
  e = L.stepReps(e, 'to', -1);
  assert.deepStrictEqual(e.reps, { from: 7, to: 7 }, '`to` below `from` carries `from` down with it');
  e = L.stepReps(e, 'from', 1); e = L.stepReps(e, 'from', 1);
  assert.deepStrictEqual(e.reps, { from: 9, to: 9 }, '`from` above `to` carries `to` up with it');
  for (let i = 0; i < 200; i++) e = L.stepReps(e, 'to', 1);
  assert.strictEqual(e.reps.to, 99);
  for (let i = 0; i < 200; i++) e = L.stepReps(e, 'from', -1);
  assert.strictEqual(e.reps.from, 1);
  assert.ok(e.reps.from <= e.reps.to);
});

check('L3 seconds: from-to in steps of 5, with the s suffix', () => {
  let e = L.setKind(mk('Plank', 'seconds'), 'seconds');
  assert.strictEqual(L.targetOf(e), '30s');
  e = L.stepSecs(e, 'to', 1); e = L.stepSecs(e, 'to', 1); e = L.stepSecs(e, 'to', 1);
  assert.strictEqual(L.targetOf(e), '30-45s');
  e = L.stepSecs(e, 'from', 1);
  assert.strictEqual(L.targetOf(e), '35-45s');
  for (let i = 0; i < 4; i++) e = L.stepSecs(e, 'from', 1);
  assert.deepStrictEqual(e.secs, { from: 55, to: 55 });
  assert.strictEqual(L.targetOf(e), '55s', 'equal values are a single figure');
  for (let i = 0; i < 400; i++) e = L.stepSecs(e, 'to', -1);
  assert.deepStrictEqual(e.secs, { from: 5, to: 5 });
  for (let i = 0; i < 400; i++) e = L.stepSecs(e, 'to', 1);
  assert.strictEqual(e.secs.to, 600);
  assert.ok(e.secs.from % 5 === 0 && e.secs.to % 5 === 0);
});

check('L4 free text: verbatim and trimmed; a newline, a pipe or nothing is refused with a reason', () => {
  let e = L.setKind(mk('Bent-over Row'), 'free');
  e = L.setFree(e, '  10 @ 16kg  ');
  assert.strictEqual(L.targetOf(e), '10 @ 16kg');
  assert.strictEqual(L.entryProblem(e), '');
  for (const bad of ['8-12 | 3', 'a\nb', 'a\r\nb', '8\n', '', '   ', '|']) {
    const p = L.freeProblem(bad);
    assert.ok(p && typeof p === 'string', `${JSON.stringify(bad)} is refused`);
    assert.ok(L.entryProblem(L.setFree(e, bad)), `an entry holding ${JSON.stringify(bad)} has a problem`);
  }
  assert.match(L.freeProblem('a|b'), /\|/);
  for (const ok of ['submax', '8/leg', '65% max', '5 sets', '4 x 10', '× 12', '8–12', '1km', 'x', '30 s']) assert.strictEqual(L.freeProblem(ok), '', ok);
  assert.strictEqual(L.targetOf(L.setFree(e, '4 x 10')), '4 x 10', 'verbatim: a count typed in is not peeled');
});

check('L5 switching the kind keeps what was set in each; Free starts from the current dose', () => {
  let e = mk('X');
  e = L.stepReps(e, 'to', 1);
  e = L.setKind(e, 'seconds');
  assert.strictEqual(L.targetOf(e), '30s');
  e = L.stepSecs(e, 'to', 2);
  e = L.setKind(e, 'free');
  assert.strictEqual(e.free, '30-40s', 'Free starts from the text the dose had');
  e = L.setFree(e, '30-40s each side');
  e = L.setKind(e, 'reps');
  assert.strictEqual(L.targetOf(e), '8-13', 'the reps are still there');
  e = L.setKind(e, 'free');
  assert.strictEqual(L.targetOf(e), '30-40s each side', 'and so is the free text');
  assert.strictEqual(L.setKind(e, 'nonsense').kind, 'free', 'an unknown kind changes nothing');
});

check('L6 the line is `- <name> | <sets> x <target>` for every kind, and reads back the same through plan-parse', () => {
  const cases = [
    [rep(8, 12, 3), '- X | 3 x 8-12', 3, '8-12'],
    [rep(8, 8, 5), '- X | 5 x 8', 5, '8'],
    [L.setKind(mk('X', 'seconds'), 'seconds'), '- X | 3 x 30s', 3, '30s'],
    [{ ...L.setKind(mk('X', 'seconds'), 'seconds'), secs: { from: 30, to: 45 } }, '- X | 3 x 30-45s', 3, '30-45s'],
    [L.setFree(L.setKind(mk('X'), 'free'), '10 @ 16kg'), '- X | 3 x 10 @ 16kg', 3, '10 @ 16kg'],
    [L.setFree(L.setKind(mk('X'), 'free'), 'submax'), '- X | 3 x submax', 3, 'submax'],
  ];
  for (const [e, line, sets, target] of cases) {
    assert.strictEqual(L.lineOf(e), line);
    const back = parsePrescription(line.split(' | ').slice(1).join(' | '));
    assert.deepStrictEqual(back, { sets, target }, line);
  }
  assert.deepStrictEqual(L.itemOf(cases[0][0]), { exercise: 'X', sets: 3, target: '8-12' });
});

check('L6 names the parser treats specially are written the way the plan editor writes them', () => {
  assert.strictEqual(L.lineOf(mk('Chin-ups')), '- Chin-ups | 3 x 8-12');
  assert.strictEqual(L.lineOf(mk('A|B')), '- A\\|B | 3 x 8-12', 'a pipe in a name is escaped, as escMd does');
  assert.strictEqual(L.lineOf(mk('  Padded  ')), '- Padded | 3 x 8-12');
  assert.strictEqual(L.lineOf(mk('1. Squat')), '- 1. Squat | 3 x 8-12');
  assert.strictEqual(L.lineOf(mk('* Star')), '- * Star | 3 x 8-12');
  assert.strictEqual(L.lineOf(mk('Pull-ups [wide]')), '- Pull-ups [wide] | 3 x 8-12');
});

check('L7 the dose button\'s words', () => {
  assert.strictEqual(L.doseLabel(rep(8, 12, 3)), '3 × 8–12 reps');
  assert.strictEqual(L.doseLabel(rep(8, 8, 4)), '4 × 8 reps');
  assert.strictEqual(L.doseLabel(rep(1, 1, 2)), '2 × 1 rep');
  assert.strictEqual(L.doseLabel({ ...L.setKind(mk('X', 'seconds'), 'seconds'), secs: { from: 30, to: 45 } }), '3 × 30–45 s');
  assert.strictEqual(L.doseLabel(L.setKind(mk('X', 'seconds'), 'seconds')), '3 × 30 s');
  assert.strictEqual(L.doseLabel(L.setFree(L.setKind(mk('X'), 'free'), '10 @ 16kg')), '3 × 10 @ 16kg');
  assert.match(L.doseLabel(L.setFree(L.setKind(mk('X'), 'free'), '')), /^3 × /);
});

if (failed) { console.error(`${failed} check(s) failed`); process.exit(1); }
console.log('builder dose line OK');
