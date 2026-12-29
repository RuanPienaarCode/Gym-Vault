'use strict';
/* WHERE A CLIP SHOWS: the frame on the set screen, the card on the exercise page, and the library preview. The full-screen
   viewer takes it as `clip` (media-viewer.js); playing it is exercise-clip-player.js.

   An exercise with a clip shows ONLY the clip. Every one of these has its final size from the start and is a quiet empty box
   until the clip can be drawn (.gv-clip-on, styles.css), so nothing moves and no photo flashes by. The photos are put in the
   box only when the clip cannot be had (onFail); until then they are not even fetched. "Photos" on the exercise page and in
   the viewer still opens them.
   A clip that failed a moment ago is not offered again: the page then draws exactly what it drew before clips existed.

   Pull-ups and Push-ups also have a drawn muscle map. Their clip shows first, with a button to the map (switchButton); the
   viewer has the same switch, and the map stands in when the clip cannot be had. */

const { el, ico } = require('./dom');
const { sheetFor } = require('./exercise-clips');
const { clipOf, recentlyFailed } = require('./exercise-clip-store');
const { mountClip, canPlay } = require('./exercise-clip-player');
const { openMediaViewer } = require('./media-viewer');
const { autoPlayMedia, PHOTO_WAIT_MS } = require('./media-cycle');
const { prefersReducedMotion } = require('./confetti');
const { accentFor } = require('./constants');
const { typeIcon } = require('./exercise-thumb');

/* The clip to offer for this exercise now, or null. Never throws: a picture must not cost a workout. */
function clipToShow(ctx, ex) {
  try {
    const clip = clipOf(ctx.app, ex);
    if (!clip || !canPlay()) return null;
    const dark = !!(document.body && document.body.classList.contains('theme-dark'));
    return recentlyFailed(ctx.plugin, sheetFor(clip, ctx.settings, dark ? 'dark' : 'light')) ? null : clip;
  } catch (e) { console.error('gym-vault clip', e); return null; }
}

/* The quiet empty box that shows until the clip does. */
const waiting = () => el('div', { class: 'gv-clip-wait' });

/* No clip after all: fill that box with these photos, or `whenNone` when there are none (or none will load). */
function photosInstead(host, ex, frames, whenNone) {
  let left = frames.length;
  const imgs = [], hide = on => imgs.forEach(i => { i.style.display = on ? 'none' : ''; });
  const none = () => host.append(whenNone);
  const late = left ? window.setTimeout(() => { hide(true); none(); }, PHOTO_WAIT_MS) : null;
  for (const f of frames) {
    const img = el('img', { class: 'gv-clip-photo', src: f.src, alt: `${ex.name} — ${f.tag}` });
    img.addEventListener('load', () => { window.clearTimeout(late); whenNone.remove(); hide(false); });
    img.addEventListener('error', () => { img.remove(); if (--left <= 0) { window.clearTimeout(late); none(); } });
    imgs.push(img);
    host.append(img);
  }
  if (!left) none();
}

function openOnTap(frame, ex, open) {
  frame.setAttribute('role', 'button');
  frame.setAttribute('tabindex', '0');
  frame.setAttribute('aria-label', `Show ${ex.name} larger`);
  frame.addEventListener('click', open);
  frame.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); // ' ' must not also scroll the page
    open();
  });
}

/* The button between an exercise's clip and its muscle map. */
function switchButton(to, onClick) {
  const map = to === 'map';
  const btn = el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small gv-mm-photos gv-clip-switch', type: 'button', 'aria-label': map ? 'Show the muscle map' : 'Show the 3D clip' },
    ico(map ? 'person-standing' : 'box'), el('span', {}, map ? 'Muscle map' : '3D clip'));
  btn.addEventListener('click', onClick);
  return btn;
}

const expandBadge = () => el('span', { class: 'gv-media-expand', 'aria-hidden': 'true' }, ico('maximize-2'));

function openViewer(ctx, ex, clip, frames, returnFocus, more) {
  const st = ctx.settings || {};
  openMediaViewer(ctx.app, Object.assign({
    name: ex.name, frames, startIndex: 0, skin: st.skin || 'apex', accent: accentFor(st), settings: st, returnFocus,
    clip: { plugin: ctx.plugin, clip },
  }, more || {}));
}

const mount = (ctx, ex, clip, host, more) => mountClip(host, Object.assign({
  plugin: ctx.plugin, clip, name: ex.name, autoPlay: autoPlayMedia(ctx.settings || {}, prefersReducedMotion()),
}, more));

/* THE SET SCREEN. The same frame the photos use, at the height each style gives it. `photos()` builds today's photo frame,
   for when the clip cannot be had (the muscle map for an exercise that has one). `muscleMap` is that map for the viewer, or
   null. Its stop() sits in the muscle map's slot on `sess` (only ever one of them shows), and the
   clock stays on `sess`, so logging a set neither restarts the movement nor blanks the frame. null: show the photos. */
function sessionClip(ctx, sess, ex, frames, photos, muscleMap) {
  const clip = clipToShow(ctx, ex);
  if (!clip) return null;
  const wait = waiting();
  const frame = el('div', { class: 'gv-media-frame gv-session-frame gv-session-frame-open' }, wait);
  const wrap = el('div', { class: 'gv-session-media' }, frame);
  if (!sess.clipClock || sess.clipClock.exercise !== ex.name) sess.clipClock = { exercise: ex.name };
  sess.stopMuscleMap = mount(ctx, ex, clip, frame, {
    clock: sess.clipClock,
    onReady: () => frame.classList.add('gv-clip-on'),
    onFail: () => {
      /* this clip is done with: free its slot before anything takes it */
      if (sess.stopMuscleMap) { sess.stopMuscleMap(); sess.stopMuscleMap = null; }
      const before = photos();
      if (!before || !wrap.parentNode) { frame.classList.remove('gv-clip-on'); photosInstead(wait, ex, [], ico(typeIcon(ex))); return; }
      const held = wrap.contains(document.activeElement);
      wrap.parentNode.insertBefore(before, wrap);
      wrap.remove();
      const at = held && before.querySelector('[tabindex="0"]');
      if (at) at.focus();
    },
  });
  frame.append(expandBadge());
  openOnTap(frame, ex, () => openViewer(ctx, ex, clip, frames, frame, muscleMap ? { muscleMap: muscleMap() } : null));
  return wrap;
}

/* The key to the two colours. They are the clip's own, painted into it, so they do not follow the accent. */
const legend = () => el('div', { class: 'gv-clip-legend' },
  el('span', {}, el('i', { class: 'gv-clip-key gv-clip-key-main', 'aria-hidden': 'true' }), 'Main muscles'),
  el('span', {}, el('i', { class: 'gv-clip-key gv-clip-key-help', 'aria-hidden': 'true' }), 'Helping muscles'));

/* THE EXERCISE PAGE. Returns { block, stop }, or null for today's page. `video()` builds the note's video card, or null.
   `map`, for an exercise that has a muscle map too: { viewer, show(), instead() } - its place in the viewer, what the button
   does, and what takes over when the clip cannot be had. */
function pageClip(ctx, ex, frames, video, map) {
  const clip = clipToShow(ctx, ex);
  if (!clip) return null;
  const wait = waiting();
  const stage = el('div', { class: 'gv-media-frame gv-clip-stage' }, wait, expandBadge());
  const card = el('div', { class: 'gv-card gv-clip-card' }, stage, legend());
  let failed = false;   // the photos are standing in: a tap opens those, not another wait for the clip
  openOnTap(stage, ex, () => openViewer(ctx, ex, clip, frames, stage, failed ? { start: 'photos' } : map ? { muscleMap: map.viewer } : null));
  if (frames.length) {
    const btn = el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small gv-mm-photos', type: 'button' }, ico('image'), el('span', {}, 'Photos'));
    btn.addEventListener('click', () => openViewer(ctx, ex, clip, frames, btn, { start: 'photos', muscleMap: map && map.viewer }));
    card.append(btn);
  }
  const under = video() || '';
  if (map && map.videoButton) card.append(map.videoButton(under));
  if (map) card.append(switchButton('map', map.show));
  const on = yes => card.classList.toggle('gv-clip-on', yes);
  const stop = mount(ctx, ex, clip, stage, {
    onReady: () => on(true),
    onFail: () => {
      if (map) { map.instead(); return; }
      failed = true; on(false); photosInstead(wait, ex, frames.slice(0, 2), frames.length ? el('span', {}, 'Images unavailable offline') : ico(typeIcon(ex)));
    },
  });
  return { block: el('div', { class: 'gv-mm-block' }, card, under), stop };
}

/* THE LIBRARY PREVIEW. `frames` are the photos to fall back on; `instead()`, when given, takes over when there are none.
   Returns stop(), or null: show the photos. */
function previewClip(ctx, ex, body, frames, instead) {
  const clip = clipToShow(ctx, ex);
  if (!clip) return null;
  const wait = waiting(), photos = frames || [];
  const stage = el('div', { class: 'gv-clip-stage' }, wait);
  body.append(stage);
  return mount(ctx, ex, clip, stage, {
    onReady: () => stage.classList.add('gv-clip-on'),
    onFail: () => {
      if (instead && !photos.length) { instead(); return; }
      stage.classList.remove('gv-clip-on'); photosInstead(wait, ex, photos, el('span', {}, photos.length ? 'Pictures unavailable offline.' : 'No pictures yet.'));
    },
  });
}

module.exports = { sessionClip, pageClip, previewClip, switchButton, clipToShow };
