'use strict';
/* PAIN CHECK, part 2: what a score means. src/pain.js is pure: which answer is the
   latest, whether an exercise is on hold, and the words of the advice. Made-up data. */
const assert = require('node:assert');
const P = require('../src/pain');
const { makeRunner } = require('./gym-fake-vault.js');

const t = makeRunner();
const rec = (exercise, o) => Object.assign({ exercise, score: null, area: '', sharp: false, nerve: false }, o);
const w = (date, pain, o) => Object.assign({ name: date, fm: { date }, rows: [], pain }, o);
const O = { today: '2027-03-01' };
const hold = (...ws) => P.holdFor(ws, 'Plank', O);
const plank = o => [rec('Plank', o)];

t.check('0 and 2 clear, 3 and 5 hold, 6 and 10 stop', () => {
  const got = [0, 1, 2, 3, 5, 6, 10].map(score => P.levelOf(rec('Plank', { score })));
  assert.deepStrictEqual(got, ['ok', 'ok', 'ok', 'hold', 'hold', 'stop', 'stop']);
  assert.strictEqual(P.levelOf(rec('Plank')), null, 'not recorded has no level');
  assert.strictEqual(hold(w('2027-02-01', plank({ score: 2 }))), null);
  assert.strictEqual(hold(w('2027-02-01', plank({ score: 5 }))).level, 'hold');
  assert.strictEqual(hold(w('2027-02-01', plank({ score: 6 }))).level, 'stop');
});
t.check('sharp pain at score 1 advises stop and offers to skip', () => {
  const a = P.advice(rec('Plank', { score: 1, sharp: true }), true);
  assert.strictEqual(a.level, 'stop');
  assert.strictEqual(a.title, 'Stop this one for today');
  assert.ok(/sharp pain/i.test(a.text));
  assert.strictEqual(a.skip, 'Skip this exercise');
});
t.check('tingling at score 0 advises stop, shows the doctor or physio line and offers skip, not a swap', () => {
  const a = P.advice(rec('Plank', { score: 0, nerve: true }), true);
  assert.strictEqual(a.level, 'nerve');
  assert.strictEqual(a.title, 'Stop this one for today');
  assert.strictEqual(a.text, 'Get this checked by a doctor or physio.');
  assert.strictEqual(a.skip, 'Skip it today');
  assert.ok(!/swap/i.test(JSON.stringify(a)));
  assert.strictEqual(P.levelOf(rec('Plank', { score: 9, sharp: true, nerve: true })), 'nerve', 'the line shows whatever else is ticked');
});
t.check('ok and hold advice offers nothing to skip, and with no sets left there is nothing to skip', () => {
  for (const score of [0, 2, 4]) assert.strictEqual(P.advice(rec('Plank', { score }), true).skip, '');
  assert.strictEqual(P.advice(rec('Plank', { score: 8 }), false).skip, '');
  assert.ok(/next time/i.test(P.advice(rec('Plank', { score: 8 }), false).text));
});
t.check('advice text gives no diagnosis and does not claim medical certainty', () => {
  const all = [];
  for (let score = -1; score <= 10; score++) for (const sharp of [false, true]) for (const nerve of [false, true]) for (const more of [false, true]) {
    const r = rec('Plank', { score: score < 0 ? null : score, sharp, nerve, area: 'left knee' });
    all.push(JSON.stringify(P.advice(r, more)), P.said(r), P.shortLine(r));
    const h = P.holdFor([w('2027-02-01', [r])], 'Plank', O);
    if (h) all.push(P.lastLine(h), P.setupLine(h));
  }
  all.push(P.GUIDE);
  const text = all.join(' ').replace(/numbness or weakness/gi, '');
  assert.ok(!/injur|strain|sprain|tear|torn|inflam|tend[io]n|syndrome|nerve damage|diagnos|you have|you must|will heal|\bsafe\b|proven|medical|\bcaused?\b/i.test(text.replace(/"level":"nerve"/g, '')), text);
  assert.ok(/You decide/.test(P.GUIDE));
});
t.check('latest recorded score wins across dates and same-day sessions', () => {
  assert.strictEqual(hold(w('2027-02-02', plank({ score: 1 })), w('2027-02-01', plank({ score: 8 }))), null, 'order in the list does not matter');
  assert.strictEqual(hold(w('2027-02-01', plank({ score: 1 })), w('2027-02-02', plank({ score: 4 }))).score, 4);
  const two = [w('2027-02-02', plank({ score: 1 }), { name: '2027-02-02 A 10' }), w('2027-02-02', plank({ score: 7 }), { name: '2027-02-02 A 2' })];
  assert.strictEqual(P.holdFor(two, 'Plank', O), null, 'the app\'s own order: "2" before "10"');
});
t.check('"not recorded" after a 4 keeps the hold', () => {
  assert.strictEqual(hold(w('2027-02-01', plank({ score: 4 })), w('2027-02-02', plank({})), w('2027-02-03', [])).score, 4);
});
t.check('later 0-2 with no flag clears; 0-2 with a flag does not', () => {
  const bad = w('2027-02-01', plank({ score: 7, nerve: true }));
  assert.strictEqual(hold(bad, w('2027-02-02', plank({ score: 2 }))), null);
  assert.strictEqual(hold(bad, w('2027-02-02', plank({ score: 0, sharp: true }))).level, 'nerve');
  assert.strictEqual(hold(w('2027-02-02', plank({ score: 1, sharp: true }))).level, 'stop');
});
t.check('a flag stays until it is cleared: a plain 4 later does not drop it', () => {
  assert.strictEqual(hold(w('2027-02-01', plank({ score: 5, nerve: true })), w('2027-02-02', plank({ score: 4 }))).level, 'nerve');
  assert.strictEqual(hold(w('2027-02-01', plank({ score: 1, sharp: true })), w('2027-02-02', plank({ score: 4 }))).level, 'stop');
  assert.strictEqual(hold(w('2027-02-01', plank({ score: 7 })), w('2027-02-02', plank({ score: 4 }))).level, 'hold', 'a score is replaced by the latest score');
});
t.check('a flag with a skipped score counts', () => {
  assert.strictEqual(hold(w('2027-02-01', plank({ sharp: true }))).level, 'stop');
});
t.check('a note with no readable date, or a date still to come, is not the latest', () => {
  assert.strictEqual(hold(w('someday', plank({ score: 9 }))), null);
  assert.strictEqual(hold(w('2027-02-01', plank({ score: 1 })), w('2072-02-01', plank({ score: 9 }))), null);
});
t.check('names match whatever the case, and one exercise does not hold another', () => {
  const ws = [w('2027-02-01', [rec('side  PLANK', { score: 6 })])];
  assert.ok(P.holdFor(ws, 'Side Plank', O));
  assert.strictEqual(P.holdFor(ws, 'Plank', O), null);
});
t.check('the session in progress is the latest of its day, and a back-dated one is not', () => {
  const saved = [w('2027-02-10', plank({ score: 1 }), { name: 'zzz' })];
  assert.strictEqual(P.holdFor(saved, 'Plank', { ...O, current: { date: '2027-02-10', pain: plank({ score: 5 }) } }).score, 5);
  assert.strictEqual(P.holdFor(saved, 'Plank', { ...O, current: { date: '2027-02-01', pain: plank({ score: 5 }) } }), null);
});
t.check('the area is remembered when the latest answer gave none', () => {
  assert.strictEqual(hold(w('2027-02-01', plank({ score: 7, area: 'left knee' })), w('2027-02-02', plank({ score: 4 }))).area, 'left knee');
});
t.check('a check with no session is before the sessions of its day; a session given up for pain is not', () => {
  const day = (name, score, kind) => ({ name, fm: { date: '2026-03-02', day: name, ...(kind ? { kind } : {}) }, rows: [], pain: [{ exercise: 'Plank', score, area: '', sharp: false, nerve: false }] });
  const at = list => P.holdFor(list, 'Plank', { today: '2026-03-03' });
  assert.strictEqual(at([day('2026-03-02 Pain check', 0, 'pain-check'), day('2026-03-02 Legs', 7)]).score, 7, 'the session has the last word');
  assert.strictEqual(at([day('2026-03-02 Arms', 1), day('2026-03-02 Legs', 7)]).score, 7);
});
t.run('pain-status');
