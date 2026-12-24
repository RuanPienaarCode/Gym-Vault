'use strict';
/* THE WORKOUT BUILDER (refinement 5d): choose several exercises from the library, give each a dose, save the lot.

   Before this a plan day was built one exercise at a time from a dropdown inside a form. This is one full-screen flow, an
   Obsidian Modal wearing the app (.gv-modal + wearApp, like the rep counter), with three states of one tray:

     ADD     the tray strip ("In this workout"), then the Exercises page's own search, ONE Filters button, result line and
             72px rows, each with a 44px + that becomes a tick (tap again removes). Review N opens the next state.
     REVIEW  the workout's name (a new day needs one), the chosen exercises in order, each with a dose button that opens its
             controls in place (one at a time), up / down buttons and a remove. The exact line that will be written is shown.
     SAVE    "A day in a plan" (pick the plan and the weekday; the exact Markdown that will be added is shown first) or
             "A one-off session" (start it now, logged in History, in no plan).

   Two ways in. From the Plans page the whole flow runs and ends in SAVE. From an opened day ("Add from library") the
   workout is that day: no name, no SAVE; Review's button adds the lines to THAT day through the plan page's own save.

   WRITES. Nothing is written until the last confirm. A new day is appended to the plan note by writeNewDay below, which
   leaves every byte already in the note where it is. It is NOT data.js savePlan, the plan edit mode's writer: savePlan
   rebuilds the whole note from the parsed model (serializeFrontmatter + serializePlanBody), which tidies a hand-written
   note's spacing, and a plan note can be precious. writeNewDay keeps savePlan's other rules: the change is applied to the
   note's CURRENT text inside vault.process, in the same per-note queue (plugin._ioQueues), stamped as the app's own write,
   and never creates a note that has gone (tests/builder-save-day.test.cjs S1-S8 pin each, S8 the tidying). Adding to
   an existing day is the plan page's own path, handed in as opts.commit. A one-off writes nothing now: it opens the session
   log with the exercises ready, exactly as the freestyle log does, and History gets its row when the session is saved.
   Leaving with something chosen asks once ("Discard this workout?"). The rules, the dose and the text are
   workout-builder-logic.js's (pure); this file draws and wires them. */

const { Modal } = require('obsidian');
const { el, ico, clear, focusOpener, restoreFocus, segmented } = require('./dom');
const { wearApp, ConfirmModal } = require('./modals');
const { WEEKDAY_LABELS } = require('./constants');
const { weightUnit } = require('./units');
const { parsePlanBody } = require('./plan-parse');
const { parseFrontmatter } = require('./markdown');
const { markOwnWrite } = require('./data');
const F = require('./exercise-filter');
const thumb = require('./exercise-thumb');
const { openFilterSheet } = require('./exercise-filter-sheet');
const { metaLine } = require('./page-exercises');
const L = require('./workout-builder-logic');

/* ======================= THE WRITE: a new day at the end of a plan note ======================= */

/* One save of one note at a time. The queue lives on the plugin, so it is the same one data.js's own writers wait in
   (data.js makeIo: `plugin._ioQueues`): a save of this plan that is already running finishes first. */
const localQueues = new Map();
function exclusive(ctx, path, work) {
  const plugin = ctx && ctx.plugin;
  const queues = !plugin ? localQueues : plugin._ioQueues instanceof Map ? plugin._ioQueues : (plugin._ioQueues = new Map());
  const run = (queues.get(path) || Promise.resolve()).then(work);
  const tail = run.catch(() => {});
  queues.set(path, tail);
  tail.then(() => { if (queues.get(path) === tail) queues.delete(path); });
  return run;
}

/* Thrown inside the vault's process callback to leave the note exactly as it is (nothing is written when the callback throws). */
class Refused extends Error { constructor(why, message) { super(message); this.why = why; } }

const dayWord = wk => (wk === 'any' ? 'any day' : (WEEKDAY_LABELS[wk] || String(wk)));
const short = wk => (wk === 'any' ? 'Any' : String(WEEKDAY_LABELS[wk] || wk).slice(0, 3));
const no = (why, message) => ({ ok: false, why, message });

/* Add ONE `## <name> (<day>)` section to the end of `plan`'s note. spec: { name, weekday, entries }.
   Resolves { ok: true } or { ok: false, why, message } with why one of invalid | gone | unreadable | exists | unsafe.

   It is applied to the note's CURRENT text inside vault.process (an edit made elsewhere since the page loaded survives, and
   whether the day already exists is asked of that text, not of the copy the page holds), and what is written is the note as
   it was plus the section: workout-builder-logic.appendSection. The result is read back before it is written
   (verifyAppended): exactly one more day, every earlier day reading as it did, the new one as built. Every refusal throws
   from inside the callback, so the note is left alone. */
async function writeNewDay(ctx, plan, spec) {
  const name = String(spec && spec.name !== undefined ? spec.name : '').trim();
  const weekday = spec && spec.weekday;
  const entries = (spec && spec.entries) || [];
  const bad = L.nameProblem(name)
    || (!L.WEEKDAY_CHOICES.includes(weekday) ? 'Pick a day.' : '')
    || (!entries.length ? 'Choose at least one exercise.' : '')
    || entries.map(e => (L.entryProblem(e) ? `${e.name || 'An exercise'}: ${L.entryProblem(e)}` : '')).find(Boolean) || '';
  if (bad) return no('invalid', bad);
  const block = L.sectionBlock(name, weekday, entries);
  const unsafe = L.verifyBlock(block, name, weekday, entries);
  if (unsafe) return no('invalid', `“${name}” cannot be written so that it reads back the same (${unsafe}). Nothing was saved.`);

  const path = plan && plan.file && plan.file.path;
  const vault = ctx.app.vault;
  const gone = () => no('gone', `“${plan && plan.name}” was deleted or moved. Nothing was saved.`);
  const file = path ? vault.getFileByPath(path) : null;
  if (!file) return gone();
  return exclusive(ctx, path, async () => {
    markOwnWrite(ctx.plugin, path);
    try {
      await vault.process(file, current => {
        /* An undownloaded note reads as nothing; writing the section over it would replace the note when it arrives. */
        if (typeof current !== 'string' || !current.trim()) throw new Refused('unreadable', `Could not read “${plan.name}” just now, so nothing was saved. Try again in a moment.`);
        if (L.dayExists(parsePlanBody(parseFrontmatter(current).body), name, weekday)) {
          throw new Refused('exists', `“${plan.name}” already has “${name}” on ${dayWord(weekday)}. Pick another name or day. Nothing was saved.`);
        }
        const next = L.appendSection(current, block);
        const why = L.verifyAppended(current, next, name, weekday, entries);
        if (why) throw new Refused('unsafe', `Nothing was saved: “${plan.name}” would not read back correctly (${why}).`);
        return next;
      });
    } catch (e) {
      if (e instanceof Refused) return no(e.why, e.message);
      if (!vault.getFileByPath(path)) return gone();
      throw e;
    } finally {
      markOwnWrite(ctx.plugin, path);
    }
    return { ok: true };
  });
}

/* ======================= THE FLOW ======================= */

const FOCUSABLE_TITLE = { tabindex: '-1' };

class WorkoutBuilderModal extends Modal {
  /* opts: { plan, day, commit(items) } to add to an existing day; {} for a new workout (planName, to start the Save step on a plan). */
  constructor(app, ctx, opts) {
    super(app);
    this.ctx = ctx;
    this.o = opts || {};
    this.dayMode = !!this.o.day;
    this.step = 'add';
    this.tray = [];
    this.q = '';
    this.filters = F.emptyFilters();
    this.name = this.dayMode ? String(this.o.day.name || '') : '';
    this.doseOpen = null;                 // the name of the entry whose dose is open
    this.choice = 'plan';
    this.planName = '';
    this.weekday = '';
    this.weekdayChosen = false;
    this.notice = '';                 // why the last confirm did not go through
    this.busy = false;
    this.force = false;               // a close that is not to ask
    this.rows = new Map();            // exercise path -> its row, built once
  }

  /* ---------------- the dialog ---------------- */
  onOpen() {
    this.opener = focusOpener(this.o.returnFocus);
    this.modalEl.addClass('gv-modal');
    this.modalEl.addClass('gv-wb');
    wearApp(this.modalEl);
    this.modalEl.setAttribute('role', 'dialog');
    this.modalEl.setAttribute('aria-modal', 'true');
    this.modalEl.setAttribute('aria-label', this.dayMode ? `Add exercises to ${this.name}` : 'Build a workout');
    if (this.containerEl && typeof this.containerEl.addClass === 'function') this.containerEl.addClass('gv-wb-host');
    this.lazy = thumb.lazyBuilder();
    this.contentEl.empty();
    this.shell = el('div', { class: 'gv-wb-shell' });
    this.contentEl.append(this.shell);
    this.draw();
  }

  /* Every way out of the dialog (Cancel, Escape, a tap outside, the host's own close) comes through here. */
  close() {
    if (this.force || !this.tray.length) { super.close(); return; }
    new ConfirmModal(this.app, {
      title: 'Discard this workout?',
      message: 'The exercises you chose will be dropped. Nothing has been saved.',
      confirmLabel: 'Discard',
      onConfirm: () => { this.force = true; this.close(); },
    }).open();
  }

  onClose() {
    if (this.lazy) this.lazy.disconnect();
    restoreFocus(this.modalEl, this.opener);
    this.contentEl.empty();
  }

  draw(focusTitle) {
    clear(this.shell);
    this.titleEl2 = null;
    if (this.step === 'review') this.drawReview();
    else if (this.step === 'save') this.drawSave();
    else this.drawAdd();
    /* A new state is announced by moving focus to its heading (as a page does), but not on the first open. */
    if (focusTitle && this.titleEl2 && typeof this.titleEl2.focus === 'function') this.titleEl2.focus({ preventScroll: true });
  }
  go(step) { this.step = step; this.notice = ''; this.draw(true); }

  /* The header: a button each side (Cancel / Add more / Back, and Review / Cancel), the state's name between. */
  head(kicker, title, left, right) {
    const h = el('h2', { class: 'gv-wb-name', ...FOCUSABLE_TITLE }, title);
    this.titleEl2 = h;
    return el('div', { class: 'gv-wb-head' },
      el('div', { class: 'gv-wb-hl' }, left),
      el('div', { class: 'gv-wb-title' }, el('span', { class: 'gv-wb-kicker' }, kicker), h),
      el('div', { class: 'gv-wb-hr' }, right));
  }
  textBtn(label, onClick, icon, extra) {
    const b = el('button', { class: 'gv-btn gv-btn-ghost gv-wb-hbtn', type: 'button', ...(extra || {}) }, icon ? ico(icon) : '', el('span', {}, label));
    b.addEventListener('click', onClick);
    return b;
  }
  cancelBtn() { return this.textBtn('Cancel', () => this.close()); }
  kicker() { return this.dayMode ? `Add to ${this.name}` : 'New workout'; }

  exercises() { return (this.ctx.data && this.ctx.data.exercises) || []; }
  exerciseNamed(name) { return this.exercises().find(e => e.name && e.name.trim().toLowerCase() === String(name).trim().toLowerCase()) || null; }

  /* ---------------- ADD ---------------- */
  drawAdd() {
    const ctx = this.ctx;
    this.reviewBtn = el('button', { class: 'gv-btn gv-wb-hbtn gv-wb-review', type: 'button' });
    this.reviewBtn.addEventListener('click', () => { if (this.tray.length) this.go('review'); });
    this.shell.append(this.head(this.kicker(), 'Add exercises', this.cancelBtn(), this.reviewBtn));

    /* the tray strip */
    this.totalsEl = el('span', { class: 'gv-wb-totals', role: 'status', 'aria-live': 'polite' });
    this.stripEl = el('div', { class: 'gv-wb-strip' });
    this.shell.append(el('div', { class: 'gv-wb-tray' },
      el('div', { class: 'gv-wb-trayhead' }, el('b', {}, 'In this workout'), this.totalsEl),
      this.stripEl));

    /* search + Filters, the result line */
    const search = el('input', {
      class: 'gv-search gv-wb-search', type: 'search', placeholder: 'Search exercises…', 'aria-label': 'Search exercises', autocomplete: 'off',
    });
    search.value = this.q;
    search.addEventListener('input', e => { this.q = e.target.value; this.refreshList(); });
    const filterBtn = el('button', { class: 'gv-btn gv-btn-ghost gv-exl-filters gv-wb-filters', type: 'button', 'aria-haspopup': 'dialog' },
      ico('sliders-horizontal'), el('span', {}, 'Filters'));
    this.badgeHost = el('span', { class: 'gv-exl-badge-host' });
    filterBtn.append(this.badgeHost);
    this.filterBtn = filterBtn;
    filterBtn.addEventListener('click', () => {
      /* A phone's button does not take focus, so the keyboard a search left up would stay up over the sheet's Apply. */
      if (typeof search.blur === 'function') search.blur();
      openFilterSheet(this.app, {
        filters: this.filters, q: this.q, exercises: () => this.exercises(), returnFocus: filterBtn,
        onApply: next => { this.filters = F.tidy(next); this.refreshList(); if (this.listEl) this.listEl.scrollTop = 0; },
      });
    });
    this.countEl = el('span', { class: 'gv-exl-count', role: 'status', 'aria-live': 'polite' });
    this.activeBox = el('span', { class: 'gv-exl-active' });
    this.status = el('div', { class: 'gv-exl-status gv-wb-status' }, this.countEl, this.activeBox);
    this.shell.append(el('div', { class: 'gv-wb-find' }, search, filterBtn), this.status);

    this.listEl = el('div', { class: 'gv-wb-list gv-exl-list' });
    this.shell.append(this.listEl);
    this.refreshTray();
    this.refreshList();
  }

  /* The tray strip, the totals, and the Review button: everything that depends on what is chosen. */
  refreshTray() {
    const n = this.tray.length;
    if (this.totalsEl) this.totalsEl.textContent = n ? L.totalsText(L.trayTotals(this.tray)) : 'Nothing chosen yet';
    if (this.reviewBtn) {
      clear(this.reviewBtn);
      this.reviewBtn.append(el('span', {}, 'Review'));
      if (n) this.reviewBtn.append(el('span', { class: 'gv-exl-badge gv-wb-count', 'aria-hidden': 'true' }, String(n)));
      this.reviewBtn.disabled = n === 0;
      this.reviewBtn.setAttribute('aria-disabled', n === 0 ? 'true' : 'false');
      this.reviewBtn.setAttribute('aria-label', n ? `Review ${n} ${n === 1 ? 'exercise' : 'exercises'}` : 'Review');
    }
    if (this.stripEl) {
      clear(this.stripEl);
      if (!n) this.stripEl.append(el('p', { class: 'gv-wb-hint' }, 'Tap + on an exercise to add it.'));
      for (const e of this.tray) {
        const chip = el('button', { class: 'gv-wb-chip', type: 'button', 'aria-label': `Review ${e.name}` },
          this.slot(this.exerciseNamed(e.name) || { name: e.name, fm: {} }, 'gv-wb-chip-pic'),
          el('span', { class: 'gv-wb-chip-name' }, e.name));
        chip.addEventListener('click', () => this.go('review'));
        this.stripEl.append(chip);
      }
    }
  }

  /* A picture slot: the exercise's picture (exercise-thumb.js addPicture, built when the slot nears the screen) over the
     neutral slot with the type's icon. Decorative: the name is beside it. */
  slot(ex, cls) {
    const pics = el('span', { class: 'gv-exl-pics' }, thumb.placeholder(F.typeOf(ex)));
    const node = el('span', { class: `gv-exl-pic ${cls}`, 'aria-hidden': 'true' }, pics);
    const build = () => thumb.addPicture(pics, this.ctx, ex, 'gv-exl-img', this.lazy);
    node._pics = pics;
    if (this.lazy) this.lazy.watch(node, build); else build();
    return node;
  }

  refreshList() {
    const model = F.listModel(this.exercises(), this.filters, this.q);
    const n = F.activeCount(this.filters);
    clear(this.countEl);
    this.countEl.append(document.createTextNode(F.countLine(model.shown, model.total)));
    clear(this.badgeHost);
    if (n) this.badgeHost.append(el('span', { class: 'gv-exl-badge', 'aria-hidden': 'true' }, String(n)));
    this.filterBtn.setAttribute('aria-label', n ? `Filters, ${n} on` : 'Filters');
    clear(this.activeBox);
    if (n) {
      const clearBtn = el('button', { class: 'gv-exl-clear', type: 'button', 'aria-label': 'Clear all filters' }, 'Clear');
      clearBtn.addEventListener('click', () => { this.filters = F.emptyFilters(); this.refreshList(); });
      this.activeBox.append(el('span', { class: 'gv-exl-sum' }, F.summaryText(this.filters)), clearBtn);
    }
    this.status.style.display = model.total ? '' : 'none';
    clear(this.listEl);
    if (!model.total) { this.listEl.append(el('p', { class: 'gv-wb-hint gv-wb-none' }, 'No exercises yet. Add one on the Exercises page.')); return; }
    if (!model.shown) { this.listEl.append(el('p', { class: 'gv-wb-hint gv-wb-none' }, 'No exercises match.')); return; }
    for (const g of model.groups) {
      const section = el('section', { class: 'gv-exl-group' });
      if (!model.flat) section.append(el('h3', { class: 'gv-exl-ghead' }, el('span', {}, g.label), el('span', { class: 'gv-exl-gcount' }, String(g.count))));
      for (const ex of g.rows) section.append(this.rowFor(ex));
      this.listEl.append(section);
    }
  }

  /* A row, built once per exercise: [picture][one button over the whole row, with the 44px mark]. */
  rowFor(ex) {
    const key = ex.file && ex.file.path ? ex.file.path : ex.name;
    let row = this.rows.get(key);
    if (!row) {
      const calm = (this.ctx.settings && this.ctx.settings.skin) === 'calm';
      const mark = el('span', { class: 'gv-wb-mark', 'aria-hidden': 'true' });
      const pick = el('button', { class: 'gv-exl-open gv-wb-pick', type: 'button', 'aria-pressed': 'false', 'aria-label': `Add ${ex.name} to the workout` },
        el('span', { class: 'gv-exl-main' },
          el('span', { class: 'gv-exl-name' }, ex.name),
          el('span', { class: 'gv-exl-meta' }, metaLine(ex, calm))),
        mark);
      const pic = this.slot(ex, 'gv-wb-pic');
      row = el('div', { class: 'gv-exl-row gv-wb-row' }, pic, pick);
      row._pick = pick; row._mark = mark; row._pics = pic._pics;
      pick.addEventListener('click', () => this.toggle(ex));
      this.rows.set(key, row);
    } else thumb.refreshStill(row._pics);
    this.paintRow(row, L.inTray(this.tray, ex.name));
    return row;
  }
  paintRow(row, on) {
    row._pick.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) { row.classList.add('on'); row._pick.classList.add('on'); } else { row.classList.remove('on'); row._pick.classList.remove('on'); }
    clear(row._mark);
    row._mark.append(ico(on ? 'check' : 'plus'));
  }
  toggle(ex) {
    const had = L.inTray(this.tray, ex.name);
    this.tray = had ? L.removeFromTray(this.tray, ex.name) : L.addToTray(this.tray, ex);
    if (had && this.doseOpen && this.doseOpen.toLowerCase() === ex.name.trim().toLowerCase()) this.doseOpen = null;
    const row = this.rows.get(ex.file && ex.file.path ? ex.file.path : ex.name);
    if (row) this.paintRow(row, !had);
    this.refreshTray();
  }

  /* ---------------- REVIEW ---------------- */
  problems() {
    if (!this.tray.length) return 'Choose at least one exercise.';
    if (!this.dayMode && L.nameProblem(this.name)) return L.nameProblem(this.name);
    for (const e of this.tray) { const p = L.entryProblem(e); if (p) return `${e.name}: ${p}`; }
    return '';
  }

  drawReview() {
    const back = this.textBtn('Add more', () => this.go('add'), 'chevron-left');
    this.shell.append(this.head(this.kicker(), 'Review', back, this.cancelBtn()));
    const body = el('div', { class: 'gv-wb-body' });
    this.bodyEl = body;
    this.shell.append(body);

    if (this.dayMode) {
      body.append(el('p', { class: 'gv-wb-lede' }, `These are added to the end of ${this.name}${this.o.planName ? ` in ${this.o.planName}` : ''}.`));
    } else {
      const input = el('input', {
        class: 'gv-wb-nameinput', id: 'gv-wb-nameinput', type: 'text', placeholder: 'e.g. Upper pull', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done',
      });
      input.value = this.name;
      input.addEventListener('input', e => { this.name = e.target.value; this.paintFoot(); this.paintNameHelp(); });
      input.addEventListener('focus', () => { if (typeof input.scrollIntoView === 'function') setTimeout(() => input.scrollIntoView({ block: 'center' }), 250); });
      this.nameInput = input;
      this.nameHelp = el('p', { class: 'gv-wb-help', role: 'status', 'aria-live': 'polite' });
      body.append(el('div', { class: 'gv-wb-namebox' }, el('label', { class: 'gv-wb-lab', for: 'gv-wb-nameinput' }, 'Workout name'), input, this.nameHelp));
      this.paintNameHelp();
    }
    this.sumEl = el('p', { class: 'gv-wb-sum' });
    body.append(this.sumEl);
    this.itemsEl = el('ol', { class: 'gv-wb-items' });
    body.append(this.itemsEl);
    this.drawItems();

    this.primary = el('button', { class: 'gv-btn gv-wb-primary', type: 'button' });
    this.primary.addEventListener('click', () => this.confirmReview());
    this.shell.append(el('div', { class: 'gv-wb-foot' }, this.primary));
    this.paintFoot();
  }
  paintNameHelp() {
    if (!this.nameHelp) return;
    this.nameHelp.textContent = L.nameProblem(this.name) ? 'A name is needed to save it.' : '';
  }
  paintFoot() {
    if (!this.primary) return;
    const why = this.problems();
    const n = this.tray.length;
    let label;
    if (this.dayMode) label = this.busy ? 'Adding…' : `Add ${n} ${n === 1 ? 'exercise' : 'exercises'}`;
    else label = 'Save workout';
    clear(this.primary);
    this.primary.append(el('span', {}, label));
    this.primary.disabled = !!why || this.busy;
    this.primary.setAttribute('aria-disabled', this.primary.disabled ? 'true' : 'false');
    if (this.sumEl) this.sumEl.textContent = n ? L.totalsText(L.trayTotals(this.tray)) : '';
  }

  /* The list of chosen exercises, rebuilt after a move, a remove or a dose opening. A stepper tap does NOT come here (it
     updates in place, so focus stays on the button just pressed). */
  drawItems(focus) {
    clear(this.itemsEl);
    if (!this.tray.length) {
      this.itemsEl.append(el('li', { class: 'gv-wb-empty' }, 'Nothing chosen yet. Use Add more to pick exercises.'));
      this.paintFoot();
      return;
    }
    this.tray.forEach((entry, i) => this.itemsEl.append(this.itemFor(entry, i)));
    this.paintFoot();
    if (focus) {
      const target = this.itemsEl.querySelector(`[data-focus="${focus}"]`) || this.itemsEl.querySelector('button');
      if (target && typeof target.focus === 'function') target.focus({ preventScroll: false });
    }
  }

  itemFor(entry, i) {
    const name = entry.name;
    const last = i === this.tray.length - 1;
    const slug = String(i);
    const mv = (delta, label, icon, disabled) => {
      const b = el('button', { class: 'gv-icon-btn gv-wb-move', type: 'button', 'aria-label': `Move ${name} ${label}` }, ico(icon));
      b.disabled = disabled;
      b.addEventListener('click', () => {
        const next = L.moveInTray(this.tray, name, delta);
        if (next === this.tray) return;
        this.tray = next;
        const at = this.tray.findIndex(e => e.name === name);
        const end = at === 0 && delta < 0 ? 'down' : at === this.tray.length - 1 && delta > 0 ? 'up' : null;
        this.drawItems(`${end || (delta < 0 ? 'up' : 'down')}-${at}`);
      });
      return b;
    };
    const up = mv(-1, 'up', 'chevron-up', i === 0);
    const down = mv(1, 'down', 'chevron-down', last);
    up.setAttribute('data-focus', `up-${i}`);
    down.setAttribute('data-focus', `down-${i}`);
    const isOpen = !!this.doseOpen && this.doseOpen.toLowerCase() === name.trim().toLowerCase();
    const dose = el('button', {
      class: 'gv-wb-dose', type: 'button', 'aria-expanded': isOpen ? 'true' : 'false', 'aria-controls': `gv-wb-dose-${slug}`, 'data-focus': `dose-${i}`,
      'aria-label': `Dose of ${name}`,
    });
    const paintDose = () => { clear(dose); dose.append(el('span', { class: 'gv-wb-doselabel' }, L.doseLabel(this.tray[this.tray.findIndex(e => e.name === name)] || entry)), ico('pencil')); };
    paintDose();
    dose.addEventListener('click', () => { this.doseOpen = isOpen ? null : name; this.drawItems(`dose-${i}`); });
    const remove = el('button', { class: 'gv-icon-btn gv-wb-remove', type: 'button', 'aria-label': `Remove ${name}`, 'data-focus': `remove-${i}` }, ico('x'));
    remove.addEventListener('click', () => {
      this.tray = L.removeFromTray(this.tray, name);
      if (isOpen) this.doseOpen = null;
      const row = [...this.rows.values()].find(r => r._pick && r._pick.getAttribute('aria-label') === `Add ${name} to the workout`);
      if (row) this.paintRow(row, false);
      this.drawItems(this.tray.length ? `remove-${Math.min(i, this.tray.length - 1)}` : '');
    });
    const ex = this.exerciseNamed(name) || { name, fm: {} };
    const row = el('div', { class: 'gv-wb-irow' },
      el('div', { class: 'gv-wb-moves' }, up, down),
      this.slot(ex, 'gv-wb-ipic'),
      el('div', { class: 'gv-wb-icol' }, el('span', { class: 'gv-wb-iname' }, name), dose),
      remove);
    const li = el('li', { class: `gv-wb-item${isOpen ? ' open' : ''}` }, row);
    if (isOpen) li.append(this.doseEditor(name, slug, paintDose));
    return li;
  }

  /* ---------------- the dose controls, in place ---------------- */
  doseEditor(name, slug, paintDose) {
    const get = () => this.tray.find(e => e.name === name);
    const change = fn => {
      this.tray = L.updateInTray(this.tray, name, fn);
      paintDose();
      paint();
      this.paintFoot();
    };
    const wrap = el('div', { class: 'gv-wb-ed', id: `gv-wb-dose-${slug}`, role: 'group', 'aria-label': `Dose of ${name}` });
    const stepper = (label, minus, plus, valueEl) => {
      const m = el('button', { class: 'gv-icon-btn gv-rest-btn gv-wb-step', type: 'button', 'aria-label': minus.label }, ico('minus'));
      const p = el('button', { class: 'gv-icon-btn gv-rest-btn gv-wb-step', type: 'button', 'aria-label': plus.label }, ico('plus'));
      m.addEventListener('click', minus.fn);
      p.addEventListener('click', plus.fn);
      return { m, p, node: el('div', { class: 'gv-rest-stepper gv-wb-stepper' }, m, valueEl, p) };
    };
    const val = () => el('span', { class: 'gv-rest-value gv-wb-val', 'aria-live': 'polite' });

    /* Sets */
    const setsVal = val();
    const sets = stepper('Sets', { label: `Fewer sets of ${name}`, fn: () => change(e => L.setSets(e, e.sets - 1)) }, { label: `More sets of ${name}`, fn: () => change(e => L.setSets(e, e.sets + 1)) }, setsVal);
    wrap.append(el('div', { class: 'gv-wb-edrow' }, el('span', { class: 'gv-wb-edlab' }, 'Sets'), sets.node));

    /* Target: Reps | Seconds | Free text */
    const kindBox = el('div', { class: 'gv-wb-edrow gv-wb-edkind' }, el('span', { class: 'gv-wb-edlab' }, 'Target'));
    const targetBox = el('div', { class: 'gv-wb-tbox' });
    const preview = el('p', { class: 'gv-wb-pv' });
    wrap.append(kindBox, targetBox, preview);

    const pair = (label, which, getPair, step, shown) => {
      const lo = el('span', { class: 'gv-wb-pairlab' }, label);
      const a = val(), b = val();
      const make = (end, valueEl) => stepper(end, { label: `Fewer ${label.toLowerCase()} (${end})`, fn: () => change(e => step(e, end, -1)) }, { label: `More ${label.toLowerCase()} (${end})`, fn: () => change(e => step(e, end, 1)) }, valueEl);
      const from = make('from', a), to = make('to', b);
      return { node: el('div', { class: 'gv-wb-pair' }, lo, from.node, el('span', { class: 'gv-wb-dash', 'aria-hidden': 'true' }, '–'), to.node), a, b, from, to, getPair, shown };
    };
    const repsPair = pair('Reps', 'reps', e => e.reps, L.stepReps);
    const secsPair = pair('Seconds', 'secs', e => e.secs, L.stepSecs);
    const free = el('input', { class: 'gv-wb-free', type: 'text', placeholder: weightUnit(this.ctx && this.ctx.settings) === 'lb' ? '10 @ 35lb, submax, 8/leg' : '10 @ 16kg, submax, 8/leg', autocomplete: 'off', 'aria-label': `Target for ${name}`, enterkeyhint: 'done' });
    free.addEventListener('input', e => change(en => L.setFree(en, e.target.value)));
    free.addEventListener('focus', () => { if (typeof free.scrollIntoView === 'function') setTimeout(() => free.scrollIntoView({ block: 'center' }), 250); });
    const freeProblem = el('p', { class: 'gv-wb-problem', role: 'status', 'aria-live': 'polite' });
    const freeBox = el('div', { class: 'gv-wb-freebox' }, free, freeProblem);

    const kinds = [['reps', 'Reps'], ['seconds', 'Seconds'], ['free', 'Free text']];
    const drawKinds = focusKind => {
      const e = get();
      const old = kindBox.querySelector('.gv-wb-seg');
      if (old) kindBox.removeChild(old);
      const seg = segmented(kinds, e.kind, v => { this.tray = L.updateInTray(this.tray, name, en => L.setKind(en, v)); paintDose(); drawKinds(v); paint(); this.paintFoot(); }, { class: 'gv-wb-seg' });
      seg.setAttribute('aria-label', `Target kind for ${name}`);
      kindBox.append(seg);
      if (focusKind) { const b = [...seg.querySelectorAll('button')].find(x => x.textContent === (kinds.find(k => k[0] === focusKind) || [])[1]); if (b && typeof b.focus === 'function') b.focus(); }
    };

    const fillPair = (p, e, secs) => {
      const pr = p.getPair(e);
      p.a.textContent = secs ? `${pr.from}s` : String(pr.from);
      p.b.textContent = secs ? `${pr.to}s` : String(pr.to);
      const lim = secs ? [L.SECS_MIN, L.SECS_MAX] : [L.REPS_MIN, L.REPS_MAX];
      p.from.m.disabled = pr.from <= lim[0]; p.from.p.disabled = pr.from >= lim[1];
      p.to.m.disabled = pr.to <= lim[0]; p.to.p.disabled = pr.to >= lim[1];
    };
    const paint = () => {
      const e = get();
      if (!e) return;
      setsVal.textContent = String(e.sets);
      sets.m.disabled = e.sets <= L.SETS_MIN; sets.p.disabled = e.sets >= L.SETS_MAX;
      const want = e.kind === 'seconds' ? secsPair.node : e.kind === 'free' ? freeBox : repsPair.node;
      if (targetBox.firstChild !== want) { clear(targetBox); targetBox.append(want); }
      if (e.kind === 'reps') fillPair(repsPair, e, false);
      if (e.kind === 'seconds') fillPair(secsPair, e, true);
      if (e.kind === 'free') {
        if (free.value !== e.free) free.value = e.free;
        freeProblem.textContent = L.freeProblem(e.free);
      }
      preview.textContent = '';
      preview.append(document.createTextNode('Written to the plan as '), el('code', { class: 'gv-wb-code' }, L.entryProblem(e) ? '(fix the target first)' : L.lineOf(e)));
    };
    drawKinds();
    paint();
    return wrap;
  }

  confirmReview() {
    if (this.problems() || this.busy) return;
    if (this.dayMode) { this.addToDay(); return; }
    this.chooseDefaults();
    this.go('save');
  }

  /* ---------------- SAVE ---------------- */
  plans() { return (this.ctx.data && this.ctx.data.plans) || []; }
  chosenPlan() { return this.plans().find(p => p.name === this.planName) || null; }
  chooseDefaults() {
    if (!this.planName || !this.chosenPlan()) {
      const active = typeof this.ctx.activePlan === 'function' ? this.ctx.activePlan() : null;
      const fallback = (active && active.name) || (this.plans()[0] && this.plans()[0].name) || '';
      this.planName = this.o.planName && this.plans().some(p => p.name === this.o.planName) ? this.o.planName : fallback;
    }
    if (!this.weekdayChosen) this.weekday = L.defaultWeekday((this.chosenPlan() || {}).model);
  }

  /* Why the confirm on this step cannot go yet, or ''. */
  saveProblem() {
    if (this.choice === 'once') return '';
    if (!this.plans().length) return 'There are no plans yet. Create a plan first, or start it as a one-off.';
    const plan = this.chosenPlan();
    if (!plan) return 'Pick a plan.';
    if (!this.weekday) return 'Pick a day.';
    if (L.dayExists(plan.model, this.name, this.weekday)) return `${plan.name} already has “${this.name.trim()}” on ${dayWord(this.weekday)}. Change the name or the day.`;
    return this.notice;
  }
  /* A session already open would be thrown away by starting another; the log asks, but the chosen exercises would be lost
     with the dialog if the answer were no. So the one-off waits until the open session is finished. */
  oneOffProblem() {
    return this.ctx.state && this.ctx.state.logDraft ? 'A session is already open. Finish or discard it first, then start this one.' : '';
  }

  drawSave() {
    const back = this.textBtn('Back', () => this.go('review'), 'chevron-left');
    const totals = L.totalsText(L.trayTotals(this.tray));
    this.shell.append(this.head(`${this.name.trim()} · ${totals}`, 'Save workout', back, this.cancelBtn()));
    const body = el('div', { class: 'gv-wb-body' });
    this.shell.append(body);

    const choices = el('div', { class: 'gv-wb-choices', role: 'radiogroup', 'aria-label': 'Where to save it' });
    const card = (value, title, desc, disabledWhy) => {
      const on = this.choice === value;
      const radio = el('button', {
        class: 'gv-wb-radio', type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false',
      }, el('span', { class: 'gv-wb-dot', 'aria-hidden': 'true' }), el('span', { class: 'gv-wb-rt' }, title));
      if (disabledWhy) { radio.disabled = true; radio.setAttribute('aria-disabled', 'true'); }
      radio.addEventListener('click', () => { if (this.choice !== value && !disabledWhy) { this.choice = value; this.notice = ''; this.draw(false); } });
      const c = el('div', { class: `gv-wb-choice${on ? ' on' : ''}${disabledWhy ? ' off' : ''}` }, radio, el('p', { class: 'gv-wb-cdesc' }, disabledWhy || desc));
      return c;
    };

    const planCard = card('plan', 'A day in a plan', 'Repeats on the day you pick, in the plan you pick.', '');
    if (this.choice === 'plan') this.planControls(planCard);
    choices.append(planCard);
    choices.append(card('once', 'A one-off session', 'Start it now. It is logged in History and is not added to any plan.', this.oneOffProblem()));
    body.append(choices);

    if (this.choice === 'plan') {
      body.append(el('div', { class: 'gv-wb-lab gv-wb-filelab' }, 'What gets written to the plan note'));
      const block = L.sectionBlock(this.name, this.weekday || 'any', this.tray);
      body.append(el('pre', { class: 'gv-wb-file', tabindex: '0', 'aria-label': 'The text added to the end of the plan note' }, block.replace(/\n$/, '')));
      body.append(el('p', { class: 'gv-wb-note' }, 'It is added at the end of the note. Nothing else in the note is touched.'));
    } else {
      body.append(el('p', { class: 'gv-wb-note' }, 'Nothing is written to a plan note. The session is saved to History when you finish it.'));
    }
    this.problemEl = el('p', { class: 'gv-wb-warn', role: 'alert' });
    body.append(this.problemEl);
    this.changeName = el('button', { class: 'gv-btn gv-btn-ghost gv-wb-changename', type: 'button' }, el('span', {}, 'Change the name'));
    this.changeName.addEventListener('click', () => { this.go('review'); if (this.nameInput && this.nameInput.focus) this.nameInput.focus(); });
    body.append(this.changeName);

    this.primary = el('button', { class: 'gv-btn gv-wb-primary', type: 'button' });
    this.primary.addEventListener('click', () => this.confirmSave());
    this.shell.append(el('div', { class: 'gv-wb-foot' }, this.primary));
    this.paintSave();
  }

  planControls(card) {
    const plans = this.plans();
    const box = el('div', { class: 'gv-wb-pc' });
    if (!plans.length) { card.append(box); return; }
    const sel = el('select', { class: 'gv-wb-select', 'aria-label': 'Plan' });
    for (const p of plans) {
      const o = el('option', { value: p.name }, p.name);
      if (p.name === this.planName) o.setAttribute('selected', 'selected');
      sel.append(o);
    }
    sel.value = this.planName;
    sel.addEventListener('change', e => {
      this.planName = e.target.value;
      if (!this.weekdayChosen) this.weekday = L.defaultWeekday((this.chosenPlan() || {}).model);
      this.notice = '';
      this.draw(false);
    });
    box.append(el('label', { class: 'gv-wb-lab' }, 'Plan'), sel, el('div', { class: 'gv-wb-lab gv-wb-daylab' }, 'Day'));
    const days = el('div', { class: 'gv-wb-days', role: 'group', 'aria-label': 'Day' });
    for (const wk of L.WEEKDAY_CHOICES) {
      const on = this.weekday === wk;
      const b = el('button', { class: `gv-chip gv-wb-day${on ? ' on' : ''}`, type: 'button', 'aria-pressed': on ? 'true' : 'false', 'aria-label': wk === 'any' ? 'Any day' : WEEKDAY_LABELS[wk] }, short(wk));
      b.addEventListener('click', () => { this.weekday = wk; this.weekdayChosen = true; this.notice = ''; this.draw(false); });
      days.append(b);
    }
    box.append(days);
    card.append(box);
  }

  paintSave() {
    const why = this.choice === 'once' ? this.oneOffProblem() : this.saveProblem();
    const exists = this.choice === 'plan' && !!this.chosenPlan() && L.dayExists(this.chosenPlan().model, this.name, this.weekday);
    this.problemEl.textContent = why || '';
    this.changeName.style.display = exists ? '' : 'none';
    clear(this.primary);
    this.primary.append(el('span', {}, this.busy ? 'Saving…' : this.choice === 'once' ? 'Start session' : 'Save to plan'));
    this.primary.disabled = !!why || this.busy;
    this.primary.setAttribute('aria-disabled', this.primary.disabled ? 'true' : 'false');
  }

  /* ---------------- the last confirm ---------------- */
  async confirmSave() {
    if (this.busy) return;
    if (this.choice === 'once') { this.startOneOff(); return; }
    if (this.saveProblem()) return;
    const ctx = this.ctx;
    const plan = this.chosenPlan();
    this.busy = true; this.paintSave();
    let res;
    try {
      res = await writeNewDay(ctx, plan, { name: this.name, weekday: this.weekday, entries: this.tray });
    } catch (e) {
      console.error('gym-vault builder save', e);
      res = no('error', `Could not save the workout (${(e && e.message) || e}).`);
    }
    this.busy = false;
    if (!res.ok) {
      this.notice = res.message;
      /* The plan page may be showing an older copy than the note: say what is there now. */
      if (res.why === 'exists' || res.why === 'unsafe') { try { await ctx.reload(); } catch (e) { /* the message stands */ } }
      this.draw(false);
      this.problemEl.textContent = res.message;
      return;
    }
    this.force = true;
    this.close();
    try { await ctx.reload(); } catch (e) { console.error('gym-vault builder reload', e); }
    const fresh = ctx.data.plans.find(p => p.name === plan.name);
    let at = -1;
    if (fresh) fresh.model.days.forEach((d, i) => { if (d.weekday === this.weekday && d.name.trim().toLowerCase() === this.name.trim().toLowerCase()) at = i; });
    ctx.state.plansUi = { plan: plan.name, editing: false, open: at >= 0 ? at : null };
    ctx.nav('plans', { plan: plan.name });
  }

  /* From an opened day: the workout IS that day, so nothing but the lines is added, by the plan page's own save. */
  async addToDay() {
    this.busy = true; this.paintFoot();
    let ok = false;
    try { ok = (await this.o.commit(this.tray.map(L.itemOf))) !== false; } catch (e) {
      console.error('gym-vault builder add', e);
      this.ctx.notice(`could not save the plan (${(e && e.message) || e})`);
    }
    this.busy = false;
    if (!ok) { this.paintFoot(); return; }
    this.force = true;
    this.close();
  }

  startOneOff() {
    if (this.oneOffProblem()) return;
    const items = this.tray.map(L.itemOf);
    const day = { name: this.name.trim(), weekday: 'any', notes: [], items, parts: items.map(item => ({ kind: 'item', item })) };
    this.force = true;
    this.close();
    /* The session log, with these exercises ready and no plan behind it: the path the freestyle log takes. */
    this.ctx.startLog(null, day);
  }
}

/* The one entry point. `ctx` is the app's; opts as the constructor says. */
function openBuilder(ctx, opts) {
  const m = new WorkoutBuilderModal(ctx.app, ctx, opts);
  m.open();
  return m;
}

module.exports = { openBuilder, writeNewDay, WorkoutBuilderModal };
