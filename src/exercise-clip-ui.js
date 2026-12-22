'use strict';
/* WHERE A CLIP SHOWS: the frame on the set screen, the card on the exercise page, and the library preview. The full-screen
   viewer takes it as `clip` (media-viewer.js); playing it is exercise-clip-player.js.

   Every one of these has its final size from the start and shows the exercise's present picture in it; the clip covers that
   picture once it can be drawn (.gv-clip-on, styles.css). So nothing moves, and a clip that never comes costs nothing.
   A clip that failed a moment ago is not offered again: the page then draws exactly what it drew before clips existed. */

const { el, ico } = require('./dom');
const { sheetFor } = require('./exercise-clips');
const { clipOf, recentlyFailed } = require('./exercise-clip-store');
const { mountClip, canPlay } = require('./exercise-clip-player');
const { openMediaViewer } = require('./media-viewer');
const { autoPlayMedia } = require('./media-cycle');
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

/* What shows until the clip does: these photos, or the exercise's icon when there are none (or none will load). */
function waiting(ex, frames, whenNone) {
  const host = el('div', { class: 'gv-clip-wait' });
  let left = frames.length;
  const none = () => host.append(whenNone || ico(typeIcon(ex)));
  for (const f of frames) {
    const img = el('img', { class: 'gv-clip-photo', src: f.src, alt: `${ex.name} — ${f.tag}` });
    img.addEventListener('error', () => { img.remove(); if (--left <= 0) none(); });
    host.append(img);
  }
  if (!left) none();
  return host;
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
   for when the clip cannot be had. Its stop() sits in the muscle map's slot on `sess` (only ever one of them shows), and the
   clock stays on `sess`, so logging a set neither restarts the movement nor flashes the photo. null: show the photos. */
function sessionClip(ctx, sess, ex, frames, photos) {
  const clip = clipToShow(ctx, ex);
  if (!clip) return null;
  const frame = el('div', { class: 'gv-media-frame gv-session-frame gv-session-frame-open' }, waiting(ex, frames.slice(0, 1)));
  const wrap = el('div', { class: 'gv-session-media' }, frame);
  if (!sess.clipClock || sess.clipClock.exercise !== ex.name) sess.clipClock = { exercise: ex.name };
  sess.stopMuscleMap = mount(ctx, ex, clip, frame, {
    clock: sess.clipClock,
    onReady: () => frame.classList.add('gv-clip-on'),
    onFail: () => {
      const before = photos();
      if (!before || !wrap.parentNode) { frame.classList.remove('gv-clip-on'); return; }
      wrap.parentNode.insertBefore(before, wrap);
      wrap.remove();
    },
  });
  frame.append(expandBadge());
  openOnTap(frame, ex, () => openViewer(ctx, ex, clip, frames, frame));
  return wrap;
}

/* The key to the two colours. They are the clip's own, painted into it, so they do not follow the accent. */
const legend = () => el('div', { class: 'gv-clip-legend' },
  el('span', {}, el('i', { class: 'gv-clip-key gv-clip-key-main', 'aria-hidden': 'true' }), 'Main muscles'),
  el('span', {}, el('i', { class: 'gv-clip-key gv-clip-key-help', 'aria-hidden': 'true' }), 'Helping muscles'));

/* THE EXERCISE PAGE. Returns { block, stop }, or null for today's page. `video()` builds the note's video card, or null. */
function pageClip(ctx, ex, frames, video) {
  const clip = clipToShow(ctx, ex);
  if (!clip) return null;
  const missing = frames.length ? el('span', {}, 'Images unavailable offline') : null;
  const stage = el('div', { class: 'gv-media-frame gv-clip-stage' }, waiting(ex, frames.slice(0, 2), missing), expandBadge());
  const card = el('div', { class: 'gv-card gv-clip-card' }, stage, legend());
  openOnTap(stage, ex, () => openViewer(ctx, ex, clip, frames, stage));
  if (frames.length) {
    const btn = el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small gv-mm-photos', type: 'button' }, ico('image'), el('span', {}, 'Photos'));
    btn.addEventListener('click', () => openViewer(ctx, ex, clip, frames, btn, { start: 'photos' }));
    card.append(btn);
  }
  const on = yes => card.classList.toggle('gv-clip-on', yes);
  const stop = mount(ctx, ex, clip, stage, { onReady: () => on(true), onFail: () => on(false) });
  return { block: el('div', { class: 'gv-mm-block' }, card, video() || ''), stop };
}

/* THE LIBRARY PREVIEW, only where it would say "No pictures yet." Returns stop(), or null. */
function previewClip(ctx, ex, body) {
  const clip = clipToShow(ctx, ex);
  if (!clip) return null;
  const wait = waiting(ex, []);
  const stage = el('div', { class: 'gv-clip-stage' }, wait);
  body.append(stage);
  return mount(ctx, ex, clip, stage, {
    onReady: () => stage.classList.add('gv-clip-on'),
    onFail: () => { stage.classList.remove('gv-clip-on'); wait.textContent = 'No pictures yet.'; },
  });
}

module.exports = { sessionClip, pageClip, previewClip };
