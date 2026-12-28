'use strict';
/* THE TIMING SETTINGS OF A TIMED CIRCUIT, KEPT PURE (refinement 5a, Dec 2026).

   How long one exercise runs, the breather between two of them, and a longer rest every so often were fixed in code (45 s,
   10 s, none). They are the user's now, and this module is where the rules for them live so they test without a DOM:

     - the ranges and steps of every field, and the one clamp that snaps a value to them (so a hand-edited data.json cannot
       put a figure on screen that the schedule would refuse);
     - the quick set-ups, which only fill Work and Between;
     - how the values travel: the shared settings (src/constants.js DEFAULT_SETTINGS guide*), the sheet's own copy, and the
       config src/timed-plan.js builds a schedule from;
     - the mid-workout rebuild (applyAhead) and the draft trim that goes with it.

   A TIMING is {work, between, breaks, every, rest}: seconds on, seconds between, rest breaks on/off, rest after every N
   exercises, rest seconds. Nothing here reads the DOM, the clock or ctx. */

const { buildSchedule } = require('./timed-plan');

/* min / max / step per field. `every` and `rounds` are counts; the rest are seconds. */
const RANGES = {
  work: { min: 10, max: 180, step: 5 },
  between: { min: 0, max: 30, step: 5 },
  every: { min: 2, max: 30, step: 1 },
  rest: { min: 10, max: 120, step: 5 },
  rounds: { min: 1, max: 20, step: 1 },
};
const FIELD_DEFAULTS = { work: 45, between: 10, every: 6, rest: 30, rounds: 3 };

const DEFAULT_TIMING = Object.freeze({ work: 45, between: 10, breaks: false, every: 6, rest: 30 });

/* The nearest allowed value: snapped to the step grid (counted from the minimum), then held inside the range. Anything that is
   not a finite number is the field's default - never NaN, never undefined. */
function clampField(field, n) {
  const range = RANGES[field];
  const v = typeof n === 'string' ? parseFloat(n) : n;
  if (typeof v !== 'number' || !Number.isFinite(v)) return FIELD_DEFAULTS[field];
  const snapped = range.min + Math.round((v - range.min) / range.step) * range.step;
  return Math.min(range.max, Math.max(range.min, snapped));
}

function normalizeTiming(t) {
  const x = t || {};
  return {
    work: clampField('work', x.work),
    between: clampField('between', x.between),
    breaks: x.breaks === true,
    every: clampField('every', x.every),
    rest: clampField('rest', x.rest),
  };
}

const resetTiming = () => ({ work: 45, between: 10, breaks: false, every: 6, rest: 30 });

/* One step of a stepper, either way; the other fields and the input are left alone. */
function stepField(timing, field, dir) {
  const cur = clampField(field, timing[field]);
  const next = clampField(field, cur + (dir < 0 ? -1 : 1) * RANGES[field].step);
  return Object.assign({}, timing, { [field]: next });
}

/* False exactly at the ends: the stepper's button is disabled there. */
function canStep(timing, field, dir) {
  const cur = clampField(field, timing[field]);
  return clampField(field, cur + (dir < 0 ? -1 : 1) * RANGES[field].step) !== cur;
}

/* QUICK SET-UPS. They fill Work and Between and nothing else; nothing extra is stored, so one is "selected" only while the
   two values match it. */
const PRESETS = [
  { id: 'on30-off15', label: '30s on · 15s off', work: 30, between: 15 },
  { id: 'on20-off10', label: '20s on · 10s off', work: 20, between: 10 },
];

function applyPreset(timing, id) {
  const p = PRESETS.find(x => x.id === id);
  return p ? Object.assign({}, timing, { work: p.work, between: p.between }) : timing;
}

function selectedPreset(timing) {
  const p = PRESETS.find(x => x.work === timing.work && x.between === timing.between);
  return p ? p.id : null;
}

const sameTiming = (a, b) => ['work', 'between', 'breaks', 'every', 'rest'].every(k => a[k] === b[k]);

/* ---------- how the values travel ---------- */

/* The shared defaults (data.json), read through the clamp. */
function timingFromSettings(settings) {
  const s = settings || {};
  return normalizeTiming({
    work: s.guideWorkSeconds, between: s.guideBetweenSeconds, breaks: s.guideBreaks, every: s.guideBreakEvery, rest: s.guideBreakSeconds,
  });
}

/* ...and the way back: exactly the five keys, normalised. */
function settingsPatch(timing) {
  const t = normalizeTiming(timing);
  return {
    guideWorkSeconds: t.work, guideBetweenSeconds: t.between, guideBreaks: t.breaks, guideBreakEvery: t.every, guideBreakSeconds: t.rest,
  };
}

/* The config src/timed-plan.js builds a schedule from. */
function timingToConfig(timing) {
  const t = normalizeTiming(timing);
  return { workSeconds: t.work, transitionSeconds: t.between, restBreaks: t.breaks, restEvery: t.every, restSeconds: t.rest };
}

function timingFromConfig(config) {
  const c = config || {};
  return normalizeTiming({ work: c.workSeconds, between: c.transitionSeconds, breaks: c.restBreaks, every: c.restEvery, rest: c.restSeconds });
}

/* The pre-start screen's button: "45s · 10s", plus " · rest 30s every 6" when rest breaks are on. With the Transitions
   switch off there is no between, and it says so rather than quoting a length nothing will use. */
function rhythmLabel(timing, transitionsOn) {
  const t = normalizeTiming(timing);
  const between = transitionsOn === false ? 'off' : `${t.between}s`;
  return `${t.work}s · ${between}${t.breaks ? ` · rest ${t.rest}s every ${t.every}` : ''}`;
}

/* Spoken for the button: the same facts in words. */
function rhythmSpoken(timing, transitionsOn) {
  const t = normalizeTiming(timing);
  const between = transitionsOn === false ? 'no pause between exercises' : `${t.between} seconds between`;
  return `${t.work} seconds work, ${between}${t.breaks ? `, rest ${t.rest} seconds every ${t.every} exercises` : ''}`;
}

/* ---------- minutes or rounds ---------- */

const clampRounds = n => clampField('rounds', n);
const byFromSettings = s => (s && s.guideBy === 'rounds' ? 'rounds' : 'minutes');

/* ---------- changing the timing mid-workout ---------- */

/* The furthest interval this session has been on. Previous steps back without un-playing anything, so "after the current
   one" must mean after the furthest one reached, or Apply could rewrite an interval that was already played. */
function reachedIndex(tp) {
  const t = tp || {};
  let m = Number.isInteger(t.index) && t.index > 0 ? t.index : 0;
  if (Number.isInteger(t.maxIndex) && t.maxIndex > m) m = t.maxIndex;
  for (const key of Object.keys(t.completed || {})) if (Number(key) > m) m = Number(key);
  for (const key of Object.keys(t.given || {})) if (Number(key) > m) m = Number(key);
  return m;
}

/* A NEW schedule: every interval up to and including `reached` exactly as it was, everything after it rebuilt with `timing`.

   It is the schedule builder carrying on from a frozen prefix (timed-plan's `prefix` config), so the workout still lasts the time
   it was asked for (the clock left is spent on the new rhythm), the exercise and the round pick up where the prefix stopped, and
   the numbering of every exercise's sets continues from what was played. The prefix lives in the new schedule's config, which
   is what lets a later skip rebuild the tail again without touching the past. The schedule it was given is not changed.

   The warm-up and the lead-in are not timing: when the interval in play is still inside them, the rest of them is kept too.
   A cool-down in play leaves nothing to rebuild. A continuous run has no work length to change and is returned as it is. */
function applyAhead(schedule, reached, timing) {
  if (!schedule || !schedule.source || schedule.continuous) return schedule;
  const ivs = schedule.intervals;
  if (!ivs.length) return schedule;
  let keep = Math.min(Math.max(0, Math.round(Number(reached)) || 0), ivs.length - 1);
  /* Nor is a two-sided set split: its switch and right side are kept with the left. */
  while (keep + 1 < ivs.length && (ivs[keep + 1].kind === 'warmup' || (ivs[keep + 1].kind === 'transition' && ivs[keep + 1].leadIn)
    || ivs[keep + 1].kind === 'switch' || ivs[keep + 1].side === 'right')) keep++;
  const config = Object.assign({}, schedule.source.config, timingToConfig(timing), { prefix: ivs.slice(0, keep + 1) });
  return buildSchedule(schedule.source.items, config);
}

/* After a rebuild the draft may hold sets the new schedule no longer plays (longer exercises, fewer of them). Trailing sets that
   were never touched, ticked, skipped or put aside are dropped; anything the user did is kept, and so is everything up to it.
   A run keeps its one row. Never adds sets (page-log growToSchedule does that). */
function trimToSchedule(draft, setsPerEntry) {
  ((draft && draft.entries) || []).forEach((entry, i) => {
    if (entry.distance || !entry.sets) return;
    const want = Number.isFinite(setsPerEntry && setsPerEntry[i]) ? setsPerEntry[i] : entry.sets.length;
    while (entry.sets.length > want) {
      const set = entry.sets[entry.sets.length - 1];
      if (!set || set.done || set.touched || set.skipped === true || set.parked) break;
      entry.sets.pop();
    }
  });
  return draft;
}

module.exports = {
  RANGES, DEFAULT_TIMING, PRESETS,
  clampField, normalizeTiming, resetTiming, stepField, canStep, applyPreset, selectedPreset, sameTiming,
  timingFromSettings, settingsPatch, timingToConfig, timingFromConfig, rhythmLabel, rhythmSpoken,
  clampRounds, byFromSettings, reachedIndex, applyAhead, trimToSchedule,
};
