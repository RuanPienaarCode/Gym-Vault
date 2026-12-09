'use strict';
/* PROFILE MONTH CALENDAR, DRAWN (refine 2026-12, lane 5b). The grid logic is tests/month-calendar.test.cjs; this pins what
   the page does with it.

   CONTRACT (agreed before the code):
     .gv-pg-cal holds: a head with a previous arrow (.gv-pg-prev), the month title (.gv-pg-caltitle) and a next arrow
     (.gv-pg-next); seven weekday heads (.gv-pg-wd); the day cells (.gv-pg-day); a legend (.gv-pg-legend); and the
     "Log a past session" button (.gv-pg-log).
     - Arrows move the month in place (no page re-render); "next" is disabled in the current month; the month is kept in
       ctx.state for the rest of the day, so Back from a session lands on the month that was open.
     - A cell is `is-trained`, `is-today`, `is-planned` (a dot: future days of the ACTIVE main plan's weekdays only) or `is-out`
       (a leading / trailing day). A trained day is a button that opens that day's session through the route History uses:
       ctx.nav('history', { session: <note name> }). Two sessions on one day open the later one (History lists both).
     - An untrained day that is today or earlier is a button that PICKS it (aria-pressed); a future day and a day outside
       the month are not buttons.
     - "Log a past session" opens the existing manual log flow, ctx.startLog(null, null, opts): with no day picked
       { pickDate: true } (what History's button passes); with a day picked { date: <that day> } (startDraft accepts a past
       date and pre-fills it). Nothing is written by the page; startLog is not called before the tap. */
const assert = require('node:assert');
const F = require('./profile-fixture');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};
const { wk, text, all, one, click } = F;
const cells = r => all(one(r.root, 'gv-pg-cal'), 'gv-pg-day');
const cell = (r, iso) => { const c = cells(r).find(x => x.attrs['data-date'] === iso); if (!c) throw new Error('no cell ' + iso); return c; };
const has = (n, cls) => String(n.className).split(/\s+/).includes(cls);
const title = r => text(one(one(r.root, 'gv-pg-cal'), 'gv-pg-caltitle'));
const cal = r => one(r.root, 'gv-pg-cal');

const workouts = [wk('2026-12-02', 30), wk('2026-12-03', 20), wk('2026-12-07', 25), wk('2026-11-20', 40)];
const MAIN = F.plan([F.day('A Push', 'mon'), F.day('B Pull', 'wed'), F.day('Rest', 'sun'), F.day('C Legs', 'fri')]);

check('C1 December 2026 opens on the current month with five rows of seven and the weekday heads from the week start', () => {
  const r = F.render({ workouts });
  assert.strictEqual(title(r), 'December 2026');
  assert.strictEqual(cells(r).length, 35);
  assert.deepStrictEqual(all(cal(r), 'gv-pg-wd').map(text), ['M', 'T', 'W', 'T', 'F', 'S', 'S']);
  const sat = F.render({ workouts, settings: { weekStart: 'sat' } });
  assert.deepStrictEqual(all(cal(sat), 'gv-pg-wd').map(text), ['S', 'S', 'M', 'T', 'W', 'T', 'F']);
  assert.strictEqual(cells(sat)[0].attrs['data-date'], '2026-11-28');
});
check('C2 trained days are lit, today is ringed, leading and trailing days are quiet', () => {
  const r = F.render({ workouts });
  const lit = cells(r).filter(c => has(c, 'is-trained')).map(c => c.attrs['data-date']);
  assert.deepStrictEqual(lit, ['2026-12-02', '2026-12-03', '2026-12-07']);
  assert.deepStrictEqual(cells(r).filter(c => has(c, 'is-today')).map(c => c.attrs['data-date']), ['2026-12-08']);
  assert.ok(has(cell(r, '2026-11-30'), 'is-out'));
  assert.ok(has(cell(r, '2027-01-03'), 'is-out'));
  assert.ok(!has(cell(r, '2026-11-30'), 'is-trained'));
});
check('C3 planned dots: the active plan\'s weekdays, future days only (a rest day and the past get none)', () => {
  const r = F.render({ workouts, plan: MAIN });
  const dots = cells(r).filter(c => has(c, 'is-planned')).map(c => c.attrs['data-date']);
  assert.deepStrictEqual(dots, ['2026-12-09', '2026-12-11', '2026-12-14', '2026-12-16', '2026-12-18', '2026-12-21', '2026-12-23', '2026-12-25', '2026-12-28', '2026-12-30']);
  assert.ok(!has(cell(r, '2026-12-14'), 'is-trained'));
  assert.ok(!has(cell(r, '2026-12-13'), 'is-planned'), 'Sunday is a rest day in this plan');
  assert.strictEqual(cells(r).filter(c => has(c, 'is-planned') && c.attrs['data-date'] <= F.TODAY).length, 0);
  const noPlan = F.render({ workouts, plan: null });
  assert.strictEqual(cells(noPlan).filter(c => has(c, 'is-planned')).length, 0, 'no active plan: no dots');
  assert.ok(!/Planned/.test(text(one(cal(noPlan), 'gv-pg-legend'))), 'and no "Planned" in the legend');
});
check('C4 only the ACTIVE main plan draws dots: add-on and backup plans on the same weekdays do not', () => {
  /* the page asks ctx.activePlan() and nothing else; an add-on plan in data.plans must not add a dot on Tuesday */
  const addon = { name: 'Add', fm: { parallel: 'true' }, model: { days: [F.day('Run', 'tue')] } };
  const r = F.render({ workouts, plan: MAIN, plans: [MAIN, addon] });
  assert.ok(!has(cell(r, '2026-12-15'), 'is-planned'));
});
check('C5 the legend names what is on the grid', () => {
  const r = F.render({ workouts, plan: MAIN });
  assert.strictEqual(text(one(cal(r), 'gv-pg-legend')), 'Trained Today Planned');
});
check('C6 the arrows move the month in place; "next" is dead in the current month and alive once you have gone back', () => {
  const r = F.render({ workouts });
  const next = one(cal(r), 'gv-pg-next'), prev = one(cal(r), 'gv-pg-prev');
  assert.strictEqual(next.attrs.disabled, 'true', 'December is the current month');
  assert.strictEqual(next.attrs['aria-label'], 'Next month');
  assert.strictEqual(prev.attrs['aria-label'], 'Previous month');
  click(next);
  assert.strictEqual(title(r), 'December 2026', 'a dead arrow moves nothing');
  click(prev);
  assert.strictEqual(title(r), 'November 2026');
  assert.ok(!one(cal(r), 'gv-pg-next').attrs.disabled, 'November: next is open');
  assert.deepStrictEqual(cells(r).filter(c => has(c, 'is-trained')).map(c => c.attrs['data-date']), ['2026-11-20']);
  assert.strictEqual(cells(r).filter(c => has(c, 'is-today')).length, 0);
  click(one(cal(r), 'gv-pg-next'));
  assert.strictEqual(title(r), 'December 2026');
  assert.strictEqual(r.calls.reload, 0, 'no page re-render');
  assert.strictEqual(r.calls.nav.length, 0);
});
check('C7 going back across a year end: January 2026 <- Feb ... and December 2025 after January 2026', () => {
  const r = F.render({ workouts });
  for (let i = 0; i < 11; i++) click(one(cal(r), 'gv-pg-prev'));
  assert.strictEqual(title(r), 'January 2026');
  click(one(cal(r), 'gv-pg-prev'));
  assert.strictEqual(title(r), 'December 2025');
});
check('C8 the shown month is kept in ctx.state for the day, so Back lands on it; a new day starts at the current month', () => {
  const state = {};
  const a = F.render({ workouts, state });
  click(one(cal(a), 'gv-pg-prev'));
  const b = F.render({ workouts, state });
  assert.strictEqual(title(b), 'November 2026');
  state.profileCal.at = '2026-12-07';
  const c = F.render({ workouts, state });
  assert.strictEqual(title(c), 'December 2026');
});
check('C9 tapping a trained day opens that session through the History route', () => {
  const r = F.render({ workouts });
  const c = cell(r, '2026-12-03');
  assert.strictEqual(c.tag, 'button');
  click(c);
  assert.deepStrictEqual(r.calls.nav, [['history', { session: workouts[1].name }]]);
});
check('C10 two sessions on one day: the later one opens', () => {
  const a = wk('2026-12-03', 20, [], { day: 'Morning' }); a.name = 'Aaa';
  const b = wk('2026-12-03', 30, [], { day: 'Evening', time: '18:00' }); b.name = 'Bbb';
  const r = F.render({ workouts: [a, b] });
  click(cell(r, '2026-12-03'));
  assert.strictEqual(r.calls.nav[0][1].session, 'Bbb');
});
check('C11 an empty past day (and today) can be picked; a future day and an outside day are not buttons', () => {
  const r = F.render({ workouts });
  assert.strictEqual(cell(r, '2026-12-04').tag, 'button');
  assert.strictEqual(cell(r, '2026-12-08').tag, 'button');
  assert.strictEqual(cell(r, '2026-12-09').tag, 'span');
  assert.strictEqual(cell(r, '2026-11-30').tag, 'span');
  assert.strictEqual(cell(r, '2027-01-02').tag, 'span');
});
check('C12 "Log a past session" with no day picked opens the flow with its date control (History\'s own opts)', () => {
  const r = F.render({ workouts });
  const log = one(cal(r), 'gv-pg-log');
  assert.strictEqual(text(log), 'Log a past session');
  assert.strictEqual(r.calls.startLog.length, 0, 'nothing happens before the tap');
  click(log);
  assert.deepStrictEqual(r.calls.startLog, [[null, null, { pickDate: true }]]);
});
check('C13 picking an empty past day pre-fills the flow with it; the label says which day; picking it again clears it', () => {
  const r = F.render({ workouts });
  const c = cell(r, '2026-12-04');
  assert.strictEqual(c.attrs['aria-pressed'], 'false');
  click(c);
  assert.strictEqual(cell(r, '2026-12-04').attrs['aria-pressed'], 'true');
  assert.ok(has(cell(r, '2026-12-04'), 'is-picked'));
  assert.strictEqual(text(one(cal(r), 'gv-pg-log')), 'Log a session for 4 Dec');
  click(one(cal(r), 'gv-pg-log'));
  assert.deepStrictEqual(r.calls.startLog, [[null, null, { date: '2026-12-04' }]]);
  click(cell(r, '2026-12-04'));
  assert.strictEqual(cell(r, '2026-12-04').attrs['aria-pressed'], 'false');
  assert.strictEqual(text(one(cal(r), 'gv-pg-log')), 'Log a past session');
});
check('C14 picking another day moves the pick; changing month drops it; today reads "for today"', () => {
  const r = F.render({ workouts });
  click(cell(r, '2026-12-04')); click(cell(r, '2026-12-05'));
  assert.deepStrictEqual(cells(r).filter(c => has(c, 'is-picked')).map(c => c.attrs['data-date']), ['2026-12-05']);
  click(cell(r, '2026-12-08'));
  assert.strictEqual(text(one(cal(r), 'gv-pg-log')), 'Log a session for today');
  click(one(cal(r), 'gv-pg-prev'));
  assert.strictEqual(text(one(cal(r), 'gv-pg-log')), 'Log a past session');
});
check('C15 every cell has a spoken label naming the day and its state', () => {
  const r = F.render({ workouts, plan: MAIN });
  assert.strictEqual(cell(r, '2026-12-03').attrs['aria-label'], 'Thu 3 Dec, trained. Open the session');
  assert.strictEqual(cell(r, '2026-12-04').attrs['aria-label'], 'Fri 4 Dec. Pick it to log a session');
  assert.strictEqual(cell(r, '2026-12-08').attrs['aria-label'], 'Tue 8 Dec, today. Pick it to log a session');
  assert.strictEqual(cell(r, '2026-12-09').attrs['aria-label'], 'Wed 9 Dec, planned');
  assert.strictEqual(cell(r, '2026-12-10').attrs['aria-label'], 'Thu 10 Dec');
});
check('C16 the page opens the log flow and a session only on a tap: rendering writes and starts nothing', () => {
  const r = F.render({ workouts, plan: MAIN });
  assert.deepStrictEqual([r.calls.nav.length, r.calls.startLog.length, r.calls.reload], [0, 0, 0]);
});

if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('profile-calendar OK');
