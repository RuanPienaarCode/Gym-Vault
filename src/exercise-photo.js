'use strict';
/* A PICTURE FOR AN EXERCISE, from the camera or the photo library (audit
   25 Nov 2026, #29). The Images field asked for a typed vault path, and nobody
   types a file path on a phone.

   The form's "Add photo" button opens a hidden <input type="file"
   accept="image/*"> (modals.js, kind 'images'): the one way a WebView reaches
   the phone's camera and library. No `capture` attribute, so iOS offers both.
   The picture is resized by photo-capture's toJpegBytes (longest edge 1600,
   JPEG 0.85: the size rule progress photos already follow, big enough to see
   the movement, small enough to sync) and saved under
   <Gym folder>/Attachments/<exercise>/, the folder downloaded images already
   use. The Gym folder is the one THIS device uses (finding 20), so two people
   sharing a vault keep their pictures apart.

   It needs only the vault, so it takes data.js's module-level file helpers
   (ensureFolderAt, createNumberedAt, markOwnWrite) rather than an io. */

const { normalizePath } = require('obsidian');
const { safeName, ensureFolderAt, createNumberedAt, markOwnWrite } = require('./data');
const { toJpegBytes } = require('./photo-capture');
const { todayISO } = require('./dates');

/* Save `bytes` (JPEG) for `exercise`; resolves the vault path written. A
   second picture the same day gets ` 2`, ` 3`… rather than replacing one. The
   folder, free-name and own-write rules are data.js's (one copy of each). */
async function saveExercisePhoto(app, opts) {
  const vault = app.vault;
  const onWrite = typeof opts.onWrite === 'function' ? opts.onWrite : () => {};
  const name = safeName(opts.exercise);
  const root = await ensureFolderAt(vault, normalizePath(opts.gymFolder || 'Gym'), onWrite);
  const attachments = await ensureFolderAt(vault, `${root}/Attachments`, onWrite);
  const dir = await ensureFolderAt(vault, `${attachments}/${name}`, onWrite);
  return createNumberedAt(vault, `${dir}/${name} ${opts.dateISO || todayISO()}`, 'jpg', p => vault.createBinary(p, opts.bytes), onWrite);
}

/* A picked file as JPEG bytes, resized by toJpegBytes. Rejects when the file
   is not an image the WebView can draw. */
function fileToJpeg(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try { resolve(toJpegBytes(img, img.naturalWidth, img.naturalHeight)); } catch (e) { reject(e); } finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('that file could not be read as an image')); };
    img.src = url;
  });
}

/* The Images field with `p` added at the end. The field splits plain paths on
   every comma (page-exercises splitImageList), so a path holding one goes in
   as a [[link]], which the field keeps whole and the exercise page resolves. */
function withImage(current, p) {
  const entry = p.indexOf(',') >= 0 ? `[[${p}]]` : p;
  const cur = String(current === null || current === undefined ? '' : current).trim().replace(/,\s*$/, '').trim();
  return cur ? `${cur}, ${entry}` : entry;
}

module.exports = { saveExercisePhoto, fileToJpeg, withImage, markOwnWrite };
