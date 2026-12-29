'use strict';
/* QUICK PREVIEW OF AN EXERCISE, from a tap on its picture in the library list (refinement L3, Dec 2026).

   A bottom sheet (an Obsidian Modal wearing .gv-sheet, the way the filter sheet does) so the list, its scroll
   position and the search stay exactly where they were underneath. It shows:
     - its moving clip and nothing else, when it has one (exercise-clip-ui.js; never for an exercise with the user's own
       picture, exercise-clips.js clipFor). Its photos only when the clip cannot be had. With a Muscle Map too (Pull-ups,
     Push-ups), a button to the map and back;
     - otherwise the exercise's pictures, the first two frames side by side (start and finish) when it has them;
     - otherwise its Muscle Map, when the exercise is one of the moves the plugin can draw;
     - otherwise a plain "No pictures yet";
   the name, the one grey line the row shows, and ONE button, "Open exercise", that goes to the exercise page (where
   Edit, Note, the bests and the how-to live). Nothing here writes anything.

   The Muscle Map is mounted when the sheet opens and stopped when it closes, so a closed sheet never leaves the
   animation clock running. Photos are not auto-played, and the clip and the map ask autoPlayMedia, so reduced motion is respected. */

const { Modal } = require('obsidian');
const { el, ico, clear, focusOpener, restoreFocus } = require('./dom');
const { wearApp } = require('./modals');
const thumb = require('./exercise-thumb');

const TAG_LABEL = { start: 'Start', finish: 'Finish' };
const frameCaption = tag => TAG_LABEL[tag] || `View ${tag}`;

class ExercisePreviewSheet extends Modal {
  /* opts: { ctx, ex, line, onOpenExercise, returnFocus?, resolve? } */
  constructor(app, opts) {
    super(app);
    this.o = opts;
    this.stopMap = null;
  }

  onOpen() {
    const { ex, line } = this.o;
    this.opener = focusOpener(this.o.returnFocus);
    this.modalEl.addClass('gv-modal');
    this.modalEl.addClass('gv-sheet');
    this.modalEl.addClass('gv-sheet-preview');
    wearApp(this.modalEl);
    this.modalEl.setAttribute('role', 'dialog');
    this.modalEl.setAttribute('aria-modal', 'true');
    this.modalEl.setAttribute('aria-label', `${ex.name}, preview`);
    const c = this.contentEl;
    c.empty();

    const close = el('button', { class: 'gv-icon-btn gv-sheet-x', type: 'button', 'aria-label': 'Close preview' }, ico('x'));
    close.addEventListener('click', () => this.close());
    c.append(
      el('div', { class: 'gv-sheet-grab', 'aria-hidden': 'true' }),
      el('div', { class: 'gv-sheet-head' },
        close,
        el('div', { class: 'gv-sheet-title' },
          el('span', { class: 'gv-sheet-kicker' }, line || ''),
          el('h2', { class: 'gv-sheet-name' }, ex.name))));

    const body = el('div', { class: 'gv-sheet-body gv-pv-body' });
    c.append(body);
    this.fill(body);

    const open = el('button', { class: 'gv-btn gv-sheet-primary', type: 'button' }, el('span', {}, 'Open exercise'));
    open.addEventListener('click', () => {
      this.close();
      this.o.onOpenExercise();
    });
    c.append(el('div', { class: 'gv-sheet-foot' }, open));
  }

  fill(body) {
    const { ctx, ex, resolve } = this.o;
    const frames = thumb.frames(ctx, ex, resolve).slice(0, 2);
    if (this.showClip(body, frames)) return;
    if (frames.length) {
      const row = el('div', { class: 'gv-pv-frames' });
      let alive = frames.length;
      for (const f of frames) {
        const img = el('img', { class: 'gv-pv-img', alt: `${ex.name}, ${f.tag === 'finish' ? 'finish position' : f.tag === 'start' ? 'start position' : `view ${f.tag}`}`, decoding: 'async', src: f.src });
        const fig = el('figure', { class: 'gv-pv-frame' }, img, el('figcaption', {}, frameCaption(f.tag)));
        /* A dead link or an offline frame drops quietly; one line when none is left. */
        img.addEventListener('error', () => {
          if (fig.parentNode) fig.parentNode.removeChild(fig);
          if (--alive <= 0 && row.parentNode) row.replaceWith(el('p', { class: 'gv-pv-none' }, 'Pictures unavailable offline.'));
        });
        row.append(fig);
      }
      body.append(row);
      return;
    }
    if (this.mountMap(body)) return;
    body.append(el('p', { class: 'gv-pv-none' }, 'No pictures yet.'));
  }

  /* The Muscle Map for an exercise the plugin can draw; false when it cannot, or when drawing it throws. Required at
     call time: the map module reads the canvas and the host, which a list that never opens a preview must not load. */
  mountMap(body) {
    const { ctx, ex } = this.o;
    try {
      const { mountMuscleMap, canDraw } = require('./muscle-map');
      const lib = require('./motion-library');
      const { autoPlayMedia } = require('./media-cycle');
      const { prefersReducedMotion } = require('./confetti');
      if (!canDraw()) return false;
      const motion = lib.motionFor(ex);
      if (!motion) return false;
      const host = el('div', { class: 'gv-card gv-mm-card gv-pv-map' });
      body.append(host);
      const prefs = lib.visualPrefs(ctx.settings);
      this.stopMap = mountMuscleMap(host, {
        ex, motion, detail: prefs.detail, body: prefs.body, steps: lib.noteSteps(ex.body), slot: 'preview',
        onDetail: d => lib.rememberDetail(ctx, d),
        autoPlay: autoPlayMedia(ctx.settings || {}, prefersReducedMotion()),
      });
      return true;
    } catch (e) {
      console.error('gym-vault preview muscle map', e);
      this.stopMap = null;
      return false;
    }
  }

  /* The clip, with its button to the Muscle Map when there is one; false when there is no clip to show. Required at call
     time, as the map is. */
  showClip(body, frames) {
    try {
      const ui = require('./exercise-clip-ui'), { ctx, ex } = this.o;
      const { canDraw } = require('./muscle-map'), map = canDraw() && require('./motion-library').motionFor(ex);
      this.stopMap = ui.previewClip(ctx, ex, body, frames, map ? () => this.swap(body, () => this.mountMap(body)) : null);
      if (!this.stopMap) return false;
      if (map) body.append(this.switchTo(ui, 'map', body, frames));
      return true;
    } catch (e) { console.error('gym-vault preview clip', e); return false; }
  }

  switchTo(ui, to, body, frames) {
    return ui.switchButton(to, () => {
      this.swap(body, () => {
        if (to === 'clip') { if (!this.showClip(body, frames)) this.fill(body); }
        else if (this.mountMap(body) && ui.clipToShow(this.o.ctx, this.o.ex)) body.append(this.switchTo(ui, 'clip', body, frames));
      });
      (body.querySelector('.gv-clip-switch') || this.modalEl).focus();
    });
  }

  /* Stops what is showing and draws `draw()` in its place. */
  swap(body, draw) {
    this.stop();
    clear(body);
    draw();
  }

  stop() {
    if (this.stopMap) { try { this.stopMap(); } catch (e) { console.error('gym-vault preview map stop', e); } this.stopMap = null; }
  }

  onClose() {
    this.stop();
    restoreFocus(this.modalEl, this.opener);
    this.contentEl.empty();
  }
}

function openPreview(app, opts) { const m = new ExercisePreviewSheet(app, opts); m.open(); return m; }

module.exports = { ExercisePreviewSheet, openPreview, frameCaption };
