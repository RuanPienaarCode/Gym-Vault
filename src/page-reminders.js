'use strict';
/* Reminders (refinement 5c, Dec 2026): the page, the Profile row and the nudge card on Today.

   THE HARD LIMIT shapes every word here: Obsidian cannot notify anyone while it is closed. So the page offers only what
   can really ring, and says so in one plain sentence. Two honest controls:

     Calendar   a button, "Add to calendar": it writes ONE file (<gym folder>/Gym Vault reminders.ics) and asks the phone
                to open it, and the phone's Calendar does the ringing. A button, not a switch: it is an action with no
                state to keep in sync (the app cannot see, change or remove what Calendar holds).
     Nudge      a switch: a card on Today while the app is open. It does not ring, and says so.

   Time, days, "added on", the nudge switch, its N and the day its card was hidden are personal to ONE phone: they live in
   the per-device store (reminders-store.js), never in data.json. Nothing on this page writes anything until the
   Add to calendar tap, and that one write goes through reminders-file.js.

   The controls update IN PLACE (a toggle does not re-render the page), so focus and the keyboard stay where they are. */

const { el, ico, clickableCard, backButton } = require('./dom');
const { WEEKDAYS, WEEKDAY_LABELS } = require('./constants');
const { isRestDay } = require('./plan-parse');
const { fmtShort } = require('./dates');
const R = require('./reminders');
const { makeRemindersStore } = require('./reminders-store');
const { addToCalendar, calendarPath } = require('./reminders-file');

const SENTENCE = 'Obsidian cannot notify you while it is closed, so your calendar does the ringing.';
const TAIL = 'To change the time, add it again. To stop, delete the events in Calendar.';

const pad2 = n => String(n).padStart(2, '0');
const hm = d => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const isoOf = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/* The plain error for a failed tap. The host's own message is kept (it names the real cause); nothing was changed. */
function failText(path, e) {
  const why = String((e && e.message) || e || '').replace(/\s+/g, ' ').trim();
  return `Could not write ${path}${why ? ` (${why})` : ''}. Nothing was changed.`;
}

/* ---- the Profile row ------------------------------------------------------- */

/* A row for Profile: a bell, "Reminders", what is set ("Mon, Wed, Thu at 18:00 · calendar file", or "Off") and a chevron. It
   opens this page. The integrator places it on Profile. */
function remindersRow(ctx) {
  const summary = R.rowSummary(makeRemindersStore(ctx.app).get());
  return clickableCard(
    { class: 'gv-card gv-optrow gv-rem-link', 'aria-label': `Reminders, ${summary}. Open reminders` },
    () => ctx.nav('reminders'),
    el('span', { class: 'gv-rem-link-ico', 'aria-hidden': 'true' }, ico('bell')),
    el('div', { class: 'gv-optrow-main' },
      el('div', { class: 'gv-optrow-name' }, 'Reminders'),
      el('div', { class: 'gv-optrow-desc gv-rem-link-sum' }, summary)),
    ico('chevron-right', 'gv-dim'));
}

/* ---- the page -------------------------------------------------------------- */

function render(ctx, root) {
  const store = makeRemindersStore(ctx.app);
  let s = store.get();
  const path = calendarPath(ctx.plugin);
  let busy = false;
  let error = '';

  root.append(el('div', { class: 'gv-toolbar gv-rem-toolbar' },
    backButton(ctx, 'profile'),
    el('h2', { class: 'gv-toolbar-title' }, 'Reminders')));

  /* The one sentence. */
  root.append(el('div', { class: 'gv-card gv-rem-note', role: 'note' },
    el('span', { class: 'gv-rem-note-ico', 'aria-hidden': 'true' }, ico('info')),
    el('p', { class: 'gv-rem-note-text' }, SENTENCE)));

  /* ---- Calendar reminder ---- */
  const planDays = R.trainingWeekdays(ctx.activePlan() ? ctx.activePlan().model.days : [], isRestDay);

  const timeInput = el('input', { class: 'gv-rem-time', type: 'time', value: s.time, step: '60', 'aria-label': 'Time to train' });
  timeInput.value = s.time;
  const onTime = () => { if (R.isTime(timeInput.value)) s = store.set({ time: timeInput.value }); };
  timeInput.addEventListener('input', onTime);
  timeInput.addEventListener('change', onTime);

  const dayBtns = WEEKDAYS.map(d => {
    const b = el('button', { class: 'gv-chip gv-rem-day', type: 'button', 'aria-label': WEEKDAY_LABELS[d], 'aria-pressed': 'false', 'data-day': d },
      el('span', { class: 'gv-rem-day-letter', 'aria-hidden': 'true' }, WEEKDAY_LABELS[d][0]),
      el('span', { class: 'gv-rem-day-check', 'aria-hidden': 'true' }, ico('check')));
    b.addEventListener('click', () => {
      const have = new Set(s.days);
      if (have.has(d)) have.delete(d); else have.add(d);
      s = store.set({ days: Array.from(have) });
      error = '';
      sync();
    });
    return b;
  });

  const planBtn = planDays.length
    ? el('button', { class: 'gv-rem-plan', type: 'button' }, "Use my plan's days")
    : null;
  if (planBtn) {
    planBtn.addEventListener('click', () => { s = store.set({ days: planDays }); error = ''; sync(); });
  }

  const addBtn = el('button', { class: 'gv-btn gv-rem-add', type: 'button' }, ico('calendar-plus'), el('span', {}, 'Add to calendar'));
  const reason = el('p', { class: 'gv-rem-reason', id: 'gv-rem-reason' }, 'Choose at least one day first.');
  const note = el('p', { class: 'gv-rem-line' });
  const addedLine = el('p', { class: 'gv-rem-added', role: 'status', 'aria-live': 'polite' });
  const errLine = el('p', { class: 'gv-rem-error', role: 'alert' });

  addBtn.addEventListener('click', async () => {
    if (busy || !s.days.length) return;
    busy = true;
    error = '';
    sync();
    const when = new Date();
    try {
      const r = await addToCalendar(ctx.plugin, { time: s.time, days: s.days, now: when });
      s = store.set({ added: { date: isoOf(when), time: hm(when), days: s.days, at: s.time, how: r.how } });
    } catch (e) {
      console.error('gym-vault reminders', e);
      error = failText(path, e);
    }
    busy = false;
    sync();
  });

  const head = el('div', { class: 'gv-rem-head' },
    el('h3', { class: 'gv-rem-label' }, 'Calendar reminder'),
    planBtn || '');
  const calCard = el('div', { class: 'gv-card gv-rem-card gv-rem-cal' },
    head,
    el('label', { class: 'gv-rem-timerow' },
      el('span', { class: 'gv-rem-timelabel' }, 'Remind me to train at'),
      timeInput),
    el('div', { class: 'gv-rem-on', id: 'gv-rem-on' }, 'On'),
    el('div', { class: 'gv-rem-days', role: 'group', 'aria-labelledby': 'gv-rem-on' }, ...dayBtns),
    addBtn, reason, note, addedLine, errLine);
  root.append(calCard);

  /* ---- Nudge on Today ---- */
  const nudgeSwitch = el('span', { class: 'gv-switch', 'aria-hidden': 'true' });
  const nudgeRow = clickableCard(
    { class: 'gv-rem-switchrow', role: 'switch', 'aria-checked': 'false', 'aria-label': 'Nudge me on Today' },
    () => { s = store.set({ nudgeOn: !s.nudgeOn }); sync(); },
    el('div', { class: 'gv-optrow-main' },
      el('div', { class: 'gv-optrow-name' }, 'Nudge me on Today'),
      el('div', { class: 'gv-optrow-desc' }, 'Shown when you open Gym Vault. It does not ring.')),
    nudgeSwitch);

  const stepVal = el('span', { class: 'gv-rem-stepval', 'aria-live': 'polite' });
  const stepBtn = (delta, label, icon) => {
    const b = el('button', { class: 'gv-icon-btn gv-rem-step', type: 'button', 'aria-label': label }, ico(icon));
    b.addEventListener('click', () => { s = store.set({ nudgeAfter: R.clampAfter(s.nudgeAfter + delta) }); sync(); });
    return b;
  };
  const less = stepBtn(-1, 'Nudge after fewer days', 'minus');
  const more = stepBtn(1, 'Nudge after more days', 'plus');
  const stepRow = el('div', { class: 'gv-rem-steprow' },
    el('span', { class: 'gv-rem-steplabel' }, 'Nudge after'),
    el('div', { class: 'gv-rem-stepper' }, less, stepVal, more),
    el('span', { class: 'gv-rem-stepunit' }, 'days'));
  root.append(el('div', { class: 'gv-card gv-rem-card gv-rem-nudgecard' }, nudgeRow, stepRow));

  /* Paint every control from `s`, in place. */
  function sync() {
    dayBtns.forEach(b => {
      const on = s.days.indexOf(b.getAttribute('data-day')) >= 0;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('on', on);
    });
    const none = !s.days.length;
    addBtn.disabled = none || busy;
    if (none) addBtn.setAttribute('aria-describedby', 'gv-rem-reason'); else addBtn.removeAttribute('aria-describedby');
    reason.hidden = !none;
    const a = s.added;
    let line = `Writes ${path}, then opens it. Choose Calendar to add the events. ${TAIL}`;
    if (a) {
      line = `Wrote ${path}: Train at ${a.at} on ${R.dayList(a.days)}, every week. ${a.how === 'opened'
        ? 'It was opened for you. Choose Calendar to add the events, or save it to Files and open it there.'
        : 'It could not be opened from here, so open it from Files to add the events.'} ${TAIL}`;
    }
    note.textContent = line;
    addedLine.textContent = a ? `${a.how === 'opened' ? 'Saved and opened' : 'Saved'} ${fmtShort(a.date)} ${a.time}` : '';
    addedLine.hidden = !a;
    errLine.textContent = error;
    errLine.hidden = !error;
    nudgeRow.setAttribute('aria-checked', s.nudgeOn ? 'true' : 'false');
    nudgeRow.classList.toggle('on', s.nudgeOn);
    nudgeSwitch.classList.toggle('on', s.nudgeOn);
    stepVal.textContent = String(s.nudgeAfter);
    less.disabled = s.nudgeAfter <= R.AFTER_MIN;
    more.disabled = s.nudgeAfter >= R.AFTER_MAX;
  }
  sync();
}

/* ---- the nudge card on Today ------------------------------------------------ */

/* The card, or null. `info` = { today, lastSession, next } where `lastSession` is the ISO date of the last logged SESSION
   ('' for none) and `next` is { plan, day } for the next session, or null (or a function returning it, called only when the
   nudge is on). The decision is reminders.nudgeModel (pure);
   this only draws it. Start goes through ctx.start (the same path as Today's own Start, which asks before replacing an
   open session); the cross hides the card for the rest of this day on this device. */
function nudgeCard(ctx, info) {
  const store = makeRemindersStore(ctx.app);
  const s = store.get();
  if (!s.nudgeOn) return null; /* off by default: nothing is worked out */
  const want = typeof info.next === 'function' ? info.next() : info.next;
  const next = want && want.day ? want : null;
  const m = R.nudgeModel({
    on: s.nudgeOn, after: s.nudgeAfter, lastSession: info.lastSession, today: info.today,
    hiddenOn: s.nudgeHiddenOn, sessionOpen: !!(ctx.state && ctx.state.logDraft),
    nextName: next ? next.day.name : '',
  });
  if (!m.show) return null;

  const hide = el('button', { class: 'gv-icon-btn gv-rem-nudge-x', type: 'button', 'aria-label': 'Hide this for today' }, ico('x'));
  hide.addEventListener('click', () => { store.set({ nudgeHiddenOn: info.today }); ctx.rerender(); });
  const actions = el('div', { class: 'gv-rem-nudge-actions' });
  if (m.canStart) {
    const go = el('button', { class: 'gv-btn gv-btn-small gv-rem-nudge-start', type: 'button' }, ico('play'), el('span', {}, 'Start'));
    go.addEventListener('click', () => ctx.start(next.plan, next.day));
    actions.append(go);
  }
  actions.append(hide);
  return el('div', { class: 'gv-card gv-rem-nudge', role: 'region', 'aria-label': 'Nudge' },
    el('div', { class: 'gv-rem-nudge-main' },
      el('p', { class: 'gv-rem-nudge-line' }, m.line),
      m.nextLine ? el('p', { class: 'gv-rem-nudge-next' }, m.nextLine) : ''),
    actions);
}

module.exports = { render, remindersRow, nudgeCard, SENTENCE };
