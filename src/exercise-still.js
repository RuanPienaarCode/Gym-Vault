'use strict';
/* ONE STILL PICTURE FROM A CLIP, for a list (exercise-thumb.js decides when). exercise-clips.js says which clip and frame.

   ONLY what is already on the device: a list never starts a download, never repairs a stored sheet and never marks one as
   failed for the player, so opening the exercise still can. Lists themselves leave a sheet that would not draw alone for
   RETRY_MS, or every redraw would open it again.

   MEMORY. A sheet holds a whole clip, up to about 28 MB once decoded, and a phone must not hold one for every row. So the sheets are
   opened one after another, the one frame is copied to a canvas of at most SIDE pixels (under 0.2 MB), and the sheet is let go.
   The small picture is kept, so a redraw or a second list opens nothing and shows it at once. */

const { cell, sheetFor } = require('./exercise-clips');
const { clipOf, keptSheet, RETRY_MS } = require('./exercise-clip-store');
const { decode, isDark } = require('./exercise-clip-player');

const SIDE = 216;           // the largest slot is 72px, on a screen with three pixels to one
const PATIENCE_MS = 10000;  // a sheet that never answers must not hold up the others

const small = new Map();    // the stored file's address (it changes with the file) -> its small picture
const failedAt = new Map(); // the same address -> when it would not draw
const failedNow = address => failedAt.has(address) && Date.now() - failedAt.get(address) < RETRY_MS;
let queue = Promise.resolve();

function canvasOf(w, h, paint) {
  const c = document.createElement('canvas');
  c.setAttribute('width', String(w)); c.setAttribute('height', String(h));
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  paint(g);
  return c;
}

/* Could this exercise ever show a still? Only then is its slot worth watching. */
function hasClip(ctx, ex) { try { return !!clipOf(ctx.app, ex); } catch (e) { return false; } }

/* The still to show for this exercise now: { address, clip, sheet, file }, or null. Never throws. */
function storedStill(ctx, ex) {
  try {
    const clip = clipOf(ctx.app, ex);
    if (!clip) return null;
    const sheet = sheetFor(clip, ctx.settings, isDark() ? 'dark' : 'light'), file = keptSheet(ctx.plugin, sheet);
    if (!file) return null;
    const address = ctx.app.vault.getResourcePath(file);
    return failedNow(address) ? null : { address, clip, sheet, file };
  } catch (e) { console.error('gym-vault clip still', e); return null; }
}

async function cutOut(ctx, still) {
  const { sheet, clip } = still, got = await decode(ctx.plugin, sheet, still.file, PATIENCE_MS);
  try {
    const [x, y] = cell(sheet, clip.still), k = Math.min(1, SIDE / Math.max(sheet.w, sheet.h)), w = Math.round(sheet.w * k), h = Math.round(sheet.h * k);
    small.set(still.address, canvasOf(w, h, g => g.drawImage(got.img, x, y, sheet.w, sheet.h, 0, 0, w, h)));
  } finally { got.release(); }
}

/* Does this exercise's still go over the note's starter photo in a list? Only for a clip whose photos show another version
   of the movement (`ahead`). The photo shows until a sheet is here. A picture of the user's own gets no clip at all. */
function goesAhead(ctx, ex) { try { const clip = clipOf(ctx.app, ex); return !!(clip && clip.ahead); } catch (e) { return false; } }

/* A canvas of its own for one slot, or null when its small picture is not made yet. */
function stillCanvas(still) {
  const from = small.get(still.address);
  if (!from) return null;
  const c = canvasOf(from.getAttribute('width'), from.getAttribute('height'), g => g.drawImage(from, 0, 0));
  c.className = 'gv-still';
  return c;
}

/* Makes the small picture, in turn. `wanted()` is asked when the turn comes. Resolves to false when the sheet will not draw,
   now or for a slot that had its turn before this one. */
function makeStill(ctx, still, wanted) {
  queue = queue.then(async () => {
    if (small.has(still.address) || !wanted()) return true;
    if (failedNow(still.address)) return false;
    try { await cutOut(ctx, still); return true; } catch (e) {
      failedAt.set(still.address, Date.now()); console.error('gym-vault clip still', still.sheet.file, e); return false;
    }
  });
  return queue;
}

module.exports = { hasClip, goesAhead, storedStill, stillCanvas, makeStill, SIDE };
