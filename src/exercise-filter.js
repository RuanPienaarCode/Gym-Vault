'use strict';
/* THE EXERCISE LIBRARY'S FILTERING, GROUPING AND WORDING. Pure: no DOM, no obsidian import, so a bare-node test can
   drive every rule (tests/exercise-filter-logic.test.cjs, tests/exercise-group-order.test.cjs).

   WHAT CAN BE FILTERED is only what an exercise note really holds: `type` (the four EXERCISE_TYPES), `muscles` (the
   twelve MUSCLE_GROUPS), `equipment` (free text; the keys equipment.js labels, and Other for everything else) and
   `unit` (reps | seconds | kg | km). Notes carry no level, stance, impact or noise, so nothing here filters on them.

   FILTER STATE is { type: [], muscle: [], kit: [], unit: [] }: arrays of chosen keys. Within one group the chosen keys
   are OR; across groups they are AND; an empty group does not constrain. It is held in ctx.state, which is what has
   always kept the page's filters alive across leaving and coming back in one session.

   KIT. An exercise can need several things ("bar, kettlebell"), so it has a SET of kit keys. A value that is none of
   the seven labelled keys ("trail or road", "sandbag") is Other, and so is an exercise with no equipment written at
   all: otherwise it could never be reached by any kit tile. `none` means the same as `bodyweight` (equipment.js
   treats both as nothing to carry) so it is that tile.

   ORDER (stated, and stable): groups follow MUSCLE_GROUPS in constants.js, an exercise sits under its FIRST muscle
   only, and one with no muscle (or a first muscle outside the twelve) goes in a last group named Other. Rows in a
   group are A-Z by name, case ignored, digits by value, ties by path. While a name search is typed the result is one
   flat A-Z list with no group headers. */

const { EXERCISE_TYPES, MUSCLE_GROUPS } = require('./constants');
const { labelFor } = require('./equipment');

const GROUPS = [
  { key: 'type', label: 'Type' },
  { key: 'muscle', label: 'Focus' },
  { key: 'kit', label: 'Kit' },
  { key: 'unit', label: 'Counted in' },
];
const GROUP_KEYS = GROUPS.map(g => g.key);

const OTHER = 'other';
/* The order the sheet lays the tiles out in; labels come from equipment.js so the list, the exercise page and the
   Plans filter all say "Pull-up bar" the same way. */
const KIT_KEYS = ['bar', 'bodyweight', 'dumbbells', 'kettlebell', 'box', 'band', 'bench'];
const UNITS = [['reps', 'Reps'], ['seconds', 'Time'], ['kg', 'Weight'], ['km', 'Distance']];

const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const listOf = v => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]);
const key = v => String(v === undefined || v === null ? '' : v).trim().toLowerCase();

const typeOptions = () => EXERCISE_TYPES.map(k => ({ key: k, label: cap(k) }));
const muscleOptions = () => MUSCLE_GROUPS.map(k => ({ key: k, label: cap(k) }));
const kitOptions = () => KIT_KEYS.map(k => ({ key: k, label: labelFor(k) })).concat([{ key: OTHER, label: 'Other' }]);
const unitOptions = () => UNITS.map(([k, label]) => ({ key: k, label }));
const OPTIONS = { type: typeOptions, muscle: muscleOptions, kit: kitOptions, unit: unitOptions };

const emptyFilters = () => ({ type: [], muscle: [], kit: [], unit: [] });

/* Whatever was stored, as a well-formed filter set. */
function tidy(f) {
  const out = emptyFilters();
  if (!f || typeof f !== 'object') return out;
  for (const g of GROUP_KEYS) out[g] = listOf(f[g]).filter(v => typeof v === 'string' && v);
  return out;
}

/* A copy with `value` switched on or off in `group`. Never mutates its argument. */
function toggleValue(filters, group, value) {
  const out = tidy(filters);
  if (!out[group]) return out;
  out[group] = out[group].includes(value) ? out[group].filter(v => v !== value) : out[group].concat(value);
  return out;
}

const activeCount = filters => { const f = tidy(filters); return GROUP_KEYS.reduce((n, g) => n + f[g].length, 0); };
const badgeText = filters => { const n = activeCount(filters); return n ? String(n) : ''; };

/* ---- what a note says ---- */
const typeOf = ex => key(ex && ex.fm && ex.fm.type) || 'strength';
const unitOf = ex => key(ex && ex.fm && ex.fm.unit) || 'reps';
const musclesOf = ex => listOf(ex && ex.fm && ex.fm.muscles).map(key).filter(Boolean);
const mainMuscleOf = ex => {
  const first = musclesOf(ex)[0];
  return first && MUSCLE_GROUPS.includes(first) ? first : OTHER;
};
function kitKeysOf(ex) {
  const raw = ex && ex.fm ? ex.fm.equipment : '';
  const parts = Array.isArray(raw) ? raw : String(raw === undefined || raw === null ? '' : raw).split(',');
  const out = [];
  for (const part of parts) {
    let k = key(part);
    if (!k) continue;
    if (k === 'none') k = 'bodyweight';
    k = KIT_KEYS.includes(k) ? k : OTHER;
    if (!out.includes(k)) out.push(k);
  }
  return out.length ? out : [OTHER];
}

/* The kit as the note words it, for the row's grey line: "Pull-up bar, Kettlebell", "Trail or road". Known keys get
   equipment.js's label, anything else is title-cased as written; "bodyweight" is named (it is a tile you can filter by).
   Empty when the note says nothing. */
function kitLabelsOf(ex) {
  const raw = ex && ex.fm ? ex.fm.equipment : '';
  const parts = Array.isArray(raw) ? raw : String(raw === undefined || raw === null ? '' : raw).split(',');
  const out = [];
  for (const part of parts) {
    const k = key(part);
    if (!k) continue;
    const label = labelFor(k);
    if (!out.includes(label)) out.push(label);
  }
  return out;
}

/* `filters` is expected tidy (the page tidies once, not once per row). */
function matches(ex, filters, q) {
  const needle = String(q || '').trim().toLowerCase();
  if (needle && !String(ex.name || '').toLowerCase().includes(needle)) return false;
  const f = filters || emptyFilters();
  if (f.type && f.type.length && !f.type.includes(typeOf(ex))) return false;
  if (f.muscle && f.muscle.length && !musclesOf(ex).some(m => f.muscle.includes(m))) return false;
  if (f.kit && f.kit.length && !kitKeysOf(ex).some(k => f.kit.includes(k))) return false;
  if (f.unit && f.unit.length && !f.unit.includes(unitOf(ex))) return false;
  return true;
}

const byName = (a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' })
  || (String(a.file && a.file.path) < String(b.file && b.file.path) ? -1 : String(a.file && a.file.path) > String(b.file && b.file.path) ? 1 : 0);

/* The list the page draws. { total, shown, flat, groups: [{ key, label, count, rows }] }. */
function listModel(exercises, filters, q) {
  const all = exercises || [];
  const f = tidy(filters);
  const hit = all.filter(ex => matches(ex, f, q)).sort(byName);
  const base = { total: all.length, shown: hit.length };
  if (String(q || '').trim()) {
    return Object.assign(base, { flat: true, groups: hit.length ? [{ key: '', label: '', count: hit.length, rows: hit }] : [] });
  }
  const buckets = new Map();
  for (const ex of hit) {
    const k = mainMuscleOf(ex);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(ex);
  }
  const groups = [];
  for (const k of MUSCLE_GROUPS.concat(OTHER)) {
    const rows = buckets.get(k);
    if (rows && rows.length) groups.push({ key: k, label: cap(k), count: rows.length, rows });
  }
  return Object.assign(base, { flat: false, groups });
}

/* ---- wording ---- */
const noun = n => (n === 1 ? 'exercise' : 'exercises');
/* "42 exercises", or "3 of 42 exercises" once anything narrows it. The noun follows the whole library (it is the
   thing being counted), so a library of one reads "1 exercise" and "0 of 1 exercise". */
const countLine = (shown, total) => (shown === total ? `${total} ${noun(total)}` : `${shown} of ${total} ${noun(total)}`);
const applyLabel = n => (n > 0 ? `Show ${n} ${noun(n)}` : 'No exercises match');
/* "Strength, Back, Dumbbells": the chosen labels in sheet order, for the line under the search. */
function summaryText(filters) {
  const f = tidy(filters);
  const names = [];
  for (const g of GROUP_KEYS) {
    for (const o of OPTIONS[g]()) if (f[g].includes(o.key)) names.push(o.label);
  }
  return names.join(', ');
}

module.exports = {
  GROUPS, OTHER, KIT_KEYS, OPTIONS,
  typeOptions, muscleOptions, kitOptions, unitOptions,
  emptyFilters, tidy, toggleValue, activeCount, badgeText,
  typeOf, unitOf, musclesOf, mainMuscleOf, kitKeysOf, kitLabelsOf, cap,
  matches, listModel, countLine, applyLabel, summaryText,
};
