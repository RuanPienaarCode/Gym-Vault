'use strict';
/* "Choose another workout" (audit 25 Nov 2026, finding 30). Today follows the
   active plan; doing something else for ONE day used to mean switching the
   plan for good. This lists every plan that has something to train and starts
   the chosen day through the normal start path, without touching which plan is
   active. Read-only: it writes nothing itself, it hands (plan, day) back. */

const { Modal } = require('obsidian');
const { el, ico, emptyLine, clear } = require('./dom');
const { WEEKDAY_LABELS } = require('./constants');
const { planRole, startDayFor, ROLE_RANK } = require('./plan-parse');
const { room, roomLabel, iconSlab, rowText, searchField, brightCard } = require('./phone-ui');

/* The dialog is appended to <body>, outside the view, so it wears the live
   root's skin and accent classes: modals.js wearApp, the one rule. */
const { wearApp } = require('./modals');

/* A list this long is worth a search box. */
const SEARCH_FROM = 11;

/* The rows, pure. Every plan with something to train (switched-off ones too),
   plans in use first, the rest in the order they came. `pick` is the day
   plan-parse.startDayFor opens on `todayKey`: the same day the Plans page's
   start card shows. */
function pickerRows(plans, activePlan, todayKey) {
  const rows = [];
  (plans || []).forEach((plan, i) => {
    const pick = startDayFor(plan, todayKey);
    if (!pick) return;
    const role = planRole(plan, activePlan);
    rows.push({ plan, pick, inUse: !!role, main: role === 'active', rank: role ? ROLE_RANK[role] : 3, i });
  });
  rows.sort((a, b) => a.rank - b.rank || a.i - b.i);
  return rows.map(({ plan, pick, inUse, main }) => ({ plan, pick, inUse, main }));
}

const matchesQuery = (r, q) => {
  const needle = q.trim().toLowerCase();
  return !needle || String(r.plan.name).toLowerCase().includes(needle) || String(r.pick.day.name || '').toLowerCase().includes(needle);
};

const whenWord = pick => (pick.today ? 'today' : (WEEKDAY_LABELS[pick.weekday] || pick.weekday));

class WorkoutPickerModal extends Modal {
  /* rows: pickerRows(...). onStart(plan, day): the caller's start path. phone: draw the roomy phone screen (the dialog
     sits outside the pane, so it cannot tell a phone by itself). */
  constructor(app, { rows, onStart, phone }) {
    super(app);
    this.rows = rows || []; this.onStart = onStart; this.phone = !!phone; this.q = '';
  }
  onOpen() {
    this.modalEl.addClass('gv-modal');
    wearApp(this.modalEl);
    this.titleEl.setText('Choose another workout');
    if (this.phone) { this.drawPhone(); return; }
    const c = this.contentEl;
    const list = el('div', {});
    const draw = () => {
      clear(list);
      const shown = this.rows.filter(r => matchesQuery(r, this.q));
      if (!shown.length) { list.append(emptyLine(`No workout matches “${this.q.trim()}”.`)); return; }
      let group = null;
      for (const r of shown) {
        if (r.inUse !== group) {
          group = r.inUse;
          if (this.rows.some(x => x.inUse) && this.rows.some(x => !x.inUse)) {
            list.append(el('div', { class: 'gv-kicker gv-picker-group' }, group ? 'In use' : 'Other plans'));
          }
        }
        list.append(this.row(r));
      }
    };
    if (this.rows.length >= SEARCH_FROM) {
      c.append(el('input', {
        class: 'gv-search', type: 'search', placeholder: 'Search plans…', 'aria-label': 'Search plans',
        oninput: e => { this.q = e.target.value; draw(); },
      }));
    }
    c.append(list);
    draw();
  }
  /* The phone screen: a pinned title and close, then one scroller with the search, the main plan's workout as the one
     bright card, and everything else as rows. */
  drawPhone() {
    this.modalEl.addClass('gv-pick');
    this.modalEl.setAttribute('role', 'dialog');
    this.modalEl.setAttribute('aria-modal', 'true');
    this.modalEl.setAttribute('aria-label', 'Choose a workout');
    const start = r => () => { this.close(); this.onStart(r.plan, r.pick.day); };
    const say = r => `Start ${r.pick.day.name}: ${r.plan.name}`;
    const line = r => {
      const { weekday, today } = r.pick;
      return today ? 'Today' : `Next up on ${WEEKDAY_LABELS[weekday] || weekday}`;
    };
    const sub = r => (r.pick.weekday === 'any' ? r.pick.day.name : `${r.pick.day.name}, ${whenWord(r.pick)}`);
    const list = el('div', {});
    const draw = () => {
      clear(list);
      const shown = this.rows.filter(r => matchesQuery(r, this.q));
      if (!shown.length) { list.append(emptyLine(`No workout matches “${this.q.trim()}”.`)); return; }
      const main = shown.find(r => r.main);
      if (main) list.append(brightCard({ line: line(main), name: main.pick.day.name, sub: main.plan.name, start: start(main), say: say(main) }));
      const group = (title, rows) => {
        if (!rows.length) return;
        list.append(roomLabel(title), ...rows.map(r => el('div', { class: 'gv-room-row' },
          rowText(r.plan.name, sub(r)), iconSlab('play', say(r), start(r)))));
      };
      group(this.rows.some(r => r.main) ? 'Also in use' : 'In use', shown.filter(r => r.inUse && !r.main));
      group('Other plans', shown.filter(r => !r.inUse));
    };
    draw();
    this.contentEl.append(room('gv-pick-room',
      el('div', { class: 'gv-pick-head' },
        el('h2', { class: 'gv-display gv-room-title' }, 'Choose ', el('span', { class: 'gv-home-keep' }, 'a workout')),
        iconSlab('x', 'Close', () => this.close(), 'gv-pick-close')),
      el('div', { class: 'gv-pick-scroll' },
        searchField('', e => { this.q = e.target.value; draw(); }), list)));
  }
  row({ plan, pick }) {
    const go = el('button', { class: 'gv-btn gv-btn-small', type: 'button', 'aria-label': `Start ${pick.day.name}: ${plan.name}` },
      ico('play'), el('span', {}, 'Start'));
    go.addEventListener('click', () => {
      this.close();
      this.onStart(plan, pick.day);
    });
    return el('div', { class: 'gv-card gv-alsotoday gv-picker-row' },
      el('div', { class: 'gv-alsotoday-main' },
        el('div', { class: 'gv-alsotoday-name' }, plan.name),
        el('div', { class: 'gv-alsotoday-plan' }, `${pick.day.name} · ${whenWord(pick)}`)),
      go);
  }
  onClose() { this.contentEl.empty(); }
}

module.exports = { pickerRows, WorkoutPickerModal };
