'use strict';
/* THE WORKOUT BUILDER'S RULES, PURE (refinement 5d). No DOM, no obsidian import, so a bare-node test drives every rule.

   Two things live here:

   - DUPLICATE THIS PLAN: what a copy is called and what its frontmatter says (copyName, duplicateFm).
   - THE BUILDER: the tray of chosen exercises, each exercise's dose, and the exact Markdown that is written to a plan
     note (added in the builder's own section below).

   The plan grammar is plan-parse.js's and does not change here: a day is `## <name> (<weekday>)` and a line is
   `- <exercise> | <sets> x <target>`. Whatever this module writes parses back through plan-parse.js to what was built. */

const { isPaused, serializePlanBody, parsePlanBody } = require('./plan-parse');
const { parseFrontmatter } = require('./markdown');
const { WEEKDAYS } = require('./constants');
const { sameName } = require('./stats');
const { unitOf } = require('./exercise-filter');

/* The longest file name data.js safeName keeps (it cuts at 200). A copy's name is cut so " copy 12" still fits: cut after
   the suffix, a long name would collapse back onto the original's own file name. */
const NAME_CAP = 200;

/* "Plan copy", then "Plan copy 2", "Plan copy 3" ... (n counts from 1). */
function copyName(name, n) {
  const suffix = n > 1 ? ` copy ${n}` : ' copy';
  const base = String(name === undefined || name === null ? '' : name).slice(0, NAME_CAP - suffix.length).trim();
  return `${base}${suffix}`;
}

/* The frontmatter of a copy, from the original's. The copy is never a second main plan: it arrives switched off in
   the way the library install (data.js installPlan) already writes a plan that must not take over Today. An ordinary
   plan gets `active: false`; a plan that runs alongside the active one (parallel) or fills its empty days (fallback)
   ignores `active`, so it gets `paused: true` and no `active` line. Whether a plan is alongside is asked of
   plan-parse.isPaused, the one rule, on a copy of the keys that says `paused: true`.

   Dropped: `favourite` (a copy is not starred), `source` (it names the library entry the ORIGINAL came from, and Browse
   would open the copy for it), `name` (the file name carries it). Every other key stays, unmodelled lines and key order
   included: the object is a spread of the parsed one, which carries markdown.js's layout. Returns a new object. */
function duplicateFm(fm) {
  const src = fm || {};
  const next = { ...src };
  delete next.favourite;
  delete next.source;
  delete next.name;
  if (isPaused({ fm: { ...src, paused: true } })) { delete next.active; next.paused = true; } else next.active = false;
  return next;
}


/* ======================= THE BUILDER ======================= */

/* ---- the dose ----
   An ENTRY is one chosen exercise and its dose:
     { name, unit, sets, kind: 'reps' | 'seconds' | 'free', reps: {from, to}, secs: {from, to}, free }
   All three targets are held at once, so switching Reps / Seconds / Free text never loses what was set in another; `kind`
   says which one is written. Every function here returns a NEW entry (or tray) and never changes its argument. */
const SETS_MIN = 1, SETS_MAX = 10;
const REPS_MIN = 1, REPS_MAX = 99;
const SECS_STEP = 5, SECS_MIN = 5, SECS_MAX = 600;
const KINDS = ['reps', 'seconds', 'free'];

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const nameOf = ex => String(ex && ex.name !== undefined && ex.name !== null ? ex.name : '').trim();

/* Where a new entry starts, from the exercise's own unit (exercise-filter.unitOf: a note with no unit is reps). The code has
   no per-exercise default dose, so these are the builder's: reps and kg 3 x 8-12 (a weight is typed in Free text:
   `10 @ 16kg`), seconds 3 x 30s, km 1 x 1km. */
function newEntry(ex) {
  const unit = unitOf(ex);
  const base = { name: nameOf(ex), unit, sets: 3, kind: 'reps', reps: { from: 8, to: 12 }, secs: { from: 30, to: 30 }, free: '' };
  if (unit === 'seconds') return { ...base, kind: 'seconds' };
  if (unit === 'km') return { ...base, sets: 1, kind: 'free', free: '1km' };
  return base;
}

function setSets(entry, n) {
  const v = Math.trunc(Number(n));
  return Number.isFinite(v) ? { ...entry, sets: clamp(v, SETS_MIN, SETS_MAX) } : entry;
}

/* One end of a from-to pair moved by `delta` steps. The other end is carried along rather than crossed. */
function stepPair(pair, which, delta, step, lo, hi) {
  let { from, to } = pair;
  if (which === 'from') { from = clamp(from + delta * step, lo, hi); if (from > to) to = from; }
  else { to = clamp(to + delta * step, lo, hi); if (to < from) from = to; }
  return { from, to };
}
const stepReps = (entry, which, delta) => ({ ...entry, reps: stepPair(entry.reps, which, delta, 1, REPS_MIN, REPS_MAX) });
const stepSecs = (entry, which, delta) => ({ ...entry, secs: stepPair(entry.secs, which, delta, SECS_STEP, SECS_MIN, SECS_MAX) });
const setFree = (entry, text) => ({ ...entry, free: String(text === undefined || text === null ? '' : text) });

/* Switching to Free text starts it from the words the dose had, so "8-12" can become "8-12 each side" without retyping. */
function setKind(entry, kind) {
  if (!KINDS.includes(kind) || kind === entry.kind) return entry;
  const next = { ...entry, kind };
  if (kind === 'free' && !String(entry.free || '').trim()) next.free = targetOf(entry);
  return next;
}

/* Free text is one line and holds no `|` (it would end the name's cell), and it is not nothing. Returns '' or the reason. */
function freeProblem(text) {
  const raw = String(text === undefined || text === null ? '' : text);
  if (/[\r\n]/.test(raw)) return 'A target is one line.';
  if (raw.indexOf('|') >= 0) return 'A target cannot hold a | (it divides the name from the dose).';
  if (!raw.trim()) return 'Type a target, or pick Reps or Seconds.';
  return '';
}

const range = (a, b) => (a === b ? `${a}` : `${a}-${b}`);
/* The target text written after `<sets> x `. Reps `8-12` (or `8`), seconds `30-45s` (or `30s`), free text as typed, trimmed. */
function targetOf(entry) {
  if (entry.kind === 'seconds') return `${range(entry.secs.from, entry.secs.to)}s`;
  if (entry.kind === 'free') return String(entry.free || '').trim();
  return range(entry.reps.from, entry.reps.to);
}

/* '' when the entry can be written, else why not. */
function entryProblem(entry) {
  if (!entry || !String(entry.name || '').trim()) return 'An exercise has no name.';
  if (entry.kind === 'free') return freeProblem(entry.free);
  return '';
}

/* The plan item this entry is, and its line. The line is written by the plan editor's own writer, plan-parse.serializePlanBody
   (serializeItem is not exported, and the whole body writer is the one the editor saves with), so a line the builder writes
   is a line the editor would have written. */
const itemOf = entry => ({ exercise: String(entry.name).trim(), sets: entry.sets, target: targetOf(entry) });
const dayOf = (name, weekday, entries) => ({ name: String(name).trim(), weekday, notes: [], items: [], parts: entries.map(e => ({ kind: 'item', item: itemOf(e) })) });
const lineOf = entry => serializePlanBody({ intro: [], days: [dayOf('x', 'any', [entry])] }).split('\n')[2];

/* The dose button's words: "3 × 8–12 reps", "3 × 30–45 s", "3 × 10 @ 16kg". */
function doseLabel(entry) {
  const dash = (a, b) => (a === b ? `${a}` : `${a}\u2013${b}`);
  if (entry.kind === 'seconds') return `${entry.sets} \u00d7 ${dash(entry.secs.from, entry.secs.to)} s`;
  if (entry.kind === 'free') return `${entry.sets} \u00d7 ${String(entry.free || '').trim() || 'set the target'}`;
  const { from, to } = entry.reps;
  return `${entry.sets} \u00d7 ${dash(from, to)} ${from === 1 && to === 1 ? 'rep' : 'reps'}`;
}

/* ---- the tray ---- */
const indexIn = (tray, name) => tray.findIndex(e => sameName(e.name, name));
const inTray = (tray, name) => indexIn(tray, name) >= 0;
function addToTray(tray, ex) {
  if (inTray(tray, nameOf(ex))) return tray;
  return tray.concat(newEntry(ex));
}
const removeFromTray = (tray, name) => (inTray(tray, name) ? tray.filter(e => !sameName(e.name, name)) : tray);
/* Swap with the neighbour above (-1) or below (+1). At an end, or for a name that is not there, the SAME tray comes back. */
function moveInTray(tray, name, delta) {
  const i = indexIn(tray, name);
  const to = i + delta;
  if (i < 0 || to < 0 || to >= tray.length) return tray;
  const out = tray.slice();
  out[i] = tray[to];
  out[to] = tray[i];
  return out;
}
/* Replace one entry by `fn(entry)`; the rest stay. */
const updateInTray = (tray, name, fn) => tray.map(e => (sameName(e.name, name) ? fn(e) : e));
const trayTotals = tray => ({ exercises: tray.length, sets: tray.reduce((n, e) => n + e.sets, 0) });
const totalsText = t => `${t.exercises} ${t.exercises === 1 ? 'exercise' : 'exercises'} \u00b7 ${t.sets} ${t.sets === 1 ? 'set' : 'sets'}`;

/* ---- the section that is written ---- */
const WEEKDAY_CHOICES = WEEKDAYS.concat('any');

/* '' or why this cannot be a workout's name: a day heading is one line. */
function nameProblem(name) {
  const raw = String(name === undefined || name === null ? '' : name);
  if (/[\r\n]/.test(raw)) return 'A name is one line.';
  if (!raw.trim()) return 'Give the workout a name.';
  return '';
}

/* Has this plan a day with this name (letter case and padding folded) on this weekday? A new section never merges into one. */
const dayExists = (model, name, weekday) => ((model && model.days) || []).some(d => sameName(d.name, name) && d.weekday === weekday);

/* The first weekday the plan has no day on, else `any`. */
function defaultWeekday(model) {
  const used = new Set(((model && model.days) || []).map(d => d.weekday));
  return WEEKDAYS.find(d => !used.has(d)) || 'any';
}

/* The exact text of the section: the heading, a blank line, one line per exercise, a newline. It is what
   plan-parse.serializePlanBody writes for a day, so the plan editor leaves the section exactly as it is. */
function sectionBlock(name, weekday, entries) {
  if (!WEEKDAY_CHOICES.includes(weekday)) throw new Error(`unknown weekday: ${weekday}`);
  return serializePlanBody({ intro: [], days: [dayOf(name, weekday, entries)] });
}

/* `current` with the section added at the END, and nothing else touched: every byte of the note stays where it is. What is
   added is a line end if the note had none, one blank line if the note's last line was not blank, and the section. A
   note written with CRLF line ends gets a section with CRLF line ends. */
function appendSection(current, block) {
  const eol = current.indexOf('\r\n') >= 0 ? '\r\n' : '\n';
  const add = eol === '\n' ? block : block.replace(/\n/g, eol);
  if (!current) return add;
  let out = current;
  if (!/\n$/.test(out)) out += eol;
  if (!/\n[ \t]*\r?\n$/.test(out)) out += eol;
  return out + add;
}

/* Does `model`'s day read back as `name` on `weekday` with exactly these entries? '' or the first difference. */
function readsBack(day, name, weekday, entries) {
  if (!day) return 'the new day was not read back';
  if (day.name !== String(name).trim()) return `the day read back as "${day.name}"`;
  if (day.weekday !== weekday) return `the day read back on ${day.weekday}`;
  if (day.items.length !== entries.length) return `${day.items.length} of ${entries.length} lines read back`;
  for (let i = 0; i < entries.length; i++) {
    const want = itemOf(entries[i]);
    const got = day.items[i];
    if (got.exercise !== want.exercise || got.sets !== want.sets || got.target !== want.target) {
      return `the line for ${want.exercise} reads back as ${JSON.stringify({ exercise: got.exercise, sets: got.sets, target: got.target })}`;
    }
  }
  return '';
}

/* The section on its own reads back as what was built. '' or why not. */
function verifyBlock(block, name, weekday, entries) {
  const m = parsePlanBody(block);
  if (m.days.length !== 1) return 'the section is not one day';
  return readsBack(m.days[0], name, weekday, entries);
}

/* THE GUARD BEFORE A WRITE: `next` is `prev` plus exactly one new day, every earlier day reads as it did, and the new one
   reads back as built. A note that ends inside an unclosed ``` fence fails here (the heading would be example text). */
function verifyAppended(prev, next, name, weekday, entries) {
  const before = parsePlanBody(parseFrontmatter(prev).body);
  const after = parsePlanBody(parseFrontmatter(next).body);
  if (!next.startsWith(prev)) return 'the note would change before the new section';
  if (after.days.length !== before.days.length + 1) return 'the note does not end in a place where a new day can start (an open code block?)';
  const shape = d => JSON.stringify({ n: d.name, w: d.weekday, notes: d.notes, items: d.items.map(i => [i.exercise, i.sets, i.target, i.marker || '']) });
  for (let i = 0; i < before.days.length; i++) if (shape(before.days[i]) !== shape(after.days[i])) return `the day "${before.days[i].name}" would read differently`;
  if (JSON.stringify(before.intro) !== JSON.stringify(after.intro)) return 'the note\'s opening text would read differently';
  return readsBack(after.days[after.days.length - 1], name, weekday, entries);
}

module.exports = {
  NAME_CAP, copyName, duplicateFm,
  SETS_MIN, SETS_MAX, REPS_MIN, REPS_MAX, SECS_STEP, SECS_MIN, SECS_MAX, KINDS, WEEKDAY_CHOICES,
  newEntry, setSets, stepReps, stepSecs, setFree, setKind, freeProblem, targetOf, entryProblem, itemOf, lineOf, doseLabel,
  inTray, addToTray, removeFromTray, moveInTray, updateInTray, trayTotals, totalsText,
  nameProblem, dayExists, defaultWeekday, sectionBlock, appendSection, readsBack, verifyBlock, verifyAppended,
};
