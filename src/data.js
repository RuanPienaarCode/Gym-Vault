'use strict';
/* Vault IO — every read and write of the Gym folder goes through here.

   Uses the Vault API only (works on desktop and iOS; no Node APIs anywhere in
   src/). Writes are recorded per PATH in plugin._ownWrites so the
   controller's vault watcher can tell our own writes from the user's edits
   and skip a pointless reload storm without also swallowing a real edit to a
   DIFFERENT note. Note BODIES the user may have
   edited are never rebuilt except where the body IS the plugin's own structure
   (plan day lists, the two flat tables) — and even then prose lines
   round-trip verbatim via plan-parse. A save is applied to the file's CURRENT
   text (vault.process), never to the copy loaded at the last reload. */

const { normalizePath, TFile, TFolder, requestUrl, Notice } = require('obsidian');
const { parseFrontmatter, serializeFrontmatter, tableToObjects, parseMdTable, unescMd, ROW_EXTRA, buildMdTable, replaceFirstTable, tableHeaderLabels } = require('./markdown');
const { parsePlanBody, serializePlanBody, isPaused, withRole, mainPlansOf } = require('./plan-parse');
const { BODY_COLUMNS, WORKOUT_COLUMNS } = require('./constants');
const { weightUnit, weightHeader, workoutColumns, tableWeightUnit, readWorkout, goalWeightUnit } = require('./units');
const { urlKey } = require('./url-key');
const { SEED_EXERCISES, SEED_PLAN, SEED_RUN_PLAN, SEED_REST_PLAN, SEED_GOALS, SEED_PROFILE, isSeedMediaUrl } = require('./seed');
const { photosRoot, poseFolder, photoPath, parsePhotoPath, IMAGE_EXT } = require('./progress-photos');
const { clipFileName, keyFromFileName } = require('./voice-pack');
const { sameName, compareWorkouts, workoutDate, goalCreatedISO } = require('./stats');
const { parsePain, painText, replacePain, setAnswer, CHECK_KIND } = require('./pain');
const { withLines } = require('./overlap');
const rewardsLedger = require('./rewards-ledger');
const { rewardsEnabled } = require('./rewards');

/* Windows/OSX-illegal filename characters, folded to '-' so an exercise or
   plan named from user input always lands on disk. */
/* Cap at 200 chars: the filesystem limit is 255 BYTES, and a longer name
   made v.create throw a raw adapter error at the user. The '-' fallback
   keeps an all-punctuation name from producing `Gym/Exercises/.md`, an
   invisible dotfile. */
const safeName = s => {
  const cleaned = (s || '').toString().replace(/[\\/:*?"<>|#^\[\]]/g, '-').replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, 200).trim() || '-';
};

/* READ A TABLE BY ITS HEADER (L2-12). markdown.js tableToObjects maps cells to
   the schema by POSITION, which is right for a table the app wrote and wrong
   for a hand-made one with the columns in another order or a column of the
   user's own in the middle (waist values shown as weight). Only the write path
   used to look at the header. This reads by header name when the header row
   names the columns:

     - a header that matches the schema position for position (every table the
       app writes, including older ones that stop early or carry an extra
       column on the end) goes straight to tableToObjects, so those read
       exactly as before;
     - a header that names none of the columns is positional as well;
     - otherwise each column is taken from the header cell with its label (or
       key), and a column the header does not name keeps its own position if
       that slot is not already another column's ("Weight" in the Weight (kg)
       slot still reads), else it is empty.

   WRITES are untouched: appendBodyRow still reads positionally and refuses a
   table whose columns are not ours. */
const normHeader = h => String(h === null || h === undefined ? '' : h).trim().toLowerCase();
/* A column's header names: its label, plus, for the WORKOUT table's weight
   column only, the other unit's (issue #29: a session note written in pounds
   says "Weight (lb)" and is the same column). The Body Log's weight is kg and
   nothing else, so its column is matched by its own label alone. */
const WORKOUT_WEIGHT = WORKOUT_COLUMNS.find(c => c.key === 'weight_kg');
const headerNames = c => (c === WORKOUT_WEIGHT ? [c.label, weightHeader('lb')] : [c.label]).map(normHeader);
/* The rule above, once: null when the table reads POSITIONALLY, else which
   header cell each column reads from (`slot`, -1 = none) and the set of cells
   so claimed (`used`). Shared by tableByHeader and extraHeaderLabels, so the
   columns a rewrite keeps are exactly the extra cells the load carried. */
function headerSlots(rawHeader, columns) {
  const header = rawHeader.map(normHeader);
  if (columns.every((c, i) => i >= header.length || headerNames(c).includes(header[i]))) return null;
  const at = columns.map(c => {
    const i = header.findIndex(h => headerNames(c).includes(h));
    return i >= 0 ? i : header.indexOf(c.key);
  });
  if (at.every(i => i < 0)) return null;
  const claimed = new Set(at.filter(i => i >= 0));
  const slot = columns.map((c, i) => (at[i] >= 0 ? at[i] : (i < header.length && !claimed.has(i) ? i : -1)));
  return { slot, used: new Set(slot.filter(i => i >= 0)) };
}
/* Header labels of the cells tableByHeader carries as each row's ROW_EXTRA
   tail, in that order — the user's own columns, for buildMdTable to keep. */
function extraHeaderLabels(text, columns) {
  const rows = parseMdTable(text);
  if (!rows.length) return [];
  const s = headerSlots(rows[0], columns);
  return s ? rows[0].filter((_, i) => !s.used.has(i)) : rows[0].slice(columns.length);
}
function tableByHeader(text, columns) {
  const rows = parseMdTable(text);
  if (!rows.length) return [];
  const s = headerSlots(rows[0], columns);
  if (!s) return tableToObjects(text, columns);
  const { slot, used } = s;
  return rows.slice(1).map(cells => {
    const o = {};
    columns.forEach((col, i) => { o[col.key] = slot[i] >= 0 ? unescMd(cells[slot[i]] ?? '') : ''; });
    const tail = cells.map((c, i) => (used.has(i) ? null : c)).filter(c => c !== null && c !== undefined);
    if (tail.length) o[ROW_EXTRA] = tail.map(unescMd);
    return o;
  });
}

/* ---- what the app last knew about a note ---------------------------------

   A save must change what the APP changed and nothing else: the file may have
   been edited elsewhere since the last reload (another device over iCloud, an
   editor pane), and writing the loaded copy back erases that. So loadAll()
   records, on each frontmatter object, the values it parsed (and the body, or
   for a plan the whole text). A save compares the record against that baseline
   to find the keys the app touched, and applies only those to the file's
   current text.

   The baseline rides on the fm object under a Symbol, the way markdown.js's
   layout does: spread (`{ ...ex.fm, type }`, which every Edit form does)
   copies enumerable symbols, so it survives the record's fm being replaced;
   Object.entries / JSON.stringify never see it. */
const FM_BASE = Symbol.for('gv.fmBase');

/* "Empty" is what serializeFrontmatter drops, so an absent key, '' and [] are
   one state; scalars compare as text ('60' from a file equals 60 from a form). */
const isBlank = x => x === null || x === undefined || x === '' || (Array.isArray(x) && x.length === 0);
const comparable = x => (isBlank(x) ? '' : Array.isArray(x) ? JSON.stringify(x.map(String)) : String(x));

function rememberLoaded(fm, body, text) {
  const vals = {};
  for (const k of Object.keys(fm)) vals[k] = Array.isArray(fm[k]) ? fm[k].slice() : fm[k];
  Object.defineProperty(fm, FM_BASE, { value: { vals, body, text }, enumerable: true, writable: true, configurable: true });
}

/* The current file's frontmatter with only the app's changes laid over it. A
   key the app changed wins over an outside edit of that same key (the user
   just did it on purpose); every other key — and the file's own key order and
   unmodelled lines — is the file's. With no baseline (a record the app built
   itself) every non-empty key is the app's. */
function mergeFrontmatter(currentFm, fm) {
  const base = (fm && fm[FM_BASE]) || null;
  const before = base ? base.vals : {};
  const next = { ...currentFm };
  const keys = new Set([...Object.keys(before), ...Object.keys(fm)]);
  for (const k of keys) {
    if (comparable(before[k]) === comparable(fm[k])) continue;
    if (isBlank(fm[k])) delete next[k]; else next[k] = fm[k];
  }
  return next;
}

/* Exercises a plan line or an exercise goal names that have no exercise note —
   what renaming a note in Obsidian leaves behind. Compared with sameName, the
   one name rule. Returns [{ name, plans: [plan names], goals: [goal names] }],
   in the order first met. */
function findMissingExercises(data) {
  const found = [];
  const note = (raw, kind, owner) => {
    const name = String(raw === null || raw === undefined ? '' : raw).trim();
    /* safeName too: a library line "90/90 Hip Switch" is saved as the note
       "90-90 Hip Switch", and was reported missing beside its own note. */
    if (!name || data.exercises.some(e => sameName(e.name, name) || sameName(e.name, safeName(name)))) return;
    let entry = found.find(m => sameName(m.name, name));
    if (!entry) { entry = { name, plans: [], goals: [] }; found.push(entry); }
    if (entry[kind].indexOf(owner) < 0) entry[kind].push(owner);
  };
  for (const p of data.plans) for (const d of p.model.days) for (const it of d.items) note(it.exercise, 'plans', p.name);
  /* Only goals that MEASURE an exercise (the rule stats.goalIssue uses): a
     leftover `exercise:` on a workouts-per-week goal is read by nothing. */
  for (const g of data.goals) if (/^exercise-/.test(g.fm.metric || '')) note(g.fm.exercise, 'goals', g.name);
  return found;
}

/* THE order of Body Log rows, oldest first — and so what "latest" means: every
   reader (the Profile tiles, the export) takes the LAST row. By the parsed date,
   the one rule for "the date of this note" (stats.workoutDate: dates.fromISO ->
   toISO), never the raw text: as strings a hand-typed `2026-8-6` sorts after
   `2026-11-01` ('8' > '1') and an old figure was shown as the current one. A row
   whose date cannot be read sorts FIRST, where compareWorkouts puts an
   unreadable workout, so it is never the latest (the Profile list is newest
   first, so it falls to the bottom there). Equal days keep file order — the sort
   is stable. Used for the load AND for the rows appendBodyRow writes back, so the
   file and the screen agree. */
const bodyDate = r => workoutDate({ fm: { date: r && r.date } }) || '';
function compareBodyRows(a, b) {
  const x = bodyDate(a), y = bodyDate(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/* ---- file helpers shared with exercise-photo.js ---------------------------
   One copy of each, taking the vault (and a write callback) so a module that
   has no io — the exercise photo saver — uses the same rules as the io does. */

/* THE one "is this path taken?" rule. macOS and iOS are case-INsensitive:
   `bench press.md` and `Bench Press.md` are one file on disk, but
   getAbstractFileByPath is an exact-key map lookup and misses the clash.
   Vault.create checks the adapter case-insensitively, so a name picked with the
   exact lookup threw "File already exists." at the user (L2-10/L2-11), and
   adding an exercise whose name differs only in case from a hand-written note
   replaced that note's body with a bare stub. Returns the file or folder that
   holds the path, whatever its case, or null. */
function existingAtIn(vault, path) {
  const exact = vault.getAbstractFileByPath(path);
  if (exact) return exact;
  const slash = path.lastIndexOf('/');
  /* The parent folder may itself be there under another case (Attachments/
     Bench vs Attachments/bench): resolve it by the same rule. */
  const dir = slash > 0 ? existingAtIn(vault, path.slice(0, slash)) : null;
  const lower = path.toLowerCase();
  return (dir && Array.isArray(dir.children) && dir.children.find(c => String(c.path || '').toLowerCase() === lower)) || null;
}

/* Is `path` on DISK even though the vault index does not list it yet (a fresh
   sync)? Asks the adapter; a host without one, or an adapter that fails,
   answers false and the caller falls back to what create() said. */
async function onDiskAt(vault, path) {
  const ad = vault.adapter;
  if (!ad || typeof ad.exists !== 'function') return false;
  try { return !!(await ad.exists(path)); } catch (e) { return false; }
}

/* A folder at `path`, created when missing; resolves the path it really has (a
   folder that exists in another letter case is used as it is, not doubled).
   `onWrite(path)` is told before the create so the watcher can skip it. A
   create that loses a race with another create is not an error; a FILE in the
   way is. */
async function ensureFolderAt(vault, path, onWrite) {
  const isFolder = f => !!f && Array.isArray(f.children);
  const have = existingAtIn(vault, path);
  if (isFolder(have)) return have.path;
  if (typeof onWrite === 'function') onWrite(path);
  try { await vault.createFolder(path); }
  catch (e) { if (!isFolder(existingAtIn(vault, path))) throw e; } // swallow create races
  const made = existingAtIn(vault, path);
  return made ? made.path : path;
}

/* Create a NEW file at `<base>.<ext>`, or `<base> 2.<ext>`, `<base> 3.<ext>`…
   when that name is taken. Taken means in the vault index (existingAtIn, case-
   insensitive) OR on disk (onDiskAt) — and, because the disk can still change
   between that check and the write, a create that fails while the name turns
   out to exist moves on to the next number too. Any other failure throws.
   `create(path)` does the actual vault call (v.create for text,
   v.createBinary for a photo); `onWrite(path)` is called before it and again
   after it succeeds. Never overwrites. Bounded, so a broken host cannot spin. */
const MAX_NUMBERED = 100;
async function createNumberedAt(vault, base, ext, create, onWrite) {
  const note = typeof onWrite === 'function' ? onWrite : () => {};
  for (let n = 1; n <= MAX_NUMBERED; n++) {
    const path = n === 1 ? `${base}.${ext}` : `${base} ${n}.${ext}`;
    if (existingAtIn(vault, path) || await onDiskAt(vault, path)) continue;
    try {
      note(path);
      await create(path);
      note(path);
      return path;
    } catch (e) {
      const exists = existingAtIn(vault, path) || await onDiskAt(vault, path) || /already exists/i.test(String(e && e.message || e));
      if (!exists) throw e;
    }
  }
  throw new Error(`could not find a free name for "${base}.${ext}" — nothing was saved.`);
}

/* Record a write of `path` as the app's own: the watcher (controller.js
   isOwnWrite) skips a vault event only for a path that has an own-write within
   the last 1.5 s, so an outside edit to some OTHER note in that window is not
   dropped. Never throws. */
function markOwnWrite(plugin, path) {
  if (!plugin || !path) return;
  const now = Date.now();
  if (!(plugin._ownWrites instanceof Map)) plugin._ownWrites = new Map();
  const own = plugin._ownWrites;
  own.set(path, now);
  if (own.size > 200) for (const [k, t] of own) if (now - t > 10000) own.delete(k);
}

/* What a response says it is, for downloadMedia: true only for a real image.
   A host that answers 200 with an HTML "hotlink blocked" page is not one, and
   saving it as x.jpg re-pointed the note at a file nothing can draw. A specific
   content-type header decides (key matched case-insensitively); with no header,
   or a generic one (application/octet-stream, binary/octet-stream,
   application/binary), the first bytes decide (JPEG, PNG, GIF, WEBP). */
function isImageResponse(res) {
  const headers = res && res.headers && typeof res.headers === 'object' ? res.headers : null;
  let ct = '';
  if (headers) for (const k of Object.keys(headers)) if (k.toLowerCase() === 'content-type') ct = String(headers[k] === null || headers[k] === undefined ? '' : headers[k]).trim();
  /* A specific type decides: image/* is kept, text/html or application/json
     is not, whatever the bytes look like. Only a MISSING or GENERIC type
     (application/octet-stream and its aliases, which CDNs and object stores
     send for real pictures) falls through to the magic bytes. */
  if (ct && !/^(application\/octet-stream|binary\/octet-stream|application\/binary)\s*(;|$)/i.test(ct)) return /^image\//i.test(ct);
  const buf = res && res.arrayBuffer;
  if (!buf || typeof buf.byteLength !== 'number') return false;
  const b = new Uint8Array(buf, 0, Math.min(buf.byteLength, 12));
  const at = (i, s) => s.every((x, j) => b[i + j] === x);
  if (b.length >= 3 && at(0, [0xff, 0xd8, 0xff])) return true;                  // JPEG
  if (b.length >= 4 && at(0, [0x89, 0x50, 0x4e, 0x47])) return true;            // PNG
  if (b.length >= 3 && at(0, [0x47, 0x49, 0x46])) return true;                  // GIF
  if (b.length >= 12 && at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return true; // WEBP: RIFF....WEBP
  return false;
}

/* `folder`: stay in this one, whatever the settings say later (scaffold). */
function makeIo(plugin, folder) {
  const app = plugin.app;
  const v = app.vault;

  const root = () => normalizePath(folder || plugin.settings.gymFolder || 'Gym');
  const paths = {
    root,
    exercises: () => `${root()}/Exercises`,
    plans: () => `${root()}/Plans`,
    workouts: () => `${root()}/Workouts`,
    goals: () => `${root()}/Goals`,
    profile: () => `${root()}/Profile.md`,
    rewards: () => `${root()}/Rewards.md`,
    bodyLog: () => `${root()}/Body Log.md`,
    attachments: () => `${root()}/Attachments`,
    exports: () => `${root()}/Exports`,
    voice: () => `${root()}/Voice`,
  };

  /* Record a write of `path` (see markOwnWrite). */
  const stamp = path => { markOwnWrite(plugin, path); };

  /* Stamp before the write (the vault event can fire before its promise
     resolves) AND after it (a slow iCloud write must not outlive the window). */
  const tracked = async (path, write) => {
    stamp(path);
    const out = await write();
    stamp(path);
    return out;
  };

  /* One save at a time per path. A save compares the file's current text with
     what the app last knew, and records what it wrote as the new baseline —
     two overlapping saves of one note would see each other's write as an
     outside edit. The tail never rejects, so one failed save does not wedge
     the queue. The Map lives on the PLUGIN, so every io made for it (the
     view's, the settings tab's) queues in the same place: an io of its own
     would not wait for a save already running. */
  const queues = plugin._ioQueues instanceof Map ? plugin._ioQueues : (plugin._ioQueues = new Map());
  function exclusive(path, work) {
    const run = (queues.get(path) || Promise.resolve()).then(work);
    const tail = run.catch(() => {});
    queues.set(path, tail);
    tail.then(() => { if (queues.get(path) === tail) queues.delete(path); });
    return run;
  }

  const tell = msg => {
    try { new Notice(`Gym: ${msg}`, 8000); } catch (e) { /* no host Notice (headless tests) */ }
  };

  /* A NOTE THAT IS NOT READABLE MUST NEVER BE REPLACED. On iCloud a file can be
     known (size > 0) before its text has arrived, and it can be on disk before
     the vault index lists it. Reading '' from a file with bytes is therefore "not
     here yet", never "an empty note": saving over it would discard everything it
     holds. A file that is truly empty (size 0) is empty. `bytes` is the size the
     platform reported for it. */
  const notHereYet = (text, bytes) => text === '' && bytes > 0;
  /* Thrown from inside a process() callback to ABORT the write: returning the text
     unchanged would write '' back over a file whose text had not arrived. */
  const NOT_HERE_YET = new Error('The note is not readable yet');
  const awayText = name => `"${name}" hasn't downloaded to this device yet — nothing was saved. Open it in Obsidian, then try again.`;

  /* Apply `change(currentText)` to the file's CURRENT text on disk
     (vault.process), never to a copy read earlier. `change` returns the new
     text, or null to leave the file alone. Never creates: a note deleted
     outside the app resolves { gone: true } instead of coming back from the
     dead (a path that vanishes between the lookup and the write rejects out of
     process() and is read the same way).

     A note whose text has not arrived (notHereYet) resolves { away: true } and
     is not written at all: `change` would work from '' and replace the whole
     note. Thrown from inside process(), so not even '' is written back. Every
     caller must handle `away` as well as `gone`. */
  async function applyToFile(path, change) {
    const f = path ? v.getFileByPath(path) : null;
    if (!f) return { gone: true };
    let text = null;
    try {
      await tracked(path, () => v.process(f, current => {
        if (notHereYet(current, f.stat && f.stat.size)) throw NOT_HERE_YET;
        text = change(current);
        return text === null ? current : text;
      }));
    } catch (e) {
      if (e === NOT_HERE_YET) return { gone: false, away: true, text: null };
      if (!v.getFileByPath(path)) return { gone: true };
      throw e;
    }
    return { gone: false, text };
  }

  async function ensureFolder(path) {
    await ensureFolderAt(v, path, stamp);
  }

  const existingAt = path => existingAtIn(v, path);
  const taken = path => !!existingAt(path);

  async function writeIfAbsent(path, content) {
    if (taken(path)) return false;
    await tracked(path, () => v.create(path, content));
    return true;
  }

  async function readNotesIn(folderPath) {
    const folder = v.getFolderByPath(folderPath);
    if (!folder) return [];
    const out = [];
    const walk = f => {
      for (const child of f.children) {
        if (child instanceof TFolder) walk(child);
        else if (child instanceof TFile && child.extension === 'md') out.push(child);
      }
    };
    walk(folder);
    out.sort((a, b) => a.basename.localeCompare(b.basename));
    return out;
  }

  /* ---- load everything ------------------------------------------------ */

  /* The plans of the last load: what setActivePlan knows of a note it cannot read now. */
  let loadedPlans = [];

  async function loadAll() {
    /* The one unit this load reads weights in: the setting can change while it runs. */
    const unit = weightUnit(plugin.settings);
    const data = { weightUnit: unit, profile: { fm: {}, body: '' }, body: [], exercises: [], plans: [], goals: [], workouts: [], present: false, unreadable: 0, unreadablePaths: [], duplicateExercises: [], missingExercises: [], foldedHeadings: [], rootExists: false };
    /* Mid-index (a fresh device, a big iCloud sync) an individual read can
       fail while the rest are fine. Skipping the file that failed and
       counting it beats losing the entire load to one bad read. */
    const read = async f => {
      try { return await v.cachedRead(f); }
      /* Record WHICH file failed, not just how many: "3 files could not be
         read" gives the user nothing to act on. */
      catch (e) { data.unreadable++; data.unreadablePaths.push(f.path); return null; }
    };
    data.rootExists = !!v.getFolderByPath(root());

    const profileFile = v.getFileByPath(paths.profile());
    if (profileFile) {
      const text = await read(profileFile);
      if (text !== null) {
        const { fm, body } = parseFrontmatter(text);
        rememberLoaded(fm, body);
        data.profile = { fm, body, file: profileFile };
        data.present = true;
      }
    }

    const bodyFile = v.getFileByPath(paths.bodyLog());
    if (bodyFile) {
      const text = await read(bodyFile);
      if (text !== null) {
        const { body } = parseFrontmatter(text);
        data.body = tableByHeader(body, BODY_COLUMNS).sort(compareBodyRows);
        data.bodyFile = bodyFile;
        data.present = true;
      }
    }

    for (const f of await readNotesIn(paths.exercises())) {
      const text = await read(f);
      if (text === null) continue;
      const { fm, body } = parseFrontmatter(text);
      /* Identity is the BASENAME, but readNotesIn walks subfolders, so
         Exercises/Push/Bench.md and Exercises/Pull/Bench.md are two records
         called "Bench". Lookups use .find(), so the second is unreachable
         from the detail page and refreshSeedMedia only ever patches the
         first. Restructuring identity to the full path ripples through every
         page and is deliberately NOT done mid-release — but the clash must
         not stay silent, so record it and let the UI say so. */
      if (data.exercises.some(e => sameName(e.name, f.basename))) data.duplicateExercises.push(f.path);
      rememberLoaded(fm, body);
      data.exercises.push({ name: f.basename, file: f, fm, body });
      data.present = true;
    }
    for (const f of await readNotesIn(paths.plans())) {
      const text = await read(f);
      if (text === null) continue;
      const { fm, body } = parseFrontmatter(text);
      /* A plan's body is regenerated from the model on save, so its baseline
         is the WHOLE text: savePlan refuses if the note is no longer that. */
      rememberLoaded(fm, undefined, text);
      data.plans.push({ name: f.basename, file: f, fm, model: parsePlanBody(body) });
      data.present = true;
    }
    for (const f of await readNotesIn(paths.goals())) {
      const text = await read(f);
      if (text === null) continue;
      const { fm, body } = parseFrontmatter(text);
      rememberLoaded(fm, body);
      data.goals.push({ name: f.basename, file: f, fm, body });
      data.present = true;
    }
    for (const f of await readNotesIn(paths.workouts())) {
      const text = await read(f);
      if (text === null) continue;
      const { fm, body } = parseFrontmatter(text);
      /* In the unit of the setting, whatever unit the note was written in (units.readWorkout). */
      data.workouts.push(readWorkout({ name: f.basename, file: f, fm, rows: tableByHeader(body, WORKOUT_COLUMNS), pain: parsePain(body) },
        tableWeightUnit(tableHeaderLabels(body)), unit));
      data.present = true;
    }
    /* Sorted by stats.compareWorkouts, the one order for workout notes: by
       workoutDate() (not the raw frontmatter string: a sloppy `2026-8-6`
       sorted AFTER `2026-09-01` lexically and became the "last session" the
       dashboard reads), then by time of day when the note gives one, then by
       file name. Unreadable dates sort first, so they never displace a real
       one. Two sessions on the SAME day (saveWorkout supports that) used to be
       left in file-name order, so "last" was whichever name sorted last. */
    data.workouts.sort(compareWorkouts);
    /* A weight goal keeps the unit it was set in: stats.goalCurrent reads the
       history in `weightUnit`; `readUnit` is what the rows above are in. */
    for (const g of data.goals) {
      if (g.fm.metric !== 'exercise-weight') continue;
      g.readUnit = unit;
      g.weightUnit = goalWeightUnit(g.fm, goalCreatedISO(g), data.workouts, g.readUnit);
    }
    loadedPlans = data.plans;
    /* Plans and goals name exercises; a renamed or deleted note leaves the
       name pointing at nothing. Said out loud on the Exercises page. */
    data.missingExercises = findMissingExercises(data);
    /* A `## Heading` with no (weekday) is read as part of the day above it
       (plan-parse.js keeps that parse on purpose); say so, per plan. */
    for (const p of data.plans) {
      for (const h of (p.model && p.model.folded) || []) data.foldedHeadings.push({ heading: h.heading, plan: p.name, day: h.day });
    }
    return data;
  }

  /* ---- writes --------------------------------------------------------- */

  /* The three NOTE writers below (profile, exercise, goal) and savePlan share
     one rule: the change is applied to the file's current text inside
     vault.process(), so an edit made elsewhere since the last reload survives.
     Each returns true when it wrote, and false when it deliberately did not —
     in which case the user has already been told why (a Notice), because
     several callers only log a failure and a phone has no console. */
  async function saveProfile(fm, body) {
    await ensureFolder(root());
    const path = paths.profile();
    const base = fm[FM_BASE] || null;
    if (!v.getFileByPath(path)) {
      /* No note and none was loaded: this save CREATES the profile (first
         run). A profile that WAS loaded and is gone now is not ours to
         resurrect. */
      if (base) { tell('your profile note was deleted or moved outside the app — nothing was saved.'); return false; }
      await tracked(path, () => v.create(path, serializeFrontmatter(fm) + '\n' + (body || '')));
      return true;
    }
    return exclusive(path, async () => {
      const res = await applyToFile(path, current => {
        const cur = parseFrontmatter(current);
        /* The body the caller hands back is the one it loaded; only a body
           it actually changed replaces the file's own. */
        const nextBody = base && body !== undefined && body !== base.body ? (body || '') : cur.body;
        return serializeFrontmatter(mergeFrontmatter(cur.fm, fm)) + '\n' + nextBody;
      });
      if (res.gone) { tell('your profile note was deleted or moved outside the app — nothing was saved.'); return false; }
      if (res.away) { tell(awayText('Profile')); return false; }
      rememberLoaded(fm, body);
      return true;
    });
  }

  async function appendBodyRow(row) {
    await ensureFolder(root());
    const path = paths.bodyLog();
    /* The form sends EVERY column, unmeasured ones as '' — drop those
       before the merge or an evening resting-HR entry blanks the morning's
       weight (empty must mean "not remeasured", never "erase"). Copy first:
       `row` is the open modal's live values object, and deleting keys out of
       it under the caller is a landmine for anyone who reads it after the
       await. */
    row = Object.fromEntries(Object.entries(row).filter(([, v]) => String(v ?? '').trim() !== ''));

    /* This file may be one the USER writes in. Rebuilding it as
       `frontmatter + one table` deleted their headings, prose, whole
       sections and any column our schema doesn't know — so we now touch
       only the lines of our own table, and refuse outright if the first
       table isn't ours rather than overwriting something we can't read.
       Worked out on the text the change is APPLIED to (inside vault.process),
       never on a copy read earlier: two saves close together, or the other
       phone's row arriving mid-save, used to lose a row. */
    const merged = text => {
      const header = tableHeaderLabels(text);
      if (header && !BODY_COLUMNS.every((c, i) => i >= header.length || header[i] === c.label)) {
        throw new Error(`Body Log: the first table in "${path}" isn't the measurement log — its columns don't match. Nothing was written. Move your own table below the log table.`);
      }
      const extraLabels = header ? header.slice(BODY_COLUMNS.length) : [];
      const rows = tableToObjects(text, BODY_COLUMNS);
      // One row per date: logging twice on a day updates in place.
      const i = rows.findIndex(r => r.date === row.date);
      if (i >= 0) rows[i] = { ...rows[i], ...row };
      else rows.push(row);
      rows.sort(compareBodyRows);
      const table = buildMdTable(BODY_COLUMNS, rows, extraLabels);
      const next = replaceFirstTable(text, table);
      return next !== null ? next : text.replace(/\n*$/, '\n\n') + table + '\n';
    };

    /* One save of this note at a time (exclusive). No note yet: create it —
       and if another device created it first (create says it exists), merge
       into theirs on the next round. A note deleted mid-save is created
       fresh on the next round. */
    return exclusive(path, async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (!v.getFileByPath(path)) {
          try {
            await tracked(path, () => v.create(path, buildMdTable(BODY_COLUMNS, [row]) + '\n'));
            return;
          } catch (e) {
            if (v.getFileByPath(path)) continue;
            throw e;
          }
        }
        const res = await applyToFile(path, merged);
        /* Thrown, like the refusal in merged(): the form says why it failed. */
        if (res.away) throw new Error(awayText('Body Log'));
        if (!res.gone) return;
      }
      throw new Error(`Body Log: could not write "${path}".`);
    });
  }

  /* ---- rewards ledger (Gym/Rewards.md) --------------------------------------

     An append-only list, one line per award (rewards-ledger.js owns the format).
     XP is the sum of its lines, so there is nothing stored to drift, and the
     file lives in the vault rather than data.json because data.json syncs as a
     whole file and the other device's settings save would clobber it.

     appendRewards writes ONLY the new lines, and it applies them to the file's
     CURRENT text inside vault.process (via applyToFile), never to a copy read
     earlier: a line another device synced in since our last read is kept, ours
     lands after it. Keys already in that current text are skipped, so a retry,
     a double-tap or the same session finishing on two devices cannot pay twice.
     Saves of this one file run through exclusive(), so two appends in flight
     both land. Its path is stamped in _ownWrites like every other write here.

     LIMIT: if iCloud resolves a genuine two-device conflict by keeping one whole
     copy of the file, the other device's lines in that copy are gone; the
     ledger cannot know a session was paid. Appending (never rewriting) makes
     that the only way a line is lost.

     Rewards off (settings.rewards === false): readRewards returns an empty ledger
     and appendRewards writes nothing - neither touches the vault. */
  function findRewardsFile() {
    const path = paths.rewards();
    const exact = v.getFileByPath(path);
    if (exact) return exact;
    /* macOS and iOS volumes are case-insensitive: a hand-made `rewards.md` is
       this file, and creating a second one would be refused (see writeIfAbsent). */
    const dir = v.getFolderByPath(root());
    const lower = path.toLowerCase();
    return (dir && (dir.children || []).find(c => c instanceof TFile && (c.path || '').toLowerCase() === lower)) || null;
  }

  /* The ledger when the vault index has no entry for it but the disk may: Obsidian's
     adapter reads the disk directly. Resolves null when no such file exists (or the
     host has no adapter), else {text, bytes, path} where `bytes` is what the disk
     says the file weighs. A read that throws is {error: true}. */
  async function ledgerOnDisk() {
    const ad = v.adapter;
    const path = paths.rewards();
    if (!ad || typeof ad.exists !== 'function' || typeof ad.read !== 'function') return null;
    let there = false;
    try { there = await ad.exists(path); } catch (e) { return null; }
    if (!there) return null;
    try {
      const text = await ad.read(path);
      let bytes = 0;
      try { const st = typeof ad.stat === 'function' ? await ad.stat(path) : null; bytes = (st && st.size) || 0; } catch (e) { /* size unknown: 0 */ }
      return { text: typeof text === 'string' ? text : '', bytes: typeof text === 'string' ? bytes : 1, path };
    } catch (e) { return { error: true, path }; }
  }

  /* The parsed ledger: parseLedger's result plus {exists, disabled, unreadable}. */
  async function readRewards() {
    const base = (text, extra) => Object.assign(rewardsLedger.parseLedger(text), { exists: false, disabled: false, unreadable: false }, extra);
    if (!rewardsEnabled(plugin.settings)) return base('', { disabled: true });
    const f = findRewardsFile();
    if (!f) {
      const d = await ledgerOnDisk();
      if (!d) return base('');
      if (d.error || notHereYet(d.text, d.bytes)) return base('', { exists: true, unreadable: true });
      return base(d.text, { exists: true });
    }
    try {
      const text = await v.read(f);
      if (notHereYet(text, f.stat && f.stat.size)) return base('', { exists: true, unreadable: true });
      return base(text, { exists: true });
    } catch (e) { return base('', { exists: true, unreadable: true }); }
  }

  /* entries: [{date, kind, key, xp, note}] (rewards.awardsForSession's output).
     Resolves {appended, skipped, created, disabled} - plus `unreadable: true` when
     the ledger exists but will not read yet, and `unavailable: true` when it is on
     disk but neither the vault index nor the adapter can give it to us. In both of
     those NOTHING was written and nothing was lost: the caller keeps the awards and
     tries again. It rejects only when the vault itself fails, so the caller should
     catch - a failed award must not fail a finished session. */
  async function appendRewards(entries) {
    const list = Array.isArray(entries) ? entries : [];
    if (!rewardsEnabled(plugin.settings)) return { appended: [], skipped: [], created: false, disabled: true };
    if (!list.length) return { appended: [], skipped: [], created: false, disabled: false };
    await ensureFolder(root());
    const none = extra => Object.assign({ appended: [], skipped: [], created: false, disabled: false }, extra);
    return exclusive(paths.rewards(), async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const f = findRewardsFile();
        if (f) {
          /* Nothing new on disk -> no write at all (no mtime churn for sync). */
          const had = await v.read(f);
          if (notHereYet(had, f.stat && f.stat.size)) return none({ unreadable: true });
          const pre = rewardsLedger.appendToText(had, list);
          if (!pre.appended.length) return none({ skipped: pre.skipped });
          let result = null;
          const res = await applyToFile(f.path, current => {
            result = rewardsLedger.appendToText(current, list);
            return result.appended.length ? result.text : null;
          });
          if (res.away) return none({ unreadable: true });   // went back to "not here yet" since the read above
          if (res.gone) continue;                      // deleted under us: create it next round
          return { appended: result.appended, skipped: result.skipped, created: false, disabled: false };
        }
        const made = rewardsLedger.appendToText(null, list);
        if (!made.appended.length) return none({ skipped: made.skipped });
        try {
          await tracked(paths.rewards(), () => v.create(paths.rewards(), made.text));
          return { appended: made.appended, skipped: made.skipped, created: true, disabled: false };
        } catch (e) {
          /* Another device created it first: append to theirs on the next round. */
          if (findRewardsFile()) continue;
          /* "Already exists" while the vault index has no such file: it is on disk
             and the index has not caught up (a fresh iCloud sync). Never drop the
             award and never create over it: go to the disk through the adapter. */
          const onDisk = await appendOnDisk(list);
          if (onDisk) return onDisk;
          throw e;
        }
      }
      throw new Error(`Rewards: could not write "${paths.rewards()}".`);
    });
  }

  /* The unindexed-file append: Obsidian's adapter, which reads and writes the disk
     itself. Resolves null when there is no such file on disk (the create failed for
     some other reason: the caller rethrows), {unavailable} when the file is there
     but will not read (nothing written), else the append's result. Runs inside
     appendRewards' exclusive(), so two appends do not interleave. */
  async function appendOnDisk(list) {
    const d = await ledgerOnDisk();
    if (!d) return null;
    const none = extra => Object.assign({ appended: [], skipped: [], created: false, disabled: false }, extra);
    if (d.error || notHereYet(d.text, d.bytes)) return none({ unavailable: true });
    const pre = rewardsLedger.appendToText(d.text, list);
    if (!pre.appended.length) return none({ skipped: pre.skipped });
    let result = null;
    const change = current => {
      if (notHereYet(current, d.bytes)) throw NOT_HERE_YET;
      result = rewardsLedger.appendToText(current, list);
      return result.appended.length ? result.text : current;
    };
    try {
      await tracked(d.path, async () => {
        /* adapter.process applies the change to the file's text as it is when it runs;
           a host without it gets read-then-write of the text just checked. */
        if (typeof v.adapter.process === 'function') await v.adapter.process(d.path, change);
        else await v.adapter.write(d.path, change(d.text));
      });
    } catch (e) {
      if (e === NOT_HERE_YET) return none({ unavailable: true });
      throw e;
    }
    return { appended: result.appended, skipped: result.skipped, created: false, disabled: false };
  }

  async function createExercise(ex) {
    await ensureFolder(paths.exercises());
    const path = `${paths.exercises()}/${safeName(ex.name)}.md`;
    const fm = { type: ex.type, muscles: ex.muscles, equipment: ex.equipment, unit: ex.unit, motion_sensitivity: ex.motion_sensitivity, image: ex.image, video: ex.video,
      pattern: ex.pattern, difficulty: ex.difficulty, explosive: ex.explosive };
    return writeIfAbsent(path, serializeFrontmatter(fm) + '\n' + (ex.note ? ex.note + '\n' : ''));
  }

  /* Exercise and goal notes: patch the keys the app changed, keep the file's
     current body (the app never edits it) — see mergeFrontmatter. */
  async function saveNote(rec) {
    const path = rec.file && rec.file.path;
    return exclusive(path, async () => {
      const res = await applyToFile(path, current => {
        const cur = parseFrontmatter(current);
        const base = rec.fm[FM_BASE] || null;
        const nextBody = base && rec.body !== undefined && rec.body !== base.body ? (rec.body || '') : cur.body;
        return serializeFrontmatter(mergeFrontmatter(cur.fm, rec.fm)) + '\n' + nextBody;
      });
      if (res.gone) { tell(`"${rec.name}" was deleted or moved outside the app — nothing was saved.`); return false; }
      if (res.away) { tell(awayText(rec.name)); return false; }
      rememberLoaded(rec.fm, rec.body);
      return true;
    });
  }

  const saveExercise = exRec => saveNote(exRec);

  async function createGoal(goal) {
    await ensureFolder(paths.goals());
    const path = `${paths.goals()}/${safeName(goal.name)}.md`;
    return writeIfAbsent(path, serializeFrontmatter(goal.fm) + '\n' + (goal.note ? goal.note + '\n' : ''));
  }

  const saveGoal = goalRec => saveNote(goalRec);

  async function createPlan(name, fm, body) {
    await ensureFolder(paths.plans());
    const path = `${paths.plans()}/${safeName(name)}.md`;
    return writeIfAbsent(path, serializeFrontmatter(fm || {}) + '\n' + (body || ''));
  }

  /* A plan's body is rebuilt from its model, so it cannot be patched key by
     key: if the note is no longer the text this record was loaded from (or
     last wrote), something else edited it, and rebuilding would erase that.
     Leave the file alone, say so, and let the caller reload. */
  async function savePlan(planRec) {
    const path = planRec.file && planRec.file.path;
    return exclusive(path, async () => {
      const base = planRec.fm[FM_BASE] || null;
      let outside = false;
      const res = await applyToFile(path, current => {
        if (base && typeof base.text === 'string' && current !== base.text) { outside = true; return null; }
        return serializeFrontmatter(planRec.fm) + '\n' + serializePlanBody(planRec.model);
      });
      if (res.gone) { tell(`"${planRec.name}" was deleted or moved outside the app — nothing was saved.`); return false; }
      if (res.away) { tell(awayText(planRec.name)); return false; }
      if (outside) { tell(`"${planRec.name}" changed outside the app — reloaded. Make your edit again.`); return false; }
      rememberLoaded(planRec.fm, undefined, res.text);
      return true;
    });
  }

  /* Exactly one plan active: activating one deactivates the rest, so
     "today's workout" is never ambiguous. A null target switches them ALL
     off (the plan page's Active switch): every plan is then stamped
     `active: false`, including a hand-written note with no `active` key,
     because plan-parse.activePlanOf lets a key-less plan stand in when
     nothing is flagged — and "off" must not hand Today to the next plan.

     WHAT TO WRITE IS DECIDED FROM EACH NOTE'S CURRENT TEXT, inside the write,
     never from the record in memory: a phone that is behind (another phone
     switched plan Y on since this one loaded) used to skip Y as "already
     off", and two notes ended `active: true`. Now the target ends
     `active: true`, and every other note that is a main plan NOW (not
     parallel/fallback — plan-parse.mainPlansOf's rule) ends `active: false`
     unless it already says so. A key-less main note is stamped too, for the
     reason above. A note that has become an add-on or backup since the load
     is left alone (`active` means nothing there). A note already right is not
     written. */
  async function setActivePlan(plans, target) {
    /* `plans` is the in-memory list. A main plan another device created and
       flagged active, synced in since this one loaded, is not in it, and was
       left active beside the new one. So the notes now in the Plans folder
       that have no record here are walked too, with the same per-file rule
       (decided from the current text inside the write); they are never the
       target, so they always end off. A folder that cannot be listed leaves
       just the known plans, as before. */
    const known = new Set(plans.map(p => p.file && p.file.path));
    const extra = [];
    try {
      for (const f of await readNotesIn(paths.plans())) {
        if (!known.has(f.path)) extra.push({ name: f.basename, file: f, fm: null });
      }
    } catch (e) { /* only the known plans */ }
    /* The target first: when its note has not downloaded it cannot be switched
       on, and then nothing else may be switched off either (Today would be left
       with no plan). Resolves false in that case, true otherwise. */
    const all = plans.concat(extra);
    const ordered = target ? [target].concat(all.filter(p => p !== target)) : all;
    for (const p of ordered) {
      const want = p === target;
      let away = false;
      /* Patch the FRONTMATTER only. savePlan re-serializes the body from the
         parsed model, so flipping a flag used to rewrite every other plan's
         prose and list formatting too — a plan switch has no business
         touching a body the user wrote. Applied to the file's current text,
         like every save here, and the new text becomes the record's baseline
         so a later savePlan does not mistake this write for an outside edit. */
      await exclusive(p.file.path, async () => {
        let ends = null;
        const res = await applyToFile(p.file.path, current => {
          const { fm, body } = parseFrontmatter(current);
          if (!want && mainPlansOf([{ fm }]).length === 0) return null;   // an add-on/backup now
          ends = want;
          if (String(fm.active) === String(want)) return null;            // already says so
          fm.active = want;
          return serializeFrontmatter(fm) + '\n' + body;
        });
        if (res.gone) { tell(`"${p.name}" was deleted or moved outside the app — nothing was saved.`); return; }
        if (res.away) {
          away = true;
          if (want) tell(awayText(p.name));
          /* An add-on, or a plan already off, needed no write. */
          const known = p.fm ? p : loadedPlans.find(l => l.file.path === p.file.path);
          if (!want && (!known || (mainPlansOf([known]).length && String(known.fm.active) === 'true'))) tell(`"${p.name}" hasn't downloaded to this device yet, so it may still be switched on. Once it is here, check it on the Plans page.`);
          return;
        }
        if (!p.fm) return;   // a note with no record here: nothing in memory to update
        if (ends !== null) p.fm.active = ends;
        if (res.text !== null) rememberLoaded(p.fm, undefined, res.text);
      });
      if (away && want) return false;
    }
    return true;
  }

  /* Pause or resume a plan that runs alongside the active one (plan-parse.js
     isPaused). Patches the FRONTMATTER only, exactly like setActivePlan: the
     change is applied to the note's CURRENT text, every other key and the
     whole body are the file's own, and the new text becomes the record's
     baseline so a later savePlan does not mistake this write for an outside
     edit. Pausing writes `paused: true`; resuming REMOVES the key rather than
     writing `paused: false`, so a note that was never paused ends up byte for
     byte what it was. Nothing is written when the note already says so.
     Written through applyToFile, so the path is stamped in _ownWrites and the
     vault watcher does not bounce it. Resolves true when the note now says
     what was asked, false when it was deleted outside the app. */
  async function setPaused(plan, paused) { return setPlanFlag(plan, 'paused', paused); }

  /* Star or unstar a plan. Same write as setPaused, under its own key. */
  async function setFavourite(plan, on) { return setPlanFlag(plan, 'favourite', on); }

  /* Make a plan main, alongside or fills-gaps (plan-parse.withRole says what
     the frontmatter becomes). Frontmatter only, applied to the note's current
     text like setPlanFlag; the body is the file's own. Resolves true when the
     note now says what was asked, false when it was deleted outside the app.
     `opts` ({ on }) is handed to withRole as it is: a boolean `on` there sets
     the plan on or off instead of the on/off withRole would work out. */
  async function setPlanRole(plan, role, opts) {
    const path = plan.file && plan.file.path;
    return exclusive(path, async () => {
      let nextFm = null;
      const res = await applyToFile(path, current => {
        const { fm, body } = parseFrontmatter(current);
        nextFm = withRole(fm, role, opts);
        return nextFm ? serializeFrontmatter(nextFm) + '\n' + body : null;
      });
      if (res.gone) { tell(`"${plan.name}" was deleted or moved outside the app — nothing was saved.`); return false; }
      if (res.away) { tell(awayText(plan.name)); return false; }
      if (res.text !== null && nextFm) {
        for (const k of Object.keys(plan.fm)) delete plan.fm[k];
        Object.assign(plan.fm, nextFm);
        rememberLoaded(plan.fm, undefined, res.text);
      }
      return true;
    });
  }

  async function setPlanFlag(plan, key, on) {
    return patchPlan(plan, fm => {
      const is = String(fm[key]) === 'true';
      if (on === is && (on || !(key in fm))) return false;
      if (on) fm[key] = true; else delete fm[key];
      return true;
    });
  }

  /* The running-ladder week the lifter picked and the date it counts from
     (run-ladder.js reads them). The only thing that writes either key. */
  async function setRunWeek(plan, week, from) {
    return patchPlan(plan, fm => { fm.ladder_week = week; fm.ladder_week_from = from; return true; });
  }

  /* `change(fm)` edits a frontmatter object in place and says whether it did:
     run on the note's current text, then on the record in memory. */
  async function patchPlan(plan, change) {
    const path = plan.file && plan.file.path;
    return exclusive(path, async () => {
      const res = await applyToFile(path, current => {
        const { fm, body } = parseFrontmatter(current);
        return change(fm) ? serializeFrontmatter(fm) + '\n' + body : null;
      });
      if (res.gone) { tell(`"${plan.name}" was deleted or moved outside the app — nothing was saved.`); return false; }
      if (res.away) { tell(awayText(plan.name)); return false; }
      if (res.text !== null) {
        change(plan.fm);
        rememberLoaded(plan.fm, undefined, res.text);
      }
      return true;
    });
  }

  /* Create a NEW file at `<base>.<ext>`, `<base> 2.<ext>`… (createNumberedAt:
     never overwrites, index AND disk). Text by default; `binary` writes the
     bytes with createBinary. */
  const createNumbered = (base, ext, content, binary) => createNumberedAt(v, base, ext,
    p => tracked(p, () => (binary ? v.createBinary(p, content) : v.create(p, content))));

  async function saveWorkout(session) {
    await ensureFolder(paths.workouts());
    const base = safeName(`${session.date}${session.day ? ' ' + session.day : ''}`) || session.date;
    const fm = { date: session.date, plan: session.plan, day: session.day };
    /* `kind` is how a weekly-challenge go is told from a session when the note
       is read back (stats.isChallengeRun reads fm.kind). Written only when the
       caller names one, so every ordinary session note keeps exactly the four
       lines it always had. Sits after `day` and before `duration_min`. */
    if (typeof session.kind === 'string' && session.kind.trim() !== '') fm.kind = session.kind.trim();
    fm.duration_min = session.duration_min;
    /* The other plans' lines this session counts for too, the ones to be done again there
       (overlap.js), and what was swapped for what (swap.js). Only when there are any. */
    for (const key of ['also_done', 'do_both', 'swapped']) if (Array.isArray(session[key]) && session[key].length) fm[key] = session[key];
    /* A second session the same day gets a numbered file, not an overwrite —
       and so does a same-name note another phone synced in that the index
       has not listed yet (it used to fail every retry with "File already
       exists."). */
    /* The weight header says the unit the sets were typed in (issue #29): the one the
       session started in, when the caller names it (`session.weightUnit`). A kg note is
       exactly what it always was, a pounds note says "Weight (lb)". */
    const pain = painText(session.pain, session.rows.map(r => r.exercise));
    return createNumbered(`${paths.workouts()}/${base}`, 'md',
      serializeFrontmatter(fm) + '\n' + buildMdTable(workoutColumns(session.weightUnit || weightUnit(plugin.settings)), session.rows) + '\n' + (pain ? '\n' + pain : ''));
  }

  /* One pain answer with no session around it (Running's "Check again"). Into `file`, a
     note of that day, on its current text and leaving every other line as it is; or, with
     no file, a small note of its own that is no workout (stats.isPainOnly). */
  async function savePain(file, date, record) {
    if (!file) return saveWorkout({ date, plan: '', day: 'Pain check', kind: CHECK_KIND, duration_min: '', rows: [], pain: [record] });
    return exclusive(file.path, async () => {
      const res = await applyToFile(file.path, current => {
        const { body } = parseFrontmatter(current);
        const was = parsePain(body);
        return current.slice(0, current.length - body.length) + replacePain(body, was, setAnswer(was, record));
      });
      if (res.gone) throw new Error('that workout note was deleted or moved outside the app');
      if (res.away) throw new Error(awayText(file.basename || 'The workout note'));
      return file.path;
    });
  }

  /* A log already saved is to count for another plan too (overlap.js): its lines go on the
     end of the note's `also_done`, on its current text, and nothing else changes. */
  async function addAlsoDone(file, lines) {
    return exclusive(file.path, async () => {
      const res = await applyToFile(file.path, current => {
        const text = String(current).replace(/^\uFEFF/, '');
        const { fm, body } = parseFrontmatter(text);
        const list = withLines(fm, lines);
        if (!list) return null;
        const head = text.slice(0, text.length - body.length);
        const gap = head ? /(?:\r?\n)*$/.exec(head)[0] : '';
        const block = serializeFrontmatter({ ...fm, also_done: list });
        return (gap ? block.slice(0, -1) + gap : block + '\n') + body;
      });
      if (res.gone) throw new Error('that workout note was deleted or moved outside the app');
      if (res.away) throw new Error(awayText(file.basename || 'The workout note'));
      return file.path;
    });
  }

  /* EDIT A SAVED WORKOUT IN PLACE (the in-app edit, lane L6 calls it as
     io.updateWorkout(file, session)). `session` has saveWorkout's shape:
     { date, plan, day, duration_min, rows, kind? }.

     Rewrites ONLY the workout table and the frontmatter keys date, plan, day
     and duration_min — plus `kind` when the session names one (a `kind` the
     note already has is otherwise left as it is). Every other frontmatter
     line keeps its own text and place (serializeFrontmatter's layout), and the
     text above and below the table is kept byte for byte: the new frontmatter
     block replaces only the old block, and replaceFirstTable splices only the
     table's lines. A column of the user's own in the table is kept (its
     values ride on each row as ROW_EXTRA, as tableByHeader loaded them).

     Never renames or moves the note, even when the date or day changes — the
     file name is only where a note first landed; every reader takes the date
     from the frontmatter (stats.workoutDate). Applied to the note's CURRENT
     text inside vault.process, one save of the note at a time. Resolves the
     path; throws when the note is gone (it is never re-created).

     STALE EDIT (audit 5 Dec): the edit form was filled from the table as it
     was when Edit opened. When the caller passes `session.baseRows` (those
     rows, as tableByHeader loaded them), the note's CURRENT table is compared
     with them on the WORKOUT_COLUMNS keys (trimmed text; row count and order
     matter) and a note that differs is left alone: the throw says it changed
     outside the app. Without baseRows the old behaviour stands.

     DATE: `date` is written only when the day actually changed. A note whose
     date is `2026-11-20T09:30` keeps that text on an edit of something else
     (stats.workoutDate is the one rule for "the day of this note"). */
  async function updateWorkout(file, session) {
    const path = file && file.path;
    if (!path) throw new Error('that workout note is not in the vault any more — nothing was saved.');
    return exclusive(path, async () => {
      let stale = false;
      const res = await applyToFile(path, current => {
        const text = String(current).replace(/^﻿/, '');
        const { fm, body } = parseFrontmatter(text);
        if (Array.isArray(session.baseRows)) {
          const now = tableByHeader(body, WORKOUT_COLUMNS);
          const cell = (r, k) => String(r && r[k] !== undefined && r[k] !== null ? r[k] : '').trim();
          const same = now.length === session.baseRows.length
            && now.every((r, i) => WORKOUT_COLUMNS.every(c => cell(r, c.key) === cell(session.baseRows[i], c.key)));
          if (!same) { stale = true; return null; }
        }
        /* The pain answers under the table (pain.js) follow the same rule: the note must
           still hold the ones the edit was filled from. */
        if (Array.isArray(session.basePain) && JSON.stringify(parsePain(body)) !== JSON.stringify(session.basePain)) { stale = true; return null; }
        /* Everything before the body: the old block and the blank lines after
           it ('' when the note has no frontmatter). Keep those blank lines
           exactly; swap only the block. */
        const head = text.slice(0, text.length - body.length);
        const gap = head ? /(?:\r?\n)*$/.exec(head)[0] : '';
        const next = { ...fm };
        if (workoutDate({ fm }) !== session.date) next.date = session.date;
        next.plan = session.plan;
        next.day = session.day;
        if (typeof session.kind === 'string' && session.kind.trim() !== '') next.kind = session.kind.trim();
        /* An edit of a note that never had a length passes none: leave the key
           out rather than write an empty one. */
        if (session.duration_min !== undefined && session.duration_min !== null) next.duration_min = session.duration_min;
        const block = serializeFrontmatter(next);
        const rows = Array.isArray(session.rows) ? session.rows : [];
        /* The note keeps its OWN weight header (issue #29): an old kg note
           edited while the setting says pounds stays a kg note, and the other
           way round. Only a note with no weight header yet takes the setting. */
        const unit = tableWeightUnit(tableHeaderLabels(body)) || weightUnit(plugin.settings);
        const table = buildMdTable(workoutColumns(unit), rows, extraHeaderLabels(body, WORKOUT_COLUMNS));
        const spliced = replaceFirstTable(body, table);
        const tabled = spliced !== null ? spliced : (body.trim() === '' ? '' : body.replace(/\n*$/, '\n\n')) + table + '\n';
        const nextBody = Array.isArray(session.pain) ? replacePain(tabled, session.basePain, session.pain) : tabled;
        /* serializeFrontmatter ends `---\n`; the kept gap already holds the
           closing fence's own newline. */
        return (gap ? block.slice(0, -1) + gap : block + '\n') + nextBody;
      });
      if (res.gone) throw new Error(`"${path}" was deleted or moved outside the app — nothing was saved.`);
      if (res.away) throw new Error(awayText(path.split('/').pop().replace(/\.[^.]+$/, '')));
      if (stale) throw new Error(`"${file.basename || path.split('/').pop().replace(/\.[^.]+$/, '')}" changed outside the app — reopen it and make your edit again.`);
      return path;
    });
  }

  /* An export is saved as a REAL file of its own kind: the markdown summary
     is a note, a CSV is a .csv and a JSON is a .json, each holding exactly
     the text the page previewed (a markdown fence inside a .csv or .json
     meant nothing could read it). Never overwrites: a second export the same
     day gets a numbered name. */
  async function saveExport(text, kind, ext) {
    await ensureFolder(paths.exports());
    const { todayISO } = require('./dates');
    const base = `${todayISO()} gym ${kind}`;
    return createNumbered(`${paths.exports()}/${safeName(base)}`, ext, text);
  }

  /* ---- plan library ---------------------------------------------------
     Downloads are plain files fetched over https and written into the
     vault; nothing is executed and nothing is sent anywhere. */

  const repoBase = () => (plugin.settings.planRepo || '').replace(/\/+$/, '');

  /* Most exercise definitions one plan may pull in. The biggest plan in the
     published library names 26; a feed naming hundreds would otherwise make
     hundreds of requests from one tap. */
  const MAX_EXERCISE_FETCHES = 60;

  /* One entry, made safe to draw and install, or null. Browse reads
     `name`, `file` and `exercises.length` of every entry, so an entry without
     the first two is unusable and one without a list gets an empty one. */
  function cleanIndexEntry(e) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
    if (typeof e.name !== 'string' || !e.name.trim()) return null;
    if (typeof e.file !== 'string' || !e.file.trim()) return null;
    const exercises = Array.isArray(e.exercises) ? e.exercises.filter(x => typeof x === 'string' && x.trim()) : [];
    return { ...e, exercises };
  }

  async function fetchPlanIndex() {
    /* An empty base would build "/plans.json", which iOS rejects with the
       unhelpful "unsupported URL". Say what is actually wrong instead. */
    const base = repoBase();
    if (!base) {
      throw new Error('no plan library URL is set — add one in Settings');
    }
    if (!/^https:\/\//i.test(base)) {
      throw new Error('the plan library URL must start with https:// — change it in Settings');
    }
    const res = await requestUrl({ url: `${base}/plans.json`, throw: true });
    const index = JSON.parse(res.text);
    if (!index || !Array.isArray(index.plans)) throw new Error('that URL did not return a plan index');
    /* One bad entry must not blank the whole library: keep the usable ones,
       count the rest and say so. */
    const plans = [];
    let skipped = 0;
    for (const e of index.plans) {
      const ok = cleanIndexEntry(e);
      if (ok) plans.push(ok); else skipped++;
    }
    if (skipped) tell(`${skipped} ${skipped === 1 ? 'entry' : 'entries'} in the plan library could not be read and ${skipped === 1 ? 'was' : 'were'} skipped.`);
    return { ...index, plans, skipped };
  }

  /* Installs the plan note plus any exercise it names that the vault does
     not already have. Never overwrites: an existing plan or exercise of the
     same name is left exactly as it is and reported as skipped. */
  async function installPlan(entry) {
    const out = { plan: null, planSkipped: false, exercisesAdded: 0, exercisesSkipped: 0, failed: [] };
    await ensureFolder(paths.plans());
    const planPath = `${paths.plans()}/${safeName(entry.name)}.md`;
    if (taken(planPath)) {
      out.planSkipped = true;
      out.plan = planPath;
    } else {
      const res = await requestUrl({ url: `${repoBase()}/${entry.file}`, throw: true });
      /* A downloaded plan never arrives active — it would silently take over
         the dashboard from whatever the user is actually running.
         `active` only governs an ordinary plan, though. A plan that runs
         ALONGSIDE the active one (`parallel`) or fills its empty days
         (`fallback`) ignores `active`, and only `paused: true` keeps it off
         Today (plan-parse.isPaused) — so those arrive paused too, or they would
         be live the moment they landed while Browse says "arrives switched off".
         Whether a plan is alongside is asked of isPaused itself (asked of a
         copy that says `paused: true`), so this uses the one rule for
         parallel/fallback rather than a second reading of the same flags.
         An add-on or backup carries ONLY `paused: true` — no `active` line,
         which means nothing for those (and the plan page would read it). A
         main plan arrives `active: false`.
         `source: <library id>` records which library plan this note came
         from, so Browse can tell it is installed even after it is renamed. */
      const { fm, body } = parseFrontmatter(res.text);
      const nextFm = { ...fm };
      if (isPaused({ fm: { ...fm, paused: true } })) { delete nextFm.active; nextFm.paused = true; }
      else nextFm.active = false;
      const id = typeof entry.id === 'number' ? String(entry.id) : typeof entry.id === 'string' ? entry.id.trim() : '';
      if (id) nextFm.source = id;
      delete nextFm.name;                       // the filename carries the name
      await tracked(planPath, () => v.create(planPath, serializeFrontmatter(nextFm) + '\n' + body));
      out.plan = planPath;
    }
    const wanted = entry.exercises || [];
    if (wanted.length > MAX_EXERCISE_FETCHES) {
      out.capped = wanted.length - MAX_EXERCISE_FETCHES;
      tell(`"${entry.name}" lists ${wanted.length} exercises; only the first ${MAX_EXERCISE_FETCHES} were fetched.`);
    }
    for (const name of wanted.slice(0, MAX_EXERCISE_FETCHES)) {
      const exPath = `${paths.exercises()}/${safeName(name)}.md`;
      if (taken(exPath)) { out.exercisesSkipped++; continue; }
      try {
        const res = await requestUrl({ url: `${repoBase()}/exercises/${encodeURIComponent(name)}.md`, throw: true });
        await ensureFolder(paths.exercises());
        await tracked(exPath, () => v.create(exPath, res.text));
        out.exercisesAdded++;
      } catch (e) {
        /* A missing exercise definition is survivable — the plan still works,
           it just has no how-to behind that line. Say which ones, though. */
        out.failed.push(name);
      }
    }
    return out;
  }

  /* Delete a note.

     Three things here are deliberate, and each of them was a way for a
     delete to do NOTHING while looking like it had worked.

     1. Re-resolve the path. The caller hands us the TFile it captured when
        the page rendered, which may be several reloads old. `vault.trash()`
        opens with `if (!file) return` — a stale or missing file is a SILENT
        no-op, indistinguishable from success. Resolving by path and throwing
        turns that into something the user can see.

     2. fileManager.trashFile, not vault.trash(file, true). The latter
        hardcodes the system trash and only falls back to the vault-local
        .trash if the adapter returns false — it ignores the user's own
        "Deleted files" setting entirely, and the system trash is not a thing
        on iOS. trashFile reads that setting and does what the user asked
        for. vault.trash stays as the fallback for older API surfaces.

     3. NOT STAMPED, unlike every other write here — no path in _ownWrites,
        since the watcher skips events for it.
        loadAll() walks the in-memory folder tree, and Obsidian drops a
        deleted file from it a tick after the promise resolves — so a reload
        fired immediately can still list the note. Stamping made that stale
        entry permanent by suppressing the vault `delete` event that would
        have corrected it. Instead of racing, we WAIT below for the tree to
        catch up; the delete event stays as the backstop if that times out. */
  async function trash(file) {
    const path = file && file.path;
    const target = path ? v.getAbstractFileByPath(path) : null;
    if (!target) throw new Error(`"${path || 'that note'}" is not in the vault any more`);
    /* Captured BEFORE the delete: Obsidian nulls a deleted file's .parent,
       and this is the array loadAll() actually reads. */
    const parent = target.parent;
    if (app.fileManager && typeof app.fileManager.trashFile === 'function') {
      /* Obsidian 1.15+: false = it could not be moved to the trash. Say so
         now, rather than wait out gone()'s timeout and blame the vault. */
      if (await app.fileManager.trashFile(target) === false) throw new Error(`Could not move "${path}" to the trash, so nothing was deleted.`);
    } else {
      await v.trash(target, true);
    }
    /* gone() returns false on timeout. Discarding it made a 2s timeout
       indistinguishable from success, and the caller then reloaded into a
       tree that still held the note — the exact failure this function
       exists to prevent. */
    if (!await gone(path, parent)) {
      throw new Error(`"${path}" was deleted but the vault is still catching up. Reopen the page in a moment.`);
    }
  }

  /* Resolve once the vault has actually dropped the path, so the caller's
     reload cannot read a tree that still contains it.

     CHECK BOTH STRUCTURES. The path map and the parent's `children` array are
     not updated in lockstep, and they are read by different code: `gone()`
     used to poll only the map, while loadAll() walks `children` (see
     readNotesIn). The map cleared first, this returned immediately, and the
     reload that followed still walked a children array holding the deleted
     note — so the list came back with the plan still on it. Waiting on the
     map alone is waiting on the wrong thing.

     Bounded: if it somehow never settles we return false rather than hanging
     the delete, and the vault's own delete event remains as the backstop. */
  async function gone(path, parent, timeoutMs = 2000) {
    const present = () => !!v.getAbstractFileByPath(path)
      || !!(parent && parent.children && parent.children.some(c => c && c.path === path));
    const started = Date.now();
    while (present()) {
      if (Date.now() - started > timeoutMs) return false;
      await new Promise(r => window.setTimeout(r, 25));
    }
    return true;
  }

  /* ---- progress photos ------------------------------------------------ */

  /* Photos are BINARY and live outside the markdown model entirely: the
     folder names the pose, the filename carries the date, and that is the
     only record. See progress-photos.js for why there is no index note.

     Deliberately NOT part of loadAll(): loadAll reads every note on every
     reload, and photos are needed by exactly one page. Keeping them out means
     the dashboard never pays for them — and, more importantly, means they
     cannot end up inside `data`, which is what the exporters walk. A body
     photo must never be one refactor away from an export. */
  async function listPhotos() {
    const folder = v.getFolderByPath(photosRoot(root()));
    if (!folder) return [];
    const out = [];
    const walk = f => {
      for (const child of f.children || []) {
        if (child instanceof TFolder) walk(child);
        else if (child instanceof TFile) {
          const parsed = parsePhotoPath(root(), child.path);
          if (parsed) out.push({ ...parsed, file: child });
        }
      }
    };
    walk(folder);
    return out;
  }

  /* Write one photo. A second photo on the same date gets ` 2`, ` 3`… rather
     than overwriting — a retake you meant to keep must not silently replace
     the one you were comparing against. */
  async function savePhoto(pose, dateISO, data, ext) {
    await ensureFolder(photosRoot(root()));
    await ensureFolder(poseFolder(root(), pose));
    const first = photoPath(root(), pose, dateISO, ext);
    const dot = first.lastIndexOf('.');
    return createNumbered(first.slice(0, dot), first.slice(dot + 1), data, true);
  }

  /* The src an <img> can actually load. Obsidian's own resource path is the
     only thing that works on mobile — a file:// URL does not resolve inside
     the app's WebView, and reading the bytes into a blob: URL would hold the
     whole photo in memory for every thumbnail on the page. */
  const photoSrc = file => v.getResourcePath(file);

  /* ---- the user's own voice ------------------------------------------- */

  /* Voice clips are BINARY (WAV) and, like photos, live outside the
     markdown model: the filename IS the key (voice-pack.js), so there is no
     index note to drift. Not part of loadAll() for the same reasons photos
     are not — every reload reads every note, and a clip is only needed once
     a session speaks. Files whose name is not a known clip key are ignored,
     never played. Top level only: a subfolder here is somebody's, not ours. */
  async function listVoiceClips() {
    const folder = v.getFolderByPath(paths.voice());
    if (!folder) return [];
    const out = [];
    for (const child of folder.children || []) {
      if (!(child instanceof TFile)) continue;
      const key = keyFromFileName(child.name);
      if (key) out.push({ key, file: child });
    }
    return out;
  }

  /* Write one clip, replacing any previous take of the same cue — unlike a
     photo, a re-recorded "seven" is meant to replace the old "seven", not
     sit beside it. `data` is an ArrayBuffer of WAV bytes. */
  async function saveVoiceClip(key, data) {
    await ensureFolder(paths.voice());
    const path = `${paths.voice()}/${clipFileName(key)}`;
    const f = v.getFileByPath(path);
    await tracked(path, () => (f ? v.modifyBinary(f, data) : v.createBinary(path, data)));
    return path;
  }

  /* Bytes of one clip, for decoding. */
  const readVoiceClip = file => v.readBinary(file);

  /* ---- first-run scaffold --------------------------------------------- */

  /* Does the vault already have a plan that drives Today? One flagged active,
     or any main (non-parallel, non-fallback) plan — Today falls back to the
     first of those when none is flagged (controller.js isImplicitActive). A
     note that cannot be read counts as yes: when unsure, do not take over. */
  async function vaultHasTodaysPlan() {
    for (const f of await readNotesIn(paths.plans())) {
      let fm;
      try { fm = parseFrontmatter(await v.cachedRead(f)).fm; } catch (e) { return true; }
      if (String(fm.active) === 'true') return true;
      if (String(fm.parallel) !== 'true' && String(fm.fallback) !== 'true') return true;
    }
    return false;
  }

  async function scaffold() {
    /* The settings can arrive half way, with another folder in them. */
    if (!folder) return makeIo(plugin, root()).scaffold();
    await ensureFolder(root());
    await ensureFolder(paths.exercises());
    await ensureFolder(paths.plans());
    await ensureFolder(paths.workouts());
    await ensureFolder(paths.goals());
    /* What a swap goes by is looked up in the built-in list (swap.js), so a later correction
       reaches every vault: it is not copied into the note. */
    /* Someone's own note of a starter's name may be filed in a subfolder (loadAll walks them all):
       a second one at the top would double the exercise. */
    const have = (await readNotesIn(paths.exercises())).map(f => f.basename);
    for (const { pattern, difficulty, explosive, ...ex } of SEED_EXERCISES) {
      if (!have.some(n => sameName(n, safeName(ex.name)))) await createExercise(ex);
    }
    /* The starter plan arrives ACTIVE only when nothing else could drive
       Today. Re-running setup used to re-create a deleted starter flagged
       active beside the user's own plan, and Today switched to it. (An
       existing starter is never touched: createPlan is write-if-absent.) */
    const starterActive = !(await vaultHasTodaysPlan());
    await createPlan(SEED_PLAN.name, { ...SEED_PLAN.fm, active: starterActive }, SEED_PLAN.body);
    /* The Monday of the current week. The ladder then waits on week 1 until a
       long run is logged (run-ladder.js). */
    const { todayISO, startOfWeek } = require('./dates');
    await createPlan(SEED_RUN_PLAN.name,
      { ...SEED_RUN_PLAN.fm, start_date: startOfWeek(todayISO(), 'mon') },
      SEED_RUN_PLAN.body);
    await createPlan(SEED_REST_PLAN.name, SEED_REST_PLAN.fm, SEED_REST_PLAN.body);
    for (const g of SEED_GOALS) await createGoal(g);
    await writeIfAbsent(paths.profile(), serializeFrontmatter(SEED_PROFILE.fm) + '\n' + SEED_PROFILE.body);
    await writeIfAbsent(paths.bodyLog(), buildMdTable(BODY_COLUMNS, []) + '\n');
  }

  /* Upgrade the media frontmatter of SEED exercise notes in place — when a
     later plugin version ships better images/videos, this is how existing
     vaults get them. Strictly gated: a note's image/video is only replaced
     when it is empty or every entry still points at a known seed source
     (free-exercise-db / wger.de) — anything the user set themselves is
     untouched, and note BODIES are never rebuilt (attribution lines are
     appended, once, when wger media arrives). Returns the patch count. */
  async function refreshSeedMedia() {
    const listOfMedia = v => Array.isArray(v) ? v : v ? [v] : [];
    const replaceable = v => { const l = listOfMedia(v); return !l.length || l.every(isSeedMediaUrl); };
    const sameList = (a, b) => JSON.stringify(listOfMedia(a)) === JSON.stringify(listOfMedia(b));
    let patched = 0;
    /* Match by BASENAME across the whole tree, not by a constructed
       top-level path: readNotesIn walks subfolders, so a user who filed
       their exercises under Push/ and Pull/ got no media refresh at all. */
    const notes = await readNotesIn(paths.exercises());
    for (const seedEx of SEED_EXERCISES) {
      const wanted = safeName(seedEx.name).toLowerCase();
      for (const f of notes.filter(n => n.basename.toLowerCase() === wanted)) {
        const path = f.path;
        /* The patch, worked out from `text` alone: the new note text, or null
           when nothing here needs upgrading. Run once on the (possibly
           cached) copy to skip untouched notes without a write, and again on
           the note's CURRENT text inside the save — an edit made since the
           read is kept, and a note that no longer needs the patch is left. */
        const patch = text => {
          const { fm, body } = parseFrontmatter(text);
          let changed = false;
          const next = { ...fm };
          if (seedEx.image && replaceable(fm.image) && !sameList(fm.image, seedEx.image)) { next.image = seedEx.image; changed = true; }
          if (seedEx.video && replaceable(fm.video) && (fm.video || '') !== seedEx.video) { next.video = seedEx.video; changed = true; }
          if (!changed) return null;
          /* Append each attribution/caveat line at most ONCE — gate on the
             line itself, not a proxy string, or a note that already carries a
             "Photos show…" caveat gains a duplicate on the next media change. */
          let nextBody = body;
          for (const line of (seedEx.note || '').split('\n')) {
            if ((line.indexOf('wger.de') >= 0 || /^(Photos|Media) show/.test(line)) && nextBody.indexOf(line) < 0) {
              nextBody = nextBody.replace(/\s*$/, '') + '\n\n' + line + '\n';
            }
          }
          return serializeFrontmatter(next) + '\n' + nextBody;
        };
        if (patch(await v.cachedRead(f)) === null) continue;
        const res = await exclusive(path, () => applyToFile(path, patch));
        if (!res.gone && res.text !== null) patched++;
      }
    }
    return patched;
  }

  /* Localize remote exercise images: download each https image into
     Gym/Attachments/<exercise>/<i>.<ext> and re-point the note's image list
     at the vault files, so the library works fully offline (and syncs to
     every device with the vault). Videos are deliberately left streaming —
     they are tens of MB each and would ride iCloud sync to every device.
     Idempotent: an already-local list is skipped, an existing file is
     reused, and a failed download leaves that entry as the remote URL so a
     later run can retry. Returns {saved, patched, failed}. */
  async function downloadMedia() {
    const isRemote = u => /^https:\/\//i.test((u || '').toString());
    const extOf = u => {
      const m = (u || '').match(/\.(jpe?g|png|webp|gif)(\?|#|$)/i);
      return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : 'jpg';
    };
    const out = { saved: 0, patched: 0, failed: 0 };
    for (const f of await readNotesIn(paths.exercises())) {
      const { fm } = parseFrontmatter(await v.cachedRead(f));
      const images = Array.isArray(fm.image) ? fm.image : fm.image ? [fm.image] : [];
      if (!images.some(isRemote)) continue;
      const dir = `${paths.attachments()}/${safeName(f.basename)}`;
      /* remote URL -> the link that replaces it, for each URL now held
         locally. A URL that failed is simply not in here and stays remote. */
      const local = new Map();
      for (const u of images) {
        if (!isRemote(u) || local.has(u)) continue;
        /* Key the cached file on the URL, not the list POSITION. With an
           index key, replacing image B with a new URL reused the file
           already sitting at that index — so the note was re-pointed at the
           OLD picture and the user's chosen image was discarded. */
        const localPath = `${dir}/${urlKey(u)}.${extOf(u)}`;
        const have = existingAt(localPath);
        if (!have) {
          try {
            const res = await requestUrl({ url: u, throw: true });
            /* requestUrl only rejects a non-2xx. A 200 that is a "hotlink
               blocked" HTML page would be saved as x.jpg and the note
               re-pointed at it for good: only a real image is kept. */
            if (!isImageResponse(res)) throw new Error('the response was not an image');
            await ensureFolder(paths.attachments());
            await ensureFolder(dir);
            await tracked(localPath, () => v.createBinary(localPath, res.arrayBuffer));
            out.saved++;
          } catch (e) {
            console.error('gym-vault download', u, e);
            out.failed++;
            continue;   // keep the remote URL so a retry can pick it up
          }
        }
        /* Stored as a LINK to the path inside the Attachments folder, not as
           `Gym/Attachments/...`: Obsidian resolves a link path by basename and
           then by path suffix (case-insensitively), so it keeps working when
           the Gym folder is renamed or moved. The one reader of `image:`
           (page-exercise-detail resolveExerciseImages -> vaultFile) resolves
           `[[...]]` values; absolute paths already stored are left alone. */
        local.set(u, `[[Attachments${localPath.slice(paths.attachments().length)}]]`);
      }
      if (!local.size) continue;
      /* The network above took time: the note may have been edited since it
         was read. Apply the re-point to its CURRENT text, one save of the note
         at a time, swapping only the URLs fetched here — an image list that
         changed meanwhile and no longer holds them is left as it is. */
      const res = await exclusive(f.path, () => applyToFile(f.path, current => {
        const { fm: cfm, body } = parseFrontmatter(current);
        const list = Array.isArray(cfm.image) ? cfm.image : cfm.image ? [cfm.image] : [];
        let changed = false;
        const next = list.map(u => { if (local.has(u)) { changed = true; return local.get(u); } return u; });
        if (!changed) return null;
        const nfm = { ...cfm, image: next.length > 1 ? next : (next[0] || '') };
        return serializeFrontmatter(nfm) + '\n' + body;
      }));
      if (!res.gone && res.text !== null) out.patched++;
    }
    return out;
  }

  return {
    paths, loadAll, scaffold, refreshSeedMedia, downloadMedia, saveExport, saveProfile, appendBodyRow, readRewards, appendRewards,
    fetchPlanIndex, installPlan,
    createExercise, saveExercise, createGoal, saveGoal,
    createPlan, savePlan, setActivePlan, setPaused, setFavourite, setPlanRole, setRunWeek, saveWorkout, updateWorkout, savePain, addAlsoDone, trash, safeName,
    listPhotos, savePhoto, photoSrc,
    listVoiceClips, saveVoiceClip, readVoiceClip,
  };
}

module.exports = { makeIo, safeName, findMissingExercises, tableByHeader, compareBodyRows, existingAtIn, ensureFolderAt, createNumberedAt, markOwnWrite, isImageResponse };
