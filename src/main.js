'use strict';
/* ============================================================================
   GYM VAULT — Obsidian plugin (entry point)
   Dashboard, exercises, plans, goals, history and profile for training kept
   as plain markdown in the vault. Vault API only — desktop and iOS/Android.

   Source lives in src/ as plain-JS CommonJS modules; esbuild bundles them
   into the single main.js Obsidian loads (target safari15 — the real engine
   floor on mobile, not minAppVersion).
   ============================================================================ */

const { Plugin, normalizePath, Notice } = require('obsidian');
const { VIEW_TYPE, DEFAULT_SETTINGS, accentFor } = require('./constants');
const { GymView } = require('./view');
const { GymSettingTab } = require('./settings-tab');
const { RepCounterModal } = require('./rep-counter-modal');
const { weekdayKey, todayISO } = require('./dates');
const { isChallenge } = require('./challenge');
const { openChallenge, openNewChallenge } = require('./challenge-flow');
const { applyLook, sharedForSave, makeLookStore, LOOK_FIELDS, applyFolder, makeFolderStore, cleanFolder } = require('./device-look');

/* A save gives up on reading data.json after this long, so that a read that
   never answers does not hold up every later save. */
const READ_WAIT_MS = 30000;
/* A sync landing on a save means writing again; never more often than this. */
const MAX_WRITES = 5;

const clone = v => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* Obsidian's loadData() does not throw on a broken data.json: it answers
   undefined for one, null for a missing one. Neither is a set of settings. */
const isSettings = v => !!v && typeof v === 'object' && !Array.isArray(v);

/* The promise's own end, or a rejection with `late` when it takes longer than ms. */
const within = (promise, ms, late) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(late), ms);
  promise.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
});

class GymPlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    /* Per-path own-write record: data.js stamps every path it writes, the
       controller's vault watcher skips an event only for a path in here. */
    this._ownWrites = new Map();

    this.registerView(VIEW_TYPE, leaf => new GymView(leaf, this));
    this.addRibbonIcon('dumbbell', 'Open gym', () => this.activateView());
    this.addCommand({ id: 'open-gym', name: 'Open gym', callback: () => this.activateView() });
    this.addCommand({
      id: 'log-workout',
      name: "Log today's workout",
      callback: async () => {
        await this.activateView();
        this.forEachView(ctl => {
          /* No gym yet (or nothing loaded yet): the setup card is what the
             view shows, and a draft started behind it would turn up as a
             phantom "Session in progress" after "Create my gym". Opening the
             view is all the command does then. */
          if (!GymPlugin.canLogNow(ctl.ctx)) return;
          const { plan, day } = GymPlugin.logTargetFor(ctl.ctx);
          ctl.ctx.startLog(plan, day);
        });
      },
    });
    this.addCommand({
      id: 'open-rep-counter',
      name: 'Open rep counter',
      callback: () => {
        new RepCounterModal(this.app, {
          exerciseName: '',
          skin: this.settings.skin,
          accent: accentFor(this.settings),
          settings: this.settings,
          onDone: count => new Notice(`Gym: counted ${count} rep${count === 1 ? '' : 's'}.`, 5000),
        }).open();
      },
    });
    /* One challenge: straight into it. Several: the Goals page, where they
       are listed. None: the Goals page with the new-challenge picker open.
       Before the first load there is nothing to read, so just the Goals page. */
    this.addCommand({
      id: 'start-weekly-challenge',
      name: 'Start weekly challenge',
      callback: async () => {
        await this.activateView();
        let handled = false;
        this.forEachView(ctl => {
          if (handled) return;
          handled = true;
          const ctx = ctl.ctx;
          const list = ctx.data ? ctx.data.goals.filter(isChallenge) : null;
          if (list && list.length === 1) { openChallenge(ctx, list[0]); return; }
          ctx.nav('goals');
          if (list && !list.length) openNewChallenge(ctx);
        });
      },
    });
    this.addCommand({
      id: 'record-voice',
      name: 'Record your own count-in',
      callback: () => this.openPage('voice'),
    });
    this.settingTab = new GymSettingTab(this.app, this);
    this.addSettingTab(this.settingTab);

    if (this.settings.openOnStartup) {
      this.app.workspace.onLayoutReady(() => {
        if (!this.app.workspace.getLeavesOfType(VIEW_TYPE).length) this.activateView();
      });
    }

    /* Silent adoption: an existing gym folder on a fresh install (new device,
       restored sync) just works — no setup screen. Truly-empty installs see
       the in-view setup card instead when they first open the gym. */
    if (!this.settings.onboarded) {
      this.app.workspace.onLayoutReady(async () => {
        if (this.hasGymData()) {
          this.settings.onboarded = true;
          try { await this.saveSettings(); } catch (e) { console.error('gym-vault adopt', e); }
        }
      });
    }
  }

  /* A look back still under way must not write over what a newer copy of the plugin saved. */
  onunload() { this._unloaded = true; }

  hasGymData() {
    const root = normalizePath(this.settings.gymFolder || 'Gym');
    const v = this.app.vault;
    return !!v.getFileByPath(`${root}/Profile.md`) || !!v.getFolderByPath(`${root}/Exercises`);
  }

  forEachView(fn) {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      if (leaf.view && leaf.view.appCtl) fn(leaf.view.appCtl);
    }
  }

  /* The open gym views, and the look rows of the settings tab if that is open. */
  refreshViews() {
    this.forEachView(ctl => ctl.reload());
    if (this.settingTab) this.settingTab.syncLookRows();
  }

  /* Open the gym and land on one of its pages — the settings tab's "Open
     the recorder" button and the command palette both need this. */
  async openPage(page, params) {
    await this.activateView();
    this.forEachView(ctl => ctl.ctx.nav(page, params));
  }

  /* Brings the gym forward and resolves only once there is a view to act on.

     revealLeaf is awaited in BOTH branches: it is async on the host, and the
     commands run forEachView right after this returns. And a Gym tab restored
     at startup in the background is DEFERRED — the leaf exists but has no view
     (and so no appCtl) until something loads it — so forEachView skipped it and
     "Log today's workout" / "Record your own count-in" only brought the tab
     forward. loadIfDeferred is feature-detected (it is newer than some hosts
     in range of minAppVersion) and a failure to load must not stop the
     command from reaching whatever views there are. */
  async activateView() {
    const ws = this.app.workspace;
    const existing = ws.getLeavesOfType(VIEW_TYPE);
    let leaf = existing[0];
    if (!leaf) {
      leaf = ws.getLeaf(true);
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    await ws.revealLeaf(leaf);
    if (typeof leaf.loadIfDeferred === 'function') {
      try { await leaf.loadIfDeferred(); } catch (e) { console.error('gym-vault load deferred view', e); }
    }
  }

  /* Style + Accent may be chosen for THIS DEVICE ONLY (src/device-look.js):
     this.settings holds what this device shows, this._sharedLook what
     data.json holds, this.deviceLook the local override (or null).

     The Gym folder too (audit 25 Nov 2026, finding 20): this.deviceFolder is
     this device's own folder (or null), this._sharedFolder the one data.json
     holds, and this.settings.gymFolder the EFFECTIVE one every reader uses. */
  async loadSettings() {
    /* Still being saved as this reading starts: kept even if that save ends first. */
    const saving = this._unsavedKeys();
    const turn = this._turn = (this._turn || 0) + 1;
    const { raw, missed } = await this._readFile();
    if (turn < this._taken) return;   // a later sync has been taken in already
    /* Half-synced or gone: keep what this device has. Defaults are for a first run. */
    if (this.settings && !isSettings(raw)) throw new Error('data.json is missing or broken');
    this._taken = turn;
    const stored = Object.assign({}, DEFAULT_SETTINGS, raw);
    /* What data.json held as this device loaded it: saveSettings writes only
       the keys this device changed since, over whatever the file holds now. */
    this._settingsBase = clone(stored);
    const keep = Object.assign({}, missed);
    const now = this.settings ? this._sharedNow() : {};
    for (const k of saving.concat(this._unsavedKeys())) keep[k] = now[k];
    /* With no save left to put these in the file, it needs one of its own. */
    const behind = !this._unsavedKeys().length && Object.keys(keep).some(k => !same(keep[k], stored[k]));
    Object.assign(stored, keep);
    this._seen = clone(stored);
    this._sharedLook = {};
    for (const f of LOOK_FIELDS) this._sharedLook[f] = stored[f];
    this._sharedFolder = stored.gymFolder;
    this._lookStore = makeLookStore(this.app);
    this._folderStore = makeFolderStore(this.app);
    this.deviceLook = this._lookStore.read();
    this.deviceFolder = this._folderStore.read();
    this.settings = applyFolder(applyLook(stored, this.deviceLook), this.deviceFolder);
    if (behind) this.saveSettings().catch(e => console.error('gym-vault save after sync', e));
  }

  /* data.json as it is now. A save (or another reading) that lands while the
     file is being read makes that reading old: read again. `missed` is what
     another device had in the old reading and our own write then replaced. Which
     of the two is newer goes by the order the file was read in, never by the
     values: a write holds what the file held when that save read it (`from`), so
     a reading begun after that knows better. */
  async _readFile() {
    const missed = {};
    let known = null;   // what the file held when this reading began; the first one is all news
    for (;;) {
      const base = this._settingsBase, written = this._written;
      const at = this._reads = (this._reads || 0) + 1;
      const raw = await this.loadData();
      const now = this._settingsBase, ours = this._written;
      if (ours === written) {
        for (const k of Object.keys(missed)) if (!same(raw && raw[k], ours.file[k])) delete missed[k];
        if (now === base) return { raw, missed, at };
        continue;
      }
      if (at > ours.from && isSettings(raw)) {
        const mine = this._unsavedKeys();
        for (const k of Object.keys(raw)) {
          if (mine.indexOf(k) >= 0 || (known && same(raw[k], known[k]))) continue;
          if (same(raw[k], ours.file[k])) delete missed[k]; else missed[k] = raw[k];
        }
      }
      known = ours.file;
    }
  }

  /* This device's settings as data.json should hold them: a device-only
     Style/Accent/folder is left out (sharedForSave). Without a device folder
     the folder shown IS the shared one, so whatever a caller set on
     settings.gymFolder is what switching a device folder off later returns to. */
  _sharedNow() {
    if (!this.deviceFolder) this._sharedFolder = this.settings.gymFolder;
    const shared = Object.assign({}, this._sharedLook, { gymFolder: this._sharedFolder });
    return sharedForSave(this.settings, shared, this.deviceLook, this.deviceFolder);
  }

  /* The settings changed here whose save has not ended: a sync landing
     meanwhile must not put the old value back, on screen or in the file. */
  _unsavedKeys() { return [].concat(...(this._unsaved || []).map(hold => hold.keys)); }

  /* data.json was changed on disk by something else — the vault syncing another
     device's choice. Obsidian calls this; without it settings were read once at
     load, so this device's next save wrote its stale copy over the change.
     It goes back through loadSettings so the per-device look is re-applied (a
     Style or Accent chosen for THIS DEVICE still wins here and still stays out
     of data.json) and _sharedLook now holds what the file holds. A failed read,
     or a file that is broken or gone, leaves the settings this device has. */
  async onExternalSettingsChange() {
    const reading = this.loadSettings();
    const ended = within(reading, READ_WAIT_MS).catch(() => {}).then(() => { this._syncing = this._syncing.filter(x => x !== ended); });
    this._syncing = (this._syncing || []).concat(ended);
    try { await reading; } catch (e) { console.error('gym-vault external settings', e); return; }
    this.refreshViews();
  }

  /* THE ONE WAY A SETTING IS SAVED: set it on this.settings, then call this in
     the same step. What changed since the last look (this._seen) is noted here
     and held against a sync until it is in the file or this save has failed.
     Answers once the first write is in the file; what a sync undid meanwhile is
     written again behind it, in the same turn of the queue.

     data.json is shared, and this device may be behind it: another device
     saved a change that has not reached onExternalSettingsChange yet. Writing
     this device's whole settings object reverted that change on any save here.
     So the file is read again first and written as itself, with only the keys
     THIS device changed since it loaded (compared with the snapshot taken at
     load) laid over it. A key changed elsewhere and left alone here is taken
     into this device's settings too, or the next save would put the old value
     back. A file that cannot be read falls back to writing this device's
     settings, as before.

     Saves run one at a time. One whose read never answers fails and the next
     runs. One whose WRITE never answers keeps its place: starting another could
     let the old one land over the newer. */
  saveSettings() {
    const now = clone(this._sharedNow()), seen = this._seen || {};
    const keys = Object.keys(now).filter(k => !same(now[k], seen[k]));
    this._seen = now;
    const hold = { keys };
    this._unsaved = (this._unsaved || []).concat(hold);
    let landed;
    const first = new Promise(resolve => { landed = resolve; });
    const saved = (this._saveQueue || Promise.resolve()).then(() => this._writeSettings(hold, landed));
    this._saveQueue = saved.catch(() => {});
    return Promise.race([first, saved]);
  }

  /* Read, merge, write; then look again, because a sync can land on top of the
     write or under it. Done when the file holds what this device holds. The
     hold changes in the same step as each look, so no sync falls between. */
  async _writeSettings(hold, landed) {
    try {
      let waited = false;
      for (let writes = 0; ; writes++) {
        let disk = null, from = this._reads || 0;
        const late = new Error('data.json did not answer');
        try {
          const d = await within(this._readFile(), READ_WAIT_MS, late);
          if (isSettings(d.raw)) disk = d.raw;
          from = d.at;
        } catch (e) {
          /* Not the fallback below: writing blind over a file that is only slow
             would undo what another device changed in it. */
          if (e === late && !writes) throw e;
          console.error('gym-vault re-read settings', e);
        }
        /* Written, and nothing to compare it with, or no longer ours to put right. */
        if (writes && (!disk || this._unloaded)) return;
        const out = this._mergeFile(disk);
        if (disk) {
          const undone = Object.keys(out).filter(k => !same(out[k], disk[k]));
          if (writes) {
            /* Only what was picked HERE is held. Another device's change our
               write put back is written again too, but a newer sync may replace it. */
            hold.keys = hold.keys.filter(k => undone.indexOf(k) >= 0);
            landed();
          }
          /* What the file holds, not what was last written: a sync taken in on
             the way is not this device's change, and one of ours that did not
             stick still is. */
          if (Object.keys(disk).some(k => !same(disk[k], this._settingsBase[k]))) this._settingsBase = Object.assign({}, this._settingsBase, disk);
          /* Nothing to put in: every write can land on a sync nobody has read yet. */
          if (!undone.length || writes >= MAX_WRITES) return;
          /* A second write must not carry what a sync still being read is about
             to replace: let that end, and look once more. */
          if (writes && !waited && (this._syncing || []).length) {
            await Promise.all(this._syncing);
            waited = true; writes--;
            continue;
          }
        }
        /* The snapshot is taken BEFORE the write (a nested value edited during
           the await must not enter the base without reaching disk) and kept
           only once the write has landed (a failed write leaves this device's
           change unsaved, still counted as changed). */
        const written = JSON.stringify(out);
        try { await this.saveData(JSON.parse(written)); }
        catch (e) {
          if (!writes) throw e;
          console.error('gym-vault save after sync', e);   // the caller has its answer
          return;
        }
        this._settingsBase = JSON.parse(written);
        this._written = { file: this._settingsBase, from };
        waited = false;
      }
    } finally { this._unsaved = this._unsaved.filter(x => x !== hold); }
  }

  /* What to write over `disk`. What another device changed is taken in here. */
  _mergeFile(disk) {
    const mine = this._sharedNow();
    const base = this._settingsBase || {};
    const unsaved = this._unsavedKeys();
    const theirs = {};
    for (const k of Object.keys(disk || {})) {
      if (same(mine[k], disk[k])) continue;
      if (k in mine && (unsaved.indexOf(k) >= 0 || !same(mine[k], base[k]))) continue;   // changed here
      theirs[k] = disk[k];
    }
    if (Object.keys(theirs).length) {
      this._settingsBase = Object.assign({}, base, clone(theirs));
      this._seen = Object.assign({}, this._seen, clone(theirs));
      for (const k of Object.keys(theirs)) {
        if (LOOK_FIELDS.indexOf(k) >= 0) {
          this._sharedLook[k] = theirs[k];
          if (!this.deviceLook || !(k in this.deviceLook)) this.settings[k] = theirs[k];
        } else if (k === 'gymFolder') {
          this._sharedFolder = theirs[k];
          if (!this.deviceFolder) this.settings.gymFolder = theirs[k];
        } else this.settings[k] = theirs[k];
      }
      this.refreshViews();
    }
    return Object.assign(mine, theirs);
  }

  /* The folder data.json holds (what the other devices follow). */
  sharedGymFolder() { return this.deviceFolder ? this._sharedFolder : this.settings.gymFolder; }

  /* The shared "Gym folder" row while this device has its own: only data.json
     changes, this device stays where it is (so no reload). */
  async setSharedFolder(folder) {
    this._sharedFolder = folder;
    if (!this.deviceFolder) this.settings.gymFolder = folder;
    await this.saveSettings();
  }

  /* This device's own Gym folder: a folder to use it (false when it is no
     folder: empty, the vault root, hidden), null to follow the shared folder
     again. Kept in local storage only; the views reload either way, the same
     as changing the shared folder does. */
  setDeviceFolder(folder) {
    if (folder === null || folder === undefined) {
      this.deviceFolder = null;
      this._folderStore.write(null);
      this.settings.gymFolder = this._sharedFolder;
    } else {
      const clean = cleanFolder(folder);
      if (!clean) return false;
      this.deviceFolder = clean;
      this._folderStore.write(clean);
      this.settings.gymFolder = clean;
    }
    this.refreshViews();
    return true;
  }

  /* Style, Accent, Rewards or Calm motion picked in Settings: this device's choice when one is on,
     otherwise the shared one every device follows. */
  async setLook(field, value) { return this.setLooks({ [field]: value }); }

  /* Several at once (a Style entry is a style AND its Calm palette): one
     write, one refresh. The views first: the look must not wait for the disk. */
  async setLooks(values) {
    Object.assign(this.settings, values);
    if (this.deviceLook) {
      this.deviceLook = Object.assign({}, this.deviceLook, values);
      this._lookStore.write(this.deviceLook);
      this.refreshViews();
      return;
    }
    Object.assign(this._sharedLook, values);
    this.refreshViews();
    await this.saveSettings();
  }

  /* On: this device keeps what it shows now and stops following data.json.
     Off: back to the shared look. */
  setDeviceLook(on) {
    if (on) {
      this.deviceLook = {};
      for (const f of LOOK_FIELDS) if (this.settings[f] !== undefined) this.deviceLook[f] = this.settings[f];
      this._lookStore.write(this.deviceLook);
    } else {
      this.deviceLook = null;
      this._lookStore.write(null);
      Object.assign(this.settings, this._sharedLook);
    }
    this.refreshViews();
  }
}

/* Is there a gym to log into? Loaded, and its folder holds a gym
   (data.present — the same field the view's setup card keys on). */
GymPlugin.canLogNow = ctx => !!(ctx && ctx.data && ctx.data.present);

/* WHAT "Log today's workout" OPENS. The first entry of ctx.daysOn for today -
   the rule Today's hero uses (controller.resolveDaysOn: the active plan's own
   day, then its `(any)` day, then parallel plans, then a fallback), so the
   command and the screen cannot disagree about what today is. It used to look
   in the active plan's days by weekday alone, so on a run or rest day it
   opened an empty log named after the strength plan. Nothing scheduled is a
   plain freestyle log, with no plan name that would be wrong. */
GymPlugin.logTargetFor = (ctx, iso) => {
  const hit = ctx.daysOn(weekdayKey(iso || todayISO()))[0];
  return hit ? { plan: hit.plan, day: hit.day } : { plan: null, day: null };
};

module.exports = GymPlugin;
