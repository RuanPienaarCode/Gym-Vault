'use strict';
/* Profile — who's training: basics, latest body stats, weight trend, and
   the measurement log. Static facts live in Profile.md frontmatter; every
   measurement is a dated row in Body Log.md. */

const { el, ico, clear, fmt, fmtSeconds, sparkline, clickableCard, statTile, emptyLine } = require('./dom');
const { progressOf } = require('./voice-pack');
const sound = require('./sound');
const { BODY_COLUMNS, accentFor } = require('./constants');
const { todayISO, fmtShort } = require('./dates');
const { weightSeries, bmi, num, workoutDates, workoutDate, compareWorkouts, isPainOnly } = require('./stats');
const { allRecords } = require('./records');
const { weekCard, monthSoFar } = require('./progress');
const { monthGrid, shiftMonth, plannedWeekdays, dayLabel } = require('./month-calendar');
const { FormModal } = require('./modals');
const { POSES, poseSummary, beforeAfter, photosForPose } = require('./progress-photos');
const { PhotoCaptureModal } = require('./photo-capture');
const { renderPhotoViewer } = require('./photo-viewer');
const rewardsUi = require('./rewards-ui');
const { remindersRow } = require('./page-reminders');

function render(ctx, root) {
  const { data } = ctx;
  const fm = data.profile.fm || {};
  const series = weightSeries(data.body);
  const latest = latestStats(data.body);
  const currentYear = new Date().getFullYear();
  const age = num(fm.birth_year) ? currentYear - num(fm.birth_year) : null;

  /* Profile has no toolbar of its own (the identity card doubles as the
     header) — this page had zero headings before, so the primary title is a
     new addition rather than a promoted existing element, unlike the other
     six pages in this pass. */
  root.append(el('h2', { class: 'gv-toolbar-title' }, 'Profile'));

  /* PROGRESS FIRST (refine 2026-12, 5b): how this week and this month are going, then the month as a calendar. Everything
     below this line is what Profile always had, in its old order. */
  renderProgress(ctx, root);

  /* Identity card. gv-pg-sectioned: a new section starts here, so 24 above rather than the card's old 12 under the title. */
  const idCard = el('div', { class: 'gv-card gv-profile-card gv-pg-sectioned' },
    el('div', { class: 'gv-profile-avatar' }, ico('user')),
    el('div', { class: 'gv-profile-main' },
      el('div', { class: 'gv-profile-name' }, fm.name || 'Athlete'),
      el('div', { class: 'gv-profile-meta' }, [
        age !== null ? `${age} yrs` : null,
        num(fm.height_cm) ? `${fm.height_cm} cm` : null,
        latest.weight_kg ? `${latest.weight_kg} kg` : null,
        fm.sex || null,
      ].filter(Boolean).join(' · ') || 'Fill in your details')),
    el('div', { class: 'gv-card-actions' },
      iconBtn('pencil', 'Edit profile', () => openEditProfile(ctx))));
  root.append(idCard);
  /* Level, rank ladder and the sessions / PBs / medals counts (rewards). Empty when rewards are off or the ledger cannot be read. */
  rewardsUi.mountProfile(ctx, root);

  /* Records: a full-width row under the level card (it was reached from History and, on the poster skins, a corner
     button). Same figure the Records page counts: allRecords' rows, one per exercise and kind. */
  const nRecords = allRecords(data.workouts || [], data.exercises || []).length;
  const recordsDesc = nRecords ? `${nRecords} personal ${nRecords === 1 ? 'best' : 'bests'}` : 'No personal bests yet';
  root.append(clickableCard(
    { class: 'gv-card gv-optrow gv-pg-records', 'aria-label': `Records, ${recordsDesc}` },
    () => ctx.nav('records'),
    el('span', { class: 'gv-pg-rowico' }, ico('trophy')),
    el('div', { class: 'gv-optrow-main' },
      el('div', { class: 'gv-optrow-name' }, 'Records'),
      el('div', { class: 'gv-optrow-desc' }, recordsDesc)),
    ico('chevron-right', 'gv-dim')));
  /* Reminders: the row the Reminders page exports (bell, what is set on this device, chevron), directly under Records.
     It reads the per-device store only; nothing here writes. */
  root.append(remindersRow(ctx));

  /* Health tiles. */
  const bmiVal = bmi(latest.weight_kg, fm.height_cm);
  const tiles = el('div', { class: 'gv-tiles' },
    statTile(ico('scale'), fmt(latest.weight_kg, ' kg'), 'weight'),
    statTile(ico('activity'), fmt(bmiVal), 'BMI'),
    statTile(ico('heart-pulse'), fmt(latest.resting_hr), 'resting HR'),
    statTile(ico('ruler'), fmt(latest.waist_cm, ' cm'), 'waist'));
  /* Clinical tiles appear only once there's a reading — four permanent
     dashes would be noise for anyone who never logs bloods. */
  if (latest.bp_systolic && latest.bp_diastolic) {
    tiles.append(statTile(ico('gauge'), `${latest.bp_systolic}/${latest.bp_diastolic}`, 'blood pressure'));
  }
  if (latest.cholesterol) tiles.append(statTile(ico('test-tube'), fmt(latest.cholesterol, unitOf('cholesterol')), 'cholesterol'));
  if (latest.glucose) tiles.append(statTile(ico('droplet'), fmt(latest.glucose, unitOf('glucose')), 'glucose'));
  root.append(tiles);

  /* Weight trend. */
  if (series.length >= 2) {
    const first = series[0].value, last = series[series.length - 1].value;
    const delta = Math.round((last - first) * 10) / 10;
    root.append(el('div', { class: 'gv-card gv-trend-card' },
      el('div', { class: 'gv-trend-head' },
        el('span', { class: 'gv-section-title-inline' }, 'Weight trend'),
        el('span', { class: `gv-trend-delta${delta < 0 ? ' downs' : delta > 0 ? ' ups' : ''}` },
          `${delta > 0 ? '+' : ''}${delta} kg since ${fmtShort(series[0].date)}`)),
      sparkline(series, 320, 72, 'Body weight trend')));
  }

  /* Measurement log + add. */
  root.append(el('div', { class: 'gv-toolbar gv-toolbar-section' },
    el('div', { class: 'gv-toolbar-title' }, 'Body log'),
    /* Ghost, not a flood. Profile is a reading dossier — identity, stats,
       trend, body log, photos — and logging a weight is not a floor CTA.
       Today and the live session own the floods; a second one here competes
       with them from a page you came to read. */
    el('button', { class: 'gv-btn gv-btn-ghost', type: 'button', onclick: () => openAddMeasurement(ctx) },
      ico('plus'), el('span', {}, 'Measurement'))));

  if (!data.body.length) {
    root.append(emptyLine('No measurements yet — log the first one to start the trend.'));
  } else {
    const list = el('div', { class: 'gv-card-list' });
    for (const r of [...data.body].reverse().slice(0, 12)) {
      const bits = BODY_COLUMNS
        .filter(c => c.key !== 'date' && c.key !== 'note' && r[c.key])
        .map(c => `${c.label.replace(/\s*\(.*\)/, '').toLowerCase()} ${r[c.key]}`);
      list.append(el('div', { class: 'gv-card gv-body-row' },
        el('div', { class: 'gv-body-date' }, fmtShort(r.date)),
        el('div', { class: 'gv-body-vals' }, bits.join(' · ') || '—'),
        r.note ? el('div', { class: 'gv-dim gv-body-note' }, r.note) : ''));
    }
    root.append(list);
    if (data.bodyFile) {
      const openBtn = el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small', type: 'button' },
        ico('pencil'), el('span', {}, 'Open Body Log note'));
      openBtn.addEventListener('click', () => ctx.openFile(data.bodyFile));
      root.append(el('div', { class: 'gv-session-foot' }, openBtn));
    }
  }

  /* Progress photos and the recorder both live here, UNCONDITIONALLY. The
     photos call used to sit inside the training-notes branch below, so a
     profile whose note body was empty never showed the camera at all. */
  renderPhotos(ctx, root);
  renderVoiceLink(ctx, root);

  /* Training notes from the profile body (watch-outs, context). */
  const notes = (data.profile.body || '').trim();
  if (notes) {
    root.append(el('div', { class: 'gv-section-title' }, ico('clipboard-list'), el('span', {}, 'Training notes')));
    const noteCard = el('div', { class: 'gv-card gv-profile-notes' });
    for (const para of notes.split(/\n\s*\n/)) noteCard.append(el('p', {}, para.replace(/\n/g, ' ')));
    root.append(noteCard);
  }
}

/* ---- progress: this week, this month, the calendar ------------------------------------------------------------- */

const SVG_NS = 'http://www.w3.org/2000/svg';
const RING = { size: 96, r: 41 };

/* A plain progress ring, 0..1: a track and one arc, drawn once (no animation, so nothing to quiet). The figure sits in
   the middle as HTML (.gv-pg-num), not SVG text, which WebKit centres differently. */
function ringSvg(frac, label) {
  const c = 2 * Math.PI * RING.r;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${RING.size} ${RING.size}`);
  svg.setAttribute('class', 'gv-pg-ring');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  const mk = (klass, dash) => {
    const ci = document.createElementNS(SVG_NS, 'circle');
    ci.setAttribute('cx', RING.size / 2); ci.setAttribute('cy', RING.size / 2); ci.setAttribute('r', RING.r);
    ci.setAttribute('class', klass);
    if (dash !== undefined) {
      ci.setAttribute('stroke-dasharray', `${dash} ${c}`);
      ci.setAttribute('transform', `rotate(-90 ${RING.size / 2} ${RING.size / 2})`);
    }
    svg.appendChild(ci);
  };
  mk('gv-pg-ring-track');
  mk('gv-pg-ring-fill', c * Math.max(0, Math.min(1, frac)));
  return svg;
}

/* "of 3 · 2 to go", "of 3 · done", "of 3 · done +1" - progress.weekWords' phrasing for a passed target. */
function subText(a) {
  if (a.met) return `of ${a.target} · done${a.over ? ` +${a.over}` : ''}`;
  return `of ${a.target} · ${a.toGo} to go`;
}

/* One column of the week card. With a goal: ring + figure + "of N · M to go". Without: the plain figure and a quiet link to
   Goals - a ring with no target would say 0% about a thing nobody asked for. */
function weekColumn(ctx, which, name, unitWords, a) {
  const hasGoal = a.target !== null;
  const box = el('div', { class: `gv-pg-ringbox${hasGoal ? ' has-ring' : ''}` },
    hasGoal ? ringSvg(a.target ? a.value / a.target : 0, `${a.value} of ${a.target} ${unitWords} this week`) : '',
    el('span', { class: 'gv-pg-num' }, String(a.value)));
  const sub = hasGoal
    ? el('div', { class: 'gv-pg-sub' }, subText(a))
    : el('button', { class: 'gv-pg-link gv-pg-set', type: 'button', onclick: () => ctx.nav('goals') }, 'Set a goal');
  return el('div', { class: `gv-pg-col gv-pg-col-${which}` }, box, el('div', { class: 'gv-pg-name' }, name), sub);
}

function weekCardNode(ctx, data, today, weekStart) {
  const wc = weekCard({ workouts: data.workouts || [], goals: data.goals || [], today, weekStart });
  const card = el('section', { class: 'gv-card gv-pg-card gv-pg-week', 'aria-label': 'This week' },
    el('div', { class: 'gv-pg-head' },
      el('h3', { class: 'gv-pg-label' }, `This week · ${wc.label}`),
      el('button', { class: 'gv-pg-link gv-pg-goals', type: 'button', 'aria-label': 'Open Goals', onclick: () => ctx.nav('goals') }, 'Goals')),
    el('div', { class: 'gv-pg-cols' },
      weekColumn(ctx, 'workouts', 'Workouts', 'workouts', wc.workouts),
      weekColumn(ctx, 'minutes', 'Minutes', 'minutes', wc.minutes)));
  if (wc.untimed) card.append(el('p', { class: 'gv-pg-note' }, `${wc.untimed} session${wc.untimed === 1 ? '' : 's'} had no time saved`));
  return card;
}

function monthCardNode(data, today) {
  const m = monthSoFar({ workouts: data.workouts || [], exercises: data.exercises || [], today });
  const fig = (n, one, many) => el('div', { class: 'gv-pg-fig' },
    el('b', { class: 'gv-pg-figval' }, String(n)),
    el('span', { class: 'gv-pg-figname' }, n === 1 ? one : many));
  return el('section', { class: 'gv-card gv-pg-card gv-pg-month', 'aria-label': m.label },
    el('h3', { class: 'gv-pg-label' }, m.label),
    el('div', { class: 'gv-pg-figs' },
      fig(m.sessions, 'Session', 'Sessions'),
      fig(m.minutes, 'Minutes', 'Minutes'),
      fig(m.pbs, 'PB', 'PBs')));
}

/* The month calendar. The month shown and the picked day live in ctx.state.profileCal for the rest of the day (Back from a
   session lands on the month that was open; a new day starts at the current one). The arrows redraw only the grid, in
   place, so the page does not re-render and the arrows keep focus. */
function calendarNode(ctx, data, today, weekStart) {
  const state = ctx.state || (ctx.state = {});
  let ui = state.profileCal;
  if (!ui || ui.at !== today) ui = state.profileCal = { at: today, year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1, picked: null };

  const trained = new Set(workoutDates(data.workouts || []));
  /* iso -> the session to open: the later of that day's notes (History lists them all; this lands on the last). */
  const byDay = new Map();
  for (const w of data.workouts || []) {
    const d = isPainOnly(w) ? null : workoutDate(w);   // a pain check on its own is no session
    if (d && (!byDay.has(d) || compareWorkouts(byDay.get(d), w) <= 0)) byDay.set(d, w);
  }
  const plan = typeof ctx.activePlan === 'function' ? ctx.activePlan() : null;
  const planned = plannedWeekdays(plan);

  const prev = el('button', { class: 'gv-pg-nav gv-pg-prev', type: 'button', 'aria-label': 'Previous month' }, ico('chevron-left'));
  const next = el('button', { class: 'gv-pg-nav gv-pg-next', type: 'button', 'aria-label': 'Next month' }, ico('chevron-right'));
  const titleEl = el('h3', { class: 'gv-pg-caltitle', 'aria-live': 'polite' }, '');
  const gridEl = el('div', { class: 'gv-pg-grid', role: 'group' });
  const legendEl = el('p', { class: 'gv-pg-legend' });
  const logLabel = el('span', {}, 'Log a past session');
  const log = el('button', { class: 'gv-btn gv-btn-ghost gv-pg-log', type: 'button' }, ico('calendar-days'), logLabel);

  let canGoNext = false;
  const draw = () => {
    const g = monthGrid({ year: ui.year, month: ui.month, weekStart, today, trained, planned });
    setText(titleEl, g.title);
    gridEl.setAttribute('aria-label', g.title);
    canGoNext = g.canGoNext;
    if (g.canGoNext) next.removeAttribute('disabled'); else next.setAttribute('disabled', 'true');
    next.setAttribute('aria-disabled', g.canGoNext ? 'false' : 'true');
    clear(gridEl);
    for (const wd of g.weekdays) gridEl.append(el('span', { class: 'gv-pg-wd', title: wd.name }, wd.letter));
    let anyPlanned = false;
    for (const week of g.weeks) for (const c of week) {
      anyPlanned = anyPlanned || c.planned;
      const picked = c.canLog && ui.picked === c.iso;
      const klass = ['gv-pg-day',
        !c.inMonth && 'is-out', c.trained && 'is-trained', c.today && 'is-today', c.planned && 'is-planned', picked && 'is-picked'].filter(Boolean).join(' ');
      const face = el('span', { class: 'gv-pg-daynum' }, String(c.day));
      const when = dayLabel(c.iso);
      if (c.trained) {
        const w = byDay.get(c.iso);
        gridEl.append(el('button', { class: klass, type: 'button', 'data-date': c.iso,
          'aria-label': `${when}${c.today ? ', today' : ''}, trained. Open the session`,
          onclick: () => { if (w) ctx.nav('history', { session: w.name }); } }, face));
      } else if (c.canLog) {
        gridEl.append(el('button', { class: klass, type: 'button', 'data-date': c.iso, 'aria-pressed': picked ? 'true' : 'false',
          'aria-label': `${when}${c.today ? ', today' : ''}. Pick it to log a session`,
          onclick: () => { ui.picked = ui.picked === c.iso ? null : c.iso; draw(); } }, face));
      } else {
        gridEl.append(el('span', { class: klass, 'data-date': c.iso, 'aria-label': c.inMonth ? `${when}${c.planned ? ', planned' : ''}` : null }, face));
      }
    }
    clear(legendEl);
    legendEl.append(legendKey('is-trained', 'Trained'), legendKey('is-today', 'Today'));
    if (anyPlanned) legendEl.append(legendKey('is-planned', 'Planned'));
    setText(logLabel, ui.picked ? `Log a session for ${ui.picked === today ? 'today' : `${Number(ui.picked.slice(8, 10))} ${dayLabel(ui.picked).split(' ')[2]}`}` : 'Log a past session');
  };
  const go = delta => { const m = shiftMonth(ui.year, ui.month, delta); ui.year = m.year; ui.month = m.month; ui.picked = null; draw(); };
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => { if (canGoNext) go(1); });
  log.addEventListener('click', () => ctx.startLog(null, null, ui.picked ? { date: ui.picked } : { pickDate: true }));

  const card = el('section', { class: 'gv-card gv-pg-card gv-pg-cal', 'aria-label': 'Month calendar' },
    el('div', { class: 'gv-pg-calhead' }, prev, titleEl, next),
    gridEl, legendEl, log);
  draw();
  return card;
}

const setText = (node, t) => { clear(node); node.append(document.createTextNode(t)); };
const legendKey = (klass, name) => el('span', { class: 'gv-pg-key' }, el('i', { class: `gv-pg-swatch ${klass}`, 'aria-hidden': 'true' }), name);

function renderProgress(ctx, root) {
  const { data } = ctx;
  const today = todayISO();
  const weekStart = (ctx.settings && ctx.settings.weekStart) || 'mon';
  root.append(weekCardNode(ctx, data, today, weekStart), monthCardNode(data, today), calendarNode(ctx, data, today, weekStart));
}

/* The unit a body-log column is stored in, read from its declared label
   ("Cholesterol (mmol/L)" -> " mmol/L"), so the tile and the log agree. */
function unitOf(key) {
  const col = BODY_COLUMNS.find(c => c.key === key);
  const m = col && /\(([^)]+)\)/.exec(col.label);
  return m ? ` ${m[1]}` : '';
}

function latestStats(rows) {
  /* Latest non-empty value per column — measurements are sparse and a new
     row shouldn't blank stats it didn't remeasure. */
  const out = {};
  for (const r of rows) for (const c of BODY_COLUMNS) if (r[c.key]) out[c.key] = r[c.key];
  /* A blood pressure is ONE reading: the systolic and diastolic must come
     from the same row, or the tile prints a pair nobody measured. Use the
     newest row that has both; none -> no pair at all. */
  delete out.bp_systolic; delete out.bp_diastolic;
  for (const r of rows) {
    if (r.bp_systolic && r.bp_diastolic) { out.bp_systolic = r.bp_systolic; out.bp_diastolic = r.bp_diastolic; }
  }
  return out;
}

function iconBtn(name, label, onClick) {
  const b = el('button', { class: 'gv-icon-btn', type: 'button', 'aria-label': label }, ico(name));
  b.addEventListener('click', e => { e.stopPropagation(); onClick(); });
  return b;
}

/* A measurement the form can refuse: no date, or nothing measured. The date and
   the note are not measurements — a row of just those prints as "—" in the log
   and moves no tile or trend, so it is refused the same as an empty one.
   Judged on the NORMALISED values (the form hands them over cleaned), so a
   field that held only junk counts as empty. Exported for the guard test. */
function measurementIssue(v) {
  if (!v.date) return 'Pick a date.';
  const any = BODY_COLUMNS.some(c => c.key !== 'date' && c.key !== 'note' && String(v[c.key] ?? '').trim() !== '');
  return any ? null : 'Enter at least one measurement.';
}

function openEditProfile(ctx) {
  const fm = ctx.data.profile.fm || {};
  new FormModal(ctx.app, {
    title: 'Edit profile',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', value: fm.name || '' },
      { key: 'birth_year', label: 'Birth year', kind: 'number', value: fm.birth_year || '' },
      { key: 'height_cm', label: 'Height (cm)', kind: 'decimal', value: fm.height_cm || '' },
      { key: 'sex', label: 'Sex', kind: 'dropdown', options: [['', '—'], ['male', 'Male'], ['female', 'Female']], value: fm.sex || '' },
    ],
    onSubmit: async v => {
      const next = { ...fm, name: v.name.trim(), birth_year: v.birth_year, height_cm: v.height_cm, sex: v.sex };
      await ctx.io.saveProfile(next, ctx.data.profile.body);
      ctx.reload();
    },
  }).open();
}

function openAddMeasurement(ctx) {
  new FormModal(ctx.app, {
    title: 'Log measurement',
    fields: [
      { key: 'date', label: 'Date', kind: 'date', value: todayISO() },
      { key: 'weight_kg', label: 'Weight (kg)', kind: 'decimal' },
      { key: 'body_fat_pct', label: 'Body fat %', kind: 'decimal' },
      { key: 'waist_cm', label: 'Waist (cm)', kind: 'decimal' },
      { key: 'chest_cm', label: 'Chest (cm)', kind: 'decimal' },
      { key: 'hips_cm', label: 'Hips (cm)', kind: 'decimal' },
      { key: 'arm_cm', label: 'Arm (cm)', kind: 'decimal' },
      { key: 'thigh_cm', label: 'Thigh (cm)', kind: 'decimal' },
      { key: 'resting_hr', label: 'Resting heart rate', kind: 'decimal' },
      { key: 'bp_systolic', label: 'Blood pressure — systolic', kind: 'decimal' },
      { key: 'bp_diastolic', label: 'Blood pressure — diastolic', kind: 'decimal' },
      { key: 'cholesterol', label: 'Total cholesterol (mmol/L)', kind: 'decimal' },
      { key: 'glucose', label: 'Glucose (mmol/L)', kind: 'decimal' },
      { key: 'note', label: 'Note', kind: 'text' },
    ],
    submitLabel: 'Log',
    validate: measurementIssue,
    onSubmit: async v => { await ctx.io.appendBodyRow(v); ctx.reload(); },
  }).open();
}

/* ---- progress photos ------------------------------------------------- */

/* Photos are BINARY and are fetched separately from loadAll(), so this
   section renders its shell synchronously and fills in when the listing
   lands. Guarding on isConnected matters: the user can leave Profile before
   the vault answers, and writing into a detached node is how a "why is this
   blank" bug starts. */
/* The way into the recorder from inside the app. Settings has a button too,
   but Profile is where "who is training" lives, and whose voice counts you
   in is part of that. */
function renderVoiceLink(ctx, root) {
  const p = progressOf(sound.clipKeys());
  const on = (ctx.settings.soundMode || 'voice') === 'custom';
  root.append(el('div', { class: 'gv-section-title' }, ico('mic'), el('span', {}, 'Your voice')));
  root.append(clickableCard(
    { class: 'gv-card gv-optrow gv-voice-link', 'aria-label': 'Open the voice recorder' },
    () => ctx.nav('voice'),
    el('div', { class: 'gv-optrow-main' },
      el('div', { class: 'gv-optrow-name' }, 'Count yourself in'),
      el('div', { class: 'gv-optrow-desc' },
        p.recorded
          ? `${p.recorded} of ${p.total} recorded${on ? ' · in use' : ' · not in use yet'}`
          : 'Record the count-in, the rep counts and the celebrations in your own voice.')),
    ico('chevron-right', 'gv-dim')));
}

function renderPhotos(ctx, root) {
  const ui = ctx.state.photosUi || (ctx.state.photosUi = { pose: 'standing' });

  root.append(el('div', { class: 'gv-toolbar gv-toolbar-section' },
    el('h3', { class: 'gv-section-title' }, ico('camera'), el('span', {}, 'Progress photos'))));

  const body = el('div', { class: 'gv-photos-section' },
    el('div', { class: 'gv-dim' }, 'Loading photos…'));
  root.append(body);

  ctx.io.listPhotos().then(entries => {
    if (!body.isConnected) return;
    paint(ctx, body, entries, ui);
  }).catch(e => {
    if (!body.isConnected) return;
    clear(body);
    body.append(emptyLine(`Could not read your photos — ${(e && e.message) || e}`));
  });
}

function paint(ctx, body, entries, ui) {
  clear(body);
  /* Any earlier viewer's play timer must die before we build another, or two
     dissolves run against the same stage. */
  if (ctx.state.pageCleanup) { ctx.state.pageCleanup(); ctx.state.pageCleanup = null; }

  const summary = poseSummary(entries);
  const chips = el('div', { class: 'gv-chips' });
  for (const { pose, count } of summary) {
    const c = el('button', {
      class: `gv-chip${ui.pose === pose.key ? ' on' : ''}`, type: 'button',
      'aria-pressed': ui.pose === pose.key ? 'true' : 'false',
    }, el('span', {}, count ? `${pose.label} · ${count}` : pose.label));
    c.addEventListener('click', () => { ui.pose = pose.key; paint(ctx, body, entries, ui); });
    chips.append(c);
  }
  body.append(chips);

  const list = photosForPose(entries, ui.pose);
  const pair = beforeAfter(entries, ui.pose);

  /* Ghost for the same reason as Measurement above — and deliberately NOT
     replaced by a flood elsewhere on the page. Zero floods on Profile. */
  const shoot = el('button', { class: 'gv-btn gv-btn-ghost', type: 'button' },
    ico('camera'), el('span', {}, list.length ? 'New photo' : 'First photo'));
  shoot.addEventListener('click', () => openCapture(ctx, ui.pose, list, body, entries, ui));
  body.append(el('div', { class: 'gv-photo-viewer-actions' }, shoot));

  if (!list.length) {
    body.append(emptyLine(
      'No photos in this pose yet — the first one becomes the "before".'));
    return;
  }

  const stage = el('div', { class: 'gv-photos-viewer' });
  body.append(stage);
  ctx.state.pageCleanup = renderPhotoViewer(stage, {
    entries, pose: ui.pose, srcOf: f => ctx.io.photoSrc(f),
  });

  if (pair) {
    body.append(el('div', { class: 'gv-photo-caption gv-dim' },
      `${pair.count} photos · ${fmtShort(pair.before.date)} → ${fmtShort(pair.after.date)}`));
  } else {
    body.append(el('div', { class: 'gv-photo-caption gv-dim' },
      'One photo so far — take another to see the change.'));
  }
}

function openCapture(ctx, pose, list, body, entries, ui) {
  const previous = list.length ? list[list.length - 1] : null;
  new PhotoCaptureModal(ctx.app, {
    pose,
    skin: ctx.settings.skin, accent: accentFor(ctx.settings),
    ghostSrc: previous ? ctx.io.photoSrc(previous.file) : null,
    /* Resolves true once the photo is on disk, false if it was not — the
       modal keeps the shot for a retry on false and only closes on true. A
       repaint that fails AFTER a good save must not read as a failed save
       (a retry would write the same photo twice). */
    onCaptured: async (bytes, dateISO) => {
      try {
        await ctx.io.savePhoto(pose, dateISO, bytes);
      } catch (e) {
        ctx.notice(`could not save that photo — ${(e && e.message) || e}`);
        return false;
      }
      ctx.notice('progress photo saved.');
      try {
        const fresh = await ctx.io.listPhotos();
        if (body.isConnected) paint(ctx, body, fresh, ui);
      } catch (e) {
        console.error('gym-vault progress photo list', e);
      }
      return true;
    },
  }).open();
}

module.exports = { render, measurementIssue };
