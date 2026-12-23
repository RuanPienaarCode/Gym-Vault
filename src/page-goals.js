'use strict';
/* Goals — progress toward each target, derived from real logged data. */

const { el, ico, fmt, fmtSeconds, ring, clickableCard, emptyLine } = require('./dom');
const { GOAL_METRICS } = require('./constants');
const { weightUnit, unitLabel, WEIGHT_UNITS } = require('./units');
const { goalCurrent, goalIssue, goalProgress, newGoalDefaults, countLabel, sameName } = require('./stats');
const { todayISO, daysBetween, fmtShort } = require('./dates');
const { FormModal, ConfirmModal } = require('./modals');
const ch = require('./challenge');
const { lastLine } = require('./pain');
const { openChallenge, openNewChallenge, statusFor, holdOn } = require('./challenge-flow');
const { usesPhoneHome, titleWords, goButton, ghostButton, textButton } = require('./page-home');
const { room, roomTitle, roomLabel, pair } = require('./phone-ui');

const METRIC_LABELS = {
  'exercise-reps': 'Best reps in a set',
  'exercise-reps-session': 'Total reps in a session',
  'exercise-duration': 'Best hold (seconds)',
  'exercise-weight': 'Heaviest weight (kg)',
  'exercise-distance': 'Longest single run (km)',
  'body-weight': 'Body weight (kg)',
  'workouts-per-week': 'Workouts per week',
  'minutes-per-week': 'Minutes per week',
};
/* The lifted-weight metric reads in the lifter's unit (issue #29). Body weight
   stays kg: the Body Log is kilograms whatever this setting says. */
const metricLabels = unit => ({ ...METRIC_LABELS, 'exercise-weight': `Heaviest weight (${unitLabel(unit)})` });
/* A weight goal stays in the unit its target was typed in; anything else reads the setting. */
const goalUnit = (g, settings) => (g && g.weightUnit) || weightUnit(settings);

function render(ctx, root) {
  const { data, settings } = ctx;
  const today = todayISO();
  const phone = usesPhoneHome(ctx);

  const bar = el('div', { class: 'gv-toolbar' },
    el('h2', { class: 'gv-toolbar-title' }, 'Goals'),
    el('div', { class: 'gv-toolbar-actions' },
      el('button', { class: 'gv-btn gv-btn-ghost', type: 'button', onclick: () => openNewChallenge(ctx) }, ico('flame'), el('span', {}, 'Challenge')),
      el('button', { class: 'gv-btn', type: 'button', onclick: () => openAdd(ctx) }, ico('plus'), el('span', {}, 'Goal'))));
  if (!phone) root.append(bar);
  const head = phone && [roomTitle('Goals'), pair(goButton('New goal', () => openAdd(ctx)), ghostButton('Challenge', () => openNewChallenge(ctx)))];

  if (!data.goals.length) {
    root.append(phone
      ? room('gv-room-goals', ...head, emptyLine('No goals yet. Name the thing you\'re training for.'))
      : emptyLine('No goals yet — name the thing you\'re training for.'));
    return;
  }

  const ctxStats = { workouts: data.workouts, body: data.body, weekStart: settings.weekStart, today };
  const list = el('div', { class: 'gv-goal-grid' });
  const exerciseNames = data.exercises.map(e => e.name);
  const scored = data.goals.map(g => {
    /* stats.goalCurrent applies the claimableKinds gate itself when given the
       exercises (a circuit's clock on a REP exercise is not a hold) - the one
       seam Today, the session's goal check and the export read too. */
    const current = goalCurrent(g, { ...ctxStats, exercises: data.exercises });
    /* "No data yet" and "this goal points at an exercise that doesn't exist"
       rendered identically, so a typo'd exercise name told the user to go log
       a workout — blaming them for the plugin's silence. */
    const issue = goalIssue(g, { ...ctxStats, exerciseNames });
    return { g, current, issue, p: goalProgress(g, current, { body: data.body }) };
  }).sort((a, b) => (b.p ?? -1) - (a.p ?? -1));

  if (phone) {
    const part = (label, rows) => (rows.length ? [roomLabel(label), ...rows.map(row => phoneCard(ctx, row, today))] : []);
    const reached = row => row.p !== null && row.p >= 1;
    root.append(room('gv-room-goals', ...head,
      ...part('In progress', scored.filter(row => !reached(row))), ...part('Reached', scored.filter(reached))));
    return;
  }

  for (const { g, current, issue, p } of scored) {
    const isDur = g.fm.metric === 'exercise-duration';
    const done = p !== null && p >= 1;
    const cur = isDur ? fmtSeconds(current) : fmt(current);
    const tgt = isDur ? fmtSeconds(g.fm.target) : fmt(g.fm.target);
    const dl = g.fm.deadline;
    const dLeft = dl ? daysBetween(today, dl) : null;

    /* WHERE A TAP GOES (audit 25 Nov 2026, #28). A goal tied to an exercise
       opens that exercise's page in the app (its Progression and Recent are
       what the number is made of), as a step so Back returns here; "Open note"
       is the secondary button beside Edit/Delete. A goal with no exercise, or
       one naming an exercise that has no note, has no page to open and keeps
       opening its note. Same route and params as the exercise library. */
    const { ex, openNote, open, say } = goalTap(ctx, g);
    /* clickableCard, not a div with a click listener: role=button, tabindex 0
       and Enter/Space come with it, and the nested Edit/Delete buttons keep
       firing on their own (the same pattern as the exercise cards). */
    const card = clickableCard(
      { class: `gv-card gv-goal-card${done ? ' done' : ''}`, 'aria-label': say },
      open,
      el('div', { class: 'gv-goal-ring' }, done ? ico('trophy', 'gv-trophy') : ring(p ?? 0, 64, `${g.name} progress`)),
      el('div', { class: 'gv-goal-main' },
        el('div', { class: 'gv-goal-name' }, g.name),
        el('div', { class: 'gv-goal-metric' },
          `${metricLabels(goalUnit(g, settings))[g.fm.metric] || g.fm.metric || 'No metric set'}${g.fm.exercise ? ` · ${g.fm.exercise}` : ''}`),
        el('div', { class: 'gv-goal-nums' },
          el('b', {}, cur), ` of ${tgt}`,
          p === null ? el('span', { class: 'gv-dim' }, issue ? ` — ${issue}` : ' — log a workout to start tracking') : ''),
        ch.isChallenge(g) ? challengeLine(ctx, g) : '',
        ch.isChallenge(g) ? startBtn(ctx, g) : '',
        dl ? el('div', { class: `gv-goal-deadline${dLeft !== null && dLeft < 0 && !done ? ' over' : ''}` },
          done ? `done · target was ${fmtShort(dl)}`
               : dLeft === null ? '' : dLeft >= 0 ? `${countLabel(dLeft, 'day')} left · ${fmtShort(dl)}` : `${countLabel(-dLeft, 'day')} past ${fmtShort(dl)}`) : ''),
      el('div', { class: 'gv-card-actions' },
        ex ? noteBtn(g, openNote) : '',
        iconBtn('pencil', 'Edit', () => openEdit(ctx, g)),
        iconBtn('trash-2', 'Delete', () => askDelete(ctx, g))));
    list.append(card);
  }
  root.append(list);
}

function goalTap(ctx, g) {
  const ex = g.fm.exercise ? ctx.data.exercises.find(e => sameName(e.name, g.fm.exercise)) : null;
  const openNote = () => ctx.openFile(g.file);
  return { ex, openNote,
    open: ex ? () => ctx.nav('exercise', { exercise: ex.name, path: ex.file ? ex.file.path : null }) : openNote,
    say: ex ? `Open ${ex.name}: ${g.name}` : `Open goal note: ${g.name}` };
}

const askDelete = (ctx, g) => new ConfirmModal(ctx.app, {
  title: 'Delete goal?', message: `"${g.name}" will be deleted, following your Obsidian "Deleted files" setting.`,
  onConfirm: async () => { await ctx.io.trash(g.file); ctx.reload(); },
}).open();

const capital = t => t.charAt(0).toUpperCase() + t.slice(1);

/* One goal on a phone (design/12-roomy-screens.html, screen 4): the same facts and actions as the card below, full width,
   in sentences. */
function phoneCard(ctx, { g, current, issue, p }, today) {
  const show = g.fm.metric === 'exercise-duration' ? fmtSeconds : v => fmt(v);
  const done = p !== null && p >= 1;
  const pct = Math.round(Math.max(0, Math.min(1, p ?? 0)) * 100);
  const metric = metricLabels(goalUnit(g, ctx.settings))[g.fm.metric] || g.fm.metric || 'No metric set';
  const { open, openNote, say } = goalTap(ctx, g);
  const challenge = ch.isChallenge(g), hold = challenge && holdOn(ctx, g);
  const dl = g.fm.deadline, left = dl ? daysBetween(today, dl) : null;
  const line = (text, cls) => el('p', { class: `gv-room-goal-line${cls || ''}` }, text);
  const due = !dl ? '' : done ? `Done, target was ${fmtShort(dl)}` : left === null ? ''
    : left >= 0 ? `${countLabel(left, 'day')} left, ${fmtShort(dl)}` : `${countLabel(-left, 'day')} past ${fmtShort(dl)}`;
  return clickableCard({ class: 'gv-room-goal', 'aria-label': say }, open,
    el('div', { class: 'gv-display gv-room-goal-name' }, ...titleWords(g.name)),
    line(g.fm.exercise ? `${g.fm.exercise}, ${metric.charAt(0).toLowerCase()}${metric.slice(1)}` : metric),
    el('p', { class: 'gv-room-goal-nums' }, el('b', {}, show(current)), ` of ${show(g.fm.target)}`),
    el('div', { class: 'gv-room-bar', role: 'progressbar', 'aria-label': `${g.name} progress`, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) },
      el('i', { style: `width:${pct}%` })),
    p === null ? line(`${capital(issue || 'log a workout to start tracking')}.`) : '',
    challenge ? line(hold ? lastLine(hold) : challengeSentence(ctx, g)) : '',
    due ? line(due, !done && left < 0 ? ' is-over' : '') : '',
    challenge ? ghostButton('Start', () => openChallenge(ctx, g), `Start ${g.name}`) : '',
    el('div', { class: 'gv-room-goal-acts' },
      textButton('Open note', openNote, `Open note: ${g.name}`),
      textButton('Edit', () => openEdit(ctx, g), `Edit ${g.name}`),
      textButton('Delete', () => askDelete(ctx, g), `Delete ${g.name}`)));
}

function iconBtn(name, label, onClick) {
  const b = el('button', { class: 'gv-icon-btn', type: 'button', 'aria-label': label }, ico(name));
  b.addEventListener('click', e => { e.stopPropagation(); onClick(); });
  return b;
}

/* The small secondary "Open note" on a card whose tap opens the exercise. */
function noteBtn(g, onClick) {
  const b = el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small gv-goal-note', type: 'button', 'aria-label': `Open note: ${g.name}` },
    ico('file-text'), el('span', {}, 'Open note'));
  b.addEventListener('click', e => { e.stopPropagation(); onClick(); });
  return b;
}

/* The words for where a weekly challenge stands; `sep` is what the one-line form puts between its two halves. */
function challengeWords(ctx, g) {
  const s = statusFor(ctx, g);
  const sc = n => ch.fmtScore(n, s.kind);
  const say = (main, sep, more) => ({ s, week: s.weekNo ? `Week ${s.weekNo}` : '', main, sep, more });
  if (s.done) return say('goal reached', ' — ', 'keep beating it');
  if (s.testWeek) return s.thisWeek
    ? say(`baseline ${sc(s.thisWeek.best)}`, ' — ', `next week beat ${sc(ch.nextTarget(s.thisWeek.best, s.goal))}`)
    : say(`test week: ${s.kind === 'seconds' ? 'one long hold' : 'one big set'}`);
  if (s.beaten) return say('beaten this week', ' — ', `${sc(s.thisWeek.best)} of ${sc(s.target)}`);
  return say(`this week beat ${sc(s.target)}`, ' · ', s.thisWeek ? `${sc(s.toGo)} to go` : '');
}
const challengeSentence = (ctx, g) => {
  const { week, main, more } = challengeWords(ctx, g);
  return `${week ? `${week}. ` : ''}${capital(main)}${more ? `, ${more}` : ''}.`;
};

/* Where a weekly challenge stands, in one line under the goal's numbers. */
function challengeLine(ctx, g) {
  const hold = holdOn(ctx, g);
  if (hold) return el('div', { class: 'gv-goal-challenge gv-goal-onhold' }, ico('equal'), el('span', {}, lastLine(hold)));
  const { s, week, main, sep, more } = challengeWords(ctx, g);
  const text = `${week ? `${week} · ` : ''}${main}${more ? sep + more : ''}`;
  return el('div', { class: `gv-goal-challenge${s.beaten || s.done ? ' beaten' : ''}` }, ico(s.beaten || s.done ? 'check' : 'flame'), el('span', {}, text));
}

function startBtn(ctx, g) {
  const b = el('button', { class: 'gv-btn gv-btn-small gv-goal-start', type: 'button', 'aria-label': `Start ${g.name}` }, ico('play'), el('span', {}, 'Start'));
  b.addEventListener('click', e => { e.stopPropagation(); openChallenge(ctx, g); });
  return b;
}

function goalFields(ctx, g) {
  const fm = (g && g.fm) || {};
  const exOptions = ctx.data.exercises.map(e => [e.name, e.name]);
  return [
    ...(g ? [] : [{ key: 'name', label: 'Name', kind: 'text', placeholder: 'e.g. 10 Pull-ups' }]),
    { key: 'metric', label: 'Measured by', kind: 'dropdown', options: GOAL_METRICS.map(m => [m, metricLabels(goalUnit(g, ctx.settings))[m]]), value: fm.metric || 'exercise-reps' },
    exOptions.length
      ? { key: 'exercise', label: 'Exercise', kind: 'dropdown', options: [['', '—'], ...exOptions], value: fm.exercise || '', desc: 'For the exercise metrics' }
      : { key: 'exercise', label: 'Exercise', kind: 'text', value: fm.exercise || '' },
    { key: 'target', label: 'Target', kind: 'number', value: fm.target ?? '', desc: weightUnit(ctx.settings) === 'lb' ? 'Reps, lb, kg, seconds or minutes — whatever the metric measures' : 'Reps, kg, seconds or minutes — whatever the metric measures' },
    /* A goal from before notes said their unit has it worked out from the log: correctable here. */
    ...(fm.metric === 'exercise-weight'
      ? [{ key: 'weight_unit', label: 'Weight unit', kind: 'dropdown', options: WEIGHT_UNITS, value: goalUnit(g, ctx.settings), desc: 'The unit this goal\'s target is in' }] : []),
    { key: 'start_value', label: 'Starting from (optional)', kind: 'number', value: fm.start_value ?? '' },
    /* A NEW goal opens on "Automatic": nobody has chosen yet, and goalFm then reads
       the direction off the target against the current weight (a body-weight goal
       below the current weight is a Decrease). An existing goal has an explicit
       direction and shows it, with no Automatic to flip it by accident. */
    g
      ? { key: 'direction', label: 'Direction', kind: 'dropdown', options: [['increase', 'Increase'], ['decrease', 'Decrease']], value: fm.direction || 'increase' }
      : { key: 'direction', label: 'Direction', kind: 'dropdown', options: [['auto', 'Automatic'], ['increase', 'Increase'], ['decrease', 'Decrease']], value: 'auto',
          desc: 'Automatic: a body-weight target below your current weight is a decrease.' },
    { key: 'deadline', label: 'Deadline (optional)', kind: 'date', value: fm.deadline || '' },
    { key: 'challenge', label: 'Weekly challenge', kind: 'toggle', value: fm.challenge === 'weekly',
      desc: 'Beat your best unbroken set (or hold) every week until you reach the target. Best reps or best hold only.' },
  ];
}

const validateGoal = v => {
  if (v.name !== undefined && !v.name.trim()) return 'Give it a name.';
  /* A week holds whole workouts (#52): a 4.4 target let the week ring say
     "Week done" at 4 while the goal said 91%. Number(), not parseFloat, so a
     typed "2,5" is not read as 2. */
  if (v.metric === 'workouts-per-week') {
    const n = Number(String(v.target).trim());
    if (!Number.isInteger(n) || n < 1) return 'Workouts per week is a whole number: 1 or more.';
  }
  /* Whole minutes, the same shape of rule: a 45.5 target is not a thing the week card can show. */
  if (v.metric === 'minutes-per-week') {
    const n = Number(String(v.target).trim());
    if (!Number.isInteger(n) || n < 1) return 'Minutes per week is a whole number: 1 or more.';
  }
  const t = parseFloat(v.target);
  if (!Number.isFinite(t) || t <= 0) return 'Set a target above zero.';
  if (v.metric.startsWith('exercise-') && !String(v.exercise).trim()) return 'Pick the exercise this goal measures.';
  if (v.challenge && v.metric !== 'exercise-reps' && v.metric !== 'exercise-duration') return 'A weekly challenge is measured by best reps in a set or best hold.';
  return null;
};

/* `prev` is the goal's frontmatter before the edit ({} for a new goal). The
   challenge keys are only written when the switch is on, or to clear them
   when it is turned off - a plain goal never grows empty challenge keys.
   `started` is kept from the first time it was switched on: turning the
   switch off and on again must not quietly restart the weeks. */
const goalFm = (v, prev, body, unit) => {
  const p = prev || {};
  /* `body` is given only when a goal is being CREATED (openAdd): stats.newGoalDefaults
     then resolves an unchosen Direction and a blank body-weight "Starting from"
     from the body log. An edit passes none, so it never fills in anything the
     user left blank. */
  const given = body === undefined
    ? { direction: v.direction === 'auto' ? 'increase' : v.direction, start_value: v.start_value }
    : newGoalDefaults(v, body);
  const fm = {
    metric: v.metric,
    exercise: v.metric.startsWith('exercise-') ? String(v.exercise).trim() : '',
    target: parseFloat(v.target),
    start_value: String(given.start_value).trim() === '' ? '' : parseFloat(given.start_value),
    direction: given.direction,
    deadline: v.deadline || '',
  };
  /* Which unit a weight target is in, so it still means that after a switch. */
  if (v.metric === 'exercise-weight' && unit) fm.weight_unit = v.weight_unit || unit;
  /* A goal being CREATED (the same `body !== undefined` signal as above) is
     stamped with its day: stats.goalCreatedISO reads it, so a body-weight
     goal's baseline is the same on every device. The file's ctime is when the
     note landed on THIS device. An edit never writes it; it keeps the key the
     note already has. */
  if (body !== undefined) fm.created = todayISO();
  if (v.challenge) {
    fm.challenge = 'weekly';
    fm.started = p.started || todayISO();
  } else if (p.challenge) {
    fm.challenge = '';
  }
  return fm;
};

function openAdd(ctx) {
  new FormModal(ctx.app, {
    title: 'New goal',
    fields: goalFields(ctx, null),
    submitLabel: 'Add',
    validate: validateGoal,
    onSubmit: async v => {
      const created = await ctx.io.createGoal({ name: v.name.trim(), fm: goalFm(v, {}, ctx.data.body || [], weightUnit(ctx.settings)) });
      if (!created) ctx.notice('A goal with that name already exists.');
      ctx.reload();
    },
  }).open();
}

function openEdit(ctx, g) {
  new FormModal(ctx.app, {
    title: `Edit ${g.name}`,
    fields: goalFields(ctx, g),
    validate: validateGoal,
    onSubmit: async v => {
      g.fm = { ...g.fm, ...goalFm(v, g.fm, undefined, goalUnit(g, ctx.settings)) };
      await ctx.io.saveGoal(g);
      ctx.reload();
    },
  }).open();
}

module.exports = { render, goalFields, goalFm, validateGoal };
