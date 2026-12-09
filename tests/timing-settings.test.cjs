'use strict';
/* THE TIMING SETTINGS (refinement 5a): the ranges, the steps, the defaults and the way the values travel between the
   settings, the sheet and the schedule builder. Pure (src/timing.js) - no DOM.

   Contract: work 10-180 by 5 (45); between exercises 0-30 by 5 (10); rest breaks off; rest after every 2-30 exercises (6);
   rest length 10-120 by 5 (30); rounds 1-20. A value that is not on the grid, out of range or not a number is brought back to
   the nearest allowed one (a hand-edited data.json must not put a figure on screen the schedule would refuse). */
const assert = require('node:assert');
const T = require('../src/timing');
const { DEFAULT_SETTINGS } = require('../src/constants');

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check('the defaults are 45 s work, 10 s between, rest breaks off, every 6, 30 s', () => {
  assert.deepStrictEqual(T.DEFAULT_TIMING, { work: 45, between: 10, breaks: false, every: 6, rest: 30 });
});

check('the ranges are the contract\'s', () => {
  assert.deepStrictEqual(T.RANGES.work, { min: 10, max: 180, step: 5 });
  assert.deepStrictEqual(T.RANGES.between, { min: 0, max: 30, step: 5 });
  assert.deepStrictEqual(T.RANGES.every, { min: 2, max: 30, step: 1 });
  assert.deepStrictEqual(T.RANGES.rest, { min: 10, max: 120, step: 5 });
  assert.deepStrictEqual(T.RANGES.rounds, { min: 1, max: 20, step: 1 });
});

check('clampField clamps at both ends for every field', () => {
  assert.strictEqual(T.clampField('work', 5), 10);
  assert.strictEqual(T.clampField('work', 999), 180);
  assert.strictEqual(T.clampField('between', -5), 0);
  assert.strictEqual(T.clampField('between', 31), 30);
  assert.strictEqual(T.clampField('every', 1), 2);
  assert.strictEqual(T.clampField('every', 99), 30);
  assert.strictEqual(T.clampField('rest', 0), 10);
  assert.strictEqual(T.clampField('rest', 500), 120);
  assert.strictEqual(T.clampField('rounds', 0), 1);
  assert.strictEqual(T.clampField('rounds', 21), 20);
});

check('clampField snaps to the step grid (from the minimum) and keeps grid values', () => {
  assert.strictEqual(T.clampField('work', 47), 45);
  assert.strictEqual(T.clampField('work', 48), 50);
  assert.strictEqual(T.clampField('work', 45), 45);
  assert.strictEqual(T.clampField('work', 180), 180);
  assert.strictEqual(T.clampField('between', 12), 10);
  assert.strictEqual(T.clampField('rest', 33), 35);
  assert.strictEqual(T.clampField('every', 7), 7, 'a step of 1 keeps every whole number');
});

check('clampField turns garbage into the default, never NaN', () => {
  for (const bad of [NaN, undefined, null, 'abc', Infinity, {}]) {
    assert.strictEqual(T.clampField('work', bad), 45, String(bad));
    assert.strictEqual(T.clampField('between', bad), 10);
    assert.strictEqual(T.clampField('every', bad), 6);
    assert.strictEqual(T.clampField('rest', bad), 30);
  }
  assert.strictEqual(T.clampField('work', '60'), 60, 'a numeric string is read');
});

check('stepField moves one step either way and stops at the ends', () => {
  const t = T.DEFAULT_TIMING;
  assert.strictEqual(T.stepField(t, 'work', 1).work, 50);
  assert.strictEqual(T.stepField(t, 'work', -1).work, 40);
  assert.strictEqual(T.stepField(t, 'between', -1).between, 5);
  assert.strictEqual(T.stepField(t, 'every', 1).every, 7);
  assert.strictEqual(T.stepField(t, 'rest', 1).rest, 35);
  assert.strictEqual(T.stepField({ ...t, work: 180 }, 'work', 1).work, 180);
  assert.strictEqual(T.stepField({ ...t, work: 10 }, 'work', -1).work, 10);
  assert.strictEqual(T.stepField({ ...t, between: 0 }, 'between', -1).between, 0);
  assert.strictEqual(T.stepField({ ...t, between: 30 }, 'between', 1).between, 30);
  assert.strictEqual(T.stepField({ ...t, every: 2 }, 'every', -1).every, 2);
  assert.strictEqual(T.stepField({ ...t, rest: 120 }, 'rest', 1).rest, 120);
});

check('stepField does not change its input and leaves the other fields alone', () => {
  const t = Object.freeze({ ...T.DEFAULT_TIMING, breaks: true });
  const n = T.stepField(t, 'work', 1);
  assert.strictEqual(t.work, 45);
  assert.deepStrictEqual({ ...n, work: 45 }, { ...t });
});

check('canStep is false exactly at the ends', () => {
  const t = T.DEFAULT_TIMING;
  assert.strictEqual(T.canStep({ ...t, work: 10 }, 'work', -1), false);
  assert.strictEqual(T.canStep({ ...t, work: 10 }, 'work', 1), true);
  assert.strictEqual(T.canStep({ ...t, work: 180 }, 'work', 1), false);
  assert.strictEqual(T.canStep({ ...t, between: 0 }, 'between', -1), false);
});

check('normalizeTiming repairs every field and keeps a clean value as it is', () => {
  assert.deepStrictEqual(T.normalizeTiming(T.DEFAULT_TIMING), T.DEFAULT_TIMING);
  assert.deepStrictEqual(T.normalizeTiming({ work: 7, between: 99, breaks: 'yes', every: 1, rest: 1000 }),
    { work: 10, between: 30, breaks: false, every: 2, rest: 120 }, 'only a real true switches the breaks on');
  assert.deepStrictEqual(T.normalizeTiming(null), T.DEFAULT_TIMING);
  assert.deepStrictEqual(T.normalizeTiming({ breaks: true }), { ...T.DEFAULT_TIMING, breaks: true });
});

check('the new settings exist in DEFAULT_SETTINGS with the contract defaults', () => {
  assert.strictEqual(DEFAULT_SETTINGS.guideWorkSeconds, 45);
  assert.strictEqual(DEFAULT_SETTINGS.guideBetweenSeconds, 10);
  assert.strictEqual(DEFAULT_SETTINGS.guideBreaks, false);
  assert.strictEqual(DEFAULT_SETTINGS.guideBreakEvery, 6);
  assert.strictEqual(DEFAULT_SETTINGS.guideBreakSeconds, 30);
  assert.strictEqual(DEFAULT_SETTINGS.guideBy, 'minutes');
  assert.strictEqual(DEFAULT_SETTINGS.guideRounds, 3);
  assert.strictEqual(DEFAULT_SETTINGS.guideRestSeconds, 60, 'the reps-mode rest between sets keeps its own setting');
});

check('timingFromSettings reads the saved keys, repairs a bad one, and falls back to the defaults on an empty object', () => {
  assert.deepStrictEqual(T.timingFromSettings({}), T.DEFAULT_TIMING);
  assert.deepStrictEqual(T.timingFromSettings(DEFAULT_SETTINGS), T.DEFAULT_TIMING);
  assert.deepStrictEqual(T.timingFromSettings({ guideWorkSeconds: 30, guideBetweenSeconds: 15, guideBreaks: true, guideBreakEvery: 4, guideBreakSeconds: 40 }),
    { work: 30, between: 15, breaks: true, every: 4, rest: 40 });
  assert.strictEqual(T.timingFromSettings({ guideWorkSeconds: 'x' }).work, 45);
  assert.strictEqual(T.timingFromSettings({ guideWorkSeconds: 4000 }).work, 180);
  assert.deepStrictEqual(T.timingFromSettings(undefined), T.DEFAULT_TIMING);
});

check('settingsPatch is the exact inverse: only the five keys, round-trips', () => {
  const t = { work: 20, between: 5, breaks: true, every: 3, rest: 60 };
  const p = T.settingsPatch(t);
  assert.deepStrictEqual(Object.keys(p).sort(), ['guideBreakEvery', 'guideBreakSeconds', 'guideBreaks', 'guideBetweenSeconds', 'guideWorkSeconds'].sort());
  assert.deepStrictEqual(T.timingFromSettings(p), t);
  assert.deepStrictEqual(T.settingsPatch({ work: 3 }).guideWorkSeconds, 10, 'the patch is normalised too');
});

check('the schedule builder\'s config keys', () => {
  assert.deepStrictEqual(T.timingToConfig({ work: 20, between: 5, breaks: true, every: 3, rest: 60 }),
    { workSeconds: 20, transitionSeconds: 5, restBreaks: true, restEvery: 3, restSeconds: 60 });
  assert.deepStrictEqual(T.timingFromConfig({ workSeconds: 20, transitionSeconds: 5, restBreaks: true, restEvery: 3, restSeconds: 60 }),
    { work: 20, between: 5, breaks: true, every: 3, rest: 60 });
  assert.deepStrictEqual(T.timingFromConfig({}), T.DEFAULT_TIMING, 'a config that names none reads as the defaults');
});

check('quick set-ups only fill Work and Between; one shows selected while the values match', () => {
  assert.deepStrictEqual(T.PRESETS.map(p => [p.label, p.work, p.between]), [['30s on · 15s off', 30, 15], ['20s on · 10s off', 20, 10]]);
  const base = { ...T.DEFAULT_TIMING, breaks: true, every: 9, rest: 75 };
  const hiit = T.applyPreset(base, T.PRESETS[0].id);
  assert.deepStrictEqual(hiit, { ...base, work: 30, between: 15 }, 'nothing else is touched, rest breaks included');
  assert.strictEqual(T.selectedPreset(hiit), T.PRESETS[0].id);
  assert.strictEqual(T.selectedPreset(T.stepField(hiit, 'work', 1)), null, 'stepping Work off the set-up deselects it');
  assert.strictEqual(T.selectedPreset(T.stepField(hiit, 'between', -1)), null);
  assert.deepStrictEqual(T.applyPreset(T.DEFAULT_TIMING, T.PRESETS[0].id), { ...T.DEFAULT_TIMING, work: 30, between: 15 }, 'rest breaks stay off when they were off');
  const tab = T.applyPreset(hiit, T.PRESETS[1].id);
  assert.strictEqual(T.selectedPreset(tab), T.PRESETS[1].id);
  assert.strictEqual(T.selectedPreset(T.DEFAULT_TIMING), null, '45 / 10 is no quick set-up');
  assert.strictEqual(T.selectedPreset({ ...hiit, every: 12, rest: 90, breaks: true }), T.PRESETS[0].id, 'rest settings do not matter to the match');
  assert.deepStrictEqual(T.applyPreset(base, 'nope'), base, 'an unknown id changes nothing');
});

check('reset is 45 / 10 / rest breaks off; the rest fields go back to 6 and 30 too', () => {
  assert.deepStrictEqual(T.resetTiming(), { work: 45, between: 10, breaks: false, every: 6, rest: 30 });
  assert.notStrictEqual(T.resetTiming(), T.DEFAULT_TIMING, 'a copy, so a caller cannot change the defaults');
});

check('rhythmLabel: the button on the pre-start screen', () => {
  assert.strictEqual(T.rhythmLabel(T.DEFAULT_TIMING, true), '45s · 10s');
  assert.strictEqual(T.rhythmLabel({ ...T.DEFAULT_TIMING, breaks: true }, true), '45s · 10s · rest 30s every 6');
  assert.strictEqual(T.rhythmLabel({ ...T.DEFAULT_TIMING, work: 90, between: 0 }, true), '90s · 0s');
  assert.strictEqual(T.rhythmLabel(T.DEFAULT_TIMING, false), '45s · off', 'with Transitions off there is no between');
  assert.strictEqual(T.rhythmLabel({ ...T.DEFAULT_TIMING, breaks: true, rest: 120, every: 12 }, false), '45s · off · rest 120s every 12');
});

check('rounds: the clamp and the saved choice', () => {
  assert.strictEqual(T.clampRounds(0), 1);
  assert.strictEqual(T.clampRounds(25), 20);
  assert.strictEqual(T.clampRounds('x'), 3, 'garbage is the default');
  assert.strictEqual(T.clampRounds(4.6), 5);
  assert.strictEqual(T.byFromSettings({ guideBy: 'rounds' }), 'rounds');
  assert.strictEqual(T.byFromSettings({ guideBy: 'minutes' }), 'minutes');
  assert.strictEqual(T.byFromSettings({ guideBy: 'weeks' }), 'minutes');
  assert.strictEqual(T.byFromSettings({}), 'minutes');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok   ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name}\n  ${e.message}`); }
}
if (failed) { console.log(`${failed} of ${checks.length} failed`); process.exit(1); }
console.log(`timing settings OK (${checks.length} checks)`);
