'use strict';
/* AUDIT 5 DEC 2026 — plan-parse.

   #16: a numbered list item keeps its own marker, and moveItem swaps items, so
   moving "3. Row" up wrote `1. Squat / 3. Row / 2. Bench`. serializePlanBody
   now renumbers a day's numbered markers by position when they have been put
   out of order, keeping each line's delimiter (`.` / `)`) and the list's start.
   A list still in order is written back exactly as the author typed it.
   (Round 2, audit-1205b-parse-renumber-rest: also renumbered when NOT
   consecutive, so a deleted item leaves no gap; `1. 1. 1.` is still kept.)

   #19: startDayFor takes { includeRest: true } (replaces page-plans'
   recoveryDayFor, which was the same walk without the rest-day filter). */
const assert = require('node:assert');
const P = require('../src/plan-parse');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message).split('\n').join('\n       ')}`); }
};

const body = lines => `## Push (mon)\n\n${lines.join('\n')}\n`;
const itemLines = text => text.split('\n').filter(l => /^(\d+[.)]|-) /.test(l));

check('#16 moving the third numbered line up renumbers by position', () => {
  const text = body(['1. Squat | 3 x 5', '2. Bench | 3 x 5', '3. Row | 3 x 8']);
  const m = P.parsePlanBody(text);
  P.moveItem(m.days[0], 2, -1);
  assert.deepStrictEqual(itemLines(P.serializePlanBody(m)), ['1. Squat | 3 x 5', '2. Row | 3 x 8', '3. Bench | 3 x 5']);
});

check('#16 moving to the top keeps the list\'s own start and each line\'s delimiter', () => {
  const m = P.parsePlanBody(body(['4) Squat | 3 x 5', '5) Bench | 3 x 5', '6) Row | 3 x 8']));
  P.moveItem(m.days[0], 2, -1);
  P.moveItem(m.days[0], 1, -1);
  assert.deepStrictEqual(itemLines(P.serializePlanBody(m)), ['4) Row | 3 x 8', '5) Squat | 3 x 5', '6) Bench | 3 x 5']);
});

check('#16 unmoved lists that are consecutive or auto-numbered round-trip byte for byte (repeats, `)` style, start offset, notes between)', () => {
  const shapes = [
    ['1. A | 3 x 5', '2. B | 3 x 5', '3. C | 3 x 8'],
    ['1. A | 3 x 5', '1. B | 3 x 5', '1. C | 3 x 8'],
    ['1) A | 3 x 5', '2) B | 3 x 5', '3) C | 3 x 8'],
    ['4. A | 3 x 5', '5. B | 3 x 5', '6. C | 3 x 8'],
    ['1. A | 3 x 5', 'Keep the elbows in.', '2. B | 3 x 5', '- C | 3 x 8'],
  ];
  for (const lines of shapes) {
    const text = body(lines);
    assert.strictEqual(P.serializePlanBody(P.parsePlanBody(text)), text, `changed: ${lines.join(' / ')}`);
  }
});

check('#16 a `-` bullet is never renumbered or given a number', () => {
  const m = P.parsePlanBody(body(['1. A | 3 x 5', '- Plain | 2 x 10', '2. B | 3 x 5']));
  P.moveItem(m.days[0], 2, -1);
  assert.deepStrictEqual(itemLines(P.serializePlanBody(m)), ['1. A | 3 x 5', '2. B | 3 x 5', '- Plain | 2 x 10']);
});

const plan = days => ({ model: { days } });
check('#19 startDayFor skips rest days by default and picks one with { includeRest: true }', () => {
  const rest = plan([{ name: 'Rest day', weekday: 'wed', items: [] }, { name: 'Recovery', weekday: 'sat', items: [] }]);
  assert.strictEqual(P.startDayFor(rest, 'wed'), null);
  const hit = P.startDayFor(rest, 'wed', { includeRest: true });
  assert.strictEqual(hit.day.name, 'Rest day');
  assert.strictEqual(hit.today, true);
  const next = P.startDayFor(rest, 'thu', { includeRest: true });
  assert.strictEqual(next.weekday, 'sat');
  assert.strictEqual(next.today, false);
  assert.strictEqual(P.startDayFor(plan([]), 'mon', { includeRest: true }), null);
});

check('#19 ROLE_RANK lives in plan-parse; PLAN_ROLES is no longer exported', () => {
  assert.deepStrictEqual(P.ROLE_RANK, { active: 0, alongside: 1, 'fills-gaps': 2, '': 4 });
  assert.strictEqual(P.PLAN_ROLES, undefined);
});

if (failed) { console.log(`audit-1205 renumber: ${failed} FAILED`); process.exit(1); }
console.log('audit-1205 renumber OK');
