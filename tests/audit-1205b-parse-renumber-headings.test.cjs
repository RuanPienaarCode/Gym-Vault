'use strict';
/* Audit 5 Dec, round 2: two numbered lists under two headings in one plan day
   are renumbered on their own, never run together into 1-4. */
const assert = require('node:assert');
const path = require('node:path');
const { parsePlanBody, serializePlanBody, removeItemAt } = require(path.join(__dirname, '..', 'src', 'plan-parse.js'));

const body = [
  '## Upper (mon)', '',
  '### Main', '1. Bench | 3 x 8', '2. Row | 3 x 8', '',
  '### Finisher', '1. Dips | 2 x 10', '2. Curl | 2 x 12', '3. Plank | 2 x 45s', '',
].join('\n');

// Unchanged: byte for byte.
assert.strictEqual(serializePlanBody(parsePlanBody(body)), body, 'two consecutive lists under headings round-trip unchanged');

// Delete Curl (the second finisher item): the finisher closes its gap, Main is untouched.
const m = parsePlanBody(body);
const day = m.days[0];
const idx = day.items.findIndex(it => it.exercise === 'Curl');
removeItemAt(day, idx);
const out = serializePlanBody(m);
assert.ok(out.includes('1. Bench | 3 x 8\n2. Row | 3 x 8'), 'Main keeps 1-2');
assert.ok(out.includes('1. Dips | 2 x 10\n2. Plank | 2 x 45s'), `Finisher renumbers on its own: ${out}`);
assert.ok(!/3\. Dips|4\. /.test(out), 'the two lists are not run together');
console.log('renumber headings OK');

/* isRestDay: a bracketed aside does not name the day's activity. */
{
  const { isRestDay } = require(path.join(__dirname, '..', 'src', 'plan-parse.js'));
  assert.strictEqual(isRestDay({ name: 'Rest day (no training)' }), true, 'a bracketed aside is ignored');
  assert.strictEqual(isRestDay({ name: 'Recovery Run (easy)' }), false, 'the head still names a run');
  console.log('rest-day aside OK');
}
