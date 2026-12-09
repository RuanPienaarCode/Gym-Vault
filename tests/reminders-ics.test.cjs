'use strict';
/* THE CALENDAR FILE: a pure function of (time, days, now) -> iCalendar text (refinement 5c, Dec 2026).

   Apple Calendar rejects the WHOLE file for one bad line, so the text is pinned line by line:
     I1  CRLF line ends only; the file ends with a CRLF; no bare LF.
     I2  no line is longer than 75 octets (a middle dot is two), a fold starts with one space, and unfolding
         gives back the original text.
     I3  TEXT is escaped per RFC 5545: backslash, semicolon, comma, newline.
     I4  Mon/Wed/Thu 18:00 on Tue 8 Dec 2026 12:30 (SAST) is exactly the text below (floating local time, the way
         the owner's Nudge plugin writes it: no Z and no TZID, so 18:00 means 18:00 wherever the phone is).
     I5  one weekly event per chosen weekday: seven days gives seven events, one day gives one; each has its own UID
         that depends only on the weekday (so adding the file again updates the events), a DTSTAMP, 30 minutes,
         and a display alarm at the start time.
     I6  a midnight time and a late time carry into the next day; the BYDAY code is the START day's.
     I7  the first occurrence is today when today is chosen, else the next such weekday.
     I8  nothing valid to write (no day, a bad time) throws and returns no text.
     I9  the UID is the same whatever the clock says. */
process.env.TZ = 'Africa/Johannesburg';
const assert = require('node:assert');
const R = require('../src/reminders');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

const NOW = new Date(2026, 11, 8, 12, 30, 0); // Tue 8 Dec 2026 12:30 local = 10:30Z
const lines = text => text.split('\r\n');
const unfold = text => text.replace(/\r\n /g, '');
const octets = s => Buffer.byteLength(s, 'utf8');

const EXPECTED_MWT = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Gym Vault//Reminders for Obsidian//EN',
  'CALSCALE:GREGORIAN',
  'METHOD:PUBLISH',
  'X-WR-CALNAME:Gym Vault',
  'BEGIN:VEVENT',
  'UID:gym-vault-train-mon@gym-app.obsidian',
  'DTSTAMP:20261208T103000Z',
  'LAST-MODIFIED:20261208T103000Z',
  'SEQUENCE:' + Math.floor(NOW.getTime() / 60000),
  'SUMMARY:Train · Gym Vault',
  'DTSTART:20261214T180000',
  'DTEND:20261214T183000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO',
  'DESCRIPTION:Time to train\\, then log it in Gym Vault. Today shows what is next.',
  'TRANSP:TRANSPARENT',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'DESCRIPTION:Train · Gym Vault',
  'TRIGGER;RELATED=START:PT0M',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:gym-vault-train-wed@gym-app.obsidian',
  'DTSTAMP:20261208T103000Z',
  'LAST-MODIFIED:20261208T103000Z',
  'SEQUENCE:' + Math.floor(NOW.getTime() / 60000),
  'SUMMARY:Train · Gym Vault',
  'DTSTART:20261209T180000',
  'DTEND:20261209T183000',
  'RRULE:FREQ=WEEKLY;BYDAY=WE',
  'DESCRIPTION:Time to train\\, then log it in Gym Vault. Today shows what is next.',
  'TRANSP:TRANSPARENT',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'DESCRIPTION:Train · Gym Vault',
  'TRIGGER;RELATED=START:PT0M',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:gym-vault-train-thu@gym-app.obsidian',
  'DTSTAMP:20261208T103000Z',
  'LAST-MODIFIED:20261208T103000Z',
  'SEQUENCE:' + Math.floor(NOW.getTime() / 60000),
  'SUMMARY:Train · Gym Vault',
  'DTSTART:20261210T180000',
  'DTEND:20261210T183000',
  'RRULE:FREQ=WEEKLY;BYDAY=TH',
  'DESCRIPTION:Time to train\\, then log it in Gym Vault. Today shows what is next.',
  'TRANSP:TRANSPARENT',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'DESCRIPTION:Train · Gym Vault',
  'TRIGGER;RELATED=START:PT0M',
  'END:VALARM',
  'END:VEVENT',
  'END:VCALENDAR',
];

check('I4 Mon/Wed/Thu 18:00 is exactly this text (after unfolding)', () => {
  const text = R.buildIcs({ time: '18:00', days: ['mon', 'wed', 'thu'], now: NOW });
  assert.deepStrictEqual(lines(unfold(text)).slice(0, -1), EXPECTED_MWT);
});

check('I4 the days come out in week order whatever order they were given in', () => {
  const a = R.buildIcs({ time: '18:00', days: ['thu', 'mon', 'wed'], now: NOW });
  const b = R.buildIcs({ time: '18:00', days: ['mon', 'wed', 'thu'], now: NOW });
  assert.strictEqual(a, b);
});

check('I1 CRLF only, and the file ends with CRLF', () => {
  const text = R.buildIcs({ time: '18:00', days: ['mon', 'wed', 'thu'], now: NOW });
  assert.ok(text.endsWith('\r\n'));
  assert.strictEqual(text.replace(/\r\n/g, '').indexOf('\n'), -1, 'a bare LF');
  assert.strictEqual(text.replace(/\r\n/g, '').indexOf('\r'), -1, 'a bare CR');
});

check('I2 no physical line is over 75 octets, a fold starts with one space, and unfolding restores the text', () => {
  const text = R.buildIcs({ time: '18:00', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], now: NOW });
  let folded = 0;
  for (const l of lines(text)) {
    assert.ok(octets(l) <= 75, 'line over 75 octets (' + octets(l) + '): ' + l);
    if (l.charAt(0) === ' ') folded++;
  }
  assert.ok(folded >= 7, 'the long DESCRIPTION line is folded once per event; saw ' + folded + ' folds');
  assert.ok(unfold(text).indexOf('Time to train\\, then log it in Gym Vault. Today shows what is next.') > 0);
});

check('I2 fold counts OCTETS and never splits a character', () => {
  const long = 'X:' + '·'.repeat(60); // 2 + 60 x 2 octets
  const out = R.fold(long);
  for (const l of out.split('\r\n')) assert.ok(octets(l) <= 75, 'over 75: ' + octets(l));
  assert.strictEqual(unfold(out), long);
  assert.ok(!/�/.test(out));
  const emoji = 'Y:' + '\u{1F4AA}'.repeat(30); // 4 octets each
  const e = R.fold(emoji);
  for (const l of e.split('\r\n')) assert.ok(octets(l) <= 75);
  assert.strictEqual(unfold(e), emoji);
  assert.strictEqual(R.fold('SHORT:line'), 'SHORT:line');
});

check('I3 escaping: backslash, semicolon, comma, newline (and only those)', () => {
  assert.strictEqual(R.esc('a\\b'), 'a\\\\b');
  assert.strictEqual(R.esc('a;b'), 'a\\;b');
  assert.strictEqual(R.esc('a,b'), 'a\\,b');
  assert.strictEqual(R.esc('a\nb'), 'a\\nb');
  assert.strictEqual(R.esc('a\r\nb'), 'a\\nb');
  assert.strictEqual(R.esc('plain: text.'), 'plain: text.');
  assert.strictEqual(R.esc('\\;,'), '\\\\\\;\\,');
  assert.strictEqual(R.esc(null), '');
});

check('I3 the comma in the real description is escaped in the file', () => {
  const text = R.buildIcs({ time: '18:00', days: ['mon'], now: NOW });
  assert.ok(unfold(text).indexOf('DESCRIPTION:Time to train\\, then') > 0);
  assert.ok(!/DESCRIPTION:Time to train, then/.test(unfold(text)));
});

check('I5 seven days = seven events, one day = one, each with its own stable UID', () => {
  const all = R.buildIcs({ time: '07:15', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], now: NOW });
  const uids = lines(unfold(all)).filter(l => l.startsWith('UID:'));
  assert.strictEqual(uids.length, 7);
  assert.strictEqual(new Set(uids).size, 7);
  assert.strictEqual(lines(all).filter(l => l === 'BEGIN:VEVENT').length, 7);
  assert.strictEqual(lines(all).filter(l => l === 'END:VEVENT').length, 7);
  assert.strictEqual(lines(all).filter(l => l === 'BEGIN:VALARM').length, 7);
  const byday = lines(all).filter(l => l.startsWith('RRULE:')).map(l => l.split('BYDAY=')[1]);
  assert.deepStrictEqual(byday, ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']);
  const one = R.buildIcs({ time: '07:15', days: ['sat'], now: NOW });
  assert.strictEqual(lines(one).filter(l => l === 'BEGIN:VEVENT').length, 1);
  assert.deepStrictEqual(lines(one).filter(l => l.startsWith('UID:')), ['UID:gym-vault-train-sat@gym-app.obsidian']);
});

check('I5 every event: DTSTAMP, 30 minutes, a display alarm AT the start (offset zero from the start)', () => {
  const text = R.buildIcs({ time: '06:00', days: ['mon', 'fri'], now: NOW });
  for (const l of lines(text).filter(l => l.startsWith('DTSTAMP:'))) assert.match(l, /^DTSTAMP:\d{8}T\d{6}Z$/);
  const starts = lines(text).filter(l => l.startsWith('DTSTART:')).map(l => l.slice(8));
  const ends = lines(text).filter(l => l.startsWith('DTEND:')).map(l => l.slice(6));
  assert.deepStrictEqual(starts, ['20261214T060000', '20261211T060000']); // Mon 14 Dec, Fri 11 Dec: week order
  assert.deepStrictEqual(ends, ['20261214T063000', '20261211T063000']);
  assert.strictEqual(lines(text).filter(l => l === 'ACTION:DISPLAY').length, 2);
  assert.strictEqual(lines(text).filter(l => l === 'TRIGGER;RELATED=START:PT0M').length, 2);
  /* floating local time: no Z and no TZID on the start and end */
  assert.ok(!lines(text).some(l => /^DTSTART.*(Z|TZID)/.test(l)));
  assert.ok(!lines(text).some(l => /^DTEND.*(Z|TZID)/.test(l)));
});

check('I6 midnight: 00:00 stays on its own day and ends at 00:30', () => {
  const text = R.buildIcs({ time: '00:00', days: ['wed'], now: NOW });
  assert.ok(lines(text).includes('DTSTART:20261209T000000'));
  assert.ok(lines(text).includes('DTEND:20261209T003000'));
  assert.ok(lines(text).includes('RRULE:FREQ=WEEKLY;BYDAY=WE'));
});

check('I6 23:45 ends at 00:15 the NEXT day; the repeat rule stays on the start day', () => {
  const text = R.buildIcs({ time: '23:45', days: ['sun'], now: NOW });
  assert.ok(lines(text).includes('DTSTART:20261213T234500'));
  assert.ok(lines(text).includes('DTEND:20261214T001500'));
  assert.ok(lines(text).includes('RRULE:FREQ=WEEKLY;BYDAY=SU'));
});

check('I6 23:45 on a month and year end carries over too', () => {
  const dec31 = new Date(2026, 11, 31, 9, 0, 0); // Thursday
  const text = R.buildIcs({ time: '23:45', days: ['thu'], now: dec31 });
  assert.ok(lines(text).includes('DTSTART:20261231T234500'));
  assert.ok(lines(text).includes('DTEND:20270101T001500'));
});

check('I7 today is the first occurrence when it is chosen; otherwise the next one', () => {
  const tue = R.buildIcs({ time: '18:00', days: ['tue'], now: NOW });
  assert.ok(lines(tue).includes('DTSTART:20261208T180000'));
  const mon = R.buildIcs({ time: '18:00', days: ['mon'], now: NOW });
  assert.ok(lines(mon).includes('DTSTART:20261214T180000'));
});

check('I8 nothing valid to write: no day, or a bad time, throws', () => {
  assert.throws(() => R.buildIcs({ time: '18:00', days: [], now: NOW }), /day/i);
  assert.throws(() => R.buildIcs({ time: '18:00', days: ['funday'], now: NOW }), /day/i);
  assert.throws(() => R.buildIcs({ time: '25:00', days: ['mon'], now: NOW }), /time/i);
  assert.throws(() => R.buildIcs({ time: '', days: ['mon'], now: NOW }), /time/i);
  assert.throws(() => R.buildIcs({ time: '18:60', days: ['mon'], now: NOW }), /time/i);
  assert.throws(() => R.buildIcs({ time: '6:00', days: ['mon'], now: NOW }), /time/i);
});

check('I9 the UID depends on the weekday only', () => {
  const a = R.buildIcs({ time: '18:00', days: ['mon', 'wed'], now: NOW });
  const b = R.buildIcs({ time: '05:30', days: ['wed'], now: new Date(2027, 2, 3, 8, 0, 0) });
  const uid = (t, d) => lines(t).find(l => l === `UID:gym-vault-train-${d}@gym-app.obsidian`);
  assert.ok(uid(a, 'wed'));
  assert.ok(uid(b, 'wed'));
  assert.strictEqual(R.uidFor('wed'), 'gym-vault-train-wed@gym-app.obsidian');
});

check('the file name and path come from the configured gym folder, never a hard-coded Gym', () => {
  assert.strictEqual(R.ICS_NAME, 'Gym Vault reminders.ics');
  assert.strictEqual(R.icsPathFor('Gym'), 'Gym/Gym Vault reminders.ics');
  assert.strictEqual(R.icsPathFor('Health/Training'), 'Health/Training/Gym Vault reminders.ics');
});

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('reminders-ics: all checks passed');
