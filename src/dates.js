'use strict';
/* Calendar helpers. Pure — no DOM, no obsidian import.

   All dates cross module boundaries as ISO `YYYY-MM-DD` strings (the same
   shape Obsidian daily notes and the workout filenames use); Date objects
   stay local to a function. Construction goes through the (y, m, d) Date
   constructor so everything is LOCAL time — `new Date('2026-08-26')` parses
   as UTC midnight and shifts a day in any non-UTC zone. */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const pad2 = n => String(n).padStart(2, '0');

const toISO = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

function fromISO(iso) {
  const m = (iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = +m[1], mo = +m[2], day = +m[3];
  const d = new Date(y, mo - 1, day);
  /* A date that does not survive the round trip is not a date: the Date
     constructor rolls 2026-11-31 over to 1 December, and a workout note must
     not be quietly moved to another day. It reads as unreadable (null), exactly
     like a malformed one. (Years 0-99 are also caught: Date maps them to 19xx.) */
  if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day) return null;
  return d;
}

const todayISO = () => toISO(new Date());

/* getDay(): 0=Sun..6=Sat → our mon-first keys. */
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const weekdayKey = iso => {
  const d = fromISO(iso);
  return d ? DAY_KEYS[d.getDay()] : null;
};

function addDays(iso, n) {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/* ISO date of the first day of the week containing `iso`. `weekStart` is a
   weekday key ('mon' | 'sat' | 'sun' ...); anything else — an old data.json,
   a hand edit — means Monday, as it always has. */
function startOfWeek(iso, weekStart) {
  const d = fromISO(iso);
  const k = DAY_KEYS.indexOf(weekStart);
  const first = k < 0 ? 1 : k;
  const back = (d.getDay() - first + 7) % 7;
  d.setDate(d.getDate() - back);
  return toISO(d);
}

/* Short human date — "26 Aug" or "26 Aug 2025" when not this year. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtShort(iso) {
  const d = fromISO(iso);
  if (!d) return iso || '';
  const now = new Date();
  const y = d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${y}`;
}

/* Long human date: "Monday 28 December", with the year when it is not this one. { weekday: false } leaves the day's name off. */
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function fmtLong(iso, opts) {
  const d = fromISO(iso);
  if (!d) return iso || '';
  const day = opts && opts.weekday === false ? '' : `${LONG_DAYS[d.getDay()]} `;
  const y = d.getFullYear() === new Date().getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${day}${d.getDate()} ${LONG_MONTHS[d.getMonth()]}${y}`;
}

function monthLabel(iso) {
  const d = fromISO(iso);
  return d ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}` : '';
}

/* "December 2026", for a heading with a line of its own. */
function monthLong(iso) {
  const d = fromISO(iso);
  return d ? `${LONG_MONTHS[d.getMonth()]} ${d.getFullYear()}` : '';
}

/* Whole days from a → b (negative when b is before a). */
function daysBetween(aIso, bIso) {
  const a = fromISO(aIso), b = fromISO(bIso);
  if (!a || !b) return null;
  return Math.round((b - a) / 86400000);
}

module.exports = {
  ISO_DATE, toISO, fromISO, todayISO, weekdayKey, addDays,
  startOfWeek, fmtShort, fmtLong, monthLabel, monthLong, daysBetween,
};
