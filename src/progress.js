'use strict';
/* Progress and personal-best figures for the Today, live-set, completion and
   Records screens. Pure derivations: no DOM is built here, no vault is read.

   ONE RULE PER NUMBER. This codebase's recurring bug is two figures derived by
   different rules, so nothing in this file computes a best, a record, a streak
   or a week count of its own:

     a best         records.previousBest   (-> stats.exerciseBests)
     "is it a PB"   records.isRecord
     which kinds    records.claimableKinds
     sessions/week  stats.sessionsInWeek   (a weekly-challenge go is not a session: stats.isChallengeRun)
     the streak     stats.weekStreak       (computed by the caller)

   What IS new here is arithmetic on those figures (a gap, a percentage, a
   target one step above a best) and the choice of which figure to put in front
   of the user. */

const records = require('./records');
const { num, sameName, sessionsInWeek, weekStreak, sessionTotals, workoutDate, liftedWeight, sessionsOf } = require('./stats');
const { weekdayKey, addDays, startOfWeek, toISO, fromISO, todayISO, daysBetween } = require('./dates');
const { weekRangeLabel, monthName } = require('./month-calendar');
const { targetIsDuration, holdPerRep, targetWeight, itemSets } = require('./plan-parse');
const { targetRange } = require('./counter-target');
const { weekSchedule } = require('./rewards');
const { WEEKDAY_LABELS } = require('./constants');
const { fmtSeconds } = require('./dom');
const { holdFor } = require('./pain');
const { weightStep, weightText, targetWeightIn } = require('./units');

const round1 = x => Math.round(x * 10) / 10;

/* ---------- which record a set can claim ---------- */

/* THE kind a guided set can claim a record in. Moved here from page-session so
   Today can ask the same question about a plan line that the session asks
   about the entry built from it. A run has no record concept (v1); a duration
   claims seconds; a weighted entry claims weight; everything else reps. */
function classifyKind(entry) {
  if (entry.distance) return null;
  if (entry.duration) return 'seconds';
  if (entry.weighted) return 'weight';
  return 'reps';
}

/* The shape page-log.makeEntry gives a plan line, restricted to the three
   flags classifyKind reads. It exists so Today can predict the kind a session
   will claim WITHOUT building a draft; tests/progress-parity.test.cjs builds
   real drafts through page-log and fails if this ever disagrees with makeEntry.

   `exercise` is the library note ({name, fm}) or null for a plan line with no
   note behind it. */
function entryShape(exercise, target) {
  const unit = exercise && exercise.fm ? exercise.fm.unit : null;
  const t = target || '';
  const distance = unit === 'km';
  const duration = !distance && !holdPerRep(t) && (unit === 'seconds' || targetIsDuration(t));
  const weighted = unit === 'kg' || targetWeight(t) !== null;
  return { distance, duration, weighted };
}

/* The best a kind has ever reached, or null when there is nothing to beat. The
   claimableKinds gate lives HERE, at the seam both Today and the live screen
   read through, so neither can promise a record the Records page would refuse
   to show (a REP exercise's circuit clock is not a hold). A best of 0 is "no
   target": there is nothing to chase and a percentage of it divides by zero. */
function claimableBest(workouts, exercise, name, kind) {
  if (!kind) return null;
  if (!records.claimableKinds(exercise).includes(kind)) return null;
  const best = records.previousBest(workouts, name, kind);
  return best !== null && best !== undefined && best > 0 ? best : null;
}

/* ---------- the live "beat your best" target ---------- */

/* The best a LIVE screen may show a target against, or null for none.

   `observed` is the list of kinds that screen actually watches the user
   produce (page-session's OBSERVED_REPS / OBSERVED_SECONDS) - the same trust
   rule applyCompletion applies, so a target is only ever shown for a figure the
   screen would also be willing to celebrate. A weighted entry claims WEIGHT,
   which the tap counter never observes, so it gets no target; a timed interval
   observes nothing. `workouts` must be the pre-session snapshot
   (sess.workoutsAtStart), for the same reason previousBest's callers pass it. */
function liveBest(workouts, exercise, entry, observed) {
  const kind = classifyKind(entry);
  if (!kind || (observed || []).indexOf(kind) === -1) return null;
  return claimableBest(workouts, exercise, entry.exercise, kind);
}

/* Where `current` stands against `best`.

   toGo is the distance to the first figure that WOULD be a record: records.
   isRecord is strictly greater, so matching the best is one short, not done
   (12 on a best of 12 is "1 to go", and a best of 12.5 needs 13). `beaten` is
   isRecord itself, never a second comparison. pct is capped at 100 - the bar
   must not overflow its track when the count runs past the best. */
function pbTarget(best, current) {
  const b = num(best);
  if (b === null || b <= 0) return null;
  const c = Math.max(0, num(current) === null ? 0 : num(current));
  const beaten = records.isRecord(b, c);
  return {
    best: b,
    current: c,
    beaten,
    over: beaten ? round1(c - b) : 0,
    toGo: beaten ? 0 : Math.floor(b) + 1 - c,
    pct: Math.min(100, Math.round((c / b) * 100)),
  };
}

/* ---------- the completion screen's margin ---------- */

/* How far a new best moved: {abs, pct}. null when there is no old figure (a
   first-ever best has nothing to be measured against - callers omit the
   struck-through old value and the % chip rather than print 0) or when nothing
   improved. An old best of 0 keeps its absolute gain but has no percentage. */
function pbDelta(oldBest, newBest) {
  const o = num(oldBest), n = num(newBest);
  if (o === null || n === null || n <= o) return null;
  const abs = round1(n - o);
  return { abs, pct: o > 0 ? round1(((n - o) / o) * 100) : null };
}

/* "+2 reps" / "+2.5 kg" / "+5 lb" / "+5s". Rounded to one decimal by pbDelta: a
   2.5 kg jump is real, 2.4999999999 is a float artefact. `unit` is the lifter's
   weight unit (units.js); none is kg. */
function marginText(kind, abs, unit) {
  if (kind === 'reps') return `+${abs} rep${abs === 1 ? '' : 's'}`;
  if (kind === 'weight') return `+${weightText(abs, unit)}`;
  if (kind === 'seconds') return `+${fmtSeconds(abs)}`;
  return '';
}

function pctText(pct) { return `+${pct}%`; }

/* ---------- Today: PB in reach ---------- */

/* How far above the best the nudge asks for. Reps and seconds move in the
   steps the live screen counts in (one rep; five seconds is a hold worth
   naming - one second is noise); weight moves by the smallest plate that
   exists, 2.5 kg - or 5 lb for a pounds lifter (units.weightStep, the
   stepper's own jump). */
const REACH_STEP = { reps: 1, seconds: 5, weight: 2.5 };

/* Coaching choices, on the cautious side. */
const BREAK_DAYS = 14;            // this long since an exercise is a break, not a run-up
const MAX_WEIGHT_STEP = 0.1;      // a plate step over 10% of the best is too big a jump
const BREAK_TEXT = 'Back after a break: start lighter than last time.';

const flag = (fm, key) => String(fm && fm[key]).toLowerCase();

/* May this plan's exercise be prompted for a record at all? Never a mobility
   exercise. An add-on or gap-filling plan only when its note says `records:
   true`; a `records: false` on the plan or the exercise beats any true. Read from
   the plan the session came from: no plan, no prompt. */
function recordsOn(plan, exercise) {
  const fm = plan && plan.fm, exFm = exercise && exercise.fm;
  if (!fm || flag(exFm, 'type') === 'mobility') return false;
  if (flag(fm, 'records') === 'false' || flag(exFm, 'records') === 'false') return false;
  return (flag(fm, 'parallel') !== 'true' && flag(fm, 'fallback') !== 'true') || flag(fm, 'records') === 'true';
}

/* The last day up to `today` with this exercise in a session: { date, rows of that
   exercise, from every note of the day }, or null. A weekly-challenge go is not one. */
function lastSession(workouts, name, today) {
  let last = null;
  for (const w of sessionsOf(workouts)) {
    const date = workoutDate(w);
    if (!date || date > today || (last && date < last.date)) continue;
    const rows = (w.rows || []).filter(r => sameName(r.exercise, name));
    if (rows.length) last = { date, rows: last && last.date === date ? last.rows.concat(rows) : rows };
  }
  return last;
}

const stepOf = (kind, unit) => (kind === 'weight' ? weightStep(unit) : REACH_STEP[kind]);

/* Is one step above `best` still inside what the plan asks for today? */
function fitsCeiling(kind, best, ceiling, unit) { return ceiling === null || round1(best + stepOf(kind, unit)) <= ceiling; }

/* THE ONE RULE FOR "ASK FOR A RECORD ON THIS EXERCISE TODAY" (22 Dec 2026).
   Today's line and the live "Beat n" target both ask it. `item` is a plan line;
   `workouts` is history before this session. Every condition must hold:

     - records are on for the plan and the exercise (recordsOn);
     - the plan's target has a number;
     - the exercise was last done under BREAK_DAYS ago, and not yet today;
     - that session did every planned set: a weight at the best weight for the
       top of the range, reps or seconds at the bottom of the range or more;
     - it is not on hold after a pain check (pain.holdFor; `current` is the session in
       progress, whose answers count too);
     - one step up fits the plan: not above a weight it writes, not above the top
       of its range, and no weight step over MAX_WEIGHT_STEP of the best.

   -> null, or { kind, best, target, ceiling }: ceiling is the most the plan allows
   (null for a weight it does not write). It only words a line: nothing changes
   the plan or fills in a heavier weight. */
function recordPrompt(item, { plan, workouts, exercises, unit, today, current }) {
  const exercise = (exercises || []).find(e => sameName(e.name, item.exercise)) || null;
  if (!recordsOn(plan, exercise)) return null;
  const kind = classifyKind(entryShape(exercise, item.target));
  const best = claimableBest(workouts || [], exercise, item.exercise, kind);
  if (best === null) return null;
  const range = targetRange(item.target, kind === 'seconds' ? 'seconds' : 'reps');
  if (!range) return null;

  const day = today || todayISO();
  if (holdFor(workouts, item.exercise, { current, today: day, exercises: exercises || [] })) return null;
  if ((workouts || []).some(w => workoutDate(w) === day && (w.rows || []).some(r => sameName(r.exercise, item.exercise)))) return null;
  const last = lastSession(workouts, item.exercise, day);
  if (!last || daysBetween(last.date, day) >= BREAK_DAYS) return null;
  const hit = kind === 'weight' ? r => liftedWeight(r) >= best && num(r.reps) >= range.high : r => num(r[kind]) >= range.low;
  if (last.rows.filter(hit).length < itemSets(item)) return null;

  const step = stepOf(kind, unit);
  if (kind === 'weight' && step > best * MAX_WEIGHT_STEP + 1e-9) return null;
  const ceiling = kind === 'weight' ? targetWeightIn(item.target, unit) : range.high;
  return fitsCeiling(kind, best, ceiling, unit) ? { kind, best, target: round1(best + step), ceiling } : null;
}

/* The one exercise Today nudges: the first on the day with a prompt. `index` is
   its position, so the caller marks that ROW (a plan may list one twice). */
function pbInReach(items, o) {
  const list = items || [];
  for (let index = 0; index < list.length; index++) {
    const p = recordPrompt(list[index], o);
    if (p) return { index, exercise: list[index].exercise, kind: p.kind, best: p.best, target: p.target };
  }
  return null;
}

/* After a break, a weighted exercise whose plan names no weight says so: the last
   weight is the only one the lifter has to go by. '' otherwise. */
function breakNote(item, { workouts, exercises, today }) {
  const exercise = (exercises || []).find(e => sameName(e.name, item.exercise)) || null;
  if (classifyKind(entryShape(exercise, item.target)) !== 'weight' || targetWeight(item.target) !== null) return '';
  const day = today || todayISO();
  const last = lastSession(workouts, item.exercise, day);
  return last && daysBetween(last.date, day) >= BREAK_DAYS ? BREAK_TEXT : '';
}

function figureText(kind, v, unit) {
  if (kind === 'seconds') return fmtSeconds(v);
  if (kind === 'weight') return weightText(v, unit);
  return String(v);
}

function reachText(r, unit) {
  return `PB in reach if it feels good · best ${figureText(r.kind, r.best, unit)}, next ${figureText(r.kind, r.target, unit)}`;
}

/* ---------- Today: this week ---------- */

/* The seven days of the week containing `today`, each with the plan day
   scheduled on it (rest days and empty days: null). ONE rule for the week
   strip and for the week's target: the strip used to compute this inline, and
   a target derived by a second copy of it is exactly how "4 planned dots, a
   target of 3" would happen. The rule itself is rewards.weekSchedule, which the
   weekly quest reads too. `counts` is true when the cell is one more session
   toward the target: an `(any)` day is shown on every free weekday but counts
   once for the week. */
function weekPlan(daysOn, today, weekStart) {
  return weekSchedule(daysOn, today, weekStart).days.map(d => ({ iso: d.iso, wk: d.wk, planDay: d.planDay, counts: d.counts }));
}

/* This week against its target, or null when the week has no target (a
   rest-only week with no goal: there is nothing to be "on track" for).

   Target: the user's own workouts-per-week goal when they set one (the first
   such goal with a positive target), otherwise the number of non-rest days the
   plan schedules this week. done: stats.sessionsInWeek - sessions, not days,
   the same count the tile beside it and the goal itself use. */
function weekProgress({ workouts, goals, daysOn, today, weekStart }) {
  let target = 0, source = 'plan';
  for (const g of goals || []) {
    const fm = (g && g.fm) || {};
    const t = Math.round(num(fm.target) || 0);
    if (fm.metric === 'workouts-per-week' && t > 0) { target = t; source = 'goal'; break; }
  }
  if (!target) target = weekPlan(daysOn, today, weekStart).filter(d => d.counts).length;
  if (!target) return null;
  const done = sessionsInWeek(workouts, today, weekStart);
  return {
    done,
    target,
    source,
    pct: Math.min(100, Math.round((done / target) * 100)),
    toGo: Math.max(0, target - done),
    met: done >= target,
  };
}

/* ---------- Profile: this week and this month ---------- */

/* The first goal of `metric` with a positive whole target, or null: the rule weekProgress applies to workouts-per-week,
   shared with the new minutes-per-week so both goals are picked the same way. Unlike weekProgress it never falls back to
   the plan: the Profile card says "Set a goal" instead of inventing a target. */
function goalTargetOf(goals, metric) {
  for (const g of goals || []) {
    const fm = (g && g.fm) || {};
    const t = Math.round(num(fm.target) || 0);
    if (fm.metric === metric && t > 0) return t;
  }
  return null;
}

/* One ring's worth of a figure against an optional target: the figure, the target (null when no goal), what is left, and
   whether it is met or passed. `over` is the surplus, said once ("of 3 - done +1"), never "4 of 3". */
function against(value, target) {
  if (target === null) return { value, target: null, toGo: null, met: false, over: 0, pct: null };
  return { value, target, toGo: Math.max(0, target - value), met: value >= target, over: Math.max(0, value - target), pct: Math.min(100, Math.round((value / target) * 100)) };
}

/* PROFILE, "This week": the sessions and saved minutes of the week holding `today`, against the user's own
   workouts-per-week / minutes-per-week goals (null target = no such goal, nothing made up). The week is
   dates.startOfWeek with the Settings week start, the rule sessionsInWeek and the Today ring count with; the figures come
   from stats.sessionTotals, the rule the minutes goal evaluates with. `untimed` is how many of the week's sessions had no
   saved length, so the card can say so instead of quietly under-counting. */
function weekCard({ workouts, goals, today, weekStart }) {
  const start = startOfWeek(today, weekStart);
  const t = sessionTotals(workouts, start, addDays(start, 7));
  return {
    start,
    end: addDays(start, 6),
    label: weekRangeLabel(start),
    workouts: against(t.sessions, goalTargetOf(goals, 'workouts-per-week')),
    minutes: against(t.minutes, goalTargetOf(goals, 'minutes-per-week')),
    untimed: t.untimed,
  };
}

/* Every time a best was BEATEN, dated: the same events rewards' Personal Best Hunter counts (an exercise once, each
   kind it may claim, records.recordHistory entries with a `prev` - the baseline is the first time you did something, not a
   record). Records carry the day they were set, so a month can be asked. tests/profile-month-so-far.test.cjs pins that
   the total equals the medal's own count. */
function pbEvents(workouts, exercises) {
  const seen = [];
  const out = [];
  for (const ex of exercises || []) {
    if (!ex || !ex.name || seen.some(n => sameName(n, ex.name))) continue;
    seen.push(ex.name);
    for (const kind of records.claimableKinds(ex)) {
      for (const h of records.recordHistory(workouts, ex.name, kind)) if (h.prev !== null) out.push({ date: h.date || null, exercise: ex.name, kind });
    }
  }
  return out;
}

/* PROFILE, "<Month> so far": sessions, saved minutes and PBs from the 1st of the month holding `today` up to today. */
function monthSoFar({ workouts, exercises, today }) {
  const d = fromISO(today);
  const first = toISO(new Date(d.getFullYear(), d.getMonth(), 1));
  const end = addDays(today, 1);
  const t = sessionTotals(workouts, first, end);
  const pbs = pbEvents(workouts, exercises).filter(e => e.date && e.date >= first && e.date < end).length;
  return { first, name: monthName(d.getMonth()), label: `${monthName(d.getMonth())} so far`, sessions: t.sessions, minutes: t.minutes, pbs };
}

/* The week's count as words, for the header over the week strip, the ring's figure and caption, and the ring's
   spoken label. A week can exceed its target (a fifth session in a four-session week) and "5 of 4 done" is not a
   sentence: past the target the count is held at the target and the surplus is said once, "4 of 4 done +1". The
   engine's numbers are not touched (weekProgress.done is still the real count, the ring is already capped at 100%);
   this only decides how they are PHRASED, so every place reads the same words. The spoken label keeps the real count. */
function weekWords(wp) {
  const over = Math.max(0, wp.done - wp.target);
  const shown = Math.min(wp.done, wp.target);
  const plus = over ? ` +${over}` : '';
  return {
    head: `${shown} of ${wp.target} done${plus}`,
    ratio: `${shown}/${wp.target}`,
    togo: wp.met ? `Week done${plus}` : `${wp.toGo} to go`,
    aria: over ? `${wp.done} sessions this week, ${over} over the target of ${wp.target}` : `${wp.done} of ${wp.target} sessions this week`,
  };
}

/* Is this week already one of the streak's weeks? Asked of stats.weekStreak
   itself, so it can never disagree with the flame: the week is kept exactly when
   counting it raises the streak, i.e. the streak read from today is longer than
   the one read from the last day of the week before. `dates` is
   stats.workoutDates(workouts), the same list the flame is given: a weekly-
   challenge go is a workout DATE (it keeps the streak) though it is not a
   session (it does not move wp.done). */
function weekKept(dates, today, weekStart) {
  const before = addDays(startOfWeek(today, weekStart), -1);
  return weekStreak(dates, weekStart, today) > weekStreak(dates, weekStart, before);
}

/* The streak nag. weekStreak survives on ONE workout date in a week, so the only
   state in which the streak is genuinely at risk is: it is alive (streak > 0)
   and this week has nothing logged yet - it breaks if that is still true when
   the week ends. "Nothing logged" is the streak's own question (weekKept), NOT
   wp.done: that counts sessions only and would warn over a week a challenge go
   has already kept. Being under the week's TARGET is not a risk to the streak
   (the ring's "to go" covers that), and saying "don't break it" there would
   claim a danger the code does not honour.

   Returns {streak, by}: the streak that would be lost and the last day of the
   week it can still be saved on. `streak` is stats.weekStreak, passed in so the
   flame and this read ONE number. A week with no target at all (rest-only,
   wp === null) is a week the plan asks nothing of, so no nag. */
function streakRisk(streak, wp, today, weekStart, dates) {
  if (!(streak > 0) || !wp || weekKept(dates || [], today, weekStart)) return null;
  const lastDay = weekdayKey(addDays(startOfWeek(today, weekStart), 6));
  return { streak, by: WEEKDAY_LABELS[lastDay] };
}

function streakRiskText(r) {
  return `Don't break it · 1 session by ${r.by} keeps your ${r.streak}-week streak`;
}

module.exports = {
  classifyKind, entryShape, claimableBest, liveBest, pbTarget, pbDelta, marginText, pctText,
  recordsOn, recordPrompt, fitsCeiling, breakNote, pbInReach, reachText, figureText, weekPlan, weekProgress, weekCard, goalTargetOf, pbEvents, monthSoFar, weekWords, weekKept, streakRisk, streakRiskText, REACH_STEP,
};
