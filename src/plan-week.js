'use strict';
/* A PLAN'S WEEK, as data for the plan page and the Plans list. Pure — no DOM, no obsidian import.

   A plan is a WEEKLY PATTERN: `## <day> (mon..sun|any)` headings. It has no length and no start, so nothing here says
   "week 3 of 8"; the week is the one that contains `today`, counted from the user's week start (Settings), the same
   week stats.sessionsInWeek and progress.weekProgress count.

   WHAT "DONE" MEANS here: a logged workout of this week that names this plan AND this day (case and spaces folded,
   stats.sameName) and is a session (stats.sessionsOf drops a weekly-challenge go). weekProgress counts every session of
   the week whatever its plan; this asks the narrower question "was THIS day of THIS plan done", so the two can differ
   and neither is wrong.

   ... OR every exercise of the day was done in another plan's session that counts for this one too (overlap.js). Then
   `done` is { date, minutes: null, from: 'that plan' }. When only some of them were, the row is not done and
   `covered` lists them; a row with none has no such key.

   The shape and the rules are pinned by tests/plan-week-timeline.test.cjs. */

const { WEEKDAYS } = require('./constants');
const { isRestDay } = require('./plan-parse');
const { sessionsOf, workoutDate, sameName, num } = require('./stats');
const { startOfWeek, addDays, weekdayKey } = require('./dates');
const { coveredIn } = require('./overlap');

/* The seven weekday keys, the week's first day first. An unknown start is Monday, as dates.startOfWeek reads it. */
function weekOrder(weekStart) {
  const k = WEEKDAYS.indexOf(weekStart);
  const first = k < 0 ? 0 : k;
  return WEEKDAYS.slice(first).concat(WEEKDAYS.slice(0, first));
}

const text = v => String(v == null ? '' : v);

/* The week's rows, in order, with what is done and what is up next. See the contract in the test. */
function buildWeek({ plan, workouts, today, weekStart }) {
  const days = (plan && plan.model && plan.model.days) || [];
  const order = weekOrder(weekStart);
  /* `any` is after every real weekday; a weekday the key table does not know is treated like `any` (never "past"). */
  const posOf = wk => { const i = order.indexOf(wk); return i < 0 ? order.length : i; };
  const todayPos = posOf(weekdayKey(today));
  const start = startOfWeek(today, weekStart);
  const end = addDays(start, 7);
  const inWeek = sessionsOf(workouts).filter(w => { const d = workoutDate(w); return d && d >= start && d < end; });
  const mine = inWeek.filter(w => sameName(text(w.fm && w.fm.plan), text(plan && plan.name))).sort((a, b) => (workoutDate(a) < workoutDate(b) ? -1 : workoutDate(a) > workoutDate(b) ? 1 : 0));

  /* Done is handed out in plan order, one workout per heading: two headings with one name need two workouts. */
  const taken = new Map();
  const spent = new Map(); // the same for a log that counts for this plan: day name -> notes already counted
  const rows = days.map((day, planIndex) => {
    const key = text(day.name).trim().toLowerCase();
    const matches = mine.filter(w => sameName(text(w.fm.day), day.name));
    const used = taken.get(key) || 0;
    let done = null;
    if (matches.length > used) {
      const w = matches[used];
      const m = num(w.fm.duration_min);
      done = { date: workoutDate(w), minutes: m !== null && m > 0 ? Math.round(m) : null };
      taken.set(key, used + 1);
    }
    const rest = isRestDay(day);
    let covered = [];
    if (!done && !rest) {
      const used2 = spent.get(key) || [];
      const got = coveredIn(plan, day, inWeek.filter(w => !used2.includes(w)));
      if (got.all) {
        const last = got.items.reduce((a, b) => (b.date > a.date ? b : a));
        done = { date: last.date, minutes: null, from: last.from };
      } else covered = got.items;
      spent.set(key, used2.concat(got.items.map(x => x.note)));
    }
    return { day, name: day.name, weekday: day.weekday, rest, exerciseCount: (day.items || []).length, number: null, done: rest ? null : done, upNext: false, planIndex, ...(covered.length ? { covered } : {}) };
  });
  rows.sort((a, b) => (a.weekday === 'any' ? 7 : posOf(a.weekday)) - (b.weekday === 'any' ? 7 : posOf(b.weekday)) || a.planIndex - b.planIndex);

  let n = 0;
  for (const r of rows) if (!r.rest) r.number = ++n;
  const training = rows.filter(r => !r.rest);
  const left = training.filter(r => !r.done);
  /* Still ahead: today's weekday or later in the week's order, or an `any` session. If all that is left was missed,
     the first of it, so it can be caught up. */
  const ahead = left.filter(r => r.weekday === 'any' || posOf(r.weekday) >= todayPos);
  const upNext = ahead[0] || left[0] || null;
  if (upNext) upNext.upNext = true;
  return {
    rows, upNext,
    allDone: training.length > 0 && left.length === 0,
    empty: training.length === 0,
    doneCount: training.length - left.length,
    total: training.length,
  };
}

/* How many distinct weeks hold a workout that names this plan. 0 means "cannot be said", not "none yet": the page leaves the line out. */
function weeksTrained(plan, workouts, weekStart) {
  const weeks = new Set();
  for (const w of sessionsOf(workouts)) {
    const d = workoutDate(w);
    if (d && sameName(text(w.fm && w.fm.plan), text(plan && plan.name))) weeks.add(startOfWeek(d, weekStart));
  }
  return weeks.size;
}

/* The Plans card's week strip: a cell for each weekday, lit when a day heading names it; `any` sessions are a count. */
function stripCells(plan) {
  const days = (plan && plan.model && plan.model.days) || [];
  const has = new Set(days.map(d => d.weekday));
  return {
    cells: WEEKDAYS.map(key => ({ key, on: has.has(key) })),
    any: days.filter(d => d.weekday === 'any').length,
  };
}

/* The kit as one short line: two names whole, then "+n". */
function kitLine(labels) {
  const list = labels || [];
  if (!list.length) return 'No equipment';
  if (list.length <= 2) return list.join(', ');
  return `${list.slice(0, 2).join(', ')} +${list.length - 2}`;
}

module.exports = { weekOrder, buildWeek, weeksTrained, stripCells, kitLine };
