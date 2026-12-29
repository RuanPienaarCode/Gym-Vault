'use strict';
/* PLAYING ONE CLIP (exercise-clips.js has the frames and their timing; exercise-clip-store.js gets the sheet).

   A canvas the size of ONE frame, drawn from a sheet that is never in the page. A whole sheet is up to about 28 MB once decoded, so
   it is held only while something is being drawn from it: a still picture, a card scrolled away, a hidden window and the
   card under the full-screen viewer all let theirs go, and the canvas keeps the last frame. Two views of one sheet share it.

   Nothing is put in `host` until the first frame can be drawn. onReady and onFail each fire at most once. A first sheet that
   keeps someone looking at an empty box for PATIENCE_MS counts as one that cannot be had. The download goes on, and is kept
   for the next view. The time already waited is on the caller's clock, so a page rebuilt meanwhile does not start it again;
   away for longer than REDRAW_MS is a new visit, with the full time.

   FULL SCREEN also has a larger sheet for some clips (LARGE, up to about 63 MB decoded). The usual one plays first; the larger is
   downloaded meanwhile, and once decoded takes over between two ticks: same canvas, frame and beat, only sharper. The usual
   one is let go in that same step. If the larger cannot be had, the usual one just plays on.

   Play, still and pause follow the muscle map (muscle-map.js): the caller asks media-cycle.js autoPlayMedia; it moves only
   while it is on screen in a visible window; with no IntersectionObserver it stays still. */

const { sequence, holdMs, cell, sheetFor, largeSheetFor } = require('./exercise-clips');
const { fetchSheet, noteFailure, giveUpOn } = require('./exercise-clip-store');

const PATIENCE_MS = 10000, REDRAW_MS = 1000;

const isDark = () => !!(document.body && document.body.classList.contains('theme-dark'));

/* ---- decoded sheets, shared and counted ---- */
const SHEETS = new Map();   // sheet file -> { img, refs, ready }

/* `patience`, in ms: let go and reject when it has not answered by then, so the next one to ask starts afresh. */
function decode(plugin, sheet, file, patience) {
  const key = plugin.app.vault.getResourcePath(file);
  let s = SHEETS.get(key);
  if (!s) {
    const img = document.createElement('img');
    s = { img, refs: 0 };
    s.ready = new Promise((ok, no) => {
      img.onload = () => {
        if (img.naturalWidth !== sheet.width || img.naturalHeight !== sheet.height) { no(new Error('the clip has the wrong shape')); return; }
        /* decode() moves the work off the first draw; Safari can reject it for an image that draws perfectly well */
        (img.decode ? img.decode() : Promise.resolve()).then(ok, ok);
      };
      img.onerror = () => no(new Error('the clip would not decode'));
    });
    img.src = key;
    SHEETS.set(key, s);
  }
  s.refs++;
  let held = true;
  const release = () => {
    if (!held) return;
    held = false;
    if (--s.refs > 0) return;
    if (SHEETS.get(key) === s) SHEETS.delete(key);
    s.img.onload = s.img.onerror = null;
    s.img.src = '';   // iOS keeps the decoded pixels until the source goes
  };
  let late = null;
  const ready = !patience ? s.ready : Promise.race([s.ready, new Promise((ok, no) => { late = window.setTimeout(() => no(new Error('the clip took too long')), patience); })]);
  return ready.then(() => { window.clearTimeout(late); return { img: s.img, release }; }, e => { window.clearTimeout(late); release(); throw e; });
}

/* The sheet, decoded. A stored file that will not draw is fetched once more, over itself. null when nobody wants it any more
   by the time it is here: it is kept, but not decoded for nothing. */
async function openSheet(plugin, sheet, stillWanted) {
  const file = await fetchSheet(plugin, sheet);
  if (!stillWanted()) return null;
  try {
    return await decode(plugin, sheet, file);
  } catch (e) {
    try {
      return await decode(plugin, sheet, await fetchSheet(plugin, sheet, { replace: true }));
    } catch (again) { noteFailure(plugin, sheet); throw again; }
  }
}

/* Every mounted clip's "what should I be doing?", so a viewer opening or closing rests and wakes the others at once. */
const LIVE = new Set();
let exclusiveOpen = 0;

/* Rest every clip that is not exclusive, until the returned release: a viewer that can also show the Muscle Map must not
   let a clip under it wake while it does. */
function holdClips() {
  exclusiveOpen++; LIVE.forEach(f => f());
  return () => { exclusiveOpen--; LIVE.forEach(f => f()); };
}

const canPlay = () => { try { return !!document.createElement('canvas').getContext('2d'); } catch (e) { return false; } };

/* opts: { plugin, clip, name, autoPlay, theme, exclusive, clock, onReady, onFail }
   theme      'dark' | 'light' to fix it; otherwise the page's, followed as it changes
   exclusive  the full-screen viewer's: always on screen, and the others rest while it is open
   clock      an object the caller keeps, so a page rebuilt between sets carries on: the place in the movement and the canvas
   Returns stop(), which also has setPlaying(on), isPlaying(), step(dir) and isReady(). */
function mountClip(host, opts) {
  const o = opts || {}, { plugin, clip } = o;
  const seq = sequence(clip), clock = o.clock || {};
  const canWatch = typeof window.IntersectionObserver === 'function';
  let playing = !!o.autoPlay && (canWatch || !!o.exclusive);
  if (!playing || !Number.isInteger(clock.pos)) clock.pos = seq.indexOf(clip.still);
  let canvas = null, sheetHeld = null, opening = null, timer = null, patience = null;
  let large = o.exclusive ? 'try' : 'no', openingLarge = null;   // 'try' -> 'on' (it is the sheet to use) or 'no'
  let shown = '';                       // file + frame now on the canvas
  let ready = false, failed = false, stopped = false, wasConnected = false;
  let visible = !canWatch || !!o.exclusive, hidden = document.visibilityState === 'hidden';

  const sheetNow = () => (large === 'on' && largeSheetFor(clip, plugin.settings)) || sheetFor(clip, plugin.settings, o.theme || (isDark() ? 'dark' : 'light'));
  const label = () => `${sheetNow().file}#${seq[clock.pos]}`;
  const onScreen = () => visible && !hidden && (o.exclusive || exclusiveOpen === 0);
  const wanted = () => !stopped && !failed && onScreen() && (playing || !!o.exclusive || shown !== label());

  function makeReady() {
    if (ready) return;
    ready = true; clock.waitingFor = null;
    host.insertBefore(canvas, host.firstChild);   // under the caller's corner badge
    if (typeof o.onReady === 'function') o.onReady();
  }
  function makeCanvas() {
    const c = document.createElement('canvas');
    c.className = 'gv-clip';
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', o.name || clip.name);
    return c;
  }
  function draw() {
    if (!sheetHeld || shown === label()) return;
    if (!canvas) canvas = makeCanvas();
    const { w, h } = sheetHeld, [x, y] = cell(sheetHeld, seq[clock.pos]);
    if (canvas.getAttribute('width') !== String(w)) { canvas.setAttribute('width', String(w)); canvas.setAttribute('height', String(h)); }
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, w, h);
    g.drawImage(sheetHeld.img, x, y, w, h, 0, 0, w, h);
    shown = label();
    clock.canvas = canvas; clock.shown = shown;
    makeReady();
    if (canvas.isConnected) wasConnected = true;
  }
  const rest = () => { if (timer !== null) { window.clearTimeout(timer); timer = null; } };
  /* patience: { id, from }, running only while the empty box is on screen and its sheet is on the way */
  const noWait = () => { if (patience) { window.clearTimeout(patience.id); clock.leftAt = Date.now(); clock.waited += clock.leftAt - patience.from; patience = null; } };
  function wait(sheet) {
    if (ready || patience) return;
    if (clock.waitingFor !== sheet.file || Date.now() - clock.leftAt > REDRAW_MS) { clock.waitingFor = sheet.file; clock.waited = 0; }
    patience = { from: Date.now(), id: window.setTimeout(() => { noWait(); clock.waitingFor = null; giveUpOn(plugin, sheet); giveUp(); }, Math.max(0, PATIENCE_MS - clock.waited)) };
  }
  const letGo = () => { if (sheetHeld) { const s = sheetHeld; sheetHeld = null; s.release(); } };

  function giveUp() {
    if (failed || stopped) return;
    if (large === 'on') { large = 'no'; letGo(); sync(); return; }   // there is still the usual one
    failed = true; opening = null; rest(); noWait(); letGo();
    if (canvas) canvas.remove();
    clock.canvas = clock.waitingFor = null;
    if (typeof o.onFail === 'function') o.onFail();
  }

  function open(sheet) {
    const mine = opening = { file: sheet.file };
    openSheet(plugin, sheet, () => opening === mine && wanted()).then(got => {
      if (opening !== mine) { if (got) got.release(); return; }
      opening = null; noWait();
      if (!got || !wanted() || sheetNow().file !== sheet.file) { if (got) got.release(); sync(); return; }
      sheetHeld = Object.assign(got, sheet);
      sync();
    }, () => { if (opening !== mine) return; opening = null; noWait(); if (sheetNow().file === sheet.file) giveUp(); else sync(); });
  }

  /* Full screen, once the usual sheet is drawn: get the larger one, and swap in one step. */
  function openLarge() {
    const sheet = large === 'try' && !openingLarge ? largeSheetFor(clip, plugin.settings) : null;
    if (!sheet) return;
    const mine = openingLarge = {};
    openSheet(plugin, sheet, () => openingLarge === mine && wanted()).then(got => {
      if (openingLarge !== mine) { if (got) got.release(); return; }
      openingLarge = null;
      if (!got || !wanted()) { if (got) got.release(); sync(); return; }   // hidden just now: again when it is back
      letGo();
      opening = null;   // a usual one still on its way is not wanted now
      large = 'on';
      sheetHeld = Object.assign(got, sheet);
      sync();
    }, () => { if (openingLarge === mine) { openingLarge = null; large = 'no'; } });
  }

  /* The one place that decides: hold the right sheet or none, draw, and tick or not. */
  function sync() {
    if (stopped || failed) return;
    const sheet = sheetNow();
    if (sheetHeld && sheetHeld.file !== sheet.file) { rest(); letGo(); }
    if (!wanted()) { rest(); noWait(); letGo(); return; }
    if (!sheetHeld) { if (!opening || opening.file !== sheet.file) { noWait(); open(sheet); } wait(sheet); return; }
    try { draw(); } catch (e) { console.error('gym-vault clip', e); giveUp(); return; }
    openLarge();
    if (!playing) { rest(); if (!wanted()) letGo(); return; }
    if (timer === null) timer = window.setTimeout(tick, holdMs(clip, seq[clock.pos]));
  }
  function tick() {
    timer = null;
    if (wasConnected && !canvas.isConnected) { stop(); return; }   // its page is gone
    clock.pos = (clock.pos + 1) % seq.length;
    sync();
  }

  let io = null, themes = null;
  if (canWatch && !o.exclusive) {
    io = new window.IntersectionObserver(entries => { for (const e of entries) visible = !!e.isIntersecting; sync(); });
    io.observe(host);
  }
  if (!o.theme && document.body && typeof window.MutationObserver === 'function') {
    themes = new window.MutationObserver(sync);
    themes.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
  const onVis = () => { hidden = document.visibilityState === 'hidden'; sync(); };
  document.addEventListener('visibilitychange', onVis);
  LIVE.add(sync);

  function stop() {
    if (stopped) return;
    stopped = true; opening = openingLarge = null;
    rest(); noWait(); letGo();
    if (io) io.disconnect();
    if (themes) themes.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    LIVE.delete(sync);
    if (o.exclusive) { exclusiveOpen--; LIVE.forEach(f => f()); }
  }
  stop.isPlaying = () => playing && !failed && !stopped;
  stop.isReady = () => ready && !failed;
  stop.setPlaying = on => { playing = !!on; sync(); };
  stop.step = dir => { playing = false; rest(); clock.pos = (clock.pos + (dir < 0 ? -1 : 1) + seq.length) % seq.length; sync(); };

  /* The page was rebuilt around a clip that was showing: put the same picture straight back. */
  if (clock.canvas && clock.shown === label()) { canvas = clock.canvas; shown = clock.shown; makeReady(); }
  if (o.exclusive) { exclusiveOpen++; LIVE.forEach(f => { if (f !== sync) f(); }); }
  sync();
  return stop;
}

module.exports = { mountClip, holdClips, canPlay, decode, isDark, PATIENCE_MS };
