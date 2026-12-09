'use strict';
/* THE TIMING SHEET (refinement 5a, Dec 2026): how long each exercise runs, the breather between two of them, and a longer rest
   every so often. One sheet, opened from two places that differ only in the footer:

     the pre-start screen (page-session-setup.js)   primary "Done": saves the values as the new defaults;
     the timed player's header (page-session.js)    primary "Apply": changes the rest of THIS workout, and saves them as
                                                    defaults only when "Keep for next time" is on.

   It is the app's generic bottom sheet (plan-run-sheet.js PlanRunModal) with this module's body. NOTHING happens until the
   primary button: the steppers, the quick set-ups and Reset change this sheet's own copy of the values and nothing else,
   and closing the sheet any other way (its close button, Escape, a tap outside) commits nothing. The caller learns about it
   from `onClosed`, which runs once however the sheet ends - the player uses it to put the clock back as it was.

   The rules (ranges, steps, what a quick set-up fills) are src/timing.js's. This file is only the markup and the wiring. */

const { el, ico, clickableCard } = require('./dom');
const { PlanRunModal } = require('./plan-run-sheet');
const T = require('./timing');

/* PlanRunModal plus a hook for the end of the sheet. The dialog, its header and its close button are PlanRunModal's own. */
class TimingModal extends PlanRunModal {
  onOpen() {
    super.onOpen();
    /* This sheet's own hook: its footer sticks to the bottom edge, which the dialog's bottom padding would otherwise hold off. */
    this.modalEl.addClass('gv-tm-dialog');
  }
  onClose() {
    super.onClose();
    const done = this.opts.onClosed;
    if (typeof done === 'function') done();
  }
}

/* THE ONE WRITE of the five values as the new defaults (the shared guide* settings, every device on the vault). Called on an
   explicit tap only: Done on the pre-start screen, Apply with "Keep for next time" on in the player. */
function saveTimingDefaults(ctx, timing) {
  try {
    Object.assign(ctx.plugin.settings, T.settingsPatch(timing));
    ctx.settings = ctx.plugin.settings;
    Promise.resolve(ctx.plugin.saveSettings()).catch(e => console.error('gym-vault save timing', e));
  } catch (e) { console.error('gym-vault save timing', e); }
}

const secs = n => `${n}s`;
const plain = n => String(n);

/* opts:
     timing       {work, between, breaks, every, rest} the sheet opens on
     transitions  false when the Transitions switch is off: Between is then disabled, with the reason
     primary      the label of the primary button ("Done" | "Apply")
     note         a line under the title (the player says the workout is paused)
     keep         true to offer "Keep for next time" (the player)
     onCommit(timing, {keep})   the primary button; runs before the sheet closes
     onClosed()                 runs once when the sheet is gone, however it ended
   Returns the modal. */
function openTimingSheet(app, opts) {
  const o = opts || {};
  const state = { timing: T.normalizeTiming(o.timing), keep: false };
  const modal = new TimingModal(app, {
    title: 'Timing',
    onClosed: o.onClosed,
    build: m => buildBody(m, state, o),
  });
  modal.open();
  return modal;
}

function buildBody(modal, state, o) {
  const transitionsOn = o.transitions !== false;
  const refreshers = [];
  const root = el('div', { class: 'gv-tm-sheet' });

  if (o.note) root.append(el('p', { class: 'gv-tm-note' }, o.note));

  /* QUICK SET-UPS: they only fill Work and Between. One shows selected while the two values match it. */
  root.append(el('div', { class: 'gv-tm-kick' }, 'Quick set-ups'));
  const presets = el('div', { class: 'gv-segmented gv-tm-presets', role: 'radiogroup', 'aria-label': 'Quick set-ups' });
  const presetBtns = T.PRESETS.map(p => {
    const b = el('button', { class: 'gv-segmented-btn gv-tm-preset', type: 'button', role: 'radio', 'aria-checked': 'false' }, p.label);
    b.addEventListener('click', () => { state.timing = T.applyPreset(state.timing, p.id); refresh(); });
    presets.append(b);
    return [p, b];
  });
  root.append(presets);
  refreshers.push(() => {
    const on = T.selectedPreset(state.timing);
    for (const [p, b] of presetBtns) {
      const sel = p.id === on;
      b.setAttribute('aria-checked', sel ? 'true' : 'false');
      b.classList.toggle('on', sel);
    }
  });

  /* A row with a stepper: name and a line under it on the left, minus / value / plus on the right (44px targets, the value at the 20 token). */
  const stepRow = (field, name, sub, fmt, extra) => {
    const less = el('button', { class: 'gv-icon-btn gv-tm-btn', type: 'button', 'aria-label': `Less ${name.toLowerCase()}` }, ico('minus'));
    const more = el('button', { class: 'gv-icon-btn gv-tm-btn', type: 'button', 'aria-label': `More ${name.toLowerCase()}` }, ico('plus'));
    const value = el('div', { class: 'gv-tm-val', 'aria-live': 'polite' });
    const subEl = el('div', { class: 'gv-tm-sub' }, sub);
    const node = el('div', { class: 'gv-tm-row', 'data-field': field },
      el('div', { class: 'gv-tm-label' }, el('div', { class: 'gv-tm-name' }, name), subEl),
      el('div', { class: 'gv-tm-step' }, less, value, more));
    const move = dir => {
      if ((extra && extra.disabled && extra.disabled()) || !T.canStep(state.timing, field, dir)) return;
      state.timing = T.stepField(state.timing, field, dir);
      refresh();
    };
    less.addEventListener('click', () => move(-1));
    more.addEventListener('click', () => move(1));
    refreshers.push(() => {
      value.textContent = fmt(state.timing[field]);
      const off = !!(extra && extra.disabled && extra.disabled());
      less.disabled = off || !T.canStep(state.timing, field, -1);
      more.disabled = off || !T.canStep(state.timing, field, 1);
      node.classList.toggle('gv-tm-off', off);
      if (extra && extra.why) subEl.textContent = off ? extra.why : sub;
      if (extra && extra.shown) node.hidden = !extra.shown();
    });
    return node;
  };

  /* A row with a switch: the whole row is the target (role switch, keyboard included), the switch is only drawn. */
  const switchRow = (name, sub, get, set, cls) => {
    const sw = el('span', { class: 'gv-switch', 'aria-hidden': 'true' });
    const node = clickableCard({ class: `gv-tm-row gv-tm-switchrow${cls ? ` ${cls}` : ''}`, role: 'switch', 'aria-checked': 'false', 'aria-label': name },
      () => { set(!get()); refresh(); },
      el('div', { class: 'gv-tm-label' }, el('div', { class: 'gv-tm-name' }, name), el('div', { class: 'gv-tm-sub' }, sub)),
      sw);
    refreshers.push(() => {
      const on = !!get();
      node.setAttribute('aria-checked', on ? 'true' : 'false');
      sw.classList.toggle('on', on);
    });
    return node;
  };

  root.append(stepRow('work', 'Work', 'Each exercise, unless the plan writes a time', secs));
  root.append(stepRow('between', 'Between exercises', 'The breather that names the next one', secs, {
    disabled: () => !transitionsOn, why: 'Transitions are off',
  }));
  root.append(switchRow('Rest breaks', 'A longer pause now and then',
    () => state.timing.breaks, v => { state.timing = Object.assign({}, state.timing, { breaks: v }); }));
  const breaksOn = () => state.timing.breaks;
  root.append(stepRow('every', 'Rest after every', 'exercises', plain, { shown: breaksOn }));
  root.append(stepRow('rest', 'Rest length', 'seconds', secs, { shown: breaksOn }));

  /* The player's "Keep for next time" (off), then the foot: Reset and the primary button. */
  if (o.keep) {
    root.append(switchRow('Keep for next time', 'Off: only the rest of this workout',
      () => state.keep, v => { state.keep = v; }, 'gv-tm-keep'));
  }
  /* The foot stays at the bottom of the sheet while the rows scroll under it (styles: .gv-tm-foot is sticky), so the primary
     button is reachable on a short phone however many rows are showing. */
  const foot = el('div', { class: 'gv-tm-foot' });
  const reset = el('button', { class: 'gv-btn gv-btn-ghost gv-tm-reset', type: 'button' }, 'Reset');
  reset.addEventListener('click', () => { state.timing = T.resetTiming(); refresh(); });
  const primary = el('button', { class: 'gv-btn-go gv-tm-primary', type: 'button' }, o.primary || 'Done');
  primary.addEventListener('click', () => {
    try { if (o.onCommit) o.onCommit(T.normalizeTiming(state.timing), { keep: state.keep }); }
    finally { modal.close(); }
  });
  foot.append(el('div', { class: 'gv-tm-btnrow' }, reset, primary));
  root.append(foot);

  function refresh() { for (const fn of refreshers) fn(); }
  refresh();
  return root;
}

module.exports = { openTimingSheet, saveTimingDefaults, TimingModal };
