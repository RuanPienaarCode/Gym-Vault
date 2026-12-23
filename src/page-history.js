'use strict';
/* History — activity heatmap plus every logged session, newest first. */

const { el, ico, fmtSeconds, clickableCard, emptyLine } = require('./dom');
const { weightUnit, unitLabel } = require('./units');
const { todayISO, addDays, startOfWeek, fmtShort, monthLabel, monthLong, weekdayKey } = require('./dates');
const { workoutDates, workoutDate, weekStreak, sessionCount, sessionVolume, sessionSets, countLabel, isChallengeRun, isPainOnly, sameName } = require('./stats');
const { recordedOnly, isRecorded, answerFor, said } = require('./pain');
const { streakFlame } = require('./streak-flame');
const { ConfirmModal } = require('./modals');
const { startEdit } = require('./page-log');
const { isRunRow } = require('./run-records');
const { usesPhoneHome, ghostButton } = require('./page-home');
const { room, roomTitle, roomLabel, rowText, pair } = require('./phone-ui');

const HEAT_WEEKS = 16;

function render(ctx, root) {
  const { data, settings } = ctx;
  const today = todayISO();
  const dates = new Set(workoutDates(data.workouts));
  /* Every session on the list, including undated ones. This counted only
     DATED files while the list below rendered all of them, so the number and
     the cards under it could disagree — and Today counted unique dates on
     top of that, making three surfaces and three answers. stats.sessionCount
     is the one rule now. */
  const counted = sessionCount(data.workouts);
  /* A weekly-challenge go is listed below but is not a session (stats.
     isChallengeRun), so the count names them apart — otherwise the number and
     the cards under it disagree again. */
  const goes = data.workouts.filter(isChallengeRun).length;
  const streak = weekStreak([...dates], settings.weekStart, today);
  if (usesPhoneHome(ctx)) { renderPhone(ctx, root, { counted, goes, streak, heat: heatGrid(dates, settings.weekStart, today) }); return; }

  /* Title and count on row 1; row 2 holds the page's two actions: Records (hung off History rather than taking a seventh
     nav tab, see page-records.js's header) and the freestyle log, side by side (refinement 1b: the log button was a row of its own
     under the flame, which pushed the first session row below the middle of the screen). "I trained yesterday and forgot to log it"
     (audit 25 Nov 2026, #21): the same freestyle log Today's "Log a freestyle session" starts, through the same ctx.startLog
     (which asks first if a session is already open), opened with its date control focused so the day is the first thing picked. */
  root.append(el('div', { class: 'gv-toolbar gv-toolbar-history' },
    el('h2', { class: 'gv-toolbar-title' }, 'History'),
    /* stats.sessionCount — the same rule the dashboard tile and the export
       summary use. */
    el('div', { class: 'gv-dim' }, `${counted} session${counted === 1 ? '' : 's'}${goes ? ` · ${goes} challenge ${goes === 1 ? 'go' : 'goes'}` : ''}`),
    el('div', { class: 'gv-history-actions' },
      el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small', type: 'button', onclick: () => ctx.nav('records') },
        ico('trophy'), el('span', {}, 'Records')),
      el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small gv-history-log', type: 'button', onclick: () => ctx.startLog(null, null, { pickDate: true }) },
        ico('calendar-days'), el('span', {}, 'Log a past session')))));

  root.append(el('div', { class: 'gv-heat-wrap' }, heatGrid(dates, settings.weekStart, today)));

  /* The same flame the dashboard shows, from the same weekStreak call — one
     figure, one component, so the two pages cannot disagree about how long
     the streak is or how hot it should look. */
  root.append(streakFlame(streak));

  if (!data.workouts.length) {
    root.append(emptyLine('Nothing logged yet — your first session will land here.'));
    return;
  }

  /* Sessions newest-first, grouped by month: a heading, then ONE list holding that month's rows (so the page's blocks
     are headings and lists; the rows inside a list sit hairline to hairline). */
  const sessions = [...data.workouts].reverse();
  let lastMonth = '';
  let list = null;
  const openName = ctx.state.params && ctx.state.params.session;
  const activeName = typeof ctx.activePlan === 'function' && ctx.activePlan() ? ctx.activePlan().name : null;
  for (const w of sessions) {
    /* The day this app actually reads, not the raw string — a note under the
       wrong month header is the same lie as one in the wrong sort position. */
    const m = monthLabel(workoutDate(w) || '');
    if (!list || (m && m !== lastMonth)) {
      if (m && m !== lastMonth) {
        root.append(el('div', { class: 'gv-section-title gv-session-month' }, ico('calendar-days'), el('span', {}, m)));
        lastMonth = m;
      }
      list = el('div', { class: 'gv-card-list gv-session-list' });
      root.append(list);
    }
    list.append(sessionCard(ctx, w, w.name === openName, activeName));
  }
}

/* Heat grid: HEAT_WEEKS columns × 7 rows, current week last. */
function heatGrid(dates, weekStartsOn, today) {
  const heat = el('div', { class: 'gv-heat', role: 'img', 'aria-label': `Workout activity, last ${HEAT_WEEKS} weeks` });
  const thisWeek = startOfWeek(today, weekStartsOn);
  for (let w = HEAT_WEEKS - 1; w >= 0; w--) {
    const col = el('div', { class: 'gv-heat-col' });
    const weekStart = addDays(thisWeek, -7 * w);
    for (let d = 0; d < 7; d++) {
      const iso = addDays(weekStart, d);
      const cls = iso > today ? 'future' : dates.has(iso) ? 'on' : 'off';
      col.append(el('div', { class: `gv-heat-cell ${cls}${iso === today ? ' today' : ''}`, title: iso }));
    }
    heat.append(col);
  }
  return heat;
}

const painLine = r => el('div', { class: 'gv-set-row gv-set-pain' }, ico('bandage'), el('span', {}, said(r).replace(/^./, c => c.toUpperCase())));

/* What a row says: { d, name, plan (only when it is not the active plan), when, dayNum, monName } */
function sessionWords(w, activeName) {
  const d = workoutDate(w);
  const plan = w.fm.plan && w.fm.plan !== activeName ? w.fm.plan : null;
  const [dayNum, monName] = d ? [String(Number(d.slice(8, 10))), fmtShort(d).split(' ')[1]] : ['–', ''];
  return { d, plan, name: [w.fm.day, plan].filter(Boolean).join(' · ') || 'Freestyle', when: d ? fmtShort(d) : w.name, dayNum, monName };
}

function sessionCard(ctx, w, open, activeName) {
  const vol = sessionVolume(w.rows);
  /* The row's name is the day; the plan's name rides along only when it is NOT the active plan (every row of the active
     plan would repeat it, and it is the line that no longer fits beside the date). An unreadable date falls back to the
     file name rather than printing a date nothing else in the app agrees with. */
  const { d, name, when: whenLabel, dayNum, monName } = sessionWords(w, activeName);
  /* One grey line: the sets, the volume, the minutes. A day with no readable date has its file name in front, since the
     date slot cannot show it. */
  const meta = [
    d ? null : w.name,
    isPainOnly(w) ? 'pain check' : countLabel(sessionSets(w.rows), 'set'),
    vol ? `${vol}${unitLabel(weightUnit(ctx.settings))} volume` : null,
    w.fm.duration_min ? `${w.fm.duration_min} min` : null,
  ].filter(Boolean).join(' · ');
  const card = el('div', { class: `gv-card gv-session-card${open ? ' open' : ''}` });
  const head = clickableCard(
    { class: 'gv-session-head', 'aria-expanded': open ? 'true' : 'false', 'aria-label': `${whenLabel} session, ${open ? 'expanded' : 'collapsed'}` },
    () => ctx.nav('history', { session: open ? undefined : w.name }),
    el('div', { class: 'gv-session-date' },
      el('b', { class: 'gv-session-date-num' }, dayNum),
      el('span', { class: 'gv-session-date-mon' }, monName)),
    el('div', { class: 'gv-session-when' },
      el('div', { class: 'gv-session-day', title: name }, name),
      el('div', { class: 'gv-session-meta' }, meta)),
    el('div', { class: 'gv-card-actions' }, ico(open ? 'chevron-left' : 'chevron-right', 'gv-dim')));
  card.append(head);

  if (open) card.append(sessionBody(ctx, w, d));
  return card;
}

/* The opened session: every set by exercise, what was said about pain, and its three buttons. */
function sessionBody(ctx, w, d) {
  const table = el('div', { class: 'gv-set-table' });
  /* Group rows by exercise so a session reads the way it was performed. */
  const byEx = [];
  for (const r of w.rows) {
    const last = byEx[byEx.length - 1];
    if (last && last.exercise === r.exercise) last.rows.push(r);
    else byEx.push({ exercise: r.exercise, rows: [r] });
  }
  for (const g of byEx) {
    /* The exercise's own page (audit 25 Nov 2026, #28): the same route and
       params Records and the library use, and Back returns here with this
       session still open (`session` is kept on the back-stack entry). A name
       with no exercise note stays text - its page would only bounce to the
       library. */
    const ex = ctx.data.exercises.find(e => sameName(e.name, g.exercise));
    table.append(ex
      ? el('button', { class: 'gv-set-ex gv-set-ex-link', type: 'button',
        onclick: () => ctx.nav('exercise', { exercise: ex.name, path: ex.file ? ex.file.path : null }) }, g.exercise)
      : el('div', { class: 'gv-set-ex' }, g.exercise));
    for (const r of g.rows) {
      const bits = [];
      if (r.distance_km) bits.push(`${r.distance_km} km`);
      if (r.reps) bits.push(`${r.reps} reps`);
      if (r.weight_kg) bits.push(`${r.weight_kg}${unitLabel(weightUnit(ctx.settings))}`);
      if (r.seconds) bits.push(fmtSeconds(r.seconds));
      table.append(el('div', { class: 'gv-set-row' },
        el('span', { class: 'gv-set-num' }, `set ${r.set || '?'}`),
        el('span', {}, bits.join(' · ') || '—'),
        r.note ? el('span', { class: 'gv-dim' }, r.note) : ''));
    }
    const pain = answerFor(w.pain, g.exercise);
    if (isRecorded(pain) && byEx.filter(x => sameName(x.exercise, g.exercise)).pop() === g) table.append(painLine(pain));
  }
  /* An answer whose exercise has no set here (it hurt, so nothing was done). */
  for (const r of recordedOnly(w.pain).filter(r => !w.rows.some(x => sameName(x.exercise, r.exercise)))) {
    table.append(el('div', { class: 'gv-set-ex' }, r.exercise), painLine(r));
  }
  const openNote = el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small', type: 'button' },
    ico('file-text'), el('span', {}, 'Open note'));
  openNote.addEventListener('click', () => ctx.openFile(w.file));
  /* Edit (audit 25 Nov 2026, #27): this session back in the log screen, saved
     over its own note (page-log.startEdit). Only for a note the app can date:
     an edit has to know which day to write back. */
  const edit = d ? el('button', { class: 'gv-btn gv-btn-small', type: 'button', onclick: () => startEdit(ctx, w) },
    ico('pencil'), el('span', {}, 'Edit')) : null;
  /* Delete lives with the opened session (it left the row in refinement 1b: a one-tap trash can beside every row of a
     scrolling list is the wrong place for it). Same confirm, same trash, same reload. */
  const del = el('button', { class: 'gv-btn gv-btn-danger-ghost gv-btn-small', type: 'button', 'aria-label': 'Delete session',
    onclick: () => new ConfirmModal(ctx.app, {
      title: 'Delete session?',
      message: `${w.name} will be deleted, following your Obsidian "Deleted files" setting.`,
      onConfirm: async () => { await ctx.io.trash(w.file); ctx.reload(); },
    }).open() }, ico('trash-2'), el('span', {}, 'Delete'));
  table.append(el('div', { class: 'gv-session-foot' }, edit, openNote, del));
  return table;
}

/* ---------- the phone screen (design/12-roomy-screens.html, screen 3) ---------- */

/* "42 min". A session that is one timed run says how long it was, never "1 set": its own minutes, or the run's clock when
   the note has none. */
function phoneMeta(ctx, w) {
  const vol = sessionVolume(w.rows);
  const run = w.rows.length === 1 && isRunRow(w.rows[0], ctx.data.exercises) ? w.rows[0] : null;
  const secs = run ? Number(run.seconds) : 0;
  const mins = w.fm.duration_min ? `${w.fm.duration_min} min` : secs >= 60 ? `${Math.round(secs / 60)} min` : secs > 0 ? fmtSeconds(secs) : null;
  return [
    workoutDate(w) ? null : w.name,
    isPainOnly(w) ? 'Pain check' : run && mins ? null : countLabel(sessionSets(w.rows), 'set'),
    vol ? `${vol}${unitLabel(weightUnit(ctx.settings))} volume` : null,
    mins,
  ].filter(Boolean).join(', ');
}

function phoneSession(ctx, w, open, activeName) {
  const { d, plan, when, dayNum, monName } = sessionWords(w, activeName);
  const head = clickableCard(
    { class: 'gv-room-row gv-room-session', 'aria-expanded': open ? 'true' : 'false', 'aria-label': `${when} session, ${open ? 'expanded' : 'collapsed'}` },
    () => ctx.nav('history', { session: open ? undefined : w.name }),
    el('div', { class: 'gv-room-date' }, el('b', { class: 'gv-room-date-num' }, dayNum), el('span', {}, monName)),
    rowText(w.fm.day || plan || 'Freestyle', phoneMeta(ctx, w), w.fm.day ? plan : null),
    ico(open ? 'chevron-down' : 'chevron-right', 'gv-room-chev'));
  return el('div', { class: `gv-room-entry${open ? ' open' : ''}` }, head, open ? sessionBody(ctx, w, d) : '');
}

/* Title and count, the streak over a full-width calendar, the two ways on, then every session by month. */
function renderPhone(ctx, root, { counted, goes, streak, heat }) {
  const { workouts } = ctx.data;
  const page = room('gv-room-history',
    roomTitle('History'),
    el('p', { class: 'gv-room-lead' }, `${countLabel(counted, 'session')}${goes ? ` and ${goes} challenge ${goes === 1 ? 'go' : 'goes'}` : ''}`),
    el('div', { class: `gv-room-streak${streak ? '' : ' is-none'}` }, el('b', { class: 'gv-room-streak-num' }, String(streak)), ' ',
      el('span', { class: 'gv-room-streak-label' }, 'week streak')),
    heat,
    el('p', { class: 'gv-home-line' }, `Last ${HEAT_WEEKS} weeks`),
    pair(ghostButton('Records', () => ctx.nav('records')),
      ghostButton('Log past', () => ctx.startLog(null, null, { pickDate: true }), 'Log a past session')));
  root.append(page);
  if (!workouts.length) { page.append(emptyLine('Nothing logged yet. Your first session will land here.')); return; }
  const openName = ctx.state.params && ctx.state.params.session;
  const active = typeof ctx.activePlan === 'function' ? ctx.activePlan() : null;
  let month = '';
  for (const w of [...workouts].reverse()) {
    const m = monthLong(workoutDate(w) || '');
    if (m && m !== month) { page.append(roomLabel(m)); month = m; }
    page.append(phoneSession(ctx, w, w.name === openName, active ? active.name : null));
  }
}

module.exports = { render };
