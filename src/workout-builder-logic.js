'use strict';
/* THE WORKOUT BUILDER'S RULES, PURE (refinement 5d). No DOM, no obsidian import, so a bare-node test drives every rule.

   Two things live here:

   - DUPLICATE THIS PLAN: what a copy is called and what its frontmatter says (copyName, duplicateFm).
   - THE BUILDER: the tray of chosen exercises, each exercise's dose, and the exact Markdown that is written to a plan
     note (added in the builder's own section below).

   The plan grammar is plan-parse.js's and does not change here: a day is `## <name> (<weekday>)` and a line is
   `- <exercise> | <sets> x <target>`. Whatever this module writes parses back through plan-parse.js to what was built. */

const { isPaused } = require('./plan-parse');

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

module.exports = { NAME_CAP, copyName, duplicateFm };
