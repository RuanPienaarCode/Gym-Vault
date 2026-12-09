'use strict';
/* REMINDERS, the pure half (refinement 5c, Dec 2026). No DOM, no obsidian import.

   THE HARD LIMIT. Obsidian cannot notify anyone while it is closed. So this plugin offers only what can really ring:
   a calendar file whose events the phone's Calendar rings, and, separately, a card on Today that shows only while the
   app is open and does not ring. Nothing here, or in the page, implies a push notification.

   What lives here:
     buildIcs        (time, days, now) -> the calendar text, one weekly event per weekday
     nudgeDecision   whether Today shows the "It has been N days" card
     rowSummary      the Profile row's second line
     trainingWeekdays  the weekdays of a plan's training days, for "Use my plan's days"

   WHAT WAS TAKEN FROM THE NUDGE PLUGIN (nudge-vault/src/ics.js, the owner's reminders plugin, which Apple Calendar
   accepts): CRLF line ends, folding at 75 OCTETS (an emoji is four, a middle dot two) never inside a character, TEXT
   escaping per RFC 5545, FLOATING local time (no Z, no TZID, so 18:00 is 18:00 wherever the phone is), a stable UID so
   adding the file again updates the events instead of duplicating them, and a display alarm. The code is rewritten for
   this plugin's data (weekly events, one per weekday), not copied.

   DESIGN NOTES, so nobody "tidies" them:
   - The UID depends on the WEEKDAY only. Time, date and clock never enter it; that is what makes "add it again" an update.
   - DTSTART is the first occurrence on or after today, and DTEND is a real DTEND (carrying into the next day for a
     23:45 start), the same way Nudge writes timed events. The RRULE's BYDAY is always the START day's.
   - SEQUENCE grows with the clock (minutes since 1970) and LAST-MODIFIED is the stamp: an update to the same UID
     carries a higher revision, which is how RFC 5545 says a calendar should tell a revision from the original.
   - TRANSP:TRANSPARENT: a workout reminder must not mark the person busy. */

const D = require('./dates');
const { WEEKDAYS, WEEKDAY_LABELS } = require('./constants');

const APP_NAME = 'Gym Vault';
const ICS_NAME = 'Gym Vault reminders.ics';
const DEFAULT_TIME = '18:00';
const DEFAULT_AFTER = 3;
const AFTER_MIN = 1;
const AFTER_MAX = 14;
const DURATION_MIN = 30;
const CRLF = '\r\n';
const BYDAY = { mon: 'MO', tue: 'TU', wed: 'WE', thu: 'TH', fri: 'FR', sat: 'SA', sun: 'SU' };

/* The vault path of the one file this feature writes. `gymRoot` is the gym folder as configured (never "Gym" by default here). */
const icsPathFor = gymRoot => `${String(gymRoot || '').replace(/\/+$/, '')}/${ICS_NAME}`;

const isTime = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const clampAfter = n => {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return DEFAULT_AFTER;
  return Math.min(AFTER_MAX, Math.max(AFTER_MIN, v));
};

/* The chosen weekdays, valid ones only, once each, in week order. */
const cleanDays = days => {
  const have = new Set(Array.isArray(days) ? days : []);
  return WEEKDAYS.filter(d => have.has(d));
};

/* ---- the calendar text --------------------------------------------------- */

/* TEXT escaping (RFC 5545 3.3.11): backslash first, then semicolon, comma and newline. */
const esc = s => String(s === undefined || s === null ? '' : s)
  .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

function byteLen(ch) {
  const c = ch.codePointAt(0);
  if (c < 0x80) return 1;
  if (c < 0x800) return 2;
  if (c < 0x10000) return 3;
  return 4;
}

/* Fold to 75 OCTETS, never inside a character, each continuation introduced by one space (which counts). */
function fold(line) {
  const out = [];
  let cur = '';
  let width = 0;
  for (const ch of Array.from(String(line))) {
    const w = byteLen(ch);
    if (width + w > 75) {
      out.push(cur);
      cur = ' ' + ch;
      width = 1 + w;
    } else {
      cur += ch;
      width += w;
    }
  }
  out.push(cur);
  return out.join(CRLF);
}

const pad2 = n => String(n).padStart(2, '0');
/* UTC stamp of a moment: 20261208T103000Z. */
const stampOf = d => `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
const dateVal = iso => String(iso).replace(/-/g, '');
/* Floating local time: no Z, no TZID. */
const localVal = (iso, hm) => `${dateVal(iso)}T${hm.replace(':', '')}00`;

/* A start time plus some minutes, carried into the next day when it wraps (23:45 + 30 = 00:15 the day AFTER). */
function plusMinutes(iso, hm, mins) {
  const [h, m] = hm.split(':').map(Number);
  const total = h * 60 + m + mins;
  const dayShift = Math.floor(total / 1440);
  const t = ((total % 1440) + 1440) % 1440;
  return { date: dayShift ? D.addDays(iso, dayShift) : iso, time: `${pad2(Math.floor(t / 60))}:${pad2(t % 60)}` };
}

/* The same id for a weekday forever: see the design notes at the top. */
const uidFor = day => `gym-vault-train-${day}@gym-app.obsidian`;

/* The first date on or after `todayIso` that falls on weekday `day`. */
function firstOn(todayIso, day) {
  for (let k = 0; k < 7; k++) {
    const iso = D.addDays(todayIso, k);
    if (D.weekdayKey(iso) === day) return iso;
  }
  return todayIso;
}

const SUMMARY = `Train \u00B7 ${APP_NAME}`;
const DESCRIPTION = `Time to train, then log it in ${APP_NAME}. Today shows what is next.`;

/* The calendar text for `days` at `time` (HH:MM, local), with `now` (a Date or ms) for the stamp and the first dates.
   Throws, and so writes nothing, when there is no valid day or the time is not HH:MM. */
function buildIcs(opts) {
  const o = opts || {};
  if (!isTime(o.time)) throw new Error('The time must be HH:MM, for example 18:00.');
  const days = cleanDays(o.days);
  if (!days.length) throw new Error('Choose at least one day.');
  const when = o.now instanceof Date ? o.now : new Date(o.now === undefined ? Date.now() : o.now);
  const stamp = stampOf(when);
  const seq = Math.floor(when.getTime() / 60000);
  const today = D.toISO(when);

  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${APP_NAME}//Reminders for Obsidian//EN`,
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(APP_NAME)}`,
  ];
  for (const day of days) {
    const first = firstOn(today, day);
    const end = plusMinutes(first, o.time, DURATION_MIN);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uidFor(day)}`,
      `DTSTAMP:${stamp}`,
      `LAST-MODIFIED:${stamp}`,
      `SEQUENCE:${seq}`,
      `SUMMARY:${esc(SUMMARY)}`,
      `DTSTART:${localVal(first, o.time)}`,
      `DTEND:${localVal(end.date, end.time)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${BYDAY[day]}`,
      `DESCRIPTION:${esc(DESCRIPTION)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(SUMMARY)}`,
      'TRIGGER;RELATED=START:PT0M',
      'END:VALARM',
      'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join(CRLF) + CRLF;
}

/* ---- the nudge on Today ---------------------------------------------------- */

const daysWord = n => `${n} day${n === 1 ? '' : 's'}`;
const nudgeLine = n => `It has been ${daysWord(n)}.`;

/* Show the card? Pure.
     on           the per-device switch (only a real `true`)
     after        N, clamped to 1-14
     lastSession  ISO date of the last SESSION in the workout notes ('' / null when there is none)
     today        ISO date
     hiddenOn     ISO date the card was last dismissed on (the cross hides it for that day only)
     sessionOpen  a session is in progress on this device
   Whole CALENDAR days from the two ISO dates (dates.daysBetween rounds, so a clock change cannot make a day 23 or 25
   hours). A session today (0 days) or a date in the future never shows it. Returns { show, days }. */
function nudgeDecision(o) {
  const x = o || {};
  const none = { show: false, days: 0 };
  if (x.on !== true || x.sessionOpen) return none;
  if (!D.ISO_DATE.test(String(x.lastSession || '')) || !D.ISO_DATE.test(String(x.today || ''))) return none;
  const days = D.daysBetween(x.lastSession, x.today);
  if (days === null || days <= 0) return none;
  if (x.hiddenOn && x.hiddenOn === x.today) return { show: false, days };
  return { show: days >= clampAfter(x.after), days };
}

/* The card's words and what its Start may do. `nextName` is the next session's name, '' when there is none: then the
   "Next is" line is absent and so is Start (nothing to start). */
function nudgeModel(o) {
  const d = nudgeDecision(o);
  const next = String((o && o.nextName) || '').trim();
  return {
    show: d.show,
    days: d.days,
    line: d.show ? nudgeLine(d.days) : '',
    nextLine: d.show && next ? `Next is ${next}.` : '',
    canStart: d.show && !!next,
  };
}

/* ---- the Profile row ------------------------------------------------------- */

const SHORT = d => String(WEEKDAY_LABELS[d] || d).slice(0, 3);
/* "Mon, Wed, Thu"; all seven read "Every day". */
const dayList = days => {
  const list = cleanDays(days);
  return list.length === WEEKDAYS.length ? 'Every day' : list.map(SHORT).join(', ');
};

/* The row's second line. Only what was WRITTEN counts (choosing days without tapping Add to calendar leaves Calendar
   with nothing), so it reads the snapshot of the last tap, not the pickers. It says "calendar file", not "calendar":
   the plugin wrote the file and offered it, and cannot know whether Calendar took it. */
function rowSummary(s) {
  const x = s || {};
  const parts = [];
  const a = x.added;
  if (a && cleanDays(a.days).length && isTime(a.at)) parts.push(`${dayList(a.days)} at ${a.at}`, 'calendar file');
  if (x.nudgeOn === true) {
    if (parts.length) parts.push('nudge');
    else parts.push(`Nudge on Today after ${daysWord(clampAfter(x.nudgeAfter))}`);
  }
  return parts.length ? parts.join(' \u00B7 ') : 'Off';
}

/* "Use my plan's days": the fixed weekdays of a plan's TRAINING days (no rest day, no `any`), in week order.
   `days` is plan.model.days; `isRest(day)` is plan-parse.isRestDay. [] when there are none: the action is then hidden. */
function trainingWeekdays(days, isRest) {
  const hit = [];
  for (const d of Array.isArray(days) ? days : []) {
    if (!d || WEEKDAYS.indexOf(d.weekday) < 0) continue;
    if (typeof isRest === 'function' && isRest(d)) continue;
    hit.push(d.weekday);
  }
  return cleanDays(hit);
}

module.exports = {
  nudgeDecision, nudgeModel, nudgeLine, rowSummary, dayList, trainingWeekdays,
  APP_NAME, ICS_NAME, DEFAULT_TIME, DEFAULT_AFTER, AFTER_MIN, AFTER_MAX, DURATION_MIN,
  icsPathFor, isTime, clampAfter, cleanDays, esc, fold, uidFor, buildIcs,
};
