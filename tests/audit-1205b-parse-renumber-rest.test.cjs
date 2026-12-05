'use strict';
/* AUDIT 5 DEC 2026, round 2 — plan-parse.

   R1: serializePlanBody renumbered a day's `\d+[.)]` list only when it was OUT OF
       ORDER, so deleting an item left a gap (`1. 2. 4.`). It now renumbers
       whenever the markers are not consecutive from the smallest number present,
       keeping each line's delimiter. A consecutive list (an untouched plan) and an
       all-the-same-number list (`1. 1. 1.`) are written back as typed.
   R2: isRestDay was a bare word match on the whole name, so "Recovery Run (thu)" and
       "Rest-pause Upper (mon)" were rest days: no Start card, Today and rewards read
       them as rest. Now the name's head must carry the word, not hyphen-joined, and
       must not also name an activity. Items are not consulted: the seed rest days
       are stretches and a walk. */
const assert = require('node:assert');
const P = require('../src/plan-parse');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message).split('\n').join('\n       ')}`); }
};
const body = lines => `## Push (mon)\n\n${lines.join('\n')}\n`;
const itemLines = text => text.split('\n').filter(l => /^(\d+[.)]|-) /.test(l));

check('R1 deleting the middle numbered item leaves no gap (1. 2. 4. -> 1. 2. 3.)', () => {
  const m = P.parsePlanBody(body(['1. A | 3 x 5', '2. B | 3 x 5', '3. C | 3 x 5', '4. D | 3 x 8']));
  P.removeItemAt(m.days[0], 2);
  assert.deepStrictEqual(itemLines(P.serializePlanBody(m)), ['1. A | 3 x 5', '2. B | 3 x 5', '3. D | 3 x 8']);
});

check('R1 deleting the first item of a `)` list keeps delimiter and renumbers from the new smallest', () => {
  const m = P.parsePlanBody(body(['1) A | 3 x 5', '2) B | 3 x 5', '4) C | 3 x 8']));
  P.removeItemAt(m.days[0], 0);
  assert.deepStrictEqual(itemLines(P.serializePlanBody(m)), ['2) B | 3 x 5', '3) C | 3 x 8']);
});

check('R1 a list with an existing gap is closed on the next in-app write; a `-` bullet is untouched', () => {
  const m = P.parsePlanBody(body(['1) A | 3 x 5', '3) B | 3 x 5', '- Plain | 2 x 10', '7) C | 3 x 8']));
  assert.deepStrictEqual(itemLines(P.serializePlanBody(m)), ['1) A | 3 x 5', '2) B | 3 x 5', '- Plain | 2 x 10', '3) C | 3 x 8']);
});

check('R1 all-same numbers (`1. 1. 1.`) stay as typed, even after a delete', () => {
  const m = P.parsePlanBody(body(['1. A | 3 x 5', '1. B | 3 x 5', '1. C | 3 x 8']));
  assert.strictEqual(P.serializePlanBody(m), body(['1. A | 3 x 5', '1. B | 3 x 5', '1. C | 3 x 8']));
  P.removeItemAt(m.days[0], 1);
  assert.deepStrictEqual(itemLines(P.serializePlanBody(m)), ['1. A | 3 x 5', '1. C | 3 x 8']);
});

check('R1 a consecutive list with an offset start round-trips byte for byte', () => {
  const text = body(['3. A | 3 x 5', '4. B | 3 x 5', '5. C | 3 x 8']);
  assert.strictEqual(P.serializePlanBody(P.parsePlanBody(text)), text);
});

const rest = name => P.isRestDay({ name });
check('R2 "Recovery Run (thu)" with a run item is a session, not a rest day', () => {
  const m = P.parsePlanBody('## Recovery Run (thu)\n\n- Easy Run | 1 x 5 km\n');
  assert.strictEqual(P.isRestDay(m.days[0]), false);
  const hit = P.startDayFor({ model: m }, 'thu');
  assert.ok(hit && hit.day.name === 'Recovery Run', 'startDayFor must offer it a Start card');
});

check('R2 "Rest-pause Upper (mon)" is not a rest day', () => {
  assert.strictEqual(rest('Rest-pause Upper'), false);
  assert.strictEqual(rest('Rest Pause Push'), false);
  assert.strictEqual(rest('Active Recovery Ride'), false);
});

check('R2 every real rest day still reads as rest (with or without items)', () => {
  const m = P.parsePlanBody('## Rest (sun)\n\n## Active recovery (sat)\n\n- Cat-Cow | 1 x 8\n- Recovery Walk | 1 x 20 min\n');
  assert.ok(m.days.every(P.isRestDay), 'Rest with no items and Active recovery with stretches are rest');
  for (const n of ['Rest', 'Rest day', 'Rest-day', 'Recovery', 'Rest & Recovery', 'Rest & Recovery · after the long run', 'Recovery Walk', 'Full rest'])
    assert.strictEqual(rest(n), true, n);
});

check('R2 the seed plans: no training day is rest, both seed rest days are', () => {
  const { SEED_PLAN, SEED_RUN_PLAN, SEED_REST_PLAN } = require('../src/seed');
  for (const sp of [SEED_PLAN, SEED_RUN_PLAN]) assert.ok(!P.parsePlanBody(sp.body).days.some(P.isRestDay), sp.name);
  const days = P.parsePlanBody(SEED_REST_PLAN.body).days;
  assert.strictEqual(days.length, 2);
  assert.ok(days.every(P.isRestDay));
});

if (failed) { console.log(`audit-1205b parse renumber/rest: ${failed} FAILED`); process.exit(1); }
console.log('audit-1205b parse renumber/rest OK');
