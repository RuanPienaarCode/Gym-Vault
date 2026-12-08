'use strict';
/* THE PICTURE OF AN EXERCISE IN A LIST: where it comes from, what stands in for it, and when it is built.

   SOURCE. The first frame of the exercise's own `image:` frontmatter, resolved the one way the exercise page and the
   guided session resolve it (page-exercise-detail resolveExerciseImages: vault path, [[wikilink]] or https URL, with
   free-exercise-db's second frame derived from its first). Nothing else is ever drawn: no remote placeholder, and no
   Muscle Map thumbnail in a list (the preview sheet shows the map for an exercise with no pictures).

   NO PICTURE. A neutral slot with the exercise's TYPE icon: dumbbell for strength, heart-pulse for cardio, activity for
   mobility, target for skill. The same slot stands in for a picture that fails to load (offline, a moved file): the <img>
   is dropped and the slot underneath shows, never a broken-image glyph.

   WHEN. A library can run to hundreds of rows. Every row is built at once (a few elements and one icon), but its
   <img> is only created when the row comes within 300px of the screen (an IntersectionObserver), so first paint never
   waits on pictures and a phone does not fetch two hundred files it will not look at. Where there is no
   IntersectionObserver the <img> is created at once with loading="lazy", which is what the browser then defers. */

const { el, ico } = require('./dom');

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

/* Builds `fn` when `node` is near the screen. Returns { watch(node, fn), disconnect() }. */
function lazyBuilder(rootMargin) {
  const pending = new Map();
  let io = null;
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
    disconnect() { pending.clear(); if (io) io.disconnect(); },
  };
}

module.exports = { typeIcon, frames, pictureImg, placeholder, lazyBuilder, TYPE_ICONS };
