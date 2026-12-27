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
const { applyLook, sharedForSave, makeLookStore, LOOK_FIELDS, applyFolder, makeFolderStore, makeUnsavedStore, cleanFolder } = require('./device-look');

/* A save gives up on reading data.json after this long, so that a read that
   never answers does not hold up every later save. */
const READ_WAIT_MS = 30000;
/* A sync landing on a save means writing again; never more often than this. */
const MAX_WRITES = 5;
/* The gym opens without data.json when that takes longer than this. */
const START_WAIT_MS = 5000;
/* While data.json has not been read since the start: look again after this
   long, then twice as long each time up to the second figure. */
const LOOK_MS = 2000, LOOK_MAX_MS = 60000;
/* The key in data.json that says whose picks it holds (_startCold), and how many devices it remembers. */
const STAMP = 'pickedBy', STAMPS = 20;
/* A data.json that cannot be read is called broken once it has held the same
   bytes over looks that add up to this (_watchBroken). A sync writes a file
   this small in seconds, and the looks settle at one a minute, so that is
   three of them or more with nothing moving; longer, and few would have the gym open
   when the button came. Being wrong costs little: the bytes are copied, and
   the real file still wins when it comes. */
const BROKEN_MS = 180000;

const clone = v => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sameBytes = (a, b) => {
  const x = new Uint8Array(a), y = new Uint8Array(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

/* Obsidian's loadData() does not throw on a broken data.json: it answers
   undefined for one, null for a missing one. Neither is a set of settings, and
   nor is {}: taken in, it would put every setting back to its default. */
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isSettings = v => isObject(v) && Object.keys(v).length > 0;

/* The promise's own end, or a rejection with `late` when it takes longer than ms. */
const within = (promise, ms, late) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(late), ms);
  promise.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
});

class GymPlugin extends Plugin {
  async onload() {
    const reading = this.loadSettings(), late = new Error('data.json did not answer');
    try { await within(reading, START_WAIT_MS, late); }
    catch (e) {
      if (e !== late) throw e;
      reading.then(() => { if (!this._unloaded) { this.refreshViews(); this.openOnStart(); } }).catch(err => console.error('gym-vault late settings', err));
    }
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

    this.openOnStart();

    /* Silent adoption: an existing gym folder on a fresh install (new device,
       restored sync) just works — no setup screen. Truly-empty installs see
       the in-view setup card instead when they first open the gym. */
    if (!this.settings.onboarded) {
      this.app.workspace.onLayoutReady(async () => {
        if (this.hasGymData()) {
          this.settings.onboarded = true;
          /* Nobody pressed anything, so not a reason to write a data.json that
             may still be on its way. The next start adopts again. */
          if (this._cold) { this._seen.onboarded = this._settingsBase.onboarded = true; return; }
          try { await this.saveSettings(); } catch (e) { console.error('gym-vault adopt', e); }
        }
      });
    }
    this.app.workspace.onLayoutReady(() => this._lookLater(LOOK_MS));
  }

  /* A look back still under way must not write over what a newer copy of the plugin saved. */
  onunload() { this._unloaded = true; clearTimeout(this._lookTimer); }

  openOnStart() {
    if (this._openedOnStart || !this.settings.openOnStartup) return;
    this._openedOnStart = true;   // a slow file asks a second time
    this.app.workspace.onLayoutReady(() => {
      if (!this.app.workspace.getLeavesOfType(VIEW_TYPE).length) this.activateView();
    });
  }

  hasGymData(folder = this.settings.gymFolder) {
    const root = normalizePath(folder || 'Gym');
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
     holds, and this.settings.gymFolder the EFFECTIVE one every reader uses.

     Answers false when there was nothing new to take in. */
  async loadSettings() {
    const first = !this.settings;
    if (first) this._startCold();
    /* Still being saved as this reading starts: kept even if that save ends first. */
    const saving = this._savingKeys(), held = this._picks;
    const turn = this._turn = (this._turn || 0) + 1;
    let read;
    try { read = await this._look(); }
    catch (e) {
      if (!first) throw e;
      console.error('gym-vault read settings', e);
      return false;
    }
    const { raw, missed } = read;
    if (turn < this._taken) return;   // a later sync has been taken in already
    if (this._cold && this._unloaded) return false;   // the next copy of the plugin has the picks
    /* Half-synced or gone: keep what this device has. */
    if (!isSettings(raw)) {
      if (this._cold) return false;
      throw new Error('data.json is missing or broken');
    }
    const cold = this._isReal(raw) ? this._cold : null;
    if (this._cold && !cold && !Object.keys(missed).length && same(Object.assign({}, DEFAULT_SETTINGS, raw), this._settingsBase)) return false;   // our own save
    this._taken = turn;
    const stored = Object.assign({}, DEFAULT_SETTINGS, raw);
    /* What data.json held as this device loaded it: saveSettings writes only
       the keys this device changed since, over whatever the file holds now. */
    this._settingsBase = clone(stored);
    const keep = Object.assign({}, missed);
    const now = this._sharedNow();
    const picks = this._picksNotIn(raw, held);
    for (const k of saving.concat(this._savingKeys(), picks)) keep[k] = now[k];
    /* With no save left to put these in the file, it needs one of its own. */
    const behind = picks.length || (!this._savingKeys().length && Object.keys(keep).some(k => !same(keep[k], stored[k])));
    Object.assign(stored, keep);
    if (cold) { this._cold = null; this.settingsLate = false; }   // from here on an ordinary file
    this._show(stored);
    if (cold) this._realCame(cold);
    this._settle(raw);
    if (behind) this.saveSettings().catch(e => console.error('gym-vault save after sync', e));
  }

  /* Shared settings, as this device shows them. */
  _show(stored) {
    this._seen = clone(stored);
    this._sharedLook = {};
    for (const f of LOOK_FIELDS) this._sharedLook[f] = stored[f];
    this._sharedFolder = stored.gymFolder;
    this._lookStore = makeLookStore(this.app);
    this._folderStore = makeFolderStore(this.app);
    this.deviceLook = this._lookStore.read();
    this.deviceFolder = this._folderStore.read();
    this.settings = applyFolder(applyLook(stored, this.deviceLook), this.deviceFolder);
  }

  /* COLD: no real data.json has been read since the start. It may be a first
     run, or a file that is broken, slow, or not downloaded yet, and then the
     defaults on screen are not the person's settings. So until one is read:
     - nothing is written over a file that is there or on its way (_look);
     - what is picked is numbered (this._picks) and kept in this device's local
       storage too, for a start after this one;
     - a save that puts picks in data.json STAMPS it with this device's id and
       the last number (`pickedBy`; every version keeps a key it does not know).

     The stamp answers the one question everything here turns on: are my picks
     in this file? A pick up to that number is, so whatever the file says of it
     is as new or newer, and wins. Any other pick is laid on top. */
  _startCold() {
    this._unsavedStore = makeUnsavedStore(this.app);
    const kept = this._unsavedStore.read();
    this._kept = !!kept;
    this._picks = kept ? { id: kept.id, n: kept.n, of: kept.of } : { id: `d${Math.random().toString(36).slice(2, 10)}`, n: 0, of: {} };
    this._cold = {};
    this.settingsLate = true;   // the setup card waits (controller.js); _look knows better
    /* The kept ones are in the base too: the stamp alone says whether they win. */
    this._settingsBase = Object.assign(clone(DEFAULT_SETTINGS), kept && clone(kept.values));
    this._show(clone(this._settingsBase));
  }

  /* This device's number in the file's stamp; undefined when it has none. */
  _stampIn(raw, picks = this._picks) { return picks && isObject(raw) && isObject(raw[STAMP]) ? raw[STAMP][picks.id] : undefined; }

  /* The picks made cold that are not in this file. A reading asks with the
     picks there were when it began: they may be saved and settled by its end. */
  _picksNotIn(raw, picks = this._picks) {
    if (!picks) return [];
    const n = this._stampIn(raw, picks) || 0, now = this._sharedNow();
    return Object.keys(picks.of).filter(k => picks.of[k] > n && !(raw && same(now[k], raw[k])));
  }

  /* The file holds every pick: this device need not keep them. The list itself
     is of use only until the first real file has come. */
  _settle(raw) {
    if (!this._picks || this._unloaded || this._picksNotIn(raw).length) return;
    if (this._kept) this._unsavedStore.write(null);
    this._kept = false;
    if (!this._cold) this._picks = null;
  }

  /* Is this the first real file since the start? Not when it grew out of the
     one this device made on a first run: that carries the stamp. */
  _isReal(raw) { return !!this._cold && !(this._cold.made && this._stampIn(raw) !== undefined); }

  /* It is, and it has been taken in. "This device only", switched on over the
     defaults, meant what the person sees on this device: not those. */
  _realCame(cold) {
    if (cold.look) {
      this.deviceLook = Object.assign({}, this._sharedLook, cold.look);
      this._lookStore.write(this.deviceLook);
      Object.assign(this.settings, this.deviceLook);
    }
    if (cold.folder) this.setDeviceFolder(this._sharedFolder);
    if (this.settingTab) this.settingTab.redrawOpen();
  }

  /* Obsidian tells of a changed data.json by the file's date, so it says
     nothing of one that is older than our own save, or that could not be read
     when it came. Look for ourselves until a real one has been read. */
  _lookLater(wait) {
    if (!this._cold || this._unloaded) return;
    this._lookTimer = setTimeout(async () => {
      const was = this.settingsBroken;
      try { await within(this.onExternalSettingsChange(), READ_WAIT_MS, new Error('data.json did not answer')); }
      catch (e) { console.error('gym-vault look for settings', e); }
      if (this._cold && this._kept && !this._unloaded) {
        try { await this.saveSettings(); } catch (e) { console.error('gym-vault save kept settings', e); }
      }
      await this._watchBroken(wait);
      if (this._cold && !this._unloaded && this.settingsBroken !== was) this._redraw();
      this._lookLater(Math.min(wait * 2, LOOK_MAX_MS));
    }, wait);
  }

  _redraw() { this.refreshViews(); if (this.settingTab) this.settingTab.redrawOpen(); }

  /* data.json is there, cannot be read, and has not moved for BROKEN_MS: the
     repair is offered (settings-repair.js). Over as soon as settings are read. */
  get settingsBroken() { return !!(this._cold && this.settingsLate && this._cold.still && this._cold.still.ms >= BROKEN_MS); }

  /* Adds up the waits between the looks, not the clock: hours asleep count as
     the one wait they fell in. That wait does count whole, so short visits add
     up too, and someone who never stays a minute still gets the button. */
  async _watchBroken(wait) {
    const bytes = this._cold && this.settingsLate ? await this._brokenBytes() : null;
    if (!this._cold) return;
    const still = this._cold.still;
    this._cold.still = !bytes ? null : still && sameBytes(still.bytes, bytes) ? { bytes, ms: still.ms + wait } : { bytes, ms: 0 };
  }

  /* The bytes of a data.json that is there and holds no settings; null for one
     that is gone, does not answer, has iCloud's placeholder beside it, or can
     be read. The bytes first: settings that land between the two are seen. */
  async _brokenBytes() { try { return await this._readBroken(); } catch (e) { return null; } }

  async _readBroken() {
    const dir = this.manifest && this.manifest.dir, disk = this.app.vault.adapter;
    if (!dir || !disk) return null;
    const read = async () => {
      if (await disk.exists(`${dir}/.data.json.icloud`) || !await disk.exists(`${dir}/data.json`)) return null;
      const bytes = await disk.readBinary(`${dir}/data.json`);
      return isObject(await this.loadData()) ? null : bytes;
    };
    return within(read(), READ_WAIT_MS, new Error('data.json did not answer'));
  }

  /* THE REPAIR, asked for by the person. Read once more; copy the broken file;
     prove the copy; only then save, the ordinary way, and only over those same
     bytes (_writeSettings, `over`). Answers { end, copy }:
       ask       the gym folder is no longer what the person agreed to (`agreed`,
                 a repairFolder() answer): nothing was changed, ask again
       read      the settings can be read, and are loaded
       changed   the file is not the one that was called broken: a sync is at work
       uncopied  no proven copy, so nothing was changed
       unsaved   copied, but the new settings are not in the file
       done
     and throws when the file gives an error or no answer. */
  repairSettings(agreed = this.repairFolder()) {
    /* A yes to something else than the one under way gets an answer of its own. */
    if (this._repairing && !same(agreed, this._agreed)) return this._repairing.catch(() => {}).then(() => this.repairSettings(agreed));
    if (!this._repairing) {
      this._agreed = agreed;
      const over = () => { this._repairing = null; };
      this._repairing = this._repair(agreed);
      this._repairing.then(over, over);
    }
    return this._repairing;
  }

  async _repair(agreed) {
    await within(this.onExternalSettingsChange(), READ_WAIT_MS, new Error('data.json did not answer'));
    if (!this._cold) return { end: 'read' };
    const bytes = await this._readBroken();
    if (!bytes && !this.settingsLate && isSettings(await this.loadData())) return { end: 'read' };   // repaired already
    if (!bytes || !this.settingsBroken || !sameBytes(bytes, this._cold.still.bytes)) return { end: 'changed' };
    if (!same(agreed, this.repairFolder())) return { end: 'ask' };
    let copy;
    try { copy = await within(this._copyBeside(bytes), READ_WAIT_MS, new Error('the copy did not answer')); }
    catch (e) { console.error('gym-vault copy broken settings', e); return { end: 'uncopied' }; }
    if (!this._cold) return { end: 'read' };
    /* As agreed, whatever notes came since; only a folder picked meanwhile is newer. */
    const was = this.sharedGymFolder(), found = agreed.found && !this._picks.of.gymFolder;
    if (found) this._followFolder(agreed.folder);
    /* Obsidian says nothing of a write that failed: what is read back counts. */
    try { await within(this.saveSettings(bytes), 2 * READ_WAIT_MS, new Error('the save did not answer')); } catch (e) { console.error('gym-vault save repaired settings', e); }
    if (!this._cold) return { end: 'read' };
    if (this.settingsLate && found) this._followFolder(was);
    this._redraw();
    return { end: this.settingsLate ? 'unsaved' : 'done', copy };
  }

  /* A dated name nothing has yet. Answers it once the copy reads back the same. */
  async _copyBeside(bytes) {
    const dir = this.manifest.dir, disk = this.app.vault.adapter, d = new Date();
    const stem = `data.old-${todayISO()}-${[d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join('')}`;
    let name = `${stem}.json`;
    for (let i = 2; await disk.exists(`${dir}/${name}`); i++) name = `${stem}-${i}.json`;
    await disk.writeBinary(`${dir}/${name}`, bytes);
    if (!sameBytes(await disk.readBinary(`${dir}/${name}`), bytes)) throw new Error('the copy is not the same');
    return name;
  }

  /* The folder choice went with the file. The gym folder a repaired file will
     hold: `found` when it is the one other folder with a whole gym in it and
     there is nothing where the settings say; `sure` when it was picked, or the
     gym is there and no other folder looks like one (as hasGymData sees it).
     One that was found may be an archive, so never sure. This device's `own`
     folder is not the shared one. */
  repairFolder() {
    const folder = this.sharedGymFolder(), own = this.deviceFolder || null, v = this.app.vault;
    if (this._picks && this._picks.of.gymFolder) return { folder, found: false, sure: true, own };
    const roots = new Set();
    for (const { path } of v.getMarkdownFiles()) {
      const by = [/^(.+)\/Profile\.md$/.exec(path), /^(.+?)\/Exercises\//.exec(path)];
      if (by[0] && !/\/Exercises$/.test(by[0][1])) roots.add(by[0][1]);   // not an exercise called Profile
      if (by[1]) roots.add(by[1][1]);
    }
    const others = [...roots].filter(root => root !== folder && root !== own);
    const whole = others.filter(root => v.getFileByPath(`${root}/Profile.md`) && v.getFolderByPath(`${root}/Exercises`) && v.getFolderByPath(`${root}/Plans`));
    const here = this.hasGymData(folder);
    if (!here && whole.length === 1) return { folder: whole[0], found: true, sure: false, own };
    return { folder, found: false, sure: here && !others.length, own };
  }

  /* Not a pick: nobody chose it, so it must not beat the real file's folder. */
  _followFolder(folder) {
    if (!this.deviceFolder) this.settings.gymFolder = folder;
    this._sharedFolder = this._seen.gymFolder = this._settingsBase.gymFolder = folder;
  }

  /* _readFile, and while cold whether settings are there or on their way after
     all (settingsLate): then no save may write a first file. iCloud on older
     systems puts .data.json.icloud where a file is still to be downloaded. */
  async _look() {
    const read = await this._readFile();
    if (this._cold && !(isSettings(read.raw) && this._isReal(read.raw))) {   // a real one: whoever asked takes it in
      let late = read.raw !== null && !isObject(read.raw);
      const dir = this.manifest && this.manifest.dir, disk = this.app.vault.adapter;
      if (read.raw === null && dir && disk) late = await disk.exists(`${dir}/data.json`) || await disk.exists(`${dir}/.data.json.icloud`);
      if (this._cold && late !== this.settingsLate) {
        const was = this.settingsBroken;
        this.settingsLate = late;
        this._cold.still = null;   // the three minutes start again
        if (was !== this.settingsBroken) this._redraw(); else this.refreshViews();
      }
    }
    return read;
  }

  /* data.json as it is now. A save (or another reading) that lands while the
     file is being read makes that reading old: read again. `missed` is what
     another device had in the old reading and our own write then replaced. Which
     of the two is newer goes by the order the file was read in, never by the
     values: a write holds what the file held when that save read it (`from`), so
     a reading begun after that knows better. */
  async _readFile() {
    const missed = {}, held = this._picks;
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
        const mine = this._unsavedKeys(raw, held);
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
  _savingKeys() { return [].concat(...(this._unsaved || []).map(hold => hold.keys)); }

  /* Those, and the picks made cold that this file does not have. */
  _unsavedKeys(raw, picks) { return this._savingKeys().concat(this._picksNotIn(raw, picks)); }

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
    try { if (await reading === false) return; } catch (e) { console.error('gym-vault external settings', e); return; }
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
     settings, unless those never came from a file (see _startCold): then the
     change is kept on this device, and the save has done what it can.

     Saves run one at a time. One whose read never answers fails and the next
     runs. One whose WRITE never answers keeps its place: starting another could
     let the old one land over the newer.

     `over`: the bytes of a broken data.json that has been copied (_repair).
     Only over those is one that cannot be read written. */
  saveSettings(over) {
    const now = clone(this._sharedNow()), seen = this._seen || {};
    const keys = Object.keys(now).filter(k => !same(now[k], seen[k]));
    this._seen = now;
    if (this._cold && keys.length) {
      const picks = this._picks, values = {};
      picks.n++;
      for (const k of keys) picks.of[k] = picks.n;
      for (const k of Object.keys(picks.of)) values[k] = now[k];
      this._kept = this._unsavedStore.write(Object.assign({ values }, picks));
    }
    const hold = { keys, over };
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
      for (let writes = 0; ; writes++) {
        let disk = null, from = this._reads || 0;
        let failed = false;
        const late = new Error('data.json did not answer');
        try {
          const d = await within(this._look(), READ_WAIT_MS, late);
          if (isSettings(d.raw)) disk = d.raw;
          from = d.at;
        } catch (e) {
          /* Not the fallback below: writing blind over a file that is only slow
             would undo what another device changed in it. */
          if (e === late && !writes && !(this._cold && this._kept)) throw e;
          console.error('gym-vault re-read settings', e);
          failed = true;
        }
        /* Written, and nothing to compare it with, or no longer ours to put right. */
        if (writes && (!disk || this._unloaded)) return;
        if (this._unloaded && this._cold && this._kept) return;   // the next copy of the plugin has the picks
        const copied = this._cold && !disk && !writes && !failed && hold.over ? await this._brokenBytes() : null;
        if (this._cold && !disk && (failed || this.settingsLate) && !(copied && !this._unloaded && sameBytes(copied, hold.over))) {
          if (this._kept || !Object.keys(this._picks.of).length) return;
          throw new Error('data.json cannot be read, and this device cannot keep the change');
        }
        const cold = disk && this._isReal(disk) ? this._cold : null;
        if (cold) { this._cold = null; this.settingsLate = false; }
        const out = this._mergeFile(disk);
        if (cold) { this._realCame(cold); this.refreshViews(); }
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
          this._settle(disk);
          if (!undone.length || writes >= MAX_WRITES) return;
          /* A second write must not carry what a sync still being read is about
             to replace: let that end, and look once more. */
          if (writes && (this._syncing || []).length) {
            await Promise.all(this._syncing);
            writes--;
            continue;
          }
        }
        /* The snapshot is taken BEFORE the write (a nested value edited during
           the await must not enter the base without reaching disk) and kept
           only once the write has landed (a failed write leaves this device's
           change unsaved, still counted as changed). */
        if (this._cold && !disk) this._cold.made = true;
        if (this._cold || this._picksNotIn(disk).length) this._stamp(out, disk);
        const written = JSON.stringify(out);
        try { await this.saveData(JSON.parse(written)); }
        catch (e) {
          if (!writes) throw e;
          console.error('gym-vault save after sync', e);   // the caller has its answer
          return;
        }
        this._settingsBase = JSON.parse(written);
        this._written = { file: this._settingsBase, from };
        if (out[STAMP]) this._seen[STAMP] = this.settings[STAMP] = clone(out[STAMP]);
      }
    } finally { this._unsaved = this._unsaved.filter(x => x !== hold); }
  }

  _stamp(out, disk) {
    const all = Object.assign({}, disk && isObject(disk[STAMP]) ? disk[STAMP] : {});
    delete all[this._picks.id];   // to the end: the last to save is the last to be dropped
    all[this._picks.id] = this._picks.n;
    out[STAMP] = {};
    for (const id of Object.keys(all).slice(-STAMPS)) out[STAMP][id] = all[id];
  }

  /* What to write over `disk`. What another device changed is taken in here. */
  _mergeFile(disk) {
    const mine = this._sharedNow();
    const base = this._settingsBase || {};
    const unsaved = this._unsavedKeys(disk);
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
    if (this._cold) this._cold.folder = !!folder && folder === this._sharedFolder;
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
      if (this._cold && this._cold.look) Object.assign(this._cold.look, values);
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
    if (this._cold) this._cold.look = on ? {} : null;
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
