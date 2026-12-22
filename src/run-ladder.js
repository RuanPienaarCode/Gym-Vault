'use strict';
/* THE ONE RULE FOR "WHICH WEEK OF THE RUNNING LADDER AM I ON" (audit 22 Dec
   2026). Pure: no DOM, no obsidian import. Running, Today and the export all
   read runWeek, so they cannot name two different weeks.

   The logged runs decide, not the calendar. Starting from week 1 (or from the
   week the lifter chose, `ladder_week` + `ladder_week_from` in the plan note):

     - a week is done when ONE run reaches FINISH_SHARE of its distance. Runs
       are never added together, and a walk is not a run;
     - a done week moves the plan on by one, from the next calendar week. A
       longer run never skips a week. Nothing else moves it on: not the date,
       not being paused;
     - time off steps it back, by the days since the last run of any length (or
       since the choice, if later): see STEP_BACKS;
     - without a chosen week it is never later than the week the start date
       alone would give (stats.ladderWeek).

   It is worked out by replaying the runs in date order, so the plan note is
   written only when the lifter picks a week. */

const { num, ladderWeek } = require('./stats');
const { runRows, isRunExercise } = require('./run-records');
const { holdFor, isStop } = require('./pain');
const { todayISO, startOfWeek, daysBetween, addDays, fromISO, toISO } = require('./dates');

/* Coaching choices, on the cautious side. */
const FINISH_SHARE = 0.9;                       // of the week's distance, in one run
const STEP_BACKS = [                            // longest break first
  { days: 28, share: 0.5 },                     // of the last completed distance
  { days: 14, share: 0.8 },
];
const EPS = 1e-9;                               // 0.9 * 13 is 11.700000000000001

/* A km exercise that is not a run. "Walk-Run Intervals" is one. */
const isRun = name => !/\b(walk|hike)/i.test(name) || /\brun/i.test(name);
const isLongRunDay = day => /long/i.test((day && day.name) || '');

function ladderOf(plan) {
  const l = plan && plan.fm && plan.fm.ladder;
  return (Array.isArray(l) ? l : []).map(num).filter(v => v !== null);
}

const isoOf = v => { const d = fromISO(String(v === null || v === undefined ? '' : v)); return d ? toISO(d) : null; };

/* The week the lifter chose, or null. Anything unreadable is no choice. */
function chosenWeek(fm, weeks) {
  const week = num(fm.ladder_week), from = isoOf(fm.ladder_week_from);
  return from && Number.isInteger(week) && week >= 1 && week <= weeks ? { week, from } : null;
}

/* The earliest week with the largest distance that is at most `cap`, else 1. */
function weekAtMost(ladder, cap) {
  const fits = ladder.filter(km => km <= cap + EPS);
  return fits.length ? ladder.indexOf(Math.max(...fits)) + 1 : 1;
}

/* null when there is no ladder or it has not started. Otherwise:
     week, km       where the plan is
     weeks          rungs on the ladder
     manual         the lifter chose a week
     from           the date the runs count from
     done           this calendar week's long run is in the log
     lastKm         the last distance of the ladder completed (or the chosen week's)
     calendarWeek   where the start date alone would put it (null without one) */
function runWeek(plan, { workouts, exercises, today, weekStart }) {
  const ladder = ladderOf(plan);
  if (!ladder.length) return null;
  const now = today || todayISO();
  const fm = plan.fm, weeks = ladder.length;
  const start = isoOf(fm.start_date), chosen = chosenWeek(fm, weeks);
  const base = chosen ? chosen.from : start;
  if (!base || (!chosen && base > now)) return null;
  const latest = date => (chosen ? weeks : ladderWeek(start, date, weeks));

  let week = chosen ? chosen.week : 1;
  /* What a step back is measured from: the last completed distance, or the
     chosen week's own until one is completed. */
  let lastKm = chosen ? ladder[week - 1] : null;
  let lastDay = chosen ? base : null;          // the last run, or the choice if later
  let doneIn = null;                           // the calendar week `week` was completed in

  /* Bring the plan to `date`: a week completed earlier moves on, a break steps back. */
  const settle = date => {
    if (doneIn && startOfWeek(date, weekStart) > doneIn) { week = Math.min(weeks, week + 1); doneIn = null; }
    const off = lastDay ? daysBetween(lastDay, date) : 0;
    const back = lastKm === null ? null : STEP_BACKS.find(s => off >= s.days);
    if (back) week = Math.min(week, weekAtMost(ladder, lastKm * back.share));
  };
  for (const r of runRows(workouts, exercises)) {
    if (!r.date || r.date < base || r.date > now || !isRun(r.exercise)) continue;
    settle(r.date);
    const on = Math.min(week, latest(r.date));
    if (!doneIn && r.km >= ladder[on - 1] * FINISH_SHARE - EPS) {
      week = on; lastKm = ladder[on - 1]; doneIn = startOfWeek(r.date, weekStart);
    }
    lastDay = r.date;
  }
  settle(now);
  week = Math.min(week, latest(now));
  return { week, km: ladder[week - 1], weeks, manual: !!chosen, from: base, done: !!doneIn, lastKm, calendarWeek: start ? ladderWeek(start, now, weeks) : null };
}

/* The same, for one planned day: null unless it is the plan's long run. */
function runWeekOn(plan, day, o) { return isLongRunDay(day) ? runWeek(plan, o) : null; }

/* The date "Repeat this week" counts from. Once this week's long run is in, the
   repeat is next week's run; before that, it is this one. A repeat already waiting
   for next week stays there: counting from today would let the run just done end it. */
function repeatFrom(state, today, weekStart) {
  if (state.from > today) return state.from;
  return state.done ? addDays(startOfWeek(today, weekStart), 7) : today;
}

/* THE HOLD ON RUNNING after a pain check (pain.holdFor): one for every run, whichever run
   it was marked on. A walk is not a run. null, or the hold. */
function runHold({ workouts, exercises, current }) {
  const names = runRows(workouts, exercises).map(r => r.exercise)
    .concat((exercises || []).filter(isRunExercise).map(e => e.name)).filter(isRun).map(n => n.trim().toLowerCase());
  return holdFor(workouts, n => names.includes(n.trim().toLowerCase()), { current });
}
/* What to run while on hold: { rest: true } at 6+ or a flag, else { km }, the most for this
   week and never a target: the last completed distance, or this week's when the ladder (a
   step down, a break) already asks for less. */
function runLimit(state, hold) {
  if (isStop(hold.level)) return { rest: true, km: null };
  return { rest: false, km: state.lastKm === null || state.lastKm === undefined ? state.km : Math.min(state.km, state.lastKm) };
}
const limitText = l => (l.rest ? 'Resting' : `Up to ${l.km} km`);

const weekText = s => `Week ${s.week} · ${s.km} km`;

module.exports = { ladderOf, runWeek, runWeekOn, repeatFrom, weekText, isLongRunDay, runHold, runLimit, limitText, FINISH_SHARE, STEP_BACKS };
