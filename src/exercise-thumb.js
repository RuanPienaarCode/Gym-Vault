'use strict';
/* THE PICTURE OF AN EXERCISE IN A LIST: where it comes from, what stands in for it, and when it is built.

   SOURCE. The first frame of the exercise's own `image:` frontmatter, resolved the one way the exercise page and the
   guided session resolve it (page-exercise-detail resolveExerciseImages: vault path, [[wikilink]] or https URL, with
   free-exercise-db's second frame derived from its first). With no picture in the note, a still frame of the exercise's
   moving clip, but only from a sheet that is already on the device (exercise-still.js): a list never downloads one. Nothing
   else is ever drawn: no remote placeholder, and no Muscle Map thumbnail in a list (the preview sheet shows the map).
   Every list goes through addPicture / addStill here: the library, the workout builder, the plans, the swap sheet.

   NEITHER. A neutral slot with the exercise's TYPE icon: dumbbell for strength, heart-pulse for cardio, activity for
   mobility, target for skill. The same slot stands in for a picture that fails to load (offline, a moved file): the <img>
   is dropped and the slot underneath shows, never a broken-image glyph. A sheet that will not draw leaves the slot too.

   WHEN. A library can run to hundreds of rows. Every row is built at once (a few elements and one icon), but its
   <img> is only created when the row comes within 300px of the screen (an IntersectionObserver), so first paint never
   waits on pictures and a phone does not fetch two hundred files it will not look at. Where there is no
   IntersectionObserver the <img> is created at once with loading="lazy", which is what the browser then defers. */

const { el, ico } = require('./dom');
const { hasClip, goesAhead, storedStill, stillCanvas, makeStill } = require('./exercise-still');

const TYPE_ICONS = { strength: 'dumbbell', cardio: 'heart-pulse', mobility: 'activity', skill: 'target' };
const typeIcon = type => TYPE_ICONS[String(type || '').toLowerCase()] || 'dumbbell';

/* The page-exercise-detail module requires page-exercises (for Edit), which requires this one; asking for it at call
   time rather than load time is what keeps that a cycle that resolves. */
const resolveImages = (ctx, ex) => require('./page-exercise-detail').resolveExerciseImages(ctx, ex);

/* [{ src, tag }], never throws: a note whose image value cannot be resolved simply has no picture. */
function frames(ctx, ex, resolve) {
  try { return (resolve || resolveImages)(ctx, ex) || []; } catch (e) { console.error('gym-vault exercise pictures', e); return []; }
}

/* An <img> that removes itself if it cannot load, so the slot under it shows. */
function pictureImg(src, cls) {
  const img = el('img', { class: cls, alt: '', loading: 'lazy', decoding: 'async', src });
  img.addEventListener('error', () => { if (img.parentNode) img.parentNode.removeChild(img); });
  return img;
}

/* The neutral slot's icon. */
const placeholder = type => el('span', { class: 'gv-exl-ph', 'aria-hidden': 'true' }, ico(typeIcon(type)));

/* The clip's still in `host`, over its icon (.gv-still-on hides that), or nothing. `exs`: the exercises to choose from, the
   first with a stored sheet wins (a plan's card has several). `lazy` is the list's lazyBuilder: while the list is open the
   still follows the page between dark and light. A list that puts an old row back in the page calls refreshStill on it: a
   row that was out of the page when its turn came, or when the theme turned, was passed over. */
const redraws = new WeakMap();   // host -> its draw(), gone with the host
const refreshStill = host => { const draw = redraws.get(host); if (draw) draw(); };
function addStill(host, ctx, exs, lazy) {
  const able = exs.filter(ex => ex && hasClip(ctx, ex));
  if (!able.length) return;
  let shown = '';   // the address of the sheet it shows, or is waiting for
  const draw = () => {
    let still = null;
    for (const ex of able) if (!still) still = storedStill(ctx, ex);
    const address = still ? still.address : '';
    if (address === shown) return;
    shown = address;
    const old = host.querySelector('.gv-still');
    if (old) old.remove();
    host.classList.remove('gv-still-on');
    if (!still) return;
    const put = () => {
      if (shown !== address || host.querySelector('.gv-still')) return true;   // the page turned and turned back meanwhile
      const canvas = stillCanvas(still);
      if (!canvas) return false;
      host.append(canvas);
      host.classList.add('gv-still-on');
      return true;
    };
    if (put()) return;
    makeStill(ctx, still, () => shown === address && host.isConnected).then(ok => {
      if (shown !== address) return;
      if (!ok) draw();                 // the next choice, or the icon
      else if (!put()) shown = '';     // out of the page when its turn came: refreshStill asks again
    });
  };
  redraws.set(host, draw);
  if (lazy) lazy.followTheme(host);
  draw();
}

/* The picture of one exercise in a list: the note's own, else the clip's still, else nothing (the icon shows). The still
   goes over a starter photo that shows another version of the movement (goesAhead); the photo stays underneath, so it
   is there again if the page turns to a theme with no sheet here (.gv-still-on hides it). */
function addPicture(host, ctx, ex, cls, lazy) {
  const f = frames(ctx, ex)[0];
  if (f) host.append(pictureImg(f.src, cls));
  if (!f || goesAhead(ctx, ex)) addStill(host, ctx, [ex], lazy);
}

/* Builds `fn` when `node` is near the screen. Returns { watch(node, fn), followTheme(host), disconnect() }:
   followTheme redraws the still in `host` when the page turns dark or light. It holds the host weakly, because a search
   throws rows away on every key and their canvases must not wait for the page to close. */
function lazyBuilder(rootMargin) {
  const pending = new Map();
  let hosts = [];
  let io = null, themes = null;
  if (typeof IntersectionObserver === 'function') {
    io = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const fn = pending.get(e.target);
        pending.delete(e.target);
        io.unobserve(e.target);
        if (fn) fn();
      }
    }, { rootMargin: rootMargin || '300px 0px' });
  }
  return {
    watch(node, fn) {
      if (!io) { fn(); return; }
      pending.set(node, fn);
      io.observe(node);
    },
    followTheme(host) {
      hosts.push(new WeakRef(host));
      if (themes || !document.body || typeof window.MutationObserver !== 'function') return;
      themes = new window.MutationObserver(() => {
        hosts = hosts.filter(h => h.deref());
        for (const h of hosts) { const host = h.deref(); if (host && host.isConnected) refreshStill(host); }
      });
      themes.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    },
    disconnect() { pending.clear(); hosts = []; if (io) io.disconnect(); if (themes) themes.disconnect(); themes = null; },
  };
}

module.exports = { typeIcon, frames, pictureImg, addPicture, addStill, refreshStill, placeholder, lazyBuilder, TYPE_ICONS };
