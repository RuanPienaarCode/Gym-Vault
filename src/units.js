'use strict';
/* THE WEIGHT UNIT (issue #29). Pure — no DOM, no obsidian import.

   One setting, `weightUnit`: 'kg' (the default, so nothing changes for anyone
   who never touches it) or 'lb'. It is the unit LIFTED weights are entered and
   shown in. Body weight, BMI and the Body Log stay in kilograms (Ruan, 13 Dec
   2026: "Lifted weights only").

   Logged numbers are NEVER converted. A set logged as 100 stays 100; switching
   the setting relabels, it does not multiply. The internal key stays
   `weight_kg` everywhere (draft store, records, the table's column key): it is
   a name, not a promise about the unit.

   The ONE conversion in the plugin is here: a plan target written in the other
   unit ("@ 20kg" for a pounds lifter) pre-fills the weight box converted to the
   lifter's unit (Ruan: "Convert it to my unit"), and the aim text beside it
   shows both, so it is never silent. The plan itself is never rewritten. */

const { WORKOUT_COLUMNS } = require('./constants');
const { targetWeightOf, TARGET_WEIGHT } = require('./plan-parse');

/* Pounds in one kilogram. The only place the factor is written. */
const LB_PER_KG = 2.2046226218;

/* [key, label] for the settings dropdown, in its order. */
const WEIGHT_UNITS = [['kg', 'Kilograms (kg)'], ['lb', 'Pounds (lb)']];

const WORDS = { kg: 'kilograms', lb: 'pounds' };
/* The smallest jump that exists on the floor: a 1.25 kg plate a side, or a
   2.5 lb plate a side. The stepper moves by it and a converted target rounds
   to it. */
const STEPS = { kg: 2.5, lb: 5 };

/* Anything that is not exactly 'lb' is kg: a missing key, an older settings
   file, a hand edit. */
const norm = unit => (unit === 'lb' ? 'lb' : 'kg');

function weightUnit(settings) {
  return norm(settings && settings.weightUnit);
}

const unitLabel = unit => norm(unit);
const unitWord = unit => WORDS[norm(unit)];
const weightStep = unit => STEPS[norm(unit)];
const weightHeader = unit => `Weight (${norm(unit)})`;
/* A lifted weight as text: "100 kg", "100 lb". The number is the one given. */
const weightText = (value, unit) => `${value} ${norm(unit)}`;

/* The workout table's columns as a note in `unit` is WRITTEN: only the weight
   column's header label changes. kg is WORKOUT_COLUMNS itself, so a kg note is
   byte for byte what it always was. */
const LB_COLUMNS = WORKOUT_COLUMNS.map(c => (c.key === 'weight_kg' ? { ...c, label: weightHeader('lb') } : c));
function workoutColumns(unit) {
  return norm(unit) === 'lb' ? LB_COLUMNS : WORKOUT_COLUMNS;
}

/* Which unit a workout table's header says its weights were written in:
   'kg' | 'lb', or null when no header cell names one. An edit keeps the
   note's own header, so an old kg note stays a kg note. */
function tableWeightUnit(header) {
  if (!Array.isArray(header)) return null;
  for (const cell of header) {
    const m = /^\s*weight\s*\(\s*(kg|lb)\s*\)\s*$/i.exec(String(cell == null ? '' : cell));
    if (m) return m[1].toLowerCase();
  }
  return null;
}

/* Round to the nearest multiple of `step`, clearing float dust (0.1 + 0.2). */
const roundTo = (v, step) => Math.round(Math.round(v / step) * step * 100) / 100;

/* A weight from one unit into another, for a PREFILL only. The same unit is the
   number as written, never re-rounded. Otherwise it is converted and rounded to
   the nearest step of the unit it lands in (5 lb, 2.5 kg). A positive weight
   never rounds to 0: then it is the nearest 0.5, and never under 0.5. */
function convertWeight(value, from, to) {
  const v = Number(value);
  if (!Number.isFinite(v)) return null;
  const a = norm(from), b = norm(to);
  if (a === b) return v;
  const raw = a === 'kg' ? v * LB_PER_KG : v / LB_PER_KG;
  const stepped = roundTo(raw, STEPS[b]);
  if (stepped > 0 || raw <= 0) return stepped;
  return Math.max(0.5, roundTo(raw, 0.5));
}

/* What a plan target puts in the weight box, in the lifter's unit, or null
   when the target names no weight. */
function targetWeightIn(target, unit) {
  const w = targetWeightOf(target);
  return w ? convertWeight(w.value, w.unit, unit) : null;
}

/* The target as written, with the converted figure right after its weight when
   the target is in the other unit: "8-12 @ 20kg" -> "8-12 @ 20kg ≈ 45 lb".
   Unchanged when the units match or there is no weight. "≈ 45 lb" is held
   together with no-break spaces, so a narrow line wraps before the ≈ and never
   strands a figure without its unit. */
function aimText(target, unit) {
  const text = String(target == null ? '' : target);
  const w = targetWeightOf(text);
  if (!w || w.unit === norm(unit)) return text;
  const m = text.match(TARGET_WEIGHT);
  const at = m.index + m[0].length;
  return `${text.slice(0, at)} ≈\u00a0${convertWeight(w.value, w.unit, unit)}\u00a0${unitLabel(unit)}${text.slice(at)}`;
}

module.exports = {
  LB_PER_KG, WEIGHT_UNITS, weightUnit, unitLabel, unitWord, weightStep, weightHeader, weightText,
  workoutColumns, tableWeightUnit, convertWeight, targetWeightIn, aimText,
};
