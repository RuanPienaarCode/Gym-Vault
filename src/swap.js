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
  return flat(equipmentKeys(exercises, (entries || []).map(e => e.exercise)));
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
  /* Closest first; as close, the easier one; then by name. */
  out.sort((a, b) => Math.abs(a.by) - Math.abs(b.by) || a.by - b.by || a.name.localeCompare(b.name));
  return out.slice(0, MOST).map(({ by, ...x }) => x);
}

module.exports = { PATTERNS, traits, ownTraits, hasKit, kitChoices, kitFor, offers };
