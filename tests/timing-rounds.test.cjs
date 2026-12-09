'use strict';
/* PLANNING BY ROUNDS (refinement 5a, contract 5). The schedule builder can express whole rounds honestly: config.rounds = N
   plays N full passes over the day's exercises, every exercise at its full length (nothing is cut to fit a clock), and the
   resulting time is whatever that adds up to. Warm-up and cool-down are added on top (there is no dial time to take them out
   of). A run-only day has no rounds to count, so rounds mode leaves it to the minutes. */
const assert = require('node:assert');
const tp = require('../src/timed-plan');

const checks = [];
const check = (name, fn) => checks.push([name, fn]);
const item = (exercise, target, unit) => ({ exercise, target: target || '', unit: unit || null, sets: unit === 'km' ? 1 : 3 });
const FOUR = [item('Push-ups', '15'), item('Squats', '25'), item('Lunges', '30'), item('Plank', '1 x 60s', 'seconds')];
const works = s => s.intervals.filter(i => i.kind === 'work');

check('N rounds is N sets of every exercise and rounds === N', () => {
  for (const n of [1, 2, 3, 7, 20]) {
    const s = tp.buildSchedule(FOUR, { rounds: n, workSeconds: 40, transitionSeconds: 10 });
    assert.strictEqual(s.rounds, n);
    assert.deepStrictEqual(s.setsPerEntry, [n, n, n, n]);
    assert.strictEqual(works(s).length, n * 4);
    assert.deepStrictEqual([...new Set(works(s).map(i => i.round))], Array.from({ length: n }, (_, k) => k));
  }
});

check('nothing is cut: every work interval is its full length, the plan\'s own time wins', () => {
  const s = tp.buildSchedule(FOUR, { rounds: 3, workSeconds: 40, transitionSeconds: 10 });
  for (const iv of works(s)) assert.strictEqual(iv.seconds, iv.exercise === 'Plank' ? 60 : 40);
});

check('the time is exactly what the rounds add up to: lead-in + exercises + the gaps between them', () => {
  const cfg = { rounds: 3, workSeconds: 40, transitionSeconds: 10, leadInSeconds: 5 };
  const s = tp.buildSchedule(FOUR, cfg);
  const perRound = 40 * 3 + 60;
  assert.strictEqual(s.totalSeconds, 5 + 3 * perRound + (3 * 4 - 1) * 10);
  const off = tp.buildSchedule(FOUR, { ...cfg, transitions: false });
  assert.strictEqual(off.totalSeconds, 5 + 3 * perRound);
});

check('rest breaks sit inside rounds mode and add their time', () => {
  const s = tp.buildSchedule(FOUR, { rounds: 2, workSeconds: 40, transitionSeconds: 10, restBreaks: true, restEvery: 4, restSeconds: 30, leadInSeconds: 5 });
  const rests = s.intervals.filter(i => i.kind === 'rest');
  assert.strictEqual(rests.length, 1, 'eight exercises, a rest after the 4th, none after the 8th');
  assert.strictEqual(rests[0].seconds, 30);
  assert.strictEqual(s.totalSeconds, 5 + 2 * (120 + 60) + 6 * 10 + 30);
  assert.strictEqual(s.rounds, 2);
});

check('warm-up and cool-down come on top of the rounds, not out of them', () => {
  const base = tp.buildSchedule(FOUR, { rounds: 2, workSeconds: 40 });
  const s = tp.buildSchedule(FOUR, { rounds: 2, workSeconds: 40, warmup: true, cooldown: true, warmupItems: ['A', 'B'], cooldownItems: ['C', 'D'] });
  assert.strictEqual(works(s).length, works(base).length);
  assert.strictEqual(s.totalSeconds, base.totalSeconds + 180 + 120);
  assert.deepStrictEqual(works(s).map(i => i.seconds), works(base).map(i => i.seconds));
});

check('shuffle keeps whole rounds: every exercise once per round', () => {
  const s = tp.buildSchedule(FOUR, { rounds: 4, workSeconds: 30, shuffle: true, seed: 99 });
  for (let r = 0; r < 4; r++) assert.deepStrictEqual(works(s).filter(i => i.round === r).map(i => i.entryIndex).sort(), [0, 1, 2, 3]);
});

check('a one-set run on a lap day plays in round 0 only, as in minutes mode', () => {
  const day = [item('Easy Run', '5 min easy', 'km'), item('Push-ups', '15'), item('Squats', '25')];
  const s = tp.buildSchedule(day, { rounds: 3, workSeconds: 30 });
  assert.strictEqual(s.rounds, 3);
  assert.strictEqual(works(s).filter(i => i.exercise === 'Easy Run').length, 1);
  assert.strictEqual(works(s).filter(i => i.exercise === 'Push-ups').length, 3);
});

check('a run-only day has no rounds: rounds mode falls back to the minutes dial', () => {
  const day = [item('Long Trail Run', 'per the ladder', 'km')];
  const a = tp.buildSchedule(day, { minutes: 20, rounds: 5 });
  const b = tp.buildSchedule(day, { minutes: 20 });
  assert.ok(a.continuous);
  assert.deepStrictEqual(a.intervals, b.intervals);
  assert.ok(Number.isFinite(a.totalSeconds));
});

check('rounds 0 (or none) is the minutes dial, exactly as before', () => {
  const a = tp.buildSchedule(FOUR, { minutes: 10, rounds: 0 });
  const b = tp.buildSchedule(FOUR, { minutes: 10 });
  assert.deepStrictEqual(a.intervals, b.intervals);
  assert.strictEqual(a.totalSeconds, 600);
});

check('the isRunOnlyDay helper agrees with the builder, so the screen offers Rounds only where it works', () => {
  assert.strictEqual(tp.isRunOnlyDay([item('Long Trail Run', 'per the ladder', 'km')]), true);
  assert.strictEqual(tp.isRunOnlyDay([item('Easy Run', '1 x 10 min', 'km'), item('Hill Run', '1 x 5 km', 'km')]), true);
  assert.strictEqual(tp.isRunOnlyDay(FOUR), false);
  assert.strictEqual(tp.isRunOnlyDay([item('Easy Run', '5 min easy', 'km'), item('Push-ups', '15')]), false);
  assert.strictEqual(tp.isRunOnlyDay([]), false);
});

check('a skip in rounds mode does not add a round or a set', () => {
  const s = tp.buildSchedule(FOUR, { rounds: 2, workSeconds: 40 });
  const idx = s.intervals.findIndex(i => i.kind === 'work');
  const g = tp.giveTimeBack(s, 30, idx);
  assert.strictEqual(g.rounds, 2);
  assert.deepStrictEqual(g.setsPerEntry, s.setsPerEntry);
  assert.strictEqual(g.intervals.length, s.intervals.length);
});

check('twenty rounds of the biggest day stays inside the interval backstop', () => {
  const big = Array.from({ length: 30 }, (_, i) => item(`Move ${i}`, '10'));
  const s = tp.buildSchedule(big, { rounds: 20, workSeconds: 180, transitionSeconds: 30 });
  assert.ok(s.intervals.length <= 2000);
  assert.ok(works(s).length > 0);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok   ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name}\n  ${e.message}`); }
}
if (failed) { console.log(`${failed} of ${checks.length} failed`); process.exit(1); }
console.log(`timing rounds OK (${checks.length} checks)`);
