'use strict';
/* Small form modals, built on Obsidian's Modal + Setting so they match the
   host UI and stay iOS-safe (no window.prompt/confirm/alert — those don't
   exist in Electron). One generic FormModal covers every add/edit form. */

const { Modal, Setting, Notice } = require('obsidian');
const { el, clickableCard, numericInput, normaliseNumber } = require('./dom');
const { DEFAULT_SETTINGS, skinClasses } = require('./constants');
const { withImage } = require('./exercise-photo');

/* A modal action that fails must SAY so. These all used to land in
   console.error alone, which on a phone is invisible — a delete that threw
   looked exactly like a delete that did nothing, and cost a debugging round
   to tell apart. */
const failed = (what, e) => {
  console.error(`gym-vault ${what}`, e);
  new Notice(`Gym: ${what} failed — ${(e && e.message) || e}`, 8000);
};

/* Dress a dialog as the app, for the one modal whose content is the app's own cards.
   Obsidian appends a modal to <body>, outside the view, so none of the --gv-* tokens reach
   it. The rep counter and media viewer are handed the skin and accent by their caller; the
   picker is only ever opened FROM the view, so it copies the live root's own skin and accent
   classes instead (one source, nothing to keep in step), falling back to the defaults when
   there is no view to read. Never read the settings from the plugin object: that is not API. */
function wearApp(modalEl) {
  modalEl.addClass('gv-app');
  const root = document.querySelector('.view-content.gv-app');
  const own = root ? String(root.className).split(/\s+/).filter(c => c.indexOf('gv-skin-') === 0 || c.indexOf('gv-accent-') === 0) : [];
  const cls = own.length ? own : skinClasses(DEFAULT_SETTINGS.skin).concat(`gv-accent-${DEFAULT_SETTINGS.accent}`);
  for (const c of cls) modalEl.addClass(c);
}

/* fields: [{key, label, kind: 'text'|'number'|'decimal'|'date'|'dropdown'|'toggle'|'textarea'|'images',
             options?, value?, placeholder?, desc?, onPhoto?}]
   onSubmit(values) — called only when required fields validate.

   `number` is a browser <input type="number">, which holds ONE decimal
   separator, the period: in a comma-decimal locale "82,5" leaves .value an
   empty string and the figure silently vanishes. `decimal` is for any figure a
   person types with a decimal part (a measurement): the text input with a
   decimal keypad that dom.js numericInput gives the logging screens, its value
   cleaned by dom.normaliseNumber — "82,5" is stored as "82.5", "abc" as
   nothing. The value is normalised again at submit, so a value that never went
   through the input (a prefill) is held to the same rule.

   `images` is a text box (a pasted URL or path still works) with an "Add
   photo" button under it (audit 25 Nov 2026, #29). The button opens a hidden
   <input type="file" accept="image/*">: no `capture`, so a phone offers the
   camera AND the library. The chosen file goes to `onPhoto(file, values)`,
   which saves it and resolves its vault path (or null for nothing saved);
   the path is added to the end of the box (exercise-photo.withImage). */
class FormModal extends Modal {
  constructor(app, { title, fields, submitLabel, onSubmit, validate }) {
    super(app);
    this.titleText = title;
    this.fields = fields;
    this.submitLabel = submitLabel || 'Save';
    this.onSubmit = onSubmit;
    this.validate = validate;
    this.values = {};
    for (const f of fields) this.values[f.key] = f.value ?? (f.kind === 'toggle' ? false : '');
  }

  onOpen() {
    this.modalEl.addClass('gv-modal');
    this.titleEl.setText(this.titleText);
    const c = this.contentEl;
    for (const f of this.fields) {
      const s = new Setting(c).setName(f.label);
      if (f.desc) s.setDesc(f.desc);
      if (f.kind === 'dropdown') {
        s.addDropdown(d => {
          for (const [val, label] of f.options) d.addOption(val, label);
          d.setValue(String(this.values[f.key] ?? ''));
          d.onChange(v => { this.values[f.key] = v; });
        });
      } else if (f.kind === 'toggle') {
        s.addToggle(t => t.setValue(!!this.values[f.key]).onChange(v => { this.values[f.key] = v; }));
      } else if (f.kind === 'textarea') {
        s.addTextArea(t => {
          t.setValue(String(this.values[f.key] ?? ''));
          if (f.placeholder) t.setPlaceholder(f.placeholder);
          t.onChange(v => { this.values[f.key] = v; });
        });
      } else if (f.kind === 'decimal') {
        const input = numericInput({ 'aria-label': f.label, ...(f.placeholder ? { placeholder: f.placeholder } : {}) },
          val => { this.values[f.key] = val; });
        input.value = normaliseNumber(this.values[f.key]);
        this.values[f.key] = input.value;
        s.controlEl.append(input);
      } else if (f.kind === 'images') {
        this.imagesRow(s, f);
      } else {
        s.addText(t => {
          if (f.kind === 'number') t.inputEl.type = 'number';
          if (f.kind === 'date') t.inputEl.type = 'date';
          if (f.placeholder) t.setPlaceholder(f.placeholder);
          t.setValue(String(this.values[f.key] ?? ''));
          t.onChange(v => { this.values[f.key] = v; });
        });
      }
    }
    this.errEl = c.createDiv({ cls: 'gv-modal-err' });
    new Setting(c).addButton(b => b.setButtonText(this.submitLabel).setCta().onClick(() => this.submit()));
  }

  imagesRow(s, f) {
    let box = null;
    s.addText(t => {
      box = t;
      if (f.placeholder) t.setPlaceholder(f.placeholder);
      t.setValue(String(this.values[f.key] ?? ''));
      t.onChange(v => { this.values[f.key] = v; });
    });
    const pick = el('input', { type: 'file', accept: 'image/*', class: 'gv-photo-input' });
    pick.hidden = true;
    let busy = false;
    s.addButton(b => {
      const idle = () => b.setDisabled(false).setButtonText('Add photo');
      idle();
      b.onClick(() => { if (!busy) pick.click(); });
      pick.addEventListener('change', () => {
        const file = pick.files && pick.files[0];
        pick.value = '';   // the same picture can be chosen again
        if (!file || typeof f.onPhoto !== 'function') return;
        busy = true;
        b.setDisabled(true).setButtonText('Saving…');
        Promise.resolve(f.onPhoto(file, this.values))
          .then(saved => {
            if (!saved) return;
            this.values[f.key] = withImage(this.values[f.key], saved);
            box.setValue(this.values[f.key]);
          })
          .catch(e => failed('adding the photo', e))
          .then(() => { busy = false; idle(); });
      });
    });
    s.controlEl.append(pick);
  }

  submit() {
    for (const f of this.fields) {
      if (f.kind === 'decimal') this.values[f.key] = normaliseNumber(this.values[f.key]);
    }
    const err = this.validate ? this.validate(this.values) : null;
    if (err) { this.errEl.setText(err); return; }
    this.close();
    // After close so a throwing handler can't strand a dead modal on screen.
    Promise.resolve(this.onSubmit(this.values)).catch(e => failed('save', e));
  }

  onClose() { this.contentEl.empty(); }
}

class ConfirmModal extends Modal {
  constructor(app, { title, message, confirmLabel, onConfirm }) {
    super(app);
    this.t = title; this.m = message; this.cl = confirmLabel || 'Delete'; this.onConfirm = onConfirm;
  }
  onOpen() {
    this.modalEl.addClass('gv-modal');
    this.titleEl.setText(this.t);
    for (const text of [].concat(this.m)) this.contentEl.createEl('p', { text });
    new Setting(this.contentEl)
      .addButton(b => b.setButtonText('Cancel').onClick(() => this.close()))
      .addButton(b => b.setButtonText(this.cl).setWarning().onClick(() => {
        this.close();
        Promise.resolve(this.onConfirm()).catch(e => failed('delete', e));
      }));
  }
  onClose() { this.contentEl.empty(); }
}

/* Ending a session is a FORK, not a confirmation — the two ways out are save
   and discard, and the sheet has to name BOTH. It used to be a ConfirmModal
   titled "Discard session?", which meant the only route to *keeping* a
   workout ran under a heading that said the opposite: you tapped X (an icon
   that reads as cancel), landed on discard-flavoured chrome, and had to
   trust that "Save session" was the save. Reported from a 0.10.2 smoke test.

   onReview is optional and exists for exactly one caller: the guided screen,
   where "back to the overview" is a third, non-committal way out AND the
   only route there, since the log page is not a nav tab. On the log page
   itself there is nothing to go back to, so it is left off. */
class EndSessionModal extends Modal {
  constructor(app, { onSave, onDiscard, onReview }) {
    super(app);
    this.onSave = onSave; this.onDiscard = onDiscard; this.onReview = onReview || null;
  }
  onOpen() {
    this.modalEl.addClass('gv-modal');
    this.titleEl.setText('End session');
    this.contentEl.createEl('p', { text: 'Save what you logged, or throw the session away.' });
    /* Order is Obsidian's: the way back first, the destructive next, the
       primary last and rightmost — so the save is under the thumb and the
       discard is not where a hurried tap lands. */
    const s = new Setting(this.contentEl)
      .addButton(b => b.setButtonText('Keep going').onClick(() => this.close()));
    if (this.onReview) {
      s.addButton(b => b.setButtonText('Back to the log').onClick(() => {
        this.close();
        this.onReview();
      }));
    }
    s.addButton(b => b.setButtonText('Discard').setWarning().onClick(() => {
      this.close();
      Promise.resolve(this.onDiscard()).catch(e => failed('discarding the session', e));
    }));
    s.addButton(b => b.setButtonText('Save session').setCta().onClick(() => {
      this.close();
      Promise.resolve(this.onSave()).catch(e => failed('saving the session', e));
    }));
  }
  onClose() { this.contentEl.empty(); }
}

/* Switch which plan drives the dashboard. Parallel and fallback plans are
   listed too but not selectable — they are not alternatives, they fill in
   around whatever is active, and saying so beats hiding them. Only ACTIVE
   ones are listed (the caller passes ctx.parallelPlans/fallbackPlans, which
   skip paused plans). */
class PlanPickerModal extends Modal {
  constructor(app, { plans, extras, currentName, onPick }) {
    super(app);
    this.plans = plans; this.extras = extras || []; this.currentName = currentName; this.onPick = onPick;
  }
  onOpen() {
    this.modalEl.addClass('gv-modal');
    wearApp(this.modalEl);
    this.titleEl.setText('Switch plan');
    const c = this.contentEl;
    for (const p of this.plans) {
      const on = p.name === this.currentName;
      /* This modal's rows are its ONLY interactive content — before
         clickableCard these were plain createDiv()s with a click listener
         and no keyboard route at all, so there was no way to switch plans
         without a mouse/touch. */
      const row = clickableCard(
        { class: `gv-card gv-optrow${on ? ' on' : ''}` },
        () => {
          this.close();
          if (!on) Promise.resolve(this.onPick(p)).catch(e => failed('switching plan', e));
        },
        el('div', { class: 'gv-optrow-main' },
          el('div', { class: 'gv-optrow-name' }, p.name),
          el('div', { class: 'gv-optrow-desc' }, planSummary(p))),
        on ? el('div', { class: 'gv-optrow-desc' }, 'active') : '');
      c.append(row);
    }
    for (const p of this.extras) {
      const row = c.createDiv({ cls: 'gv-card gv-optrow gv-optrow-static' });
      const main = row.createDiv({ cls: 'gv-optrow-main' });
      main.createDiv({ cls: 'gv-optrow-name', text: p.name });
      main.createDiv({ cls: 'gv-optrow-desc',
        text: `${String(p.fm.fallback) === 'true'
          ? 'Backup: only shows on days your main plan has no workout'
          : 'Add-on: adds its days on top of your main plan'} — switch it on or off on its page.` });
    }
  }
  onClose() { this.contentEl.empty(); }
}

function planSummary(p) {
  const days = p.model.days.filter(d => d.items.length);
  return `${days.length} day${days.length === 1 ? '' : 's'} · ${days.map(d => d.weekday).join(', ')}`;
}

module.exports = { FormModal, ConfirmModal, EndSessionModal, PlanPickerModal, wearApp };
