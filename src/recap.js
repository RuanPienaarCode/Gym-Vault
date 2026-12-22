'use strict';
/* LAST TIME AND YOUR BESTS, PER EXERCISE (issue #28) — what a lifter wants to
   see sitting down at a machine: the sets they did last time, their heaviest
   set and their most reps. exerciseRecap and recapLines are plain functions
   over the workouts (no obsidian import of their own; the one seconds
   formatter is dom.fmtSeconds, as in progress.js), tested without the app;
   recapEl is the one DOM builder, drawn by the log card and the guided live
   set alike, so the two screens cannot disagree.

   Every row comes through stats.forEachExerciseRow and every figure through
   stats.num, the same selection and parsing exerciseBests uses — so when the
   heaviest set carries weight, its weight IS exerciseBests' weight, and the
   most reps IS its reps (tests/recap.test.cjs pins both). A 0 kg "weight" is
   no load, so it never makes a Best line (exerciseBests would call it 0). What
   this adds is the OTHER half of each set: exerciseBests keeps two maxima that
   usually come from different sets, and "160 kg" glued to "14 reps" would be a
   lift nobody did (best1RM's rule). */

const { forEachExerciseRow, num, workoutDate, setWeight, liftedWeight, positive, claimableKinds } = require('./stats');
const { fmtShort } = require('./dates');
const { fmtSeconds, el } = require('./dom');
const { weightText } = require('./units');

/* Sets shown on the Last line before "+n": a card must not grow a paragraph. */
const LAST_MAX = 6;

/* A row with any figure in it (a blank row is not something you did). */
const hasFigure = r => ['reps', 'weight_kg', 'seconds', 'distance_km'].some(k => num(r[k]) !== null);

/* → null when never logged, else { last, best, mostReps, longest }. */
function exerciseRecap(workouts, exercise) {
  let best = null, bestLifted = false, mostReps = null, longest = null, any = false;
  /* The latest DAY is "last time"; two notes on that day (a morning and an
     evening session) both belong to it, in file order (loadAll keeps it for
     equal days). A note whose date cannot be read is never "last" — it cannot
     be placed — but its sets still count for the bests. */
  let lastKey = null;
  forEachExerciseRow(workouts || [], exercise, (r, w) => {
    if (!hasFigure(r)) return;
    any = true;
    /* 0 reps is no best, as 0 kg is no load (setWeight): a row of "0" reps never makes a
       Most reps line, and never prints as "0 × 60 kg" beside a weight (audit 5 Dec 2026). */
    const rp = num(r.reps) > 0 ? num(r.reps) : null, wt = setWeight(r), sc = positive(r.seconds);
    /* A weight tried for 0 reps never outranks one that was lifted (stats.liftedWeight). */
    const lifted = liftedWeight(r) !== null;
    if (wt !== null && (best === null || (lifted && !bestLifted) || (lifted === bestLifted && (wt > best.weight || (wt === best.weight && (rp || 0) > (best.reps || 0)))))) { best = { weight: wt, reps: rp }; bestLifted = lifted; }
    if (rp !== null && (mostReps === null || rp > mostReps.reps || (rp === mostReps.reps && (wt || 0) > (mostReps.weight || 0)))) mostReps = { reps: rp, weight: wt };
    if (sc !== null && (longest === null || sc > longest)) longest = sc;
    const d = workoutDate(w);
    if (d && (lastKey === null || d > lastKey)) lastKey = d;
  });
  if (!any) return null;
  const sets = [];
  if (lastKey) forEachExerciseRow(workouts, exercise, (r, w) => { if (workoutDate(w) === lastKey && hasFigure(r)) sets.push(r); });
  return { last: lastKey ? { date: lastKey, sets } : null, best, mostReps, longest };
}

/* One set as the log writes it: reps × weight, bare reps, or a time. The weight
   is in the lifter's unit (`unit`, units.js; none is kg). */
function setText(reps, weight, seconds, unit) {
  if (reps !== null && reps !== undefined) return weight ? `${reps} × ${weightText(weight, unit)}` : String(reps);
  if (seconds !== null && seconds !== undefined) return fmtSeconds(seconds);
  return weight ? weightText(weight, unit) : '';
}

const rowText = (r, unit) => setText(num(r.reps), setWeight(r), num(r.reps) === null ? num(r.seconds) : null, unit);

/* THE ONE READING OF "WHAT WAS THIS SET", for every list that prints a logged
   row: the log card's Last line (through rowText) and the exercise page's Recent
   list. Reps come first: a timed circuit saves its 45 s interval in `seconds` for
   a rep exercise as well (page-log.buildRows, on purpose), so a row of reps 15 +
   seconds 45 is "15", never "45s" (audit 25 Nov 2026, #47). Seconds are the
   answer only when no reps were typed (a hold). A run row reads its distance and,
   when it has one, its time. */
function rowSummary(r, unit) {
  const km = num(r.distance_km);
  if (km !== null && km > 0) {
    const sc = num(r.seconds);
    return `${km} km${sc !== null && sc > 0 ? ' · ' + fmtSeconds(sc) : ''}`;
  }
  return rowText(r, unit);
}

/* → [{ label, text }]. `kind` is what the exercise IS on the card being drawn
   (the draft entry's own flags, see kindOf), not a guess from its history:
     'distance' — a run: nothing (the Running pages own distance);
     'duration' — a hold or timed piece: Last, then Longest;
     otherwise  — Last, then Best and Most reps (Longest only when the history
                  holds nothing else, e.g. an old note before the plan said so).
   With no kind given, history decides: a run's last session reads as a run.
   Longest is a HOLD figure, so it is printed only for a duration entry, or, when
   the kind is not known (a stand-in card), for an exercise stats.claimableKinds
   lets claim seconds. A rep exercise whose only seconds are a circuit's clock
   never gets one (audit #48). `opts.exercise` is the exercise object for that
   gate; without it an unknown kind keeps the old behaviour.
   `opts.last === false` drops the Last line and keeps only the bests: the timed
   circuit's interval screen, where you are mid-set with the clock running and
   last session's sets are reading you have no time for — "Most reps 15" is the
   one figure worth a glance there (Ruan, 25 Nov 2026).
   `opts.unit` is the lifter's weight unit (units.js); none is kg. */
function recapLines(recap, kind, opts) {
  const unit = opts && opts.unit;
  if (!recap || kind === 'distance') return [];
  const lines = [];
  const sets = recap.last ? recap.last.sets.filter(r => num(r.distance_km) === null) : [];
  if (!kind && recap.last && !sets.length && recap.last.sets.length) return []; // a run
  if (sets.length && !(opts && opts.last === false)) {
    const shown = sets.slice(0, LAST_MAX).map(r => rowText(r, unit)).filter(Boolean);
    const more = sets.length > LAST_MAX ? [`+${sets.length - LAST_MAX}`] : [];
    lines.push({ label: `Last · ${fmtShort(recap.last.date)}`, text: [...shown, ...more].join(' · ') });
  }
  if (kind === 'duration') {
    if (recap.longest !== null) lines.push({ label: 'Longest', text: fmtSeconds(recap.longest) });
    return lines;
  }
  if (recap.best) lines.push({ label: 'Best', text: setText(recap.best.reps, recap.best.weight, null, unit) });
  if (recap.mostReps) lines.push({ label: 'Most reps', text: setText(recap.mostReps.reps, recap.mostReps.weight, null, unit) });
  const holdOk = kind === undefined && !(opts && opts.exercise && !claimableKinds(opts.exercise).includes('seconds'));
  if (holdOk && !recap.best && !recap.mostReps && recap.longest !== null) lines.push({ label: 'Longest', text: fmtSeconds(recap.longest) });
  return lines;
}

/* A draft entry's kind for recapLines: its own flags, set from the plan line.
   A stand-in that is not a draft entry (the timed circuit's warm-up, cool-down
   and transition cards pass just { exercise, target }) carries no flags to
   read, so it says nothing and history decides — never a guessed 'reps'. */
const kindOf = entry => (!entry || !Array.isArray(entry.sets) ? undefined : entry.distance ? 'distance' : entry.duration ? 'duration' : 'reps');

/* The lines as one small block, or '' when there is nothing to say (never
   logged): the log card and the guided live set both draw this, so the two
   screens cannot drift. `workouts` is saved history only — the session being
   logged is not saved until Finish, so it can never be its own "last time".
   `opts` passes through to recapLines (the timed screen's { last: false },
   and `exercise`, the exercise object, for the Longest gate). */
function recapEl(workouts, entry, cls, opts) {
  const lines = recapLines(exerciseRecap(workouts, entry.exercise), kindOf(entry), opts);
  if (!lines.length) return '';
  return el('dl', { class: `gv-recap${cls ? ` ${cls}` : ''}` },
    ...lines.map(l => el('div', { class: 'gv-recap-line' }, el('dt', {}, l.label), el('dd', {}, l.text))));
}

module.exports = { exerciseRecap, recapLines, recapEl, kindOf, rowSummary, LAST_MAX };
