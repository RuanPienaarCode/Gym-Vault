'use strict';
/* WITH THE TIMING SETTINGS AT THEIR DEFAULTS THE SCHEDULE IS TODAY'S, BYTE FOR BYTE (refinement 5a, contract 1).

   src/timed-plan.js grew rest breaks, a "whole rounds" mode and a frozen prefix (the mid-workout rebuild). None of that may
   move a single interval of a circuit that uses none of it. tests/timed-plan-before.js is the module as it was at 4c9f991;
   this builds the same inputs with both and demands identical schedules: the five starter-plan days, every combination of the
   switches, written times, runs, shuffle seeds, and the skip give-back and take-back that rebuild from a schedule's source.
   The config the new module records may carry more keys; it must carry every old one unchanged. */
const assert = require('node:assert');
const before = require('./timed-plan-before');
const now = require('../src/timed-plan');
const seed = require('../src/seed');
const { parsePlanBody } = require('../src/plan-parse');

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

const unitByName = new Map(seed.SEED_EXERCISES.map(e => [e.name.toLowerCase(), e.unit || null]));
function dayItems(day) {
  /* The side marker is stripped: a two-sided target schedules two intervals a set since 28 Dec 2026, which
     tests/timed-two-sides.test.cjs covers. Everything else about these days is still compared. */
  return day.items.map(it => ({ exercise: it.exercise, target: String(it.target || '').replace(/\/(side|leg)\b/i, ''), unit: unitByName.get(it.exercise.toLowerCase()) || null, sets: it.sets }));
}
const days = [];
for (const plan of [seed.SEED_PLAN, seed.SEED_RUN_PLAN, seed.SEED_REST_PLAN]) {
  for (const d of parsePlanBody(plan.body).days) if (d.items && d.items.length) days.push([`${plan.name} / ${d.name}`, dayItems(d)]);
}
const item = (exercise, target, unit) => ({ exercise, target: target || '', unit: unit || null, sets: unit === 'km' ? 1 : 3 });
const SYNTH = [
  ['three plain', [item('Push-ups', '15'), item('Squats', '25'), item('Lunges', '30')]],
  ['one exercise', [item('Burpees', '10')]],
  ['written times', [item('Plank', '1 x 90s', 'seconds'), item('Squats', '25'), item('Wall sit', '60s', 'seconds')]],
  ['run lap day', [item('Easy Run', '5 min easy', 'km'), item('Push-ups', '15'), item('Squats', '25')]],
  ['run only', [item('Long Trail Run', 'per the ladder', 'km')]],
  ['two runs', [item('Easy Run', '1 x 10 min', 'km'), item('Hill Run', '1 x 5 km', 'km')]],
  ['ten moves', Array.from({ length: 10 }, (_, i) => item(`Move ${i + 1}`, String(10 + i)))],
  ['empty', []],
];
const ALL = days.concat(SYNTH);

const BASES = [];
for (const minutes of [1, 5, 12, 30, 45, 90]) {
  for (const transitions of [true, false]) {
    for (const [warmup, cooldown] of [[false, false], [true, false], [false, true], [true, true]]) {
      for (const shuffle of [false, true]) BASES.push({ minutes, transitions, warmup, cooldown, shuffle, seed: 7 + minutes, warmupItems: ['Cat-Cow', 'Hip Circles', 'Arm Swings'], cooldownItems: ['Child Pose', 'Calf Stretch'] });
    }
  }
}
const WITH_TIMES = [{}, { workSeconds: 45, transitionSeconds: 10 }, { workSeconds: 30, transitionSeconds: 15 }, { workSeconds: 20, transitionSeconds: 0 }, { workSeconds: 120, transitionSeconds: 30 }];
const SAME_AS_OLD_KEYS = ['minutes', 'warmup', 'cooldown', 'shuffle', 'transitions', 'workSeconds', 'transitionSeconds', 'leadInSeconds', 'warmupSeconds', 'cooldownSeconds', 'extraSeconds'];

function same(a, b, label) {
  assert.deepStrictEqual(a.intervals, b.intervals, `${label}: intervals`);
  for (const k of ['rounds', 'setsPerEntry', 'totalSeconds', 'workTotalSeconds', 'continuous']) assert.deepStrictEqual(a[k], b[k], `${label}: ${k}`);
  assert.strictEqual(!!a.source, !!b.source, `${label}: source present`);
  if (!a.source) return; // an empty day has no source (the early return)
  assert.deepStrictEqual(a.source.items, b.source.items, `${label}: source items`);
  for (const k of SAME_AS_OLD_KEYS) assert.strictEqual(a.source.config[k], b.source.config[k], `${label}: config.${k}`);
  assert.strictEqual(JSON.stringify(a.intervals), JSON.stringify(b.intervals), `${label}: the same bytes`);
}

check('defaults (no config for the new settings): the same schedule as 4c9f991 for every day and every switch', () => {
  let n = 0;
  for (const [name, items] of ALL) {
    for (const base of BASES) for (const t of WITH_TIMES) {
      const cfg = { ...base, ...t };
      same(before.buildSchedule(items, cfg), now.buildSchedule(items, cfg), `${name} ${JSON.stringify(cfg).slice(0, 90)}`);
      n++;
    }
  }
  assert.ok(n > 3000, `swept ${n} schedules`);
});

check('naming the new settings at their defaults (rest breaks off, by minutes, no prefix) changes nothing', () => {
  const off = { restBreaks: false, restEvery: 6, restSeconds: 30, rounds: 0, prefix: null };
  for (const [name, items] of ALL) for (const base of BASES.filter((_, i) => i % 5 === 0)) {
    same(before.buildSchedule(items, base), now.buildSchedule(items, { ...base, ...off }), name);
  }
});

check('rest settings that are set but whose switch is off are ignored', () => {
  for (const [name, items] of ALL) for (const base of BASES.filter((_, i) => i % 7 === 0)) {
    same(before.buildSchedule(items, base), now.buildSchedule(items, { ...base, restBreaks: false, restEvery: 2, restSeconds: 120 }), name);
  }
});

check('skip give-back and take-back rebuild to the same schedules as before', () => {
  for (const [name, items] of ALL.filter(([, it]) => it.length)) {
    for (const base of BASES.filter((_, i) => i % 6 === 1)) {
      const a = before.buildSchedule(items, base), b = now.buildSchedule(items, base);
      const last = a.intervals.length - 1;
      for (const idx of [0, 1, Math.floor(last / 2), last]) {
        for (const secs of [7, 30, 45]) {
          same(before.giveTimeBack(a, secs, idx), now.giveTimeBack(b, secs, idx), `${name} give ${secs}@${idx}`);
          same(before.takeTimeBack(a, secs, idx), now.takeTimeBack(b, secs, idx), `${name} take ${secs}@${idx}`);
        }
      }
    }
  }
});

check('initialIndex and workSecondsFor agree with the old module', () => {
  const items = [item('Push-ups', '15'), item('Plank', '1 x 90s', 'seconds')];
  assert.strictEqual(now.workSecondsFor(items[0], { workSeconds: 45 }), before.workSecondsFor(items[0], { workSeconds: 45 }));
  assert.strictEqual(now.workSecondsFor(items[1], { workSeconds: 45 }), 90, 'a plan line that writes its own time still wins over the work default');
  assert.strictEqual(now.workSecondsFor(items[1], { workSeconds: 20 }), 90);
  assert.strictEqual(now.workSecondsFor(items[0], { workSeconds: 20 }), 20);
  const sched = now.buildSchedule(items, { minutes: 5 });
  const draft = { entries: items.map(() => ({ sets: Array.from({ length: 20 }, () => ({})) })) };
  assert.strictEqual(now.initialIndex(sched, draft, () => false), before.initialIndex(before.buildSchedule(items, { minutes: 5 }), draft, () => false));
  assert.strictEqual(now.initialIndex(sched, draft, () => true), before.initialIndex(before.buildSchedule(items, { minutes: 5 }), draft, () => true));
});

check('negative control: this test does see a difference when one exists', () => {
  const items = [item('Push-ups', '15'), item('Squats', '25')];
  let differs = false;
  try { same(before.buildSchedule(items, { minutes: 5 }), now.buildSchedule(items, { minutes: 5, workSeconds: 50 }), 'control'); } catch (e) { differs = true; }
  assert.ok(differs, 'a different work length must fail the comparison');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok   ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name}\n  ${e.message}`); }
}
if (failed) { console.log(`${failed} of ${checks.length} failed`); process.exit(1); }
console.log(`timing schedule defaults OK (${checks.length} checks)`);
