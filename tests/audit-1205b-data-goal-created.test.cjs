'use strict';
/* Audit 5 Dec 2026, round 2, data lane — fix 4.

   A body-weight goal with no start_value measures from the earliest weight
   logged on or after the day the goal was created. That day came from the
   note's ctime, which on a synced device is when the file LANDED there, so a
   phone and a desktop showed different progress for one goal. A new goal is now
   stamped `created: YYYY-MM-DD` (page-goals goalFm, creation only) and
   stats reads it first, using ctime only when the key is absent or not a date.
   Everything is synthetic. */
const assert = require('node:assert');
require('./f3-stub');
const goalsPage = require('../src/page-goals');
const stats = require('../src/stats');
const { todayISO } = require('../src/dates');
const { parseFrontmatter, serializeFrontmatter } = require('../src/markdown');

let failed = 0;
const test = (name, fn) => {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message).split('\n').join('\n       ')}`); }
};

const body = [{ date: '2026-10-05', weight_kg: '95' }, { date: '2026-10-22', weight_kg: '82.4' }, { date: '2026-11-10', weight_kg: '80.5' }];
const ctime = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
const goal = (fm, landed) => ({ name: 'Cut', file: { path: 'Gym/Goals/Cut.md', stat: landed ? { ctime: ctime(...landed) } : undefined }, fm: Object.assign({ metric: 'body-weight', target: 78, direction: 'decrease' }, fm) });
const progress = g => stats.goalProgress(g, stats.goalCurrent(g, { workouts: [], body }), { body });
const form = o => Object.assign({ metric: 'body-weight', exercise: '', target: '78', start_value: '', direction: 'decrease', deadline: '', challenge: false }, o);

test('4 the SAME goal reads the same on a device where the file landed late and one where it landed early (created wins over ctime)', () => {
  const fm = { created: '2026-10-20' };
  const desktop = progress(goal(fm, [2026, 10, 20]));
  const phone = progress(goal(fm, [2026, 11, 12]));          // synced in after the 10 Nov weigh-in
  assert.ok(phone !== null && Math.abs(phone - desktop) < 1e-9, `phone ${phone} vs desktop ${desktop}`);
  assert.ok(Math.abs(desktop - (82.4 - 80.5) / (82.4 - 78)) < 1e-9, `progress ${desktop}`);
});

test('4 a goal with no `created` falls back to ctime, as before', () => {
  const p = progress(goal({}, [2026, 10, 20]));
  assert.ok(Math.abs(p - (82.4 - 80.5) / (82.4 - 78)) < 1e-9, `progress ${p}`);
  assert.strictEqual(stats.goalProgress(goal({}), 80.5, { body }), 0, 'no created and no ctime: no baseline (old behaviour)');
});

test('4 a `created` that is not a real date (junk, impossible day, non-string) is ignored in favour of ctime', () => {
  for (const bad of ['yesterday', '2026-13-40', '2026-11-31', '', 20261020, null, ['2026-10-20']]) {
    const p = progress(goal({ created: bad }, [2026, 10, 20]));
    assert.ok(Math.abs(p - (82.4 - 80.5) / (82.4 - 78)) < 1e-9, `${JSON.stringify(bad)}: progress ${p}`);
  }
});

test('4 an explicit start_value still beats the baseline', () => {
  const p = stats.goalProgress(goal({ created: '2026-10-20', start_value: 90 }), 80.5, { body });
  assert.ok(Math.abs(p - (90 - 80.5) / (90 - 78)) < 1e-9, `progress ${p}`);
});

test('4 goalFm stamps `created` = today on a NEW goal (body given), for any metric, and it survives the frontmatter round trip', () => {
  const fm = goalsPage.goalFm(form({ target: '78' }), {}, body);
  assert.strictEqual(fm.created, todayISO());
  assert.strictEqual(goalsPage.goalFm(form({ metric: 'exercise-reps', exercise: 'Push-ups', target: '10' }), {}, body).created, todayISO());
  const back = parseFrontmatter(serializeFrontmatter(fm) + '\n').fm;
  assert.strictEqual(back.created, todayISO(), `read back as ${JSON.stringify(back.created)}`);
});

test('4 editing a goal never writes or changes `created` (it keeps the note\'s own)', () => {
  const edited = goalsPage.goalFm(form({ target: '75' }), { metric: 'body-weight', created: '2026-10-20' });
  assert.ok(!('created' in edited), 'an edit stamped created');
  const merged = { created: '2026-10-20', ...edited };
  assert.strictEqual(merged.created, '2026-10-20');
  assert.strictEqual(goalsPage.goalFm(form({ target: '75' }), {}).created, undefined, 'no body (an edit of a note with no created) must not stamp today');
});

if (failed) { console.log(`audit-1205b data goal created: ${failed} FAILED`); process.exit(1); }
console.log('audit-1205b data goal created OK');
