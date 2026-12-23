'use strict';
/* The workspace view hosting the gym app. */

const { ItemView, Notice } = require('obsidian');
const { VIEW_TYPE } = require('./constants');
const { mountApp } = require('./controller');

class GymView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
  }
  getViewType() { return VIEW_TYPE; }
  getDisplayText() { return 'Gym'; }
  getIcon() { return 'dumbbell'; }

  async onOpen() {
    this.appCtl = mountApp(this);
    await this.appCtl.start();
    this.setupKeyboardViewport();
  }

  /* THE PHONE'S KEYBOARD. The root carries `gv-kb` while it is up; under that class the stylesheet hides the bottom tab
     bar (Apex and Lock In) and keeps no room for Obsidian's own bar, so the page runs down to the keyboard. The class is
     owned HERE (the page's own gv-focus is cleared on every re-render and must not be confused with it).

     A keyboard shows itself in one of two ways, and both are needed:
     1. It COVERS the page: the visual viewport gets shorter and window.innerHeight does not. The root is then cut to
        the visible height, so the focused field can scroll into view.
     2. The web view itself SHRINKS (Ruan's iPhone, 23 Dec 2026), or Obsidian shortens its own pane: innerHeight and the
        visual viewport stay equal, so 1 sees nothing. The pane already has the right height; only the news is missing,
        and the app gives it on window, in the keyboard events Obsidian's own bottom bar goes by. They are about the
        whole app, so they count only while a field in here has the focus. At 100px or less it is the short bar iOS shows
        over a hardware keyboard (Obsidian draws the same line). */
  setupKeyboardViewport() {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = this.contentEl;
    const KB_MIN = 120;
    const KB_EVENT_MIN = 100;
    let announced = false;   // the app says a keyboard is on the screen
    let left = false;        // the focus has gone from a field in here to none
    let closed = false;
    const field = () => {
      const a = document.activeElement;
      return a && root.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) ? a : null;
    };
    /* `moved`: the room changed, so the focused field may be out of sight. */
    const adjust = moved => {
      if (closed) return;
      const covered = window.innerHeight - (vv.height + vv.offsetTop) > KB_MIN;
      if (covered) {
        const h = (vv.offsetTop + vv.height) - root.getBoundingClientRect().top;
        if (h > 120) root.style.height = `${h}px`;
      } else {
        root.style.height = '';
      }
      const up = !left && (covered || (announced && !!field()));
      const opened = up && !root.classList.contains('gv-kb');
      if (up) root.classList.add('gv-kb'); else root.classList.remove('gv-kb');
      if (!up || !(moved || opened)) return;
      window.setTimeout(() => {
        const a = closed ? null : field();
        /* What a search finds is under its box, so the box goes to the top. */
        if (a) a.scrollIntoView({ block: a.type === 'search' ? 'start' : 'center' });
      }, 60);
    };
    this.registerDomEvent(vv, 'resize', () => adjust(true));
    this.registerDomEvent(vv, 'scroll', () => adjust(true));
    const show = e => {
      announced = e.keyboardHeight === undefined ? !e.hasPhysicalKeyboard : e.keyboardHeight > KB_EVENT_MIN;
      adjust(e.type === 'keyboardDidShow');
    };
    const hide = () => { announced = false; adjust(false); };
    this.registerDomEvent(window, 'keyboardWillShow', show);
    this.registerDomEvent(window, 'keyboardDidShow', show);
    this.registerDomEvent(window, 'keyboardWillHide', hide);
    this.registerDomEvent(window, 'keyboardDidHide', hide);
    this.registerDomEvent(root, 'focusin', () => { left = false; adjust(false); });
    /* Between two fields nothing has the focus for a moment: look again once it has landed. */
    this.registerDomEvent(root, 'focusout', () => { window.setTimeout(() => { left = !field(); adjust(false); }, 0); });
    this.teardownKeyboardViewport = () => {
      closed = true;
      root.style.height = '';
      root.classList.remove('gv-kb');
    };
  }

  async onClose() {
    if (this.teardownKeyboardViewport) this.teardownKeyboardViewport();
    if (this.appCtl) {
      /* The session is written to the device first, so the notice can say what
         actually became of it: "kept" only when the device took it. A closed
         view with nothing logged yet has nothing to say. */
      const kept = this.appCtl.keepDraft();
      if (kept === 'kept') {
        new Notice('Gym: the view closed mid-workout — your session is kept on this device and offered back when Gym reopens.', 8000);
      } else if (kept === 'lost') {
        new Notice('Gym: the view closed mid-workout and this device could not hold on to it — that session was not saved.', 8000);
      }
      this.appCtl.stop();
    }
  }
}

module.exports = { GymView };
