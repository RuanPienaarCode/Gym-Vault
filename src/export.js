'use strict';
/* Export — turn the vault into something you can hand to a coach or paste
   into a chat. Pure: no DOM, no obsidian import, so it is testable and the
   page is only a thin shell around it.

   PRIVACY: the body log holds clinical markers (blood pressure, cholesterol,
   glucose) next to training data. Those are OFF by default and only ever
   included when the caller explicitly asks — sharing a training log with a
   coach should not hand over a medical record by accident. */

const { BODY_COLUMNS, WORKOUT_COLUMNS, WEEKDAY_LABELS, WEEKDAYS } = require('./constants');
const { todayISO, fmtShort, addDays, fromISO } = require('./dates');
const { escMd } = require('./markdown');
const { unitLabel, weightText } = require('./units');
const { isPaused, isFavourite, planRole, alongsideKind, activePlanOf, rxLabel } = require('./plan-parse');
const {
  num, claimedBests, goalCurrent, goalProgress, distanceInWeek, sessionSets, countLabel, sessionCount, workoutDate, isPainOnly,
} = require('./stats');
const { ladderOf, runWeek } = require('./run-ladder');
const { recordedOnly, said } = require('./pain');

/* Columns that are clinical rather than physical. */
const HEALTH_KEYS = ['bp_systolic', 'bp_diastolic', 'cholesterol', 'glucose'];
const isHealthKey = k => HEALTH_KEYS.indexOf(k) >= 0;

const DEFAULTS = { days: 90, includeBody: true, includeHealth: false };

/* WHAT A PLAN IS CALLED, by the Plans page's own rule (finding #40). The tag used
   to be read off the raw flags, so a plan Today runs implicitly (no
   `active: true` anywhere) exported as "inactive", a fallback plan as "inactive",
   and the seeded Rest & Recovery (parallel AND fallback) as "runs alongside"
   while Plans badges it "fills gaps". The role comes from plan-parse.planRole,
   the very function page-plans.js re-exports, judged against activePlanOf (the
   plan Today runs); only the WORDS are the export's. A paused plan has no role
   (nothing is using it) and says what it would be, then "paused". */
const ROLE_WORD = { active: 'active', alongside: 'runs alongside', 'fills-gaps': 'fills gaps' };
const KIND_WORD = { parallel: 'runs alongside', fallback: 'fills gaps' };
const runCtx = (data, o) => ({ workouts: data.workouts, exercises: data.exercises, today: o.today, weekStart: o.weekStart });
function planTag(p, activePlan) {
  const role = planRole(p, activePlan);
  if (role) return ROLE_WORD[role];
  const kind = alongsideKind(p);
  return kind && isPaused(p) ? `${KIND_WORD[kind]}, paused` : 'inactive';
}

function windowStart(days, today) {
  return days ? addDays(today, -days + 1) : null;
}

function pickWorkouts(data, opts) {
  const from = windowStart(opts.days, opts.today);
  /* ONE rule for "the date of a workout" (stats.workoutDate). A local
     `.slice(0, 10)` here meant the dashboard counted 1 session where the
     export counted 3 for the same files, and made `d >= from` a lexical
     compare on unnormalised strings ('2026-8-6' > '2026-08-01' is true). */
  const dated = [], undated = [];
  for (const w of data.workouts) {
    /* A pain check with no sets is health data as a whole: its date alone says there was one. */
    if (!opts.includeHealth && isPainOnly(w)) continue;
    const d = workoutDate(w);
    if (d) { if (!from || d >= from) dated.push(w); }
    /* "Everything" has no window to place a note against, so a note with no
       readable date is still a logged session and is included, after the dated
       ones (History lists it and sessionCount counts it). A DATE WINDOW cannot
       place it, so it stays out of those. */
    else if (!from) undated.push(w);
  }
  return dated.concat(undated);
}

/* The profile is a WHITELIST, not a spread.

   buildJson used to dump `...data.profile.fm` wholesale, so any clinical key
   a user had added to their profile note — hba1c, medication, a diagnosis —
   rode out in an export they had explicitly told not to include health data.
   HEALTH_KEYS only ever filtered BODY_COLUMNS, so profile keys were
   unfilterable by design. An unknown key is not exported, because we cannot
   know it is safe to share. */
function pickProfile(fm, o) {
  const out = {};
  for (const k of ['name', 'sex', 'birth_year']) if (fm[k] !== undefined && fm[k] !== '') out[k] = fm[k];
  if (o.includeBody && fm.height_cm !== undefined && fm.height_cm !== '') out.height_cm = fm.height_cm;
  return out;
}

/* ---- markdown summary: the one a human reads ---- */

function buildSummary(data, options) {
  const o = { ...DEFAULTS, today: todayISO(), weekStart: 'mon', ...options };
  const L = [];
  const workouts = pickWorkouts(data, o);
  const rangeLabel = o.days ? `last ${o.days} days` : 'all time';

  L.push(`# Gym Vault export — ${fmtShort(o.today)}`);
  L.push('');
  /* stats.sessionCount over the picked range — the same rule Today and
     History print, so the three surfaces can no longer report three numbers
     for one word. (This one was already file-based; it is routed through the
     helper so a change to the rule reaches all three.) */
  const sessions = sessionCount(workouts);
  L.push(`Training log exported from Obsidian. Range: ${rangeLabel}. ${sessions} session${sessions === 1 ? '' : 's'}.`);
  L.push('');

  /* Athlete */
  const fm = data.profile.fm || {};
  const latest = {};
  for (const r of data.body || []) for (const c of BODY_COLUMNS) if (r[c.key]) latest[c.key] = r[c.key];
  /* fromISO, not new Date(iso): the latter parses ISO as UTC midnight, so in
     any UTC-negative zone an export dated 1 Jan reports the athlete a year
     older. dates.js documents this rule; this was the one site ignoring it. */
  const age = num(fm.birth_year) ? fromISO(o.today).getFullYear() - num(fm.birth_year) : null;
  const bits = [fm.name, age !== null ? `${age} yrs` : null, fm.sex || null];
  if (o.includeBody) {
    if (num(fm.height_cm)) bits.push(`${fm.height_cm} cm`);
    if (latest.weight_kg) bits.push(`${latest.weight_kg} kg`);
  }
  L.push('## Athlete');
  L.push('');
  L.push(bits.filter(Boolean).join(' · ') || '—');
  /* The profile's free text is where the seed note asks for injury history, so
     it is health data: only with includeHealth, like the clinical columns. */
  const notes = o.includeHealth ? (data.profile.body || '').trim() : '';
  if (notes) { L.push(''); L.push(notes); }
  L.push('');

  /* Plans */
  if (data.plans.length) {
    L.push('## Current programme');
    L.push('');
    const activeNow = activePlanOf(data.plans);
    for (const p of data.plans) {
      L.push(`### ${p.name} (${planTag(p, activeNow)})`);
      L.push('');
      const ordered = [...p.model.days].sort((a, b) => WEEKDAYS.indexOf(a.weekday) - WEEKDAYS.indexOf(b.weekday));
      for (const d of ordered) {
        /* rxLabel: "5×submax", "5 sets" when there is no target (never a dangling "5×") */
        const items = d.items.map(i => { const rx = rxLabel(i, '×'); return `${i.exercise}${rx ? ` ${rx}` : ''}`; });
        L.push(`- **${WEEKDAY_LABELS[d.weekday] || d.weekday} — ${d.name}**${items.length ? ': ' + items.join('; ') : ''}`);
      }
      const ladder = ladderOf(p);
      if (ladder.length) {
        const s = runWeek(p, runCtx(data, o));
        L.push('');
        L.push(`Long-run ladder (km): ${ladder.join(' · ')}`);
        if (s) L.push(`Currently week ${s.week} of ${s.weeks} — target ${s.km} km.`);
      }
      L.push('');
    }
  }

  /* Goals */
  if (data.goals.length) {
    L.push('## Goals');
    L.push('');
    L.push('| Goal | Measured by | Now | Target | Progress |');
    L.push('|---|---|---|---|---|');
    const sctx = { workouts: data.workouts, body: data.body, weekStart: o.weekStart, today: o.today, exercises: data.exercises };
    for (const g of data.goals) {
      /* A body-weight goal's Now and Progress are the body log: with the body
         switch off they print a dash, not the latest weight. */
      const hide = !o.includeBody && g.fm.metric === 'body-weight';
      const cur = hide ? null : goalCurrent(g, sctx);
      const p = hide ? null : goalProgress(g, cur, sctx);
      /* Named only when it is not the unit the rest of the export is in. */
      const u = g.weightUnit && g.weightUnit !== unitLabel(o.unit) ? ` ${g.weightUnit}` : '';
      L.push(`| ${escMd(g.name)} | ${g.fm.metric}${g.fm.exercise ? ` (${escMd(g.fm.exercise)})` : ''} | ${cur === null || cur === undefined ? '—' : `${cur}${u}`} | ${g.fm.target === null || g.fm.target === undefined ? '—' : `${g.fm.target}${u}`} | ${p === null ? '—' : Math.round(p * 100) + '%'} |`);
    }
    L.push('');
  }

  /* Personal bests, only for what has actually been logged */
  const bestRows = [];
  for (const ex of data.exercises) {
    const b = claimedBests(data.workouts, ex);
    if (b.reps === null && b.weight === null && b.seconds === null && b.distance === null) continue;
    const cells = [];
    if (b.reps !== null) cells.push(`${b.reps} reps`);
    if (b.weight !== null) cells.push(weightText(b.weight, o.unit));
    if (b.seconds !== null) cells.push(`${b.seconds} s`);
    if (b.distance !== null) cells.push(`${b.distance} km`);
    bestRows.push(`| ${escMd(ex.name)} | ${cells.join(' · ')} | ${b.lastDate ? fmtShort(b.lastDate) : '—'} |`);
  }
  if (bestRows.length) {
    L.push('## Personal bests');
    L.push('');
    L.push('| Exercise | Best | Last done |');
    L.push('|---|---|---|');
    L.push(...bestRows);
    L.push('');
  }

  /* Running volume */
  const kmThis = distanceInWeek(data.workouts, o.today, o.weekStart);
  const kmLast = distanceInWeek(data.workouts, addDays(o.today, -7), o.weekStart);
  if (kmThis || kmLast) {
    L.push('## Running volume');
    L.push('');
    L.push(`- This week: ${kmThis} km`);
    L.push(`- Last week: ${kmLast} km`);
    L.push('');
  }

  /* Sessions */
  if (workouts.length) {
    L.push(`## Sessions (${rangeLabel})`);
    L.push('');
    /* Newest first; notes with no readable date (pickWorkouts puts them last)
       stay last. */
    const datedFirst = workouts.filter(w => workoutDate(w)).reverse().concat(workouts.filter(w => !workoutDate(w)));
    for (const w of datedFirst) {
      L.push(`### ${w.fm.date ? fmtShort(w.fm.date) : 'Undated'} — ${w.fm.day || 'Freestyle'}${w.fm.plan ? ` (${w.fm.plan})` : ''}`);
      const dur = w.fm.duration_min ? `${w.fm.duration_min} min · ` : '';
      L.push(`${dur}${countLabel(sessionSets(w.rows), 'set')}`);
      const byEx = [];
      for (const r of w.rows || []) {
        const last = byEx[byEx.length - 1];
        if (last && last.exercise === r.exercise) last.rows.push(r);
        else byEx.push({ exercise: r.exercise, rows: [r] });
      }
      for (const g of byEx) {
        const parts = g.rows.map(r => {
          if (r.distance_km) return `${r.distance_km} km${r.seconds ? ` in ${Math.round(num(r.seconds) / 60)} min` : ''}`;
          /* Every figure the set has: a timed circuit saves reps (and weight)
             AND seconds, and the seconds alone used to hide the rest. */
          const bits = [];
          if (r.reps || r.weight_kg) bits.push(r.weight_kg ? `${r.reps || '?'}×${r.weight_kg}${unitLabel(o.unit)}` : `${r.reps}`);
          if (r.seconds) bits.push(`${r.seconds}s`);
          return bits.length ? bits.join(' · ') : '?';
        });
        L.push(`- ${g.exercise}: ${parts.join(', ')}`);
      }
      /* Health data, like the clinical columns: only with includeHealth. */
      const pain = o.includeHealth ? recordedOnly(w.pain) : [];
      if (pain.length) L.push('', 'Pain check:', ...pain.map(r => `- ${r.exercise}: ${said(r)}`));
      L.push('');
    }
  }

  /* Body + health, both explicitly gated */
  if (o.includeBody && (data.body || []).length) {
    const cols = BODY_COLUMNS.filter(c => o.includeHealth || !isHealthKey(c.key));
    const from = windowStart(o.days, o.today);
    const rows = data.body.filter(r => r.date && (!from || r.date >= from));
    if (rows.length) {
      L.push(o.includeHealth ? '## Body & health measurements' : '## Body measurements');
      L.push('');
      L.push(`| ${cols.map(c => c.label).join(' | ')} |`);
      L.push(`|${cols.map(() => '---').join('|')}|`);
      /* escMd: a `|` in a note cell added a column to the exported table. */
      for (const r of rows) L.push(`| ${cols.map(c => escMd(r[c.key] || '')).join(' | ')} |`);
      L.push('');
      if (!o.includeHealth) L.push('_Clinical markers (blood pressure, cholesterol, glucose) were not included in this export._');
      L.push('');
    }
  }

  return L.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/* ---- CSV: one row per logged set, for a spreadsheet ---- */

const csvCell = v => {
  const s = (v ?? '').toString();
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function buildCsv(data, options) {
  const o = { ...DEFAULTS, today: todayISO(), ...options };
  const cols = ['date', 'plan', 'day', ...WORKOUT_COLUMNS.map(c => c.key)];
  /* The header names the weight column in the lifter's unit (issue #29): the
     numbers are in the unit exported, so a pounds export says weight_lb. The row key is
     still weight_kg - a name inside the app, not a unit. */
  const head = cols.map(k => (k === 'weight_kg' ? `weight_${unitLabel(o.unit)}` : k));
  const lines = [head.join(',')];
  for (const w of pickWorkouts(data, o)) {
    for (const r of w.rows || []) {
      lines.push(cols.map(k => csvCell(
        k === 'date' ? w.fm.date : k === 'plan' ? w.fm.plan : k === 'day' ? w.fm.day : r[k],
      )).join(','));
    }
  }
  return lines.join('\n') + '\n';
}

/* ---- JSON: the structured dump, for analysis ---- */

function buildJson(data, options) {
  const o = { ...DEFAULTS, today: todayISO(), weekStart: 'mon', ...options };
  const from = windowStart(o.days, o.today);
  const activeNow = activePlanOf(data.plans);
  const out = {
    exported: o.today,
    range: o.days ? `last ${o.days} days` : 'all',
    /* Rows keep their weight_kg key; a pounds export says so once, here. A kg
       export is exactly what it always was. */
    ...(unitLabel(o.unit) === 'lb' ? { weight_unit: 'lb' } : {}),
    profile: pickProfile(data.profile.fm || {}, o),
    plans: data.plans.map(p => ({
      name: p.name,
      /* `active` is the plan Today runs (the same reading the summary's tag and
         the Plans badge use), not the raw flag: with no flag anywhere the first
         main plan is still the one being followed. */
      active: planRole(p, activeNow) === 'active',
      parallel: String(p.fm.parallel) === 'true',
      fallback: String(p.fm.fallback) === 'true',
      ...(isPaused(p) ? { paused: true } : {}),
      ...(isFavourite(p) ? { favourite: true } : {}),
      ladder: p.fm.ladder,
      start_date: p.fm.start_date,
      /* start_date alone does not say where the ladder is: the logged runs do. */
      ...(ladderOf(p).length ? { ladder_week_now: (runWeek(p, runCtx(data, o)) || { week: null }).week } : {}),
      days: p.model.days.map(d => ({ weekday: d.weekday, name: d.name, items: d.items })),
    })),
    goals: data.goals.map(g => {
      const sctx = { workouts: data.workouts, body: data.body, weekStart: o.weekStart, today: o.today, exercises: data.exercises };
      /* Body-weight goal with the body switch off: no weight, and no start_value
         (also a body weight) or progress that would give it back. */
      const hide = !o.includeBody && g.fm.metric === 'body-weight';
      const cur = hide ? null : goalCurrent(g, sctx);
      /* The same third argument Goals and Today pass — without the body log a
         decrease goal with no start_value exported 0% while Goals showed 43%. */
      const fm = { ...g.fm };
      if (hide) delete fm.start_value;
      if (g.weightUnit && g.weightUnit !== unitLabel(o.unit)) fm.weight_unit = g.weightUnit;
      return { name: g.name, ...fm, current: cur, progress: hide ? null : goalProgress(g, cur, sctx) };
    }),
    exercises: data.exercises.map(e => ({ name: e.name, ...e.fm, bests: claimedBests(data.workouts, e) })),
    workouts: pickWorkouts(data, o).map(w => ({ ...w.fm, rows: w.rows, ...(o.includeHealth && w.pain && w.pain.length ? { pain: w.pain } : {}) })),
  };
  if (o.includeBody) {
    out.body = (data.body || [])
      .filter(r => r.date && (!from || r.date >= from))
      .map(r => {
        const row = {};
        for (const c of BODY_COLUMNS) {
          if (!o.includeHealth && isHealthKey(c.key)) continue;
          if (r[c.key]) row[c.key] = r[c.key];
        }
        return row;
      });
  }
  return JSON.stringify(out, null, 2) + '\n';
}

module.exports = { buildSummary, buildCsv, buildJson, HEALTH_KEYS, isHealthKey, DEFAULTS };
