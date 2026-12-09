'use strict';
/* THE NUDGE ON TODAY: a pure decision (refinement 5c, Dec 2026).

   Obsidian cannot ring while it is closed, so this is a card that shows only while the app is open and says so ("It does
   not ring."). The decision is one function of plain values, so each rule is pinned without a DOM:

     N1  off by default: nothing shows unless the switch is on.
     N2  it shows when the LAST SESSION is at least N whole calendar days old (N boundary: N-1 no, N yes, N+1 yes).
     N3  whole CALENDAR days: 23:59 on day N-1 is still N-1, 00:00 on day N is N. The days come from ISO dates, not from
         elapsed hours, so a late-night session and an early-morning open are two days apart, not one.
     N4  with no session ever logged the card does not show.
     N5  a session logged TODAY, or a date in the future, never shows it.
     N6  a card dismissed today stays hidden today, and comes back tomorrow.
     N7  an open session in progress hides it (its Start would ask to discard the one that is open).
     N8  without a next session it still shows, and its Start does not (there is nothing to start): the model says so.
     N9  the words: "It has been N days." (1 day, 2 days) and "Next is <name>." only when there is a next session.
     N10 the interval is clamped to 1-14, default 3.
     N11 the row summary on Profile: "Off" when nothing is set; days + time + "calendar" once the file was written; "nudge"
         joined on when the nudge is on; seven days read "Every day".
     N12 "Use my plan's days": the plan's fixed weekdays, training days only (no rest day, no `any`), in week order. */
process.env.TZ = 'Europe/London'; // clocks change on 29 Mar and 25 Oct 2026: the day counts below must not feel it
const assert = require('node:assert');
const R = require('../src/reminders');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

const base = { on: true, after: 3, lastSession: '2026-12-05', today: '2026-12-08', hiddenOn: '', sessionOpen: false };
const show = o => R.nudgeDecision(Object.assign({}, base, o)).show;

check('N1 off by default: the switch decides first', () => {
  assert.strictEqual(show({ on: false }), false);
  assert.strictEqual(show({ on: undefined }), false);
  assert.strictEqual(show({ on: 'true' }), false, 'only a real true counts');
});

check('N2 boundary: N-1 days no, N days yes, N+1 days yes', () => {
  assert.strictEqual(show({ lastSession: '2026-12-07' }), false); // 1 day
  assert.strictEqual(show({ lastSession: '2026-12-06' }), false); // 2 days
  assert.strictEqual(show({ lastSession: '2026-12-05' }), true);  // 3 days
  assert.strictEqual(show({ lastSession: '2026-12-04' }), true);  // 4 days
  assert.strictEqual(R.nudgeDecision(Object.assign({}, base)).days, 3);
  assert.strictEqual(R.nudgeDecision(Object.assign({}, base, { lastSession: '2026-11-20' })).days, 18);
  assert.strictEqual(show({ after: 1, lastSession: '2026-12-07' }), true);
  assert.strictEqual(show({ after: 14, lastSession: '2026-11-25' }), false); // 13 days
  assert.strictEqual(show({ after: 14, lastSession: '2026-11-24' }), true);  // 14 days
});

check('N3 midnight: whole calendar days, month and year ends, clock changes', () => {
  /* the day before at 23:59 is the same as the day before at 00:01: dates only */
  assert.strictEqual(show({ today: '2026-12-07', lastSession: '2026-12-05' }), false); // 2 days at 23:59 on the 7th
  assert.strictEqual(show({ today: '2026-12-08', lastSession: '2026-12-05' }), true);  // 3 days at 00:00 on the 8th
  assert.strictEqual(show({ today: '2027-01-02', lastSession: '2026-12-30' }), true);  // across New Year: 3 days
  assert.strictEqual(show({ today: '2027-01-01', lastSession: '2026-12-30' }), false); // 2 days
  assert.strictEqual(show({ today: '2026-03-01', lastSession: '2026-02-26' }), true);  // 3 days across a 28-day February
  /* a daylight-saving change must not make a day 23 or 25 hours long */
  assert.strictEqual(show({ today: '2026-10-28', lastSession: '2026-10-25' }), true);
  assert.strictEqual(show({ today: '2026-03-30', lastSession: '2026-03-28' }), false);
});

check('N4 no session ever logged: no card', () => {
  assert.strictEqual(show({ lastSession: null }), false);
  assert.strictEqual(show({ lastSession: '' }), false);
  assert.strictEqual(show({ lastSession: undefined }), false);
  assert.strictEqual(show({ lastSession: 'not a date' }), false);
});

check('N5 a session today, or dated in the future, never shows it', () => {
  assert.strictEqual(show({ lastSession: '2026-12-08' }), false);
  assert.strictEqual(show({ lastSession: '2026-12-09' }), false);
  assert.strictEqual(show({ lastSession: '2026-12-08', after: 1 }), false, 'even at 1 day: 0 days is not 1');
});

check('N6 dismissed today stays hidden today; tomorrow it is back', () => {
  assert.strictEqual(show({ hiddenOn: '2026-12-08' }), false);
  assert.strictEqual(show({ hiddenOn: '2026-12-07' }), true, 'hidden yesterday means nothing today');
  assert.strictEqual(show({ hiddenOn: '2026-12-08', today: '2026-12-09' }), true);
  assert.strictEqual(show({ hiddenOn: '' }), true);
});

check('N7 a session in progress hides it', () => {
  assert.strictEqual(show({ sessionOpen: true }), false);
});

check('N8 with no next session it still shows, and says there is nothing to start', () => {
  const d = R.nudgeModel(Object.assign({}, base, { nextName: '' }));
  assert.strictEqual(d.show, true);
  assert.strictEqual(d.line, 'It has been 3 days.');
  assert.strictEqual(d.nextLine, '');
  assert.strictEqual(d.canStart, false);
  const e = R.nudgeModel(Object.assign({}, base, { nextName: 'B · Push + Volume' }));
  assert.strictEqual(e.nextLine, 'Next is B · Push + Volume.');
  assert.strictEqual(e.canStart, true);
  assert.strictEqual(R.nudgeModel(Object.assign({}, base, { on: false, nextName: 'X' })).show, false);
});

check('N9 the words', () => {
  assert.strictEqual(R.nudgeLine(1), 'It has been 1 day.');
  assert.strictEqual(R.nudgeLine(2), 'It has been 2 days.');
  assert.strictEqual(R.nudgeLine(30), 'It has been 30 days.');
});

check('N10 the interval is clamped to 1-14, default 3', () => {
  assert.strictEqual(R.clampAfter(0), 1);
  assert.strictEqual(R.clampAfter(-5), 1);
  assert.strictEqual(R.clampAfter(15), 14);
  assert.strictEqual(R.clampAfter(99), 14);
  assert.strictEqual(R.clampAfter('7'), 7);
  assert.strictEqual(R.clampAfter('x'), 3);
  assert.strictEqual(R.clampAfter(undefined), 3);
  assert.strictEqual(R.clampAfter(4.6), 5);
  assert.strictEqual(R.DEFAULT_AFTER, 3);
  /* a stored 40 (a hand edit) behaves as 14 */
  assert.strictEqual(show({ after: 40, lastSession: '2026-11-24' }), true);
  assert.strictEqual(show({ after: 40, lastSession: '2026-11-25' }), false);
});

check('N11 the row summary: off / days + time / nudge', () => {
  const off = { added: null, nudgeOn: false, nudgeAfter: 3 };
  assert.strictEqual(R.rowSummary(off), 'Off');
  const added = { date: '2026-12-08', time: '12:30', days: ['mon', 'wed', 'thu'], at: '18:00', how: 'opened' };
  assert.strictEqual(R.rowSummary({ added, nudgeOn: false, nudgeAfter: 3 }), 'Mon, Wed, Thu at 18:00 · calendar file');
  assert.strictEqual(R.rowSummary({ added, nudgeOn: true, nudgeAfter: 3 }), 'Mon, Wed, Thu at 18:00 · calendar file · nudge');
  assert.strictEqual(R.rowSummary({ added: null, nudgeOn: true, nudgeAfter: 3 }), 'Nudge on Today after 3 days');
  assert.strictEqual(R.rowSummary({ added: null, nudgeOn: true, nudgeAfter: 1 }), 'Nudge on Today after 1 day');
  const every = Object.assign({}, added, { days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], at: '06:30' });
  assert.strictEqual(R.rowSummary({ added: every, nudgeOn: false, nudgeAfter: 3 }), 'Every day at 06:30 · calendar file');
  /* choosing days or a time but never tapping Add to calendar is still Off: nothing was written */
  assert.strictEqual(R.rowSummary({ added: null, nudgeOn: false, nudgeAfter: 3, days: ['mon'], time: '07:00' }), 'Off');
});

check('N12 Use my plan\'s days: fixed training weekdays only, in week order', () => {
  const isRest = d => /rest/i.test(d.name);
  const days = [
    { name: 'C · Legs', weekday: 'thu' },
    { name: 'A · Pull', weekday: 'mon' },
    { name: 'Rest', weekday: 'sun' },
    { name: 'B · Push', weekday: 'wed' },
    { name: 'Easy run', weekday: 'any' },
    { name: 'Odd', weekday: 'mon' },
  ];
  assert.deepStrictEqual(R.trainingWeekdays(days, isRest), ['mon', 'wed', 'thu']);
  assert.deepStrictEqual(R.trainingWeekdays([{ name: 'Easy run', weekday: 'any' }], isRest), []);
  assert.deepStrictEqual(R.trainingWeekdays([], isRest), []);
  assert.deepStrictEqual(R.trainingWeekdays(null, isRest), []);
});

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('reminders-nudge: all checks passed');
