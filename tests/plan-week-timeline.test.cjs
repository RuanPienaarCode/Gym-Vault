'use strict';
/* THE PLAN PAGE'S WEEK, AS DATA (refinement L4, Dec 2026). src/plan-week.js is pure: no DOM, no obsidian import.

   CONTRACT (written before the code)
     weekOrder(weekStart)                      the seven weekday keys, the week's first day first; an unknown start is Monday
     buildWeek({ plan, workouts, today, weekStart })
       -> { rows, upNext, allDone, empty, doneCount, total }
       rows     one per plan day heading: { day, name, weekday, rest, exerciseCount, number, done, upNext }
                ORDER: the week's own order (weekStart first), `any` sessions after every fixed day, ties in plan order
                number: 1.. over the training rows in that order; a rest day has none
                done:   null, or { date, minutes } when a workout of THIS week names this plan AND this day (case/space
                        folded, a weekly-challenge go is never a session). minutes only from the note's duration_min.
                        Two day headings with one name are done one workout each, never both by one note.
       upNext   the first not-done training row that is still ahead: its weekday is today's or later in the week order, or
                it is `any`. When everything still to do was missed (all in the past), the first not-done row, so a missed
                session can be caught up. null when nothing is left (allDone) or there is nothing to train (empty).
     weeksTrained(plan, workouts, weekStart)   the number of distinct weeks holding a workout that names this plan (0 = none)
     stripCells(plan)                          { cells: [{ key, on }] mon..sun, any } filled from the day headings
     kitLine(labels)                           "No equipment" | "A, B" | "A, B +n" */
const assert = require('node:assert');
const Module = require('node:module');
const origLoad = Module._load;
Module._load = (req, ...rest) => (req === 'obsidian' ? { setIcon: () => {}, Notice: class {}, Modal: class {}, Setting: class {} } : origLoad(req, ...rest));
const PW = require('../src/plan-week');
const { weekdayKey } = require('../src/dates');
Module._load = origLoad;

let n = 0;
const check = (name, fn) => { fn(); n++; console.log(`  ok   ${name}`); };

/* 2026-12-07 is a Monday. */
const MON = '2026-12-07', TUE = '2026-12-08', WED = '2026-12-09', THU = '2026-12-10', FRI = '2026-12-11', SUN = '2026-12-13';
assert.strictEqual(weekdayKey(MON), 'mon');

const day = (name, weekday, items) => ({ name, weekday, notes: [], parts: [], items: (items || ['Push-ups', 'Dips']).map(e => ({ exercise: e, sets: 3, target: '10' })) });
const plan = (name, days) => ({ name, fm: {}, model: { intro: [], days } });
const wk = (date, planName, dayName, minutes, extra) => ({ name: `${date} ${dayName}`, fm: { date, plan: planName, day: dayName, duration_min: minutes, ...(extra || {}) }, rows: [] });

const GOTB = plan('Get Over The Bar', [day('A · Pull', 'mon'), day('B · Push', 'wed'), day('C · Legs', 'thu')]);
const names = rows => rows.map(r => r.name);

check('weekOrder: Monday first by default; Saturday and Sunday starts rotate; an unknown start is Monday', () => {
  assert.deepStrictEqual(PW.weekOrder('mon'), ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
  assert.deepStrictEqual(PW.weekOrder('sat'), ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']);
  assert.deepStrictEqual(PW.weekOrder('sun').slice(0, 2), ['sun', 'mon']);
  assert.deepStrictEqual(PW.weekOrder('xyz'), PW.weekOrder('mon'));
  assert.deepStrictEqual(PW.weekOrder(undefined), PW.weekOrder('mon'));
});

check('fixed days: rows are numbered in week order, however the headings were written', () => {
  const p = plan('Mixed', [day('C', 'thu'), day('A', 'mon'), day('B', 'wed')]);
  const w = PW.buildWeek({ plan: p, workouts: [], today: TUE, weekStart: 'mon' });
  assert.deepStrictEqual(names(w.rows), ['A', 'B', 'C']);
  assert.deepStrictEqual(w.rows.map(r => r.number), [1, 2, 3]);
  assert.strictEqual(w.total, 3);
});

check('fixed days: Monday done, today is Tuesday -> a tick on A, "Up next" on B (Wed), the minutes come from the note', () => {
  const w = PW.buildWeek({ plan: GOTB, workouts: [wk(MON, 'Get Over The Bar', 'A · Pull', 34)], today: TUE, weekStart: 'mon' });
  assert.deepStrictEqual(w.rows.map(r => !!r.done), [true, false, false]);
  assert.deepStrictEqual(w.rows[0].done, { date: MON, minutes: 34 });
  assert.deepStrictEqual(w.rows.map(r => r.upNext), [false, true, false]);
  assert.strictEqual(w.upNext, w.rows[1]);
  assert.strictEqual(w.doneCount, 1);
  assert.strictEqual(w.allDone, false);
});

check('fixed days: nothing done on Tuesday -> Up next is Wednesday (Monday was missed; it is no longer ahead)', () => {
  const w = PW.buildWeek({ plan: GOTB, workouts: [], today: TUE, weekStart: 'mon' });
  assert.strictEqual(w.upNext.name, 'B · Push');
});

check('fixed days: today\'s own session is up next, whatever the time', () => {
  const w = PW.buildWeek({ plan: GOTB, workouts: [wk(MON, 'Get Over The Bar', 'A · Pull', 30)], today: WED, weekStart: 'mon' });
  assert.strictEqual(w.upNext.name, 'B · Push');
});

check('fixed days: everything still to do was missed -> the first not-done session, to catch up', () => {
  const w = PW.buildWeek({ plan: GOTB, workouts: [wk(WED, 'Get Over The Bar', 'B · Push', 30), wk(THU, 'Get Over The Bar', 'C · Legs', 30)], today: SUN, weekStart: 'mon' });
  assert.strictEqual(w.upNext.name, 'A · Pull');
  assert.strictEqual(w.allDone, false);
});

check('done matches the plan AND the day, folded for case and spaces; another plan\'s or another day\'s workout ticks nothing', () => {
  const ws = [wk(MON, 'get over the bar ', ' a · pull ', 30), wk(MON, 'Other Plan', 'B · Push', 30), wk(MON, 'Get Over The Bar', 'Z · Nothing', 30)];
  const w = PW.buildWeek({ plan: GOTB, workouts: ws, today: TUE, weekStart: 'mon' });
  assert.deepStrictEqual(w.rows.map(r => !!r.done), [true, false, false]);
});

check('done is THIS week only: last week\'s workout does not tick, and the week start moves the boundary', () => {
  const last = wk('2026-12-02', 'Get Over The Bar', 'B · Push', 30);   // Wed of the previous Mon-week
  assert.strictEqual(PW.buildWeek({ plan: GOTB, workouts: [last], today: TUE, weekStart: 'mon' }).doneCount, 0);
  /* with a Saturday start, Sat 5 Dec starts the week that holds Tue 8 Dec: Wed 2 Dec is still last week, Sun 6 Dec is this one */
  const sun = wk('2026-12-06', 'Get Over The Bar', 'A · Pull', 30);
  assert.strictEqual(PW.buildWeek({ plan: GOTB, workouts: [last, sun], today: TUE, weekStart: 'sat' }).doneCount, 1);
  assert.strictEqual(PW.buildWeek({ plan: GOTB, workouts: [sun], today: TUE, weekStart: 'mon' }).doneCount, 0);
});

check('a weekly-challenge go is not a session and ticks nothing', () => {
  const go = wk(MON, 'Get Over The Bar', 'A · Pull', 5, { kind: 'challenge' });
  assert.strictEqual(PW.buildWeek({ plan: GOTB, workouts: [go], today: TUE, weekStart: 'mon' }).doneCount, 0);
});

check('minutes are absent unless the note has a real duration_min', () => {
  const w = PW.buildWeek({ plan: GOTB, workouts: [wk(MON, 'Get Over The Bar', 'A · Pull', undefined)], today: TUE, weekStart: 'mon' });
  assert.deepStrictEqual(w.rows[0].done, { date: MON, minutes: null });
  const z = PW.buildWeek({ plan: GOTB, workouts: [wk(MON, 'Get Over The Bar', 'A · Pull', 0)], today: TUE, weekStart: 'mon' });
  assert.strictEqual(z.rows[0].done.minutes, null);
});

check('two headings with one name are done one workout each', () => {
  const p = plan('Twice', [day('Run', 'mon'), day('Run', 'thu')]);
  const one = PW.buildWeek({ plan: p, workouts: [wk(MON, 'Twice', 'Run', 40)], today: TUE, weekStart: 'mon' });
  assert.deepStrictEqual(one.rows.map(r => !!r.done), [true, false]);
  const two = PW.buildWeek({ plan: p, workouts: [wk(MON, 'Twice', 'Run', 40), wk(WED, 'Twice', 'Run', 40)], today: THU, weekStart: 'mon' });
  assert.deepStrictEqual(two.rows.map(r => !!r.done), [true, true]);
});

/* ---- any-day sessions ---- */
const ANYP = plan('Anytime', [day('Express', 'any'), day('Primer', 'any')]);

check('any-day only: rows keep plan order, numbered; the first not-done is up next on every weekday', () => {
  for (const today of [MON, WED, SUN]) {
    const w = PW.buildWeek({ plan: ANYP, workouts: [], today, weekStart: 'mon' });
    assert.deepStrictEqual(names(w.rows), ['Express', 'Primer']);
    assert.strictEqual(w.upNext.name, 'Express', today);
  }
});

check('any-day only: Express done -> Primer is up next; both done -> all done', () => {
  const a = PW.buildWeek({ plan: ANYP, workouts: [wk(WED, 'Anytime', 'Express', 20)], today: THU, weekStart: 'mon' });
  assert.strictEqual(a.upNext.name, 'Primer');
  const b = PW.buildWeek({ plan: ANYP, workouts: [wk(WED, 'Anytime', 'Express', 20), wk(THU, 'Anytime', 'Primer', 20)], today: FRI, weekStart: 'mon' });
  assert.strictEqual(b.upNext, null);
  assert.strictEqual(b.allDone, true);
});

check('mixed: any-day sessions sort after every fixed day; an any session is done by a workout on ANY date of the week', () => {
  const p = plan('Mix', [day('Extra', 'any'), day('A', 'mon'), day('B', 'fri')]);
  const w = PW.buildWeek({ plan: p, workouts: [], today: TUE, weekStart: 'mon' });
  assert.deepStrictEqual(names(w.rows), ['A', 'B', 'Extra']);
  assert.strictEqual(w.upNext.name, 'B', 'a fixed session still ahead leads the any-day one');
  const d = PW.buildWeek({ plan: p, workouts: [wk(SUN, 'Mix', 'Extra', 20)], today: SUN, weekStart: 'mon' });
  assert.strictEqual(!!d.rows[2].done, true);
});

check('mixed: when the fixed sessions were all missed, the any-day one is up next before a catch-up', () => {
  const p = plan('Mix', [day('Extra', 'any'), day('A', 'mon')]);
  const w = PW.buildWeek({ plan: p, workouts: [], today: THU, weekStart: 'mon' });
  assert.strictEqual(w.upNext.name, 'Extra');
});

/* ---- all done / empty ---- */
check('all done: every training session ticked -> no Up next, allDone, doneCount === total', () => {
  const ws = [wk(MON, 'Get Over The Bar', 'A · Pull', 30), wk(WED, 'Get Over The Bar', 'B · Push', 30), wk(THU, 'Get Over The Bar', 'C · Legs', 30)];
  const w = PW.buildWeek({ plan: GOTB, workouts: ws, today: FRI, weekStart: 'mon' });
  assert.strictEqual(w.upNext, null);
  assert.strictEqual(w.allDone, true);
  assert.strictEqual(w.doneCount, 3);
  assert.deepStrictEqual(w.rows.map(r => r.upNext), [false, false, false]);
});

check('empty: a plan with no days, and a plan of nothing but rest days, have no Up next, are not "all done" and have no total', () => {
  const none = PW.buildWeek({ plan: plan('Blank', []), workouts: [], today: TUE, weekStart: 'mon' });
  assert.deepStrictEqual([none.rows.length, none.upNext, none.allDone, none.empty, none.total], [0, null, false, true, 0]);
  const rest = plan('Rest & Recovery', [day('Rest & Recovery', 'any', []), day('Rest · after the long run', 'sun', [])]);
  const r = PW.buildWeek({ plan: rest, workouts: [], today: TUE, weekStart: 'mon' });
  assert.deepStrictEqual([r.rows.length, r.upNext, r.allDone, r.empty, r.total], [2, null, false, true, 0]);
  assert.deepStrictEqual(r.rows.map(x => [x.rest, x.number]), [[true, null], [true, null]]);
});

check('a rest day in a training plan stays in the list, unnumbered, never up next and never counted', () => {
  const p = plan('With rest', [day('A', 'mon'), day('Rest', 'tue', []), day('B', 'wed')]);
  const w = PW.buildWeek({ plan: p, workouts: [], today: TUE, weekStart: 'mon' });
  assert.deepStrictEqual(names(w.rows), ['A', 'Rest', 'B']);
  assert.deepStrictEqual(w.rows.map(r => r.number), [1, null, 2]);
  assert.strictEqual(w.total, 2);
  assert.strictEqual(w.upNext.name, 'B');
});

check('exerciseCount counts the day\'s exercise lines', () => {
  const w = PW.buildWeek({ plan: plan('P', [day('A', 'mon', ['a', 'b', 'c', 'd', 'e'])]), workouts: [], today: MON, weekStart: 'mon' });
  assert.strictEqual(w.rows[0].exerciseCount, 5);
});

/* ---- weeks trained ---- */
check('weeksTrained: distinct weeks with a workout naming the plan; none -> 0; other plans and challenge goes do not count', () => {
  const ws = [
    wk('2026-11-23', 'Get Over The Bar', 'A', 30), wk('2026-11-25', 'Get Over The Bar', 'B', 30),   // one week, two workouts
    wk('2026-12-01', 'Get Over The Bar', 'A', 30),                                                    // a second week
    wk('2026-11-30', 'Other', 'A', 30),                                                               // another plan's
    wk('2026-11-16', 'Get Over The Bar', 'A', 5, { kind: 'challenge' }),                              // not a session
  ];
  assert.strictEqual(PW.weeksTrained(GOTB, ws, 'mon'), 2);
  assert.strictEqual(PW.weeksTrained(plan('Never Done', []), ws, 'mon'), 0);
  assert.strictEqual(PW.weeksTrained(GOTB, [], 'mon'), 0);
});

check('weeksTrained follows the week start: a Sunday and the Monday after are one week with a Sunday start', () => {
  const ws = [wk('2026-12-06', 'P', 'A', 30), wk('2026-12-07', 'P', 'A', 30)];
  const p = plan('P', []);
  assert.strictEqual(PW.weeksTrained(p, ws, 'mon'), 2);
  assert.strictEqual(PW.weeksTrained(p, ws, 'sun'), 1);
});

/* ---- the card's week strip ---- */
check('stripCells: one cell per weekday mon..sun, lit from the day headings; any-day sessions are a count, not a cell', () => {
  const s = PW.stripCells(plan('P', [day('A', 'mon'), day('B', 'wed'), day('B2', 'wed'), day('C', 'thu'), day('X', 'any'), day('Y', 'any')]));
  assert.deepStrictEqual(s.cells.map(c => c.key), ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
  assert.deepStrictEqual(s.cells.map(c => c.on), [true, false, true, true, false, false, false]);
  assert.strictEqual(s.any, 2);
});

check('stripCells: a plan of any-day sessions lights no cell; a rest heading still lights its weekday', () => {
  const a = PW.stripCells(plan('P', [day('X', 'any')]));
  assert.ok(a.cells.every(c => !c.on));
  assert.strictEqual(a.any, 1);
  const r = PW.stripCells(plan('R', [day('Rest & Recovery', 'any', []), day('Rest', 'sun', [])]));
  assert.deepStrictEqual(r.cells.map(c => c.on), [false, false, false, false, false, false, true]);
});

check('done: only a workout dated inside this week counts; last week and next week do not', () => {
  const NEXT_MON = '2026-12-14', LAST_SUN = '2026-12-06';
  for (const date of [NEXT_MON, LAST_SUN]) {
    const w = PW.buildWeek({ plan: GOTB, workouts: [wk(date, 'Get Over The Bar', 'A · Pull', 30)], today: WED, weekStart: 'mon' });
    assert.strictEqual(w.rows[0].done, null, date + ' is outside the week');
    assert.strictEqual(w.doneCount, 0);
  }
  const inside = PW.buildWeek({ plan: GOTB, workouts: [wk(SUN, 'Get Over The Bar', 'A · Pull', 30)], today: WED, weekStart: 'mon' });
  assert.ok(inside.rows[0].done, 'the last day of the week still counts');
});

check('kitLine: none, one or two names whole, more than two cut to two and "+n"', () => {
  assert.strictEqual(PW.kitLine([]), 'No equipment');
  assert.strictEqual(PW.kitLine(['Pull-up bar']), 'Pull-up bar');
  assert.strictEqual(PW.kitLine(['Pull-up bar', 'Box or step']), 'Pull-up bar, Box or step');
  assert.strictEqual(PW.kitLine(['Pull-up bar', 'Box or step', 'Dumbbells']), 'Pull-up bar, Box or step +1');
  assert.strictEqual(PW.kitLine(['a', 'b', 'c', 'd', 'e']), 'a, b +3');
});

console.log(`plan week timeline OK (${n} checks)`);
