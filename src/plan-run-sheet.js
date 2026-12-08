'use strict';
/* "HOW THIS PLAN RUNS" — the plan page's one sheet (refinement L4, Dec 2026).

   The Active switch and the role picker used to sit above the day list of every plan page, and a dropdown and a switch
   were repeated on every card of the Plans list. They now live here, one tap from a compact row under the plan's title.

   This module is only the dialog. WHAT IS IN IT, and every write it makes, are page-plans.js's own: `build(modal)` returns
   the body (planControls: the Active switch and the three role rows), whose handlers call the very same setPlanOn and
   changeRole the inline controls called. The body is built again after a write (the page behind the sheet has been
   reloaded, so the plan record it was built from is gone); `redraw()` is how page-plans asks for that.

   It is an Obsidian Modal dressed as a bottom sheet: the container gets .gv-sheet-host (aligns it to the bottom of the
   pane) and the dialog .gv-sheet (full width, rounded on top, clear of the home indicator). It wears the live app's skin
   and accent through modals.wearApp, like the workout picker. */

const { Modal } = require('obsidian');
const { wearApp } = require('./modals');

class PlanRunModal extends Modal {
  /* opts.title: the heading; opts.build(modal): the body's DOM node. */
  constructor(app, opts) {
    super(app);
    this.opts = opts || {};
  }
  onOpen() {
    this.modalEl.addClass('gv-modal');
    this.modalEl.addClass('gv-sheet');
    this.modalEl.addClass('gv-sheet-plan');
    wearApp(this.modalEl);
    if (this.containerEl && typeof this.containerEl.addClass === 'function') this.containerEl.addClass('gv-sheet-host');
    this.titleEl.setText(this.opts.title || 'How this plan runs');
    this.redraw();
  }
  /* Replace the body with a freshly built one. A no-op once the sheet is closed. */
  redraw() {
    if (this.closed || !this.contentEl) return;
    this.contentEl.empty();
    this.contentEl.append(this.opts.build(this));
  }
  onClose() {
    this.closed = true;
    if (this.containerEl && typeof this.containerEl.removeClass === 'function') this.containerEl.removeClass('gv-sheet-host');
    this.contentEl.empty();
  }
}

module.exports = { PlanRunModal };
