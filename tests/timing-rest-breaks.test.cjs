'use strict';
/* REST BREAKS IN THE SCHEDULE (refinement 5a, contract 2). Pure: src/timed-plan.js.

   THE RULE, stated once so the tests and the screen read it the same way:
     - With rest breaks on, after every N-th exercise of the circuit (counted across rounds; the warm-up and the lead-in are
       not exercises) the gap before the NEXT exercise is a REST interval of restSeconds.
     - It takes the place of the between-exercises transition at that boundary, it is not added to it: that boundary costs
       restSeconds, never restSeconds + transitionSeconds. Every other boundary is unchanged (a transition, or nothing when the
       Transitions switch is off). Rest breaks are their own switch: they still happen with Transitions off.
     - There is never a rest after the last exercise (a rest only exists as the gap in front of an exercise that follows).
     - A rest names the exercise that follows it, carries entryIndex null / setIndex null, and is never logged.
     - A circuit that is one continuous run has no exercises to count and gets no rests. */
const assert = require('node:assert');
const tp = require('../src/timed-plan');

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

const item = (exercise, target, unit) => ({ exercise, target: target || '', unit: unit || null, sets: unit === 'km' ? 1 : 3 });
const THREE = [item('Push-ups', '15'), item('Squats', '25'), item('Lunges', '30')];
const code = { work: 'W', rest: 'R', warmup: 'U', cooldown: 'D' };
const seq = s => s.intervals.map(i => (i.kind === 'transition' ? (i.leadIn ? 'L' : 'T') : code[i.kind])).join('');
const BREAKS = { restBreaks: true, restEvery: 2, restSeconds: 30, workSeconds: 30, transitionSeconds: 10, leadInSeconds: 5 };

check('a rest takes the place of the transition after every N-th exercise', () => {
  const s = tp.buildSchedule(THREE, { ...BREAKS, minutes: 10 });
  const pattern = seq(s).replace(/^L/, '');
  /* boundary k (after the k-th exercise): rest when k is a multiple of 2, otherwise the usual transition */
  const expected = []; let k = 0;
  const works = pattern.split('').filter(c => c === 'W').length;
  for (let i = 0; i < works; i++) { expected.push('W'); k++; if (i < works - 1) expected.push(k % 2 === 0 ? 'R' : 'T'); }
  assert.strictEqual(pattern, expected.join(''));
  assert.ok(works >= 6, `fixture: ${works} exercises`);
});

check('the boundary costs the rest length, not the rest plus the transition', () => {
  const s = tp.buildSchedule(THREE, { ...BREAKS, minutes: 10 });
  const gaps = s.intervals.filter(i => i.kind === 'rest' || (i.kind === 'transition' && !i.leadIn));
  assert.ok(gaps.some(g => g.kind === 'rest'));
  for (const g of gaps) assert.strictEqual(g.seconds, g.kind === 'rest' ? 30 : 10);
  for (let i = 1; i < s.intervals.length; i++) {
    assert.ok(!(s.intervals[i].kind !== 'work' && s.intervals[i - 1].kind !== 'work' && !s.intervals[i - 1].leadIn), 'two gaps never sit side by side');
  }
});

check('never a rest after the last exercise, with or without a cool-down', () => {
  for (const cooldown of [false, true]) for (const minutes of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
    const s = tp.buildSchedule(THREE, { ...BREAKS, minutes, cooldown, cooldownItems: ['Child Pose', 'Calf Stretch'] });
    const iv = s.intervals;
    const lastWork = iv.map(i => i.kind).lastIndexOf('work');
    assert.ok(iv.slice(lastWork + 1).every(i => i.kind === 'cooldown'), `${minutes} min cooldown=${cooldown}: only the cool-down may follow the last exercise (${seq(s)})`);
    for (let i = 0; i < iv.length; i++) if (iv[i].kind === 'rest') assert.strictEqual(iv[i + 1] && iv[i + 1].kind, 'work', 'a rest is always followed by an exercise');
  }
});

check('Transitions off: ordinary boundaries have no gap, the rest boundaries still rest', () => {
  const s = tp.buildSchedule(THREE, { ...BREAKS, transitions: false, minutes: 10 });
  const pattern = seq(s).replace(/^L/, '');
  assert.ok(!pattern.includes('T'), pattern);
  const works = pattern.split('').filter(c => c === 'W').length;
  let expected = '';
  for (let k = 1; k <= works; k++) expected += 'W' + (k < works && k % 2 === 0 ? 'R' : '');
  assert.strictEqual(pattern, expected);
  assert.ok(pattern.includes('R'));
});

check('a rest names the exercise that follows and is never a logged set', () => {
  const s = tp.buildSchedule(THREE, { ...BREAKS, minutes: 10 });
  s.intervals.forEach((iv, i) => {
    if (iv.kind !== 'rest') return;
    assert.strictEqual(iv.exercise, s.intervals[i + 1].exercise);
    assert.strictEqual(iv.entryIndex, null);
    assert.strictEqual(iv.setIndex, null);
    assert.strictEqual(iv.round, s.intervals[i + 1].round, 'its round is the next exercise\'s');
    assert.strictEqual(iv.target, '');
  });
  assert.deepStrictEqual(tp.workIntervals(s).map(i => i.kind), tp.workIntervals(s).map(() => 'work'));
  /* the sets the draft is built to are the work intervals alone */
  const count = [0, 0, 0];
  for (const iv of s.intervals) if (iv.entryIndex !== null) count[iv.entryIndex]++;
  assert.deepStrictEqual(s.setsPerEntry, count);
  const sets = tp.workIntervals(s).map(i => `${i.entryIndex}:${i.setIndex}`);
  assert.strictEqual(new Set(sets).size, sets.length, 'every set is written by exactly one interval');
});

check('the count runs across rounds: three exercises, a rest after every 3, lands on the round change', () => {
  const s = tp.buildSchedule(THREE, { ...BREAKS, restEvery: 3, minutes: 10 });
  const ivs = s.intervals;
  const firstRest = ivs.findIndex(i => i.kind === 'rest');
  assert.strictEqual(ivs[firstRest - 1].exercise, 'Lunges');
  assert.strictEqual(ivs[firstRest].exercise, 'Push-ups', 'the rest names the first exercise of the next round');
  assert.strictEqual(ivs[firstRest].round, 1);
  const restsAt = ivs.map((i, n) => (i.kind === 'rest' ? ivs.slice(0, n).filter(x => x.kind === 'work').length : -1)).filter(n => n >= 0);
  assert.ok(restsAt.length >= 2 && restsAt.every(n => n % 3 === 0), `rests after exercise counts ${restsAt}`);
});

check('the clock is still filled to the dial, rests included', () => {
  for (const minutes of [5, 8, 10, 12, 20]) {
    const s = tp.buildSchedule(THREE, { ...BREAKS, minutes, leadInSeconds: 5 });
    assert.strictEqual(s.totalSeconds, minutes * 60, `${minutes} min: ${s.totalSeconds}`);
  }
});

check('rests make the circuit hold fewer exercises in the same time than without them', () => {
  const plain = tp.buildSchedule(THREE, { minutes: 10, workSeconds: 30, transitionSeconds: 10 });
  const rest = tp.buildSchedule(THREE, { ...BREAKS, minutes: 10 });
  assert.ok(tp.workIntervals(rest).length < tp.workIntervals(plain).length);
});

check('rest length is held above the floor; the work default still yields to a written time', () => {
  const s = tp.buildSchedule(THREE, { ...BREAKS, restSeconds: 1, minutes: 10 });
  assert.ok(s.intervals.filter(i => i.kind === 'rest').every(i => i.seconds === tp.MIN_INTERVAL_S));
  const t = tp.buildSchedule([item('Plank', '1 x 90s', 'seconds'), item('Squats', '25')], { ...BREAKS, restEvery: 2, workSeconds: 20, minutes: 6 });
  assert.strictEqual(t.intervals.find(i => i.kind === 'work' && i.exercise === 'Plank').seconds, 90);
  assert.strictEqual(t.intervals.find(i => i.kind === 'work' && i.exercise === 'Squats').seconds, 20);
});

check('work, between and rest settings reach the schedule', () => {
  const s = tp.buildSchedule(THREE, { minutes: 10, workSeconds: 20, transitionSeconds: 5, restBreaks: true, restEvery: 4, restSeconds: 45 });
  const w = s.intervals.filter(i => i.kind === 'work'), t = s.intervals.filter(i => i.kind === 'transition' && !i.leadIn), r = s.intervals.filter(i => i.kind === 'rest');
  assert.ok(w.slice(0, -1).every(i => i.seconds === 20));
  assert.ok(t.every(i => i.seconds === 5));
  assert.ok(r.length >= 1 && r.every(i => i.seconds === 45));
});

check('a one-exercise circuit rests between repeats of that exercise', () => {
  const s = tp.buildSchedule([item('Burpees', '10')], { ...BREAKS, minutes: 5 });
  assert.ok(/^LWTWRWTWR/.test(seq(s)), seq(s));
});

check('a continuous run (nothing but one-set runs) gets no rests', () => {
  const s = tp.buildSchedule([item('Long Run', 'per the ladder', 'km')], { ...BREAKS, minutes: 30 });
  assert.ok(s.continuous);
  assert.ok(!s.intervals.some(i => i.kind === 'rest'));
});

check('shuffle keeps the rests where they are', () => {
  const a = tp.buildSchedule(THREE, { ...BREAKS, minutes: 10 });
  const b = tp.buildSchedule(THREE, { ...BREAKS, minutes: 10, shuffle: true, seed: 11 });
  assert.strictEqual(seq(a), seq(b));
});

check('a skip hands time back and the rebuilt tail keeps its rests', () => {
  const s = tp.buildSchedule(THREE, { ...BREAKS, minutes: 10 });
  const idx = s.intervals.findIndex(i => i.kind === 'work');
  const g = tp.giveTimeBack(s, 20, idx);
  assert.ok(g.totalSeconds > s.totalSeconds);
  assert.ok(seq(g).startsWith(seq(s).slice(0, seq(s).length - 3)), 'positions already played stay valid');
  assert.ok(g.intervals.filter(i => i.kind === 'rest').length >= s.intervals.filter(i => i.kind === 'rest').length);
});

check('resuming mid-session lands on the rest before the next exercise, like a transition', () => {
  const s = tp.buildSchedule(THREE, { ...BREAKS, minutes: 10 });
  const draft = { entries: THREE.map(() => ({ sets: Array.from({ length: 30 }, () => ({})) })) };
  const restIdx = s.intervals.findIndex(i => i.kind === 'rest');
  const done = new Set();
  s.intervals.slice(0, restIdx).forEach(iv => { if (iv.kind === 'work') done.add(`${iv.entryIndex}:${iv.setIndex}`); });
  draft.entries.forEach((e, ei) => e.sets.forEach((st, si) => { st.done = done.has(`${ei}:${si}`); }));
  assert.strictEqual(tp.initialIndex(s, draft, st => !!st.done), restIdx);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok   ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name}\n  ${e.message}`); }
}
if (failed) { console.log(`${failed} of ${checks.length} failed`); process.exit(1); }
console.log(`timing rest breaks OK (${checks.length} checks)`);
