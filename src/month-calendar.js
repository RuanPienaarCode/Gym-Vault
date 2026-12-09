'use strict';
/* THE PROFILE MONTH CALENDAR, AS DATA. Pure — no DOM, no obsidian import. page-profile.js draws it; the contract and the
   cases are pinned by tests/month-calendar.test.cjs.

   The week is the plugin's own: rows start on the Settings week start and the first column is found through
   dates.startOfWeek, the one week rule stats.sessionsInWeek, History's grid and the "This week" card read too. There is no
   second rule here. Everything is LOCAL days, built through dates.js (the (y, m, d) Date constructor), so a month with a
   daylight-saving change cannot lose or double a day.

   Leading and trailing days (the 30 Nov in front of December) are in the grid so every row is seven cells, but they belong
   to the month beside this one: they carry no trained / today / planned flag and cannot be tapped. */

const { WEEKDAYS } = require('./constants');
const { isRestDay } = require('./plan-parse');
const { toISO, startOfWeek, addDays, weekdayKey } = require('./dates');

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_SHORT = MONTH_NAMES.map(n => n.slice(0, 3));
const DAY_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const DAY_LETTERS = { mon: 'M', tue: 'T', wed: 'W', thu: 'T', fri: 'F', sat: 'S', sun: 'S' };

const pad2 = n => String(n).padStart(2, '0');
const isoOf = (year, month, day) => toISO(new Date(year, month, day));

/* The seven weekday keys, the week's first day first (an unknown start is Monday, as dates.startOfWeek reads it). */
function weekdayHeads(weekStart) {
  const k = WEEKDAYS.indexOf(weekStart);
  const first = k < 0 ? 0 : k;
  return WEEKDAYS.slice(first).concat(WEEKDAYS.slice(0, first)).map(key => ({ key, letter: DAY_LETTERS[key], name: DAY_NAMES[key] }));
}

function shiftMonth(year, month, delta) {
  const idx = year * 12 + month + delta;
  return { year: Math.floor(idx / 12), month: ((idx % 12) + 12) % 12 };
}

const monthName = month => MONTH_NAMES[month] || '';

/* o: { year, month (0-11), weekStart, today (ISO), trained (array | Set of ISO days), planned (weekday keys) }. */
function monthGrid(o) {
  const { year, month, today } = o;
  const trained = o.trained instanceof Set ? o.trained : new Set(o.trained || []);
  const planned = new Set(o.planned || []);
  const first = isoOf(year, month, 1);
  const last = isoOf(year, month, new Date(year, month + 1, 0).getDate());
  const gridStart = startOfWeek(first, o.weekStart);
  const gridEnd = addDays(startOfWeek(last, o.weekStart), 6);
  const weeks = [];
  for (let day = gridStart; day <= gridEnd; day = addDays(day, 7)) {
    const row = [];
    for (let i = 0; i < 7; i++) {
      const iso = addDays(day, i);
      const inMonth = iso >= first && iso <= last;
      const future = iso > today;
      row.push({
        iso,
        day: Number(iso.slice(8, 10)),
        inMonth,
        trained: inMonth && trained.has(iso),
        today: inMonth && iso === today,
        future,
        planned: inMonth && future && planned.has(weekdayKey(iso)),
        canLog: inMonth && !future && !trained.has(iso),
      });
    }
    weeks.push(row);
  }
  const todayMonth = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  return {
    year, month,
    title: `${MONTH_NAMES[month]} ${year}`,
    weekdays: weekdayHeads(o.weekStart),
    weeks,
    prev: shiftMonth(year, month, -1),
    next: shiftMonth(year, month, 1),
    canGoNext: year * 12 + month < todayMonth,
  };
}

/* The weekdays a plan trains on, in week order mon..sun: a named weekday that holds at least one day which is not a rest
   day (plan-parse.isRestDay, the rule the dashboard and the plan page use). `any` is a wildcard that fills whatever
   weekday nothing else claims, so it fixes no weekday and gives no dot. */
function plannedWeekdays(plan) {
  const days = (plan && plan.model && plan.model.days) || [];
  const out = new Set();
  for (const d of days) if (d && WEEKDAYS.indexOf(d.weekday) >= 0 && !isRestDay(d)) out.add(d.weekday);
  return WEEKDAYS.filter(k => out.has(k));
}

/* "7 to 13 Dec" for the week starting `startIso`; "28 Dec to 3 Jan" when it crosses a month. No year: it is this week. */
function weekRangeLabel(startIso) {
  const end = addDays(startIso, 6);
  const sd = Number(startIso.slice(8, 10)), ed = Number(end.slice(8, 10));
  const sm = Number(startIso.slice(5, 7)) - 1, em = Number(end.slice(5, 7)) - 1;
  return sm === em ? `${sd} to ${ed} ${MONTH_SHORT[em]}` : `${sd} ${MONTH_SHORT[sm]} to ${ed} ${MONTH_SHORT[em]}`;
}

/* "Wed 2 Dec": a day in words, for a cell's spoken label and the Log button. */
function dayLabel(iso) {
  const wk = weekdayKey(iso);
  return `${DAY_NAMES[wk].slice(0, 3)} ${Number(iso.slice(8, 10))} ${MONTH_SHORT[Number(iso.slice(5, 7)) - 1]}`;
}

module.exports = { dayLabel, monthGrid, shiftMonth, plannedWeekdays, weekRangeLabel, weekdayHeads, monthName, MONTH_NAMES, MONTH_SHORT };
