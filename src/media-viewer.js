'use strict';
const { QUIET_CLASS, quietMotionOn } = require('./quiet-motion');
/* The full-screen look at an exercise's frames.

   Why it exists: on the live set the exercise media is a 72px thumbnail (Apex,
   Lock In) or a ~190px frame (Floor, Editorial), and on the exercise page the
   frames are small tiles. Neither could be enlarged, so the form you came to
   check was too small to read. Tapping any of them opens this instead.

   It is an Obsidian Modal so it gets the host's back gesture, Escape and focus
   handling on desktop and mobile, and it wears the user's skin the same way the
   rep counter does (rep-counter-modal.js): the modalEl carries .gv-app plus the
   skin/accent classes, which is what brings the --gv-* tokens and the shared
   button styling into a node Obsidian appends to <body>.

   WHAT IT DELIBERATELY DOES NOT SHARE with the live set: its timer. The session
   keeps its own thumbnail cycle in sess.mediaCycleTimer; this one is the
   viewer's, started on open and cleared on close, so a hold, a rest or a circuit
   running underneath is never touched and opening the viewer twice never stacks
   two of anything. Frame order, skipping and the swipe rule are pure functions in
   media-cycle.js, tested without a browser.

   THE MUSCLE MAP (muscle-map.js) is the other thing this can show. An exercise
   with a motion opens here on its map, large, with the Basic/Detailed switch the
   map carries, and a "Photos" button in the bar that switches the same dialog to
   the original photos (and back). One modal, two pictures of the same exercise;
   the Play / Pause and previous / next controls act on whichever is showing (for
   the map, previous / next step its resting poses). The map's own animation loop
   starts on open and stops on close or on switching away, and while it is open
   every other map (the live set's thumbnail under this dialog) pauses.

   A MOVING CLIP (exercise-clip-player.js) takes the map's place for an exercise
   that has one: the same switch, called "Movement", and the same controls, which
   step its frames. It stays on the photos' dark mat and is always the dark clip.
   Until it can be drawn the mat is empty: no photo shows unless "Photos" is
   tapped, or the clip cannot be had, and then this is the photo viewer.

   PINCH ZOOM: nothing here implements it. The stage declares
   `touch-action: pan-y pinch-zoom` (styles.css) so the browser's own zoom is not
   blocked while a horizontal swipe still reaches us as pointer events, and a
   second finger cancels the swipe in progress. Whether a given host honours
   page zoom at all is the host's decision. */

const { Modal } = require('obsidian');
const { el, ico, clear } = require('./dom');
const { skinClasses } = require('./constants');
const { mountMuscleMap, holdMuscleMaps } = require('./muscle-map');
const { mountClip, holdClips } = require('./exercise-clip-player');
const { visualPrefs, noteSteps } = require('./motion-library');
const { prefersReducedMotion } = require('./confetti');
const { nextFrameIndex, prevFrameIndex, firstFrameIndex, framePosition, frameLabel, swipeDirection, autoPlayMedia, MEDIA_CYCLE_MS, PHOTO_WAIT_MS } = require('./media-cycle');

/* The one open viewer, so a second open closes the first instead of stacking a
   second dialog and a second timer under it. */
let active = null;

class MediaViewerModal extends Modal {
  /* opts: { name, frames: [{src, tag}], startIndex, skin, accent, settings,
     returnFocus, cycleMs, muscleMap, clip, start, behind }. `settings` is the plugin's, read
     for `animateMedia` (autoPlayMedia) and the map's body and detail.
     returnFocus is the element focus goes back to on close (default: whatever
     had focus when this was opened).
     muscleMap: { ex, motion, steps, startMs, onDetail } puts the exercise's
     Muscle Map in the dialog; `start: 'photos'` opens on the photos instead of
     the map (the exercise page's "Photos" link).
     clip: { plugin, clip } puts its moving clip there instead of a map. With
     both, the clip comes first and a button switches between the two
     (`behind: 'muscle'`: the map comes first, also behind the photos). */
  constructor(app, opts) {
    super(app);
    opts = opts || {};
    this.name = opts.name || '';
    this.frames = (opts.frames || []).filter(f => f && f.src);
    this.skin = opts.skin || 'apex';
    this.accent = opts.accent || 'lime';
    this.settings = opts.settings || {};
    this.cycleMs = opts.cycleMs || MEDIA_CYCLE_MS;
    this.startIndex = opts.startIndex;
    this.muscle = opts.muscleMap && opts.muscleMap.motion ? opts.muscleMap : null;
    this.clip = opts.clip || null;
    this.map = (opts.behind === 'muscle' && this.muscle) || this.clip || this.muscle;
    this.isClip = !!this.map && this.map === this.clip;
    /* Which picture is showing. No photos at all means the map, and no map the photos. */
    this.mode = this.map && (opts.start !== 'photos' || !this.frames.length) ? 'map' : 'photos';
    this.mapStop = null;
    this.failed = new Set();
    this.loaded = new Set();  // the photos that have arrived
    this.stalled = false;     // photos in place of a clip, and none has in PHOTO_WAIT_MS
    this._late = null;
    this.index = 0;
    this.playing = false;
    this.closed = false;
    this._timer = null;
    this._returnFocus = opts.returnFocus || (typeof document !== 'undefined' ? document.activeElement : null) || null;
  }

  onOpen() {
    const modalEl = this.modalEl;
    modalEl.addClass('gv-app');
    modalEl.addClass('gv-mv-modal');
    for (const cls of skinClasses(this.skin)) modalEl.addClass(cls);
    modalEl.addClass(`gv-accent-${this.accent}`);
    if (quietMotionOn(this.settings)) modalEl.addClass(QUIET_CLASS);
    modalEl.setAttribute('role', 'dialog');
    modalEl.setAttribute('aria-modal', 'true');
    modalEl.setAttribute('aria-label', this.name || 'Exercise images');
    modalEl.setAttribute('tabindex', '-1');
    this.contentEl.addClass('gv-mv');

    const closeBtn = el('button', { class: 'gv-icon-btn gv-mv-close', type: 'button', 'aria-label': 'Close' }, ico('x'));
    closeBtn.addEventListener('click', () => this.close());
    /* "Photos" in the map, "Muscle map" in the photos; only when there is
       something to switch to. */
    this.modeBtn = this.map && this.frames.length
      ? el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small gv-mv-mode', type: 'button' }) : null;
    if (this.modeBtn) this.modeBtn.addEventListener('click', () => this._setMode(this.mode === 'map' ? 'photos' : 'map'));
    this.swapBtn = this.muscle && this.clip
      ? el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small gv-mv-mode gv-clip-switch', type: 'button' }) : null;
    if (this.swapBtn) this.swapBtn.addEventListener('click', () => this._swapPicture());
    this.closeBtn = closeBtn;
    this._hasClip = !!this.clip;   // and stays so if it fails: the bar has to settle again
    this.titleEl = el('h2', { class: 'gv-display gv-mv-title' }, this.name);
    const bar = this.bar = el('div', { class: 'gv-mv-bar' }, this.titleEl, this.swapBtn || '', this.modeBtn || '', closeBtn);

    this.stage = el('div', { class: 'gv-mv-stage' });
    this.mapHost = this.map ? el('div', { class: 'gv-mv-map' }) : null;
    if (this.mapHost) this.stage.append(this.mapHost);
    this.imgs = this.frames.map((f, i) => {
      const img = el('img', { class: 'gv-mv-img', src: f.src, alt: `${this.name} — ${frameLabel(this.frames, i)}`, draggable: 'false' });
      img.addEventListener('error', () => this._frameFailed(i));
      img.addEventListener('load', () => this._frameLoaded(i));
      this.stage.append(img);
      return img;
    });
    this._wireSwipe(this.stage);

    this.tagEl = el('span', { class: 'gv-mv-tag' });
    this.posEl = el('span', { class: 'gv-mv-pos' });
    this.captionEl = el('div', { class: 'gv-mv-caption', 'aria-live': 'polite', 'aria-atomic': 'true' }, this.tagEl, this.posEl);

    this.prevBtn = el('button', { class: 'gv-icon-btn gv-mv-step', type: 'button', 'aria-label': 'Previous frame' }, ico('chevron-left'));
    this.nextBtn = el('button', { class: 'gv-icon-btn gv-mv-step', type: 'button', 'aria-label': 'Next frame' }, ico('chevron-right'));
    this.playBtn = el('button', { class: 'gv-btn gv-btn-ghost gv-mv-play', type: 'button' });
    this.prevBtn.addEventListener('click', () => this._step('prev'));
    this.nextBtn.addEventListener('click', () => this._step('next'));
    this.playBtn.addEventListener('click', () => this._setPlaying(!this._isPlaying()));
    const controls = el('div', { class: 'gv-mv-controls' }, this.prevBtn, this.playBtn, this.nextBtn);

    this.contentEl.append(bar, this.stage, this.captionEl, controls);

    modalEl.addEventListener('keydown', e => {
      if (e.key === 'Escape') { if (e.preventDefault) e.preventDefault(); this.close(); }
      else if (e.key === 'ArrowRight') { if (e.preventDefault) e.preventDefault(); this._step('next'); }
      else if (e.key === 'ArrowLeft') { if (e.preventDefault) e.preventDefault(); this._step('prev'); }
    });
    /* Obsidian closes on a backdrop press itself; this is the same rule written
       down, so it holds if the host ever stops doing it and so it can be tested.
       close() twice is harmless (onClose is guarded). */
    if (this.containerEl && this.containerEl.addEventListener) {
      this.containerEl.addEventListener('click', e => {
        const t = e.target;
        if (t === this.containerEl || (t && t.classList && t.classList.contains('modal-bg'))) this.close();
      });
    }

    const first = firstFrameIndex(this.frames.length, this.failed, this.startIndex);
    this.index = first === null ? 0 : first;
    this._show(this.index);
    /* Opens paused under reduced motion or with Settings -> "Animate exercise
       images" off (autoPlayMedia); the Play button is still the user's to press
       for this viewing, and does not change the setting. */
    /* Both kinds of picture: whatever moves under this dialog rests until it closes, whichever of them it is showing. */
    this._release = this.swapBtn ? [holdClips(), holdMuscleMaps()] : [];
    this._enter(this.mode);
    /* The name's room changes with the screen's width and once the skin's font has arrived. */
    this._onResize = () => this._fitBar();
    window.addEventListener('resize', this._onResize);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(this._onResize);
    modalEl.focus();
  }

  /* A clip's name is never cut off: the picture buttons move to a second row (the close button stays beside the name, and
     moves there in the page's order too, so the keys follow what is seen), and a name still too wide takes two lines. */
  _fitBar() {
    const { bar, titleEl: title, closeBtn } = this;
    if (this.closed || !this._hasClip || !bar) return;   // without a clip the bar is as it always was
    const held = document.activeElement === closeBtn;
    /* Not scrollWidth against clientWidth: both are whole pixels, and a fraction over already draws the ellipsis. */
    const cut = () => {
      const text = document.createRange();
      text.selectNodeContents(title);
      return text.getBoundingClientRect().width > title.getBoundingClientRect().width + 0.01;
    };
    bar.classList.remove('gv-mv-bar-stack');
    bar.classList.remove('gv-mv-bar-wrap');
    bar.append(closeBtn);
    if (cut() && bar.querySelector('.gv-mv-mode')) {
      bar.classList.add('gv-mv-bar-stack');
      bar.insertBefore(closeBtn, title.nextSibling);
    }
    if (cut()) bar.classList.add('gv-mv-bar-wrap');
    if (held) closeBtn.focus();
  }

  onClose() {
    if (this.closed) return;
    this.closed = true;
    this._stopTimer();
    window.clearTimeout(this._late);
    this._stopMap();
    for (const release of this._release || []) release();
    if (this._onResize) window.removeEventListener('resize', this._onResize);
    if (active === this) active = null;
    this.contentEl.empty();
    const back = this._returnFocus;
    this._returnFocus = null;
    if (back && back.isConnected && typeof back.focus === 'function') back.focus();
  }

  _live() { return this.frames.length - this.failed.size; }

  /* ---- the two pictures ---- */

  /* Show `mode`, from scratch: the other one is stopped, the clock the user
     last chose does not carry over (each opens as the settings say). */
  _enter(mode) {
    this.mode = mode;
    this._stopTimer();
    this._stopMap();
    if (this.mapHost) clear(this.mapHost);
    this.playing = false;
    this.stage.classList.toggle('gv-mv-is-clip', mode === 'map' && this.isClip);
    this.stage.classList.toggle('gv-mv-is-map', mode === 'map' && !this.isClip);
    if (mode === 'map' && this.isClip) {
      this._startClip();
    } else if (mode === 'map') {
      if (!this._startMap()) { this.mode = 'photos'; this.stage.classList.remove('gv-mv-is-map'); }
    }
    window.clearTimeout(this._late);
    this.stalled = false;
    if (this.isClip && this.mode === 'photos') this._late = window.setTimeout(() => this._photosLate(), PHOTO_WAIT_MS);
    if (this.mode === 'photos') this._setPlaying(autoPlayMedia(this.settings, prefersReducedMotion()));
    else this._sync();
  }

  _setMode(mode) {
    if (this.closed || mode === this.mode) return;
    this._enter(mode);
  }

  /* Clip to muscle map, or back. */
  _swapPicture() {
    if (this.closed) return;
    this.map = this.isClip ? this.muscle : this.clip;
    this.isClip = this.map === this.clip;
    this._enter('map');
  }

  /* A button that goes would take the keys with it. */
  _drop(btn) {
    if (!btn) return;
    if (document.activeElement === btn) this.modalEl.focus();
    btn.remove();
  }

  /* A map that cannot build (any exception) leaves the photos, and the dialog
     still works: a visual must never cost the user the check they came for. */
  _startMap() {
    const m = this.map, prefs = visualPrefs(this.settings);
    clear(this.mapHost);
    try {
      this.mapStop = mountMuscleMap(this.mapHost, {
        ex: m.ex, motion: m.motion, detail: prefs.detail, body: prefs.body,
        steps: m.steps || noteSteps(m.ex && m.ex.body), clock: { t: Number.isFinite(m.startMs) ? m.startMs : 0 },
        autoPlay: autoPlayMedia(this.settings, prefersReducedMotion()), exclusive: true,
        onDetail: d => { if (typeof m.onDetail === 'function') m.onDetail(d); },
      });
      return true;
    } catch (e) {
      console.error('gym-vault muscle map', e);
      this.mapStop = null;
      clear(this.mapHost);
      return false;
    }
  }

  _startClip() {
    this.mapStop = mountClip(this.mapHost, {
      plugin: this.map.plugin, clip: this.map.clip, name: this.name, theme: 'dark', exclusive: true,
      autoPlay: autoPlayMedia(this.settings, prefersReducedMotion()),
      onReady: () => this._sync(),
      onFail: () => this._clipFailed(),
    });
  }

  /* The clip is on its way: there is nothing to play or step yet. */
  _loading() { return this.isClip && !!this.mapStop && !this.mapStop.isReady(); }

  /* No clip after all: the muscle map where there is one, else the photos, with nothing to switch to; or the line that
     says so. */
  _clipFailed() {
    if (this.closed) return;
    this._drop(this.swapBtn); this.swapBtn = this.clip = null;
    if (this.muscle) { this.map = this.muscle; this.isClip = false; this._enter('map'); return; }
    this._drop(this.modeBtn); this.modeBtn = null;
    this._enter('photos');
  }

  /* The line for "nothing to show": on the photos, with none left or none arriving. */
  _syncMissing() {
    const none = this.mode === 'photos' && (this._live() <= 0 || this.stalled);
    if (none === !!this.missing) return;
    this.stage.classList.toggle('gv-mv-stage-empty', none);
    if (none) {
      this.missing = el('div', { class: 'gv-mv-missing' }, ico('dumbbell'), el('span', {}, 'Images unavailable offline'));
      this.stage.append(this.missing);
    } else { this.missing.remove(); this.missing = null; }
  }

  _stopMap() {
    if (this.mapStop) { const stop = this.mapStop; this.mapStop = null; stop(); }
  }

  _stopTimer() {
    if (this._timer !== null) { window.clearInterval(this._timer); this._timer = null; }
  }

  /* Is the thing on screen animating? The photos' timer, or the map's loop. */
  _isPlaying() { return this.mode === 'map' ? !!(this.mapStop && this.mapStop.isPlaying()) : this.playing; }

  _setPlaying(on) {
    if (this.mode === 'map') {
      if (this.mapStop) this.mapStop.setPlaying(!!on);
      this._sync();
      return;
    }
    this._stopTimer();
    this.playing = !!on && this._live() >= 2;
    if (this.playing) this._timer = window.setInterval(() => this._tick(), this.cycleMs);
    this._sync();
  }

  _tick() {
    const next = nextFrameIndex(this.frames.length, this.failed, this.index);
    if (next !== null && next !== this.index) this._show(next);
  }

  _show(i) {
    this.index = i;
    this.imgs.forEach((img, k) => img.classList.toggle('gv-mv-on', k === i));
    this._sync();
  }

  /* A step the user asked for pauses the animation: they stopped to look. */
  _step(dir) {
    if (this.closed) return;
    if (this.mode === 'map') {
      if (this.mapStop && !this._loading()) this.mapStop.step(dir === 'prev' ? -1 : 1);
      this._sync();
      return;
    }
    if (this._live() < 2) return;
    const to = dir === 'prev'
      ? prevFrameIndex(this.frames.length, this.failed, this.index)
      : nextFrameIndex(this.frames.length, this.failed, this.index);
    if (to === null) return;
    this._setPlaying(false);
    this._show(to);
  }

  /* Photos in place of a clip, after a moment to load: one that is here, or the line that says there is none. */
  _photosLate() {
    this.stalled = !this.loaded.size;
    if (!this.stalled && !this.loaded.has(this.index)) this._show([...this.loaded][0]);
    this._syncMissing();
  }

  _frameLoaded(i) {
    if (this.closed) return;
    this.loaded.add(i);
    if (this.stalled) { this.stalled = false; this._show(i); }
  }

  _frameFailed(i) {
    if (this.closed || this.failed.has(i)) return;
    this.failed.add(i);
    this.imgs[i].remove();
    if (this._live() <= 0) {
      this._stopTimer();
      this.playing = false;
      this._sync();
      return;
    }
    if (this.index === i) {
      const next = nextFrameIndex(this.frames.length, this.failed, i);
      if (next !== null) this._show(next);
    }
    if (this._live() < 2) this._setPlaying(false);
    else this._sync();
  }

  /* Everything that reads the state, in one place. */
  _sync() {
    if (!this.tagEl) return;
    this._syncMissing();
    if (this.swapBtn) {
      clear(this.swapBtn);
      this.swapBtn.append(ico(this.isClip ? 'person-standing' : 'box'), el('span', {}, this.isClip ? 'Muscle map' : '3D clip'));
      this.swapBtn.setAttribute('aria-label', this.isClip ? 'Show the muscle map' : 'Show the 3D clip');
    }
    if (this.modeBtn) {
      clear(this.modeBtn);
      const toPhotos = this.mode === 'map';
      this.modeBtn.append(ico(toPhotos ? 'image' : 'person-standing'), el('span', {}, toPhotos ? 'Photos' : this.isClip ? 'Movement' : 'Muscle map'));
      this.modeBtn.setAttribute('aria-label', toPhotos ? 'Show the original photos' : this.isClip ? 'Show the movement' : 'Show the muscle map');
    }
    /* After the labels, which are what takes the room. Only when they change: _sync also runs on every photo, and moving a
       focused close button each time would have a screen reader announce it over and over. */
    const labels = [this.swapBtn, this.modeBtn].map(b => (b ? b.textContent : '')).join('|');
    if (labels !== this._labels) { this._labels = labels; this._fitBar(); }
    if (this.mode === 'map') {
      const on = !!(this.mapStop && this.mapStop.isPlaying());
      this.tagEl.textContent = this.isClip ? 'Movement' : 'Muscle map';
      this.posEl.textContent = '';
      this.prevBtn.disabled = this.nextBtn.disabled = this.playBtn.disabled = !this.mapStop || this._loading();
      this.prevBtn.setAttribute('aria-label', this.isClip ? 'Previous frame' : 'Previous pose');
      this.nextBtn.setAttribute('aria-label', this.isClip ? 'Next frame' : 'Next pose');
      clear(this.playBtn);
      this.playBtn.append(ico(on ? 'pause' : 'play'), el('span', {}, on ? 'Pause' : 'Play'));
      this.playBtn.setAttribute('aria-label', on ? 'Pause animation' : 'Play animation');
      this.captionEl.setAttribute('aria-live', on ? 'off' : 'polite');
      return;
    }
    this.prevBtn.setAttribute('aria-label', 'Previous frame');
    this.nextBtn.setAttribute('aria-label', 'Next frame');
    const live = this._live();
    const pos = framePosition(this.frames.length, this.failed, this.index);
    this.tagEl.textContent = live > 0 ? frameLabel(this.frames, this.index) : '';
    this.posEl.textContent = live > 0 ? `${pos.n} / ${pos.of}` : '';
    const solo = live < 2;
    this.prevBtn.disabled = solo;
    this.nextBtn.disabled = solo;
    this.playBtn.disabled = solo;
    clear(this.playBtn);
    this.playBtn.append(ico(this.playing ? 'pause' : 'play'), el('span', {}, this.playing ? 'Pause' : 'Play'));
    this.playBtn.setAttribute('aria-label', this.playing ? 'Pause animation' : 'Play animation');
    /* A caption that announces itself every 1.1 s while it animates would talk
       over the user's screen reader; it speaks only once the frame holds still. */
    this.captionEl.setAttribute('aria-live', this.playing ? 'off' : 'polite');
  }

  /* Horizontal swipe on touch and mouse. A second finger down makes it a pinch
     (the browser's), so the whole gesture is dropped. */
  _wireSwipe(stage) {
    const down = new Map();
    let spoiled = false;
    stage.addEventListener('pointerdown', e => {
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size > 1) spoiled = true;
    });
    stage.addEventListener('pointerup', e => {
      const from = down.get(e.pointerId);
      down.delete(e.pointerId);
      if (from && !spoiled && this.mode === 'photos') {
        const dir = swipeDirection(e.clientX - from.x, e.clientY - from.y);
        if (dir) this._step(dir);
      }
      if (!down.size) spoiled = false;
    });
    stage.addEventListener('pointercancel', e => {
      down.delete(e.pointerId);
      spoiled = true;
      if (!down.size) spoiled = false;
    });
  }
}

/* opts: { name, frames: [{src, tag}], startIndex, skin, accent, returnFocus,
   muscleMap, clip, start }. Returns the open viewer, or null when there is
   nothing to show (no photos, no muscle map and no clip). */
function openMediaViewer(app, opts) {
  const frames = ((opts && opts.frames) || []).filter(f => f && f.src);
  if (!frames.length && !(opts && ((opts.muscleMap && opts.muscleMap.motion) || opts.clip))) return null;
  if (active && !active.closed) active.close();
  const viewer = new MediaViewerModal(app, opts);
  active = viewer;
  viewer.open();
  return viewer;
}

module.exports = { openMediaViewer, MediaViewerModal };
