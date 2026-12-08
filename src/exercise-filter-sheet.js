'use strict';
/* THE EXERCISE LIBRARY'S FILTER SHEET (refinement L3, Dec 2026).

   One bottom sheet (an Obsidian Modal wearing .gv-sheet) holds every filter the page has. Four groups, always in this
   order: Type (the four types), Focus (the twelve muscles), Kit (a tile per equipment key, with its icon, plus Other),
   Counted in (reps, time, weight, distance). Choices work on a DRAFT: Apply hands the draft to the page, and leaving
   any other way (the close button, Escape, a tap outside) changes nothing. The rules (OR within a group, AND across
   groups, the wording, the count) are exercise-filter.js's; this file only draws and wires them.

   The header and the Apply button show the live count of what the draft would show ("Show 12 exercises"), counted
   over the library AND the page's current search text, so the number is exactly what Apply will draw. */

const { Modal } = require('obsidian');
const { el, ico, focusOpener, restoreFocus } = require('./dom');
const { wearApp } = require('./modals');
const F = require('./exercise-filter');

/* The icon of each kit tile. equipment.js carries labels but no icons, so these are chosen here, from names this plugin
   already draws (dumbbell, user, infinity) or that Obsidian's bundled lucide set holds (grip-horizontal, weight, box,
   rectangle-horizontal, ellipsis: checked against Obsidian 1.15's obsidian.asar). */
const KIT_ICONS = {
  bar: 'grip-horizontal',
  bodyweight: 'user',
  dumbbells: 'dumbbell',
  kettlebell: 'weight',
  box: 'box',
  band: 'infinity',
  bench: 'rectangle-horizontal',
  other: 'ellipsis',
};

class ExerciseFilterSheet extends Modal {
  /* opts: { filters, q, exercises: () => list, onApply(filters), returnFocus? } */
  constructor(app, opts) {
    super(app);
    this.o = opts;
    this.draft = F.tidy(opts.filters);
    this.buttons = [];
  }

  onOpen() {
    this.opener = focusOpener(this.o.returnFocus);
    this.modalEl.addClass('gv-modal');
    this.modalEl.addClass('gv-sheet');
    this.modalEl.addClass('gv-sheet-filters');
    wearApp(this.modalEl);
    this.modalEl.setAttribute('role', 'dialog');
    this.modalEl.setAttribute('aria-modal', 'true');
    this.modalEl.setAttribute('aria-label', 'Filter exercises');
    const c = this.contentEl;
    c.empty();

    const close = el('button', { class: 'gv-icon-btn gv-sheet-x', type: 'button', 'aria-label': 'Close without applying' }, ico('x'));
    close.addEventListener('click', () => this.close());
    this.kickerEl = el('span', { class: 'gv-sheet-kicker' });
    this.headingEl = el('h2', { class: 'gv-sheet-name' });
    c.append(
      el('div', { class: 'gv-sheet-grab', 'aria-hidden': 'true' }),
      el('div', { class: 'gv-sheet-head' }, close, el('div', { class: 'gv-sheet-title' }, this.kickerEl, this.headingEl)));

    const body = el('div', { class: 'gv-sheet-body' });
    for (const g of F.GROUPS) body.append(this.section(g));
    c.append(body);

    this.clearBtn = el('button', { class: 'gv-btn gv-btn-ghost gv-sheet-clear', type: 'button' }, el('span', {}, 'Clear all'));
    this.clearBtn.addEventListener('click', () => { this.draft = F.emptyFilters(); this.paint(); });
    this.applyBtn = el('button', { class: 'gv-btn gv-sheet-primary', type: 'button' }, el('span', {}));
    this.applyBtn.addEventListener('click', () => { this.close(); this.o.onApply(F.tidy(this.draft)); });
    c.append(el('div', { class: 'gv-sheet-foot' }, this.clearBtn, this.applyBtn));
    this.paint();
  }

  section(group) {
    const kit = group.key === 'kit';
    const wrap = el('div', { class: `gv-sheet-sec gv-sheet-sec-${group.key}` });
    const label = el('div', { class: 'gv-sheet-lab', id: `gv-fs-${group.key}` }, group.label);
    wrap.append(label);
    const grid = el('div', { class: kit ? 'gv-sheet-tiles' : 'gv-sheet-chips', role: 'group', 'aria-labelledby': `gv-fs-${group.key}` });
    for (const opt of F.OPTIONS[group.key]()) {
      const b = el('button', {
        class: kit ? 'gv-chip gv-ftile' : 'gv-chip gv-fchip', type: 'button', 'aria-pressed': 'false', 'data-group': group.key, 'data-key': opt.key,
      });
      if (kit) b.append(ico(KIT_ICONS[opt.key] || 'ellipsis'));
      b.append(el('span', { class: 'gv-fchip-label' }, opt.label));
      b.addEventListener('click', () => {
        this.draft = F.toggleValue(this.draft, group.key, opt.key);
        this.paint();
      });
      this.buttons.push({ b, group: group.key, key: opt.key });
      grid.append(b);
    }
    wrap.append(grid);
    return wrap;
  }

  /* Everything that depends on the draft: which buttons are on (with a tick, so colour is never the only signal), the
     header, and the Apply label. */
  paint() {
    for (const { b, group, key } of this.buttons) {
      const on = this.draft[group].includes(key);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) b.classList.add('on'); else b.classList.remove('on');
      const tick = b.querySelector ? b.querySelector('.gv-fchip-tick') : null;
      if (on && !tick) b.append(el('span', { class: 'gv-fchip-tick', 'aria-hidden': 'true' }, ico('check')));
      else if (!on && tick) b.removeChild(tick);
    }
    const all = this.o.exercises() || [];
    const shown = F.listModel(all, this.draft, this.o.q).shown;
    const n = F.activeCount(this.draft);
    this.kickerEl.textContent = n ? `Filters · ${n} on` : 'Filters';
    this.headingEl.textContent = F.countLine(shown, all.length);
    this.applyBtn.firstChild.textContent = F.applyLabel(shown);
    this.clearBtn.disabled = n === 0;
    this.clearBtn.setAttribute('aria-disabled', n === 0 ? 'true' : 'false');
  }

  onClose() {
    restoreFocus(this.modalEl, this.opener);
    this.contentEl.empty();
  }
}

function openFilterSheet(app, opts) { const m = new ExerciseFilterSheet(app, opts); m.open(); return m; }

module.exports = { ExerciseFilterSheet, openFilterSheet, KIT_ICONS };
