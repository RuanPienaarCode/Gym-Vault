'use strict';
/* GETTING A CLIP SHEET AND KEEPING IT (exercise-clips.js says which).

   Kept where "Download images for offline" keeps its pictures, under <Gym folder>/Attachments, in one folder of its own, and
   written by the same helpers (data.js). So it syncs with the vault, shows as an ordinary file, and deleting the folder costs
   nothing: a sheet is fetched again when next needed. No note is read or changed here.

   A sheet is kept only when it is a whole WebP of exactly the size the clip list gives; the same size check on the stored file
   catches a sync that was cut short. */

const { requestUrl, normalizePath } = require('obsidian');
const { existingAtIn, ensureFolderAt, markOwnWrite, isImageResponse } = require('./data');
const { clipFor, sheetFor, CLIPS_VERSION } = require('./exercise-clips');

const FOLDER = 'Exercise clips';
/* A failed download is not asked for again on every logged set: each one redraws the page. */
const RETRY_MS = 60000;
const failedAt = new Map();   // vault path -> when
const inFlight = new Map();   // vault path -> the one download running

const attachments = plugin => `${normalizePath((plugin.settings || {}).gymFolder || 'Gym')}/Attachments`;
const sheetName = sheet => sheet.file.replace(/\.webp$/, `.${CLIPS_VERSION}.webp`);
const sheetPath = (plugin, sheet) => `${attachments(plugin)}/${FOLDER}/${sheetName(sheet)}`;

/* The stored sheet's file, or null when it is missing or not whole. */
function keptSheet(plugin, sheet) {
  const f = existingAtIn(plugin.app.vault, sheetPath(plugin, sheet));
  return f && f.stat && f.stat.size === sheet.bytes ? f : null;
}

function recentlyFailed(plugin, sheet) {
  const at = failedAt.get(sheetPath(plugin, sheet));
  return at !== undefined && Date.now() - at < RETRY_MS;
}

/* Also said by the player, for a sheet that arrived whole and still would not draw. */
const noteFailure = (plugin, sheet) => { failedAt.set(sheetPath(plugin, sheet), Date.now()); };

/* A download that is taking too long: nobody waits for it now, and the next try is a new one. If it does come, it is kept. */
const giveUpOn = (plugin, sheet) => { inFlight.delete(sheetPath(plugin, sheet)); noteFailure(plugin, sheet); };

function isWholeSheet(res, sheet) {
  const buf = res && res.arrayBuffer;
  if (!isImageResponse(res) || !buf || buf.byteLength !== sheet.bytes || sheet.bytes < 12) return false;
  const v = new DataView(buf);
  /* 'RIFF' <length of the rest> 'WEBP' */
  return v.getUint32(0) === 0x52494646 && v.getUint32(8) === 0x57454250 && v.getUint32(4, true) + 8 === buf.byteLength;
}

async function download(plugin, sheet) {
  const vault = plugin.app.vault, own = p => markOwnWrite(plugin, p);
  const res = await requestUrl({ url: sheet.url, throw: true });
  if (!isWholeSheet(res, sheet)) throw new Error('the response was not the whole clip');
  /* each folder may be there under another letter case: write into the one that is */
  const root = await ensureFolderAt(vault, normalizePath((plugin.settings || {}).gymFolder || 'Gym'), own);
  const kept = await ensureFolderAt(vault, `${root}/Attachments`, own);
  const path = `${await ensureFolderAt(vault, `${kept}/${FOLDER}`, own)}/${sheetName(sheet)}`;
  own(path);
  const there = existingAtIn(vault, path);
  if (there) await vault.modifyBinary(there, res.arrayBuffer);
  else await vault.createBinary(path, res.arrayBuffer);
  own(path);
  const file = keptSheet(plugin, sheet);
  if (!file) throw new Error('the clip was not stored');
  return file;
}

/* The sheet's vault file, downloaded if it is not here yet. Rejects when it cannot be had. opts.again asks even right after a
   failure (the settings button); opts.replace fetches over a stored file that would not draw. */
function fetchSheet(plugin, sheet, opts) {
  const o = opts || {}, path = sheetPath(plugin, sheet);
  const have = o.replace ? null : keptSheet(plugin, sheet);
  if (have) return Promise.resolve(have);
  if (inFlight.has(path)) return inFlight.get(path);
  if (!o.again && recentlyFailed(plugin, sheet)) return Promise.reject(new Error('the clip could not be downloaded a moment ago'));
  const done = () => { if (inFlight.get(path) === p) inFlight.delete(path); };
  const p = download(plugin, sheet).then(
    file => { done(); failedAt.delete(path); return file; },
    e => {
      done();
      const kept = o.replace ? null : keptSheet(plugin, sheet);   // a newer try got it meanwhile (giveUpOn)
      if (kept) return kept;
      noteFailure(plugin, sheet); console.error('gym-vault clip', sheet.url, e); throw e;
    });
  inFlight.set(path, p);
  return p;
}

/* The size of the vault file an `image:` value names, or null (exercise-clips.js isStock). page-exercise-detail requires the
   pages that require this one, so it is asked for at call time. */
const pictureSize = (app, ex) => value => {
  try {
    const f = require('./page-exercise-detail').vaultFile({ app }, value, ex.file ? ex.file.path : '');
    return f && f.stat ? f.stat.size : null;
  } catch (e) { return null; }
};
const clipOf = (app, ex) => clipFor(ex, pictureSize(app, ex));

/* "Download images for offline": every clip this library shows, the body in use, both themes. One at a time, so a phone never
   holds more than one sheet's bytes. Returns { saved, failed }. */
async function downloadClips(plugin, exercises) {
  const out = { saved: 0, failed: 0 };
  for (const ex of exercises) {
    const clip = clipOf(plugin.app, ex);
    if (!clip) continue;
    for (const theme of ['dark', 'light']) {
      const sheet = sheetFor(clip, plugin.settings, theme);
      if (keptSheet(plugin, sheet)) continue;
      try { await fetchSheet(plugin, sheet, { again: true }); out.saved++; } catch (e) { out.failed++; }
    }
  }
  return out;
}

/* The settings button: the pictures (data.js downloadMedia), then the clips. */
async function downloadForOffline(plugin, io) {
  const pictures = await io.downloadMedia();
  const clips = await downloadClips(plugin, (await io.loadAll()).exercises);
  return Object.assign({}, pictures, { clips: clips.saved, failed: pictures.failed + clips.failed });
}

module.exports = { downloadForOffline, keptSheet, fetchSheet, recentlyFailed, noteFailure, giveUpOn, downloadClips, clipOf, forgetFailures: () => failedAt.clear(), RETRY_MS };
