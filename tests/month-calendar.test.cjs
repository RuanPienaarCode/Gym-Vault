'use strict';
/* THE PROFILE MONTH CALENDAR'S GRID (refine 2026-12, lane 5b). Pure logic in src/month-calendar.js; the page only draws it.

   CONTRACT (agreed before the code):
     monthGrid({ year, month, weekStart, today, trained, planned })
        year, month (0-11), weekStart ('mon' | 'sat' | 'sun', the Settings value; anything else is Monday, as
        dates.startOfWeek reads it), today (ISO), trained (array or Set of ISO days), planned (weekday keys the ACTIVE
        main plan trains on)
        -> { year, month, title: 'December 2026', weekdays: [{ key, letter, name } x 7, the week's first day first],
             weeks: [[cell x 7] ...], prev: { year, month }, next: { year, month }, canGoNext }
        cell: { iso, day, inMonth, trained, today, future, planned, canLog }
     A week row starts on weekStart and the rows run from the week holding the 1st to the week holding the last day:
     leading and trailing days are in the grid (inMonth false) and carry NO flags. `planned` is true on FUTURE in-month
     days whose weekday the plan trains on, never on today or the past. `canLog` is an in-month, not-trained day that is
     today or earlier. canGoNext is false in the current month and after it.
     shiftMonth(year, month, delta) -> { year, month }, across year ends.
     plannedWeekdays(plan) -> weekday keys (week order mon..sun) the plan names a NON-REST day on; `any` fills nothing fixed.
     weekRangeLabel(startIso) -> '7 to 13 Dec', or '28 Dec to 3 Jan' across a month. */
const assert = require('node:assert');
const { monthGrid, shiftMonth, plannedWeekdays, weekRangeLabel, dayLabel } = require('../src/month-calendar');
const { weekdayKey, addDays, fromISO } = require('../src/dates');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const dim = (y, m) => new Date(y, m + 1, 0).getDate();
const TODAY = '2026-12-08';
const grid = (y, m, o) => monthGrid(Object.assign({ year: y, month: m, weekStart: 'mon', today: TODAY, trained: [], planned: [] }, o));

check('G1 every month 2020-2030, every week start: rows of 7, contiguous days, first column is the week start', () => {
  const firstDays = { mon: new Set(), sat: new Set(), sun: new Set() };
  for (const ws of ['mon', 'sat', 'sun']) {
    for (let y = 2020; y <= 2030; y++) for (let m = 0; m < 12; m++) {
      const g = grid(y, m, { weekStart: ws });
      const label = `${y}-${m + 1} ${ws}`;
      assert.ok(g.weeks.length >= 4 && g.weeks.length <= 6, `${label}: ${g.weeks.length} rows`);
      let prev = null;
      for (const row of g.weeks) {
        assert.strictEqual(row.length, 7, `${label}: a row of ${row.length}`);
        for (const c of row) { if (prev) assert.strictEqual(c.iso, addDays(prev, 1), `${label}: ${c.iso} does not follow ${prev}`); prev = c.iso; }
        assert.strictEqual(weekdayKey(row[0].iso), ws, `${label}: row starts on ${weekdayKey(row[0].iso)}`);
        assert.ok(row.some(c => c.inMonth), `${label}: a row with no day of the month`);
      }
      const inMonth = g.weeks.flat().filter(c => c.inMonth);
      assert.strictEqual(inMonth.length, dim(y, m), `${label}: ${inMonth.length} days of the month`);
      assert.strictEqual(inMonth[0].iso, iso(y, m, 1)); assert.strictEqual(inMonth[inMonth.length - 1].iso, iso(y, m, dim(y, m)));
      firstDays[ws].add(weekdayKey(iso(y, m, 1)));
    }
  }
  for (const ws of Object.keys(firstDays)) assert.strictEqual(firstDays[ws].size, 7, `${ws}: months start on ${[...firstDays[ws]].join(',')} only`);
});
check('G2 February in a leap year has 29 days, otherwise 28 (the grid never invents or drops the 29th)', () => {
  assert.strictEqual(grid(2028, 1).weeks.flat().filter(c => c.inMonth).length, 29);
  assert.strictEqual(grid(2027, 1).weeks.flat().filter(c => c.inMonth).length, 28);
  assert.strictEqual(grid(2100, 1).weeks.flat().filter(c => c.inMonth).length, 28, '2100 is not a leap year');
  /* Feb 2027 starts on a Monday and has 28 days: exactly four rows with no leading or trailing day at all. */
  const g = grid(2027, 1);
  assert.strictEqual(g.weeks.length, 4);
  assert.ok(g.weeks.flat().every(c => c.inMonth));
});
check('G3 December 2026 (Monday start) is the grid the mockup drew: 30 Nov leads, 3 Jan trails, five rows', () => {
  const g = grid(2026, 11);
  assert.strictEqual(g.title, 'December 2026');
  assert.deepStrictEqual(g.weekdays.map(d => d.letter), ['M', 'T', 'W', 'T', 'F', 'S', 'S']);
  assert.deepStrictEqual(g.weekdays.map(d => d.name), ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
  assert.strictEqual(g.weeks.length, 5);
  assert.deepStrictEqual(g.weeks[0].map(c => c.day), [30, 1, 2, 3, 4, 5, 6]);
  assert.deepStrictEqual(g.weeks[0].map(c => c.inMonth), [false, true, true, true, true, true, true]);
  assert.deepStrictEqual(g.weeks[4].map(c => c.day), [28, 29, 30, 31, 1, 2, 3]);
  assert.strictEqual(g.weeks[4][4].iso, '2027-01-01');
});
check('G4 a Saturday week start puts Saturday first (the plugin\'s own week rule, dates.startOfWeek)', () => {
  const g = grid(2026, 11, { weekStart: 'sat' });
  assert.deepStrictEqual(g.weekdays.map(d => d.key), ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']);
  assert.strictEqual(g.weeks[0][0].iso, '2026-11-28');
  const unknown = grid(2026, 11, { weekStart: 'banana' });
  assert.strictEqual(unknown.weekdays[0].key, 'mon', 'an unknown week start is Monday');
});
check('G5 December -> January and back: the year moves with the month', () => {
  assert.deepStrictEqual(shiftMonth(2026, 11, 1), { year: 2027, month: 0 });
  assert.deepStrictEqual(shiftMonth(2027, 0, -1), { year: 2026, month: 11 });
  assert.deepStrictEqual(shiftMonth(2026, 5, -6), { year: 2025, month: 11 });
  assert.deepStrictEqual(shiftMonth(2026, 5, 0), { year: 2026, month: 5 });
  const g = grid(2026, 11, { today: '2027-03-01' });
  assert.deepStrictEqual(g.next, { year: 2027, month: 0 });
  assert.deepStrictEqual(grid(2027, 0, { today: '2027-03-01' }).prev, { year: 2026, month: 11 });
});
check('G6 "next" is open before the current month and closed in it (and after it)', () => {
  assert.strictEqual(grid(2026, 10).canGoNext, true, 'November, today is 8 Dec');
  assert.strictEqual(grid(2026, 11).canGoNext, false, 'the current month');
  assert.strictEqual(grid(2027, 0).canGoNext, false, 'after the current month');
  assert.strictEqual(grid(2025, 11).canGoNext, true, 'a year ago');
});
check('G7 trained days are lit only inside the month; leading / trailing days carry no flags', () => {
  const g = grid(2026, 11, { trained: new Set(['2026-12-02', '2026-12-03', '2026-12-07', '2026-11-30', '2027-01-02']) });
  const by = Object.fromEntries(g.weeks.flat().map(c => [c.iso, c]));
  for (const d of ['2026-12-02', '2026-12-03', '2026-12-07']) assert.strictEqual(by[d].trained, true, d);
  assert.strictEqual(by['2026-12-04'].trained, false);
  assert.strictEqual(by['2026-11-30'].trained, false, 'a leading day belongs to November');
  assert.strictEqual(by['2027-01-02'].trained, false, 'a trailing day belongs to January');
  for (const c of g.weeks.flat().filter(c => !c.inMonth)) assert.deepStrictEqual([c.trained, c.today, c.planned, c.canLog], [false, false, false, false], c.iso);
});
check('G8 today is ringed once; in another month nothing is', () => {
  const g = grid(2026, 11);
  assert.deepStrictEqual(g.weeks.flat().filter(c => c.today).map(c => c.iso), ['2026-12-08']);
  assert.strictEqual(grid(2026, 10).weeks.flat().filter(c => c.today).length, 0);
  /* the 30 Nov of the December grid is a leading day, never "today" even when today is 30 Nov */
  const lead = grid(2026, 11, { today: '2026-11-30' });
  assert.strictEqual(lead.weeks.flat().filter(c => c.today).length, 0);
});
check('G9 planned dots sit on FUTURE days of the plan\'s weekdays only (today and the past never get one)', () => {
  /* the plan trains Mon, Wed, Fri; today is Tuesday 8 Dec */
  const g = grid(2026, 11, { planned: ['mon', 'wed', 'fri'] });
  const dots = g.weeks.flat().filter(c => c.planned).map(c => c.iso);
  assert.deepStrictEqual(dots, ['2026-12-09', '2026-12-11', '2026-12-14', '2026-12-16', '2026-12-18', '2026-12-21', '2026-12-23', '2026-12-25', '2026-12-28', '2026-12-30']);
  assert.ok(dots.every(d => d > TODAY && ['mon', 'wed', 'fri'].includes(weekdayKey(d))));
  const onToday = grid(2026, 11, { today: '2026-12-09', planned: ['wed'] });
  assert.strictEqual(onToday.weeks.flat().find(c => c.iso === '2026-12-09').planned, false, 'today is not a future day');
  assert.strictEqual(grid(2026, 10, { planned: ['mon', 'wed', 'fri'] }).weeks.flat().filter(c => c.planned).length, 0, 'a past month has no planned days');
  assert.strictEqual(grid(2027, 0, { planned: ['mon'] }).weeks.flat().filter(c => c.planned).length, 4, 'a future month is all future: its four Mondays (4, 11, 18, 25 Jan 2027)');
  assert.strictEqual(grid(2026, 11, { planned: [] }).weeks.flat().filter(c => c.planned).length, 0);
});
check('G10 canLog: an untrained day that is today or earlier, inside the month', () => {
  const g = grid(2026, 11, { trained: ['2026-12-02'] });
  const by = Object.fromEntries(g.weeks.flat().map(c => [c.iso, c]));
  assert.strictEqual(by['2026-12-02'].canLog, false, 'a trained day opens its session instead');
  assert.strictEqual(by['2026-12-03'].canLog, true);
  assert.strictEqual(by['2026-12-08'].canLog, true, 'today');
  assert.strictEqual(by['2026-12-09'].canLog, false, 'tomorrow cannot have happened');
  assert.strictEqual(by['2026-12-09'].future, true);
  assert.strictEqual(by['2026-12-08'].future, false);
});
check('G11 plannedWeekdays: named, non-rest days of the plan; rest days and `any` fill nothing', () => {
  const plan = { model: { days: [
    { name: 'A Push', weekday: 'mon', items: [{ exercise: 'Push-ups' }] },
    { name: 'B Pull', weekday: 'wed', items: [{ exercise: 'Pull-ups' }] },
    { name: 'Rest', weekday: 'sun', items: [] },
    { name: 'Gap filler', weekday: 'any', items: [{ exercise: 'Walk' }] },
    { name: 'C Legs', weekday: 'fri', items: [{ exercise: 'Squat' }] },
  ] } };
  assert.deepStrictEqual(plannedWeekdays(plan), ['mon', 'wed', 'fri']);
  assert.deepStrictEqual(plannedWeekdays(null), []);
  assert.deepStrictEqual(plannedWeekdays({ model: { days: [{ name: 'x', weekday: 'any', items: [{ exercise: 'Walk' }] }] } }), []);
});
check('G12 weekRangeLabel: "7 to 13 Dec", and both months when the week crosses one', () => {
  assert.strictEqual(weekRangeLabel('2026-12-07'), '7 to 13 Dec');
  assert.strictEqual(weekRangeLabel('2026-12-28'), '28 Dec to 3 Jan');
  assert.strictEqual(weekRangeLabel('2026-12-05'), '5 to 11 Dec');
  assert.strictEqual(weekRangeLabel('2026-02-23'), '23 Feb to 1 Mar');
});
check('G13 the grid is computed in local days: no off-by-one in a non-UTC zone (dates.fromISO round trip)', () => {
  const g = grid(2026, 2);   // March 2026: DST starts in many zones this month
  const days = g.weeks.flat();
  for (let i = 1; i < days.length; i++) assert.strictEqual(fromISO(days[i].iso).getDate() - fromISO(days[i - 1].iso).getDate() === 1 || days[i].day === 1, true, days[i].iso);
});
check('G14 dayLabel: "Wed 2 Dec"', () => {
  assert.strictEqual(dayLabel('2026-12-02'), 'Wed 2 Dec');
  assert.strictEqual(dayLabel('2027-01-01'), 'Fri 1 Jan');
});

if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('month-calendar OK');
