'use strict';
/* THE WEIGHT UNIT (issue #29). Pure — no DOM, no obsidian import.

   One setting, `weightUnit`: 'kg' (the default, so nothing changes for anyone
   who never touches it) or 'lb'. It is the unit LIFTED weights are entered and
   shown in. Body weight, BMI and the Body Log stay in kilograms (Ruan, 13 Dec
   2026: "Lifted weights only").

   A SAVED NOTE IS NEVER REWRITTEN: its table header says which unit its weights
   were written in, and it keeps both. But 200 lb is not more than 100 kg, so the
   notes are READ into the unit of the setting (readWorkout, once, in
   data.loadAll) and every best, total, recap and record downstream compares one
   unit with itself (audit 22 Dec 2026). Up to then switching only relabelled.
   The internal key stays `weight_kg` everywhere (draft store, records, the
   table's column key): it is a name, not a promise about the unit.

   Every conversion in the plugin is here. The other one: a plan target written in
   the other unit ("@ 20kg" for a pounds lifter) pre-fills the weight box converted
   to the lifter's unit (Ruan: "Convert it to my unit"), and the aim text beside it
   shows both, so it is never silent. The plan itself is never rewritten. */

const { WORKOUT_COLUMNS } = require('./constants');
const { targetWeightOf, TARGET_WEIGHT } = require('./plan-parse');
const { num, workoutDate } = require('./stats');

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

/* A figure in kg with no rounding, to compare two weights and never to show one. */
const inKg = (value, unit) => (norm(unit) === 'lb' ? value / LB_PER_KG : value);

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

/* ---- saved notes, read in one unit ---- */

/* Rows with their weight in `to`: copies, to one decimal, so the figure shown is
   the figure compared. A cell that is not a number is left as it is. */
function rowsInUnit(rows, from, to) {
  const a = norm(from), b = norm(to);
  if (a === b) return rows || [];
  return (rows || []).map(r => {
    const w = num(r && r.weight_kg);
    if (w === null) return r;
    return Object.assign({}, r, { weight_kg: String(Math.round((a === 'kg' ? w * LB_PER_KG : w / LB_PER_KG) * 10) / 10) });
  });
}

/* A loaded workout, tagged and read in `unit`. `weightUnit` is what its header
   says (null when it names none: then its numbers are taken as they are).
   `savedRows` - the note's own cells - is there only when `rows` are converted;
   anything that writes the note back must start from ownRows. */
function readWorkout(w, noteUnit, unit) {
  const out = Object.assign({}, w, { weightUnit: noteUnit || null });
  if (!noteUnit || noteUnit === norm(unit)) return out;
  return Object.assign(out, { rows: rowsInUnit(w.rows, noteUnit, unit), savedRows: w.rows || [] });
}
const ownRows = w => (w && (w.savedRows || w.rows)) || [];

/* Workouts already read in `from`, read in `to` instead - from the notes' own
   cells where they have them, so 135 lb is 135 and not 134.9. A note whose header
   names no unit (weightUnit null) is taken as it is, as readWorkout does. */
function workoutsIn(workouts, from, to) {
  if (norm(from) === norm(to)) return workouts;
  return (workouts || []).map(w => {
    const own = Object.assign({}, w, { rows: ownRows(w) });
    delete own.savedRows;
    return readWorkout(own, w.weightUnit === undefined ? norm(from) : w.weightUnit, to);
  });
}

/* The weight of `row` (one of w.rows) as a PREFILL, or '' for none. A converted one
   is rounded to the plate step (convertWeight): 220 lb can be loaded, 220.5 cannot. */
function lastWeight(w, row) {
  const shown = String((row && row.weight_kg) ?? '').trim();
  if (!shown || !w.savedRows) return shown;
  const own = num((w.savedRows[w.rows.indexOf(row)] || {}).weight_kg);
  return own === null ? shown : String(convertWeight(own, w.weightUnit, w.weightUnit === 'kg' ? 'lb' : 'kg'));
}

/* The unit a weight goal's target is in. `weight_unit` in the note says; a goal
   made before that key existed was typed in the unit in use when it was created:
   the last session on or before that day says which, else the first one after, else
   the setting. `workouts` are in date order (loadAll). */
function goalWeightUnit(fm, created, workouts, unit) {
  const said = String((fm && fm.weight_unit) || '').trim().toLowerCase();
  if (said === 'kg' || said === 'lb') return said;
  let found = null;
  for (const w of workouts || []) {
    const d = workoutDate(w);
    if (!w.weightUnit || !d || !(w.rows || []).some(r => num(r.weight_kg) !== null)) continue;
    if (found && created && d > created) break;
    if (!found || created) found = w.weightUnit;
  }
  return found || norm(unit);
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
  inKg, LB_PER_KG, WEIGHT_UNITS, weightUnit, unitLabel, unitWord, weightStep, weightHeader, weightText,
  workoutColumns, tableWeightUnit, convertWeight, targetWeightIn, aimText, readWorkout, ownRows, workoutsIn, lastWeight, goalWeightUnit,
};
