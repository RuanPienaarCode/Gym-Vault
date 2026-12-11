'use strict';
/* THE ONE FILE THE REMINDERS WRITE (refinement 5c, Dec 2026).

   `Add to calendar` writes exactly ONE vault file, `<gym folder>/Gym Vault reminders.ics`, only when the button is
   tapped, overwriting only that file, and then asks the phone to open it so Calendar offers to add the events.
   Nothing else in this feature writes anywhere: opening the page, changing the time or the days, or toggling the nudge
   write nothing to the vault.

   THE GYM FOLDER is whatever this device is set to (plugin.settings.gymFolder, which already carries a device folder
   when one is set; see device-look.js), never a hard-coded "Gym". The folder is NOT created here: the page can only be
   open when the gym exists, and a missing folder is an error the person is told about, not a second write.

   OWN WRITES. The path is stamped in plugin._ownWrites before the write AND after it (a slow iCloud write must not
   outlive the window), exactly as data.js's `tracked` does, so the vault watcher (controller.js isOwnWrite) skips this
   file's create/modify events and does not reload the gym as if a note changed. The .ics is not a note either: the
   loader reads only `.md` files inside Exercises/ Plans/ Workouts/ Goals/ and the two named root notes, so it is never
   parsed as a workout or a plan.

   OPENING. The Nudge plugin only writes its file and leaves the opening to the person. The route that opens a vault file
   in the phone's own app is Obsidian's `app.openWithDefaultApp(path)` (design-hub, moving-house and home-inventory use
   it, each behind a typeof guard). It is not in the published typings and I could not run it on an iPhone, so it is
   guarded the same way and its failure is a plain "saved, open it yourself" line, never a lost file. */

const { normalizePath } = require('obsidian');
const { existingAtIn, markOwnWrite } = require('./data');
const { buildIcs, icsPathFor } = require('./reminders');
const { DEFAULT_SETTINGS } = require('./constants');

/* The vault path of the file, for this plugin's current gym folder (an empty setting falls back to the shared default, as data.js does). */
const calendarPath = plugin => icsPathFor(normalizePath((plugin.settings && plugin.settings.gymFolder) || DEFAULT_SETTINGS.gymFolder));

async function onDisk(vault, path) {
  const ad = vault.adapter;
  if (!ad || typeof ad.exists !== 'function') return false;
  try { return !!(await ad.exists(path)); } catch (e) { return false; }
}

/* Write `text` at `path`: rewrite the file (vault.process) when the vault has it (any letter case), write through the adapter when it is on disk
   but the index has not caught up, else create it. One write, to one path. Throws on failure. */
async function writeOne(plugin, path, text) {
  const vault = plugin.app.vault;
  const have = existingAtIn(vault, path);
  if (have && Array.isArray(have.children)) throw new Error('A folder with that name is in the way.');
  markOwnWrite(plugin, path);
  if (have) {
    markOwnWrite(plugin, have.path);
    await vault.process(have, () => text);
    markOwnWrite(plugin, have.path);
  } else if (await onDisk(vault, path)) {
    await vault.adapter.write(path, text);
  } else {
    try { await vault.create(path, text); }
    catch (e) {
      /* lost a race with the index: it is there now */
      if (!(await onDisk(vault, path))) throw e;
      await vault.adapter.write(path, text);
    }
  }
  markOwnWrite(plugin, path);
}

/* Ask the phone to open the file. 'opened' | 'unavailable' (this host has no such route) | 'failed'. Never throws.
   'opened' means only that the host was asked: on a phone Obsidian shows the share sheet and resolves whether or not
   the person picks Calendar, so no caller may say the events were added. */
async function openFile(app, path) {
  if (!app || typeof app.openWithDefaultApp !== 'function') return 'unavailable';
  try { await Promise.resolve(app.openWithDefaultApp(path)); return 'opened'; }
  catch (e) { return 'failed'; }
}

/* THE TAP. Builds the text first (invalid input throws and nothing is written), writes the one file, then opens it.
   Resolves { path, how: 'opened' | 'saved', text }; `how` is 'saved' when the file is written but the phone could not
   be asked to open it. A failed write rejects with the host's error and leaves nothing else behind. */
async function addToCalendar(plugin, opts) {
  const text = buildIcs(opts);
  const path = calendarPath(plugin);
  await writeOne(plugin, path, text);
  const opened = await openFile(plugin.app, path);
  return { path, text, how: opened === 'opened' ? 'opened' : 'saved' };
}

module.exports = { calendarPath, addToCalendar, writeOne, openFile };
