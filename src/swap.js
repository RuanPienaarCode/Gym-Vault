'use strict';
/* SWAPPING AN EXERCISE FOR THIS SESSION ONLY: what the app knows about an exercise, which
   ones can stand in for it, and the swap itself on the session's draft. Pure: no DOM, no
   vault. The sheet and the row are swap-ui.js.

   WHAT IS KNOWN. Three keys: `pattern` (squat, hinge, lunge, push, pull, trunk, carry or
   none; the first of a list is the main one, the rest is information), `difficulty` (1 to 5,
   within one pattern only) and `explosive`. A note's own value wins, key by key, else the
   built-in value for the same name (seed.js). Nothing is ever written to a note from here.
   An exercise with no known pattern and difficulty is never offered.

   IN THE DRAFT a swap is on the entry that came in:
     entry.swap = { for: 'the plan's exercise', because: 'pain' | 'other',
                    was: { the old entry with the sets that moved }, split: true when sets
                    already done stayed behind in an entry of their own, just before it }
   IN THE NOTE it is a line in the frontmatter, matched by building the text and never by
   taking it apart (as overlap.js does):
     swapped: ["Goblet Squat > Bodyweight Squat"]                                          */

const { SEED_EXERCISES } = require('./seed');
const { equipmentTokens, equipmentKeys, labelFor } = require('./equipment');
const { setCounts } = require('./stats');
const { isHandled } = require('./session-flow');
const { TARGET_WEIGHT } = require('./plan-parse');

const PATTERNS = ['squat', 'hinge', 'lunge', 'push', 'pull', 'trunk', 'carry'];
const MOST = 3;

const squash = v => String(v === null || v === undefined ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
const same = (a, b) => squash(a) === squash(b);

/* ---- what is known about an exercise ---- */
const builtIn = name => SEED_EXERCISES.find(e => same(e.name, name)) || null;
/* A key's value read, or undefined when it says nothing usable. */
const READ = {
  pattern: v => { const main = squash(String(Array.isArray(v) ? v[0] : v === null || v === undefined ? '' : v).split(',')[0]); return main === 'none' || PATTERNS.includes(main) ? main : undefined; },
  difficulty: v => { const n = Number(squash(v) || NaN); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : undefined; },
  explosive: v => ({ true: true, yes: true, false: false, no: false })[squash(v)],
};
/* What the note itself says; undefined for each key it says nothing usable in. */
const ownTraits = fm => ({ pattern: READ.pattern(fm && fm.pattern), difficulty: READ.difficulty(fm && fm.difficulty), explosive: READ.explosive(fm && fm.explosive) });
function traits(name, fm) {
  const own = ownTraits(fm), seed = ownTraits(builtIn(name));
  const at = k => (own[k] === undefined ? seed[k] : own[k]);
  const pattern = at('pattern'), difficulty = at('difficulty'), explosive = at('explosive');
  return { pattern: !pattern || pattern === 'none' ? '' : pattern, difficulty: difficulty === undefined ? null : difficulty, explosive: explosive === undefined ? null : explosive };
}

/* ---- kit ---- */
/* "treadmill or road" is one need that either thing meets. */
const either = token => token.split(/\s+or\s+/).map(s => s.trim()).filter(Boolean);
const hasKit = (equipment, have) => equipmentTokens(equipment).every(t => either(t).some(k => (have || []).includes(k)));
const flat = tokens => [...new Set([].concat(...tokens.map(either)))];
/* [{ key, label }]: one for each thing the library's exercises name. */
const kitChoices = exercises => flat([].concat(...(exercises || []).map(e => equipmentTokens(e.fm && e.fm.equipment))))
  .sort((a, b) => a.localeCompare(b)).map(key => ({ key, label: labelFor(key) }));
/* What the user has: the setting, or while that is empty, what today's session uses. */
function kitFor(settings, exercises, entries) {
  const set = settings && settings.equipmentHave;
  if (Array.isArray(set) && set.length) return set.map(squash);
  return flat(equipmentKeys(exercises, [].concat(...(entries || []).map(e => (e.swap ? [e.exercise, e.swap.for] : [e.exercise])))));
}

/* ---- which exercises can stand in ----
   o: { name, entries: today's session, exercises: the library, have: [kit],
        because: 'pain' | 'nerve' | 'other', held: name => on hold or flagged }
   -> [{ name, ex, level: 'same' | 'easier' | 'harder', explosive, kit: [key] }], best first. */
function offers(o) {
  const list = o.exercises || [];
  const known = name => { const ex = list.find(e => same(e.name, name)); return traits(name, ex && ex.fm); };
  const from = known(o.name);
  if (o.because === 'nerve' || !from.pattern) return [];
  const pain = o.because === 'pain';
  if (from.difficulty === null) return [];
  const taken = [o.name].concat(...(o.entries || []).map(e => [e.exercise, e.swap ? e.swap.for : e.exercise]));
  const out = [];
  for (const ex of list) {
    const t = traits(ex.name, ex.fm);
    if (t.pattern !== from.pattern || t.difficulty === null) continue;
    if (taken.some(n => same(n, ex.name)) || out.some(x => same(x.name, ex.name))) continue;
    if (!hasKit(ex.fm && ex.fm.equipment, o.have)) continue;
    if (pain && (t.difficulty > from.difficulty || t.explosive !== false)) continue;
    /* On hold itself: never because of pain, and no better an idea for another reason. */
    if (o.held && o.held(ex.name)) continue;
    const by = t.difficulty - from.difficulty;
    out.push({ name: ex.name, ex, level: by > 0 ? 'harder' : by < 0 ? 'easier' : 'same', explosive: t.explosive === true, kit: equipmentTokens(ex.fm && ex.fm.equipment), by });
  }
  /* Closest first; as close, the easier one; then by name. Because of pain the easier ones come
     first, the closest of them on top, and the same level only fills the places left. */
  const far = x => (pain && !x.by ? 9 : Math.abs(x.by));
  out.sort((a, b) => far(a) - far(b) || a.by - b.by || a.name.localeCompare(b.name));
  return out.slice(0, MOST).map(({ by, ...x }) => x);
}

/* ---- the swap on the draft ---- */

const kindOf = e => (e.distance ? 'distance' : e.duration ? 'hold' : 'reps');
/* A set nobody has done or skipped. Those move to the new exercise; the rest stay. */
const isOpen = s => !setCounts(s) && !s.skipped;
/* A count put aside with Later is work done, though nothing is ticked yet: not a set that is left. */
const openSets = entry => ((entry && entry.sets) || []).filter(s => isOpen(s) && !(s.parked && !isHandled(s))).length;
/* No swap inside a circuit on the clock (its schedule is built from the entries), nor in a
   saved workout being edited, nor with nothing left to do. */
const canSwap = (draft, ei) => !!draft && !draft.timed && !draft.editing && openSets(draft.entries[ei]) > 0;

/* What the new exercise is asked for: the old target without its weight, or nothing at all
   when the two are not counted the same way (reps to a hold). `make(name, sets, target)` is
   page-log.makeEntry. */
function targetFor(entry, name, make) {
  if (kindOf(make(name, 1, '')) !== kindOf(entry)) return '';
  const target = entry.target.replace(TARGET_WEIGHT, '').replace(/\s+/g, ' ').trim();
  return kindOf(make(name, 1, target)) === kindOf(entry) ? target : '';
}

/* Put `name` in for what is left of entry `ei`. o: { name, because, make, sets?, target? }.
   Returns the new entry's index, or -1 when there is nothing to swap. */
function applySwap(draft, ei, o) {
  if (!canSwap(draft, ei)) return -1;
  const entry = draft.entries[ei];
  const { swap: earlier, later, ...old } = entry;
  const kept = entry.sets.filter(s => !isOpen(s)), moved = entry.sets.filter(isOpen);
  const split = kept.some(s => setCounts(s));
  const fresh = o.make(o.name, o.sets || moved.length, o.target === undefined ? targetFor(entry, o.name, o.make) : o.target);
  /* A second swap with nothing done in between goes back to where the first one started. */
  const was = !split && earlier && earlier.was ? { was: earlier.was, ...(earlier.split ? { split: true } : {}) } : { was: { ...old, sets: split ? moved : entry.sets }, ...(split ? { split: true } : {}) };
  fresh.swap = { for: earlier ? earlier.for : entry.exercise, because: o.because === 'pain' || (earlier && earlier.because === 'pain') ? 'pain' : 'other', ...was };
  if (!split) { if (earlier) forget(draft, entry.exercise); draft.entries[ei] = fresh; return ei; }
  entry.sets = kept;
  draft.entries.splice(ei + 1, 0, fresh);
  return ei + 1;
}

/* What was chosen about other plans for an exercise that is no longer in the session. */
function forget(draft, name) {
  if (draft.overlap) draft.overlap = draft.overlap.filter(x => !same(x.exercise, name));
  if (draft.both) draft.both = draft.both.filter(l => !squash(l).endsWith(` > ${squash(name)}`));
}

/* Until a set of the new exercise is done, it can be taken back. `loose`: the set on screen
   when only its weight was changed, which is not a set done. */
const canUndo = (entry, loose) => !!(entry && entry.swap && entry.swap.was && !entry.sets.some(s => s !== loose && (setCounts(s) || s.parked)));
/* Returns the index of the entry that has its sets back, or -1. */
function undoSwap(draft, ei, loose) {
  const entry = draft.entries[ei];
  if (!canUndo(entry, loose)) return -1;
  const { was, split } = entry.swap, before = draft.entries[ei - 1];
  forget(draft, entry.exercise);
  if (split && before && same(before.exercise, was.exercise)) {
    before.sets.push(...was.sets);
    draft.entries.splice(ei, 1);
    return ei - 1;
  }
  draft.entries[ei] = was;
  return ei;
}

/* entry.swap from whatever the device holds; null when it is not one. `plain` is the draft
   store's own reading of an entry. */
function plainSwap(raw, plain) {
  if (!raw || typeof raw !== 'object' || typeof raw.for !== 'string' || !raw.for.trim()) return null;
  const was = plain(raw.was);
  return { for: raw.for, because: raw.because === 'pain' ? 'pain' : 'other', ...(was ? { was, ...(raw.split === true ? { split: true } : {}) } : {}) };
}

/* ---- the note ---- */
const swapText = (from, to) => `${String(from).trim()} > ${String(to).trim()}`;
const swapsOf = fm => { const v = fm && fm.swapped; return (Array.isArray(v) ? v : [v]).map(squash).filter(Boolean); };
const isSwap = (fm, from, to) => swapsOf(fm).includes(squash(swapText(from, to)));
/* Was this exercise swapped for anything in that session? */
const swappedOut = (fm, from) => swapsOf(fm).some(l => l.startsWith(squash(from) + ' > '));
/* { swapped: [...] } as saveWorkout takes it, or {} when nothing was swapped. */
function noteList(draft) {
  const list = [];
  for (const e of (draft && draft.entries) || []) if (e.swap && !list.includes(swapText(e.swap.for, e.exercise))) list.push(swapText(e.swap.for, e.exercise));
  return list.length ? { swapped: list } : {};
}

module.exports = { PATTERNS, traits, ownTraits, hasKit, kitChoices, kitFor, offers,
  openSets, canSwap, targetFor, applySwap, canUndo, undoSwap, plainSwap, noteList, swapText, isSwap, swappedOut };
