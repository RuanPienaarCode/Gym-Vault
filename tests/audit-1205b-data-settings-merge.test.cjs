'use strict';
/* Audit 5 Dec 2026, round 2, data lane — fix 3.

   saveSettings wrote this device's WHOLE settings object over data.json, so a
   change another device had made that this device had not heard about yet
   (onExternalSettingsChange not fired) was reverted by any save here. It now
   re-reads data.json and writes the file's own copy with only the keys THIS
   device changed since it loaded laid over it. A key changed elsewhere is taken
   into this device's settings, so the next save does not put the old value
   back. A device-only Style/Accent/folder still never reaches data.json.
   The Playlists row of the settings tab read its list at display() time and
   wrote list.concat(...) back; it now reads the current list at click time.
   Everything is synthetic. */
const assert = require('node:assert');
const Module = require('node:module');
require('./f3-stub');

const GymPlugin = require('../src/main');
const look = require('../src/device-look');

function makePlugin(disk, preset) {
  const p = Object.create(GymPlugin.prototype);
  const store = new Map();
  if (preset) for (const [k, v] of Object.entries(preset)) store.set(k, JSON.stringify(v));
  let refreshed = 0;
  Object.assign(p, {
    app: {
      saveLocalStorage: (k, v) => { if (v !== null && v !== undefined) store.set(k, JSON.stringify(v)); else store.delete(k); },
      loadLocalStorage: k => (store.has(k) ? JSON.parse(store.get(k)) : null),
      vault: { getFileByPath: () => null, getFolderByPath: () => null },
      workspace: { onLayoutReady() {}, getLeavesOfType: () => [] },
    },
    manifest: { id: 'gym-app' },
    loadData: async () => (disk.data === null ? null : JSON.parse(JSON.stringify(disk.data))),
    saveData: async d => { disk.data = JSON.parse(JSON.stringify(d)); },
    refreshViews() { refreshed++; },
  });
  p._refreshed = () => refreshed;
  return p;
}

const results = [];
const check = async (name, fn) => { try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };

(async () => {
  await check('3 device B (loaded weekStart mon) saves a rewards change: A\'s weekStart sat on disk survives, and B\'s rewards land', async () => {
    const disk = { data: { gymFolder: 'Gym', weekStart: 'mon', rewards: true } };
    const b = makePlugin(disk);
    await b.loadSettings();
    disk.data = Object.assign({}, disk.data, { weekStart: 'sat' });          // device A saved, not yet seen here
    b.settings.rewards = false;
    await b.saveSettings();
    assert.strictEqual(disk.data.weekStart, 'sat', 'device A\'s change was reverted');
    assert.strictEqual(disk.data.rewards, false, 'this device\'s own change was lost');
    assert.strictEqual(b.settings.weekStart, 'sat', 'this device did not take the other device\'s value in');
    assert.ok(b._refreshed() >= 1, 'the views were not told the settings changed');
    b.settings.rewards = true;
    await b.saveSettings();                                                  // a second save must not undo A either
    assert.strictEqual(disk.data.weekStart, 'sat');
    assert.strictEqual(disk.data.rewards, true);
  });

  await check('3 a FAILED write keeps this device\'s change counted as unsaved: the next save still writes it', async () => {
    const disk = { data: { gymFolder: 'Gym', weekStart: 'mon', rewards: true } };
    const b = makePlugin(disk);
    await b.loadSettings();
    const ok = b.saveData;
    b.saveData = async () => { throw new Error('disk full'); };
    b.settings.rewards = false;
    await assert.rejects(() => b.saveSettings());
    b.saveData = ok;
    disk.data = Object.assign({}, disk.data, { weekStart: 'sat' });          // the other device meanwhile
    await b.saveSettings();
    assert.strictEqual(disk.data.rewards, false, 'the change from the failed save was given up for the disk value');
    assert.strictEqual(disk.data.weekStart, 'sat');
  });

  await check('3 a key both devices changed: this device\'s value wins; a key only this device changed is written', async () => {
    const disk = { data: { gymFolder: 'Gym', weekStart: 'mon', planRepo: 'a' } };
    const b = makePlugin(disk);
    await b.loadSettings();
    disk.data = Object.assign({}, disk.data, { weekStart: 'sat', planRepo: 'theirs' });
    b.settings.weekStart = 'sun';
    await b.saveSettings();
    assert.strictEqual(disk.data.weekStart, 'sun');
    assert.strictEqual(disk.data.planRepo, 'theirs', 'a key this device never touched was overwritten');
  });

  await check('3 a key on disk this device does not know (a newer version\'s) is kept', async () => {
    const disk = { data: { gymFolder: 'Gym' } };
    const b = makePlugin(disk);
    await b.loadSettings();
    disk.data = Object.assign({}, disk.data, { futureKey: { a: 1 } });
    b.settings.weekStart = 'sat';
    await b.saveSettings();
    assert.deepStrictEqual(disk.data.futureKey, { a: 1 });
    assert.strictEqual(disk.data.weekStart, 'sat');
  });

  await check('3 device-only Style/Accent/folder never reach data.json, while another device\'s shared change still survives', async () => {
    const disk = { data: { gymFolder: 'Gym', skin: 'apex', accent: 'lime', weekStart: 'mon' } };
    const b = makePlugin(disk, { [look.LOOK_KEY]: { skin: 'calm', accent: 'rose' }, [look.FOLDER_KEY]: 'Gym Anna' });
    await b.loadSettings();
    assert.strictEqual(b.settings.skin, 'calm');
    assert.strictEqual(b.settings.gymFolder, 'Gym Anna');
    disk.data = Object.assign({}, disk.data, { weekStart: 'sat', skin: 'floor', gymFolder: 'Gym Shared 2' });   // A changed all three
    b.settings.rewards = false;
    await b.saveSettings();
    assert.strictEqual(disk.data.weekStart, 'sat');
    assert.strictEqual(disk.data.skin, 'floor', 'the device Style reached data.json, or A\'s Style was reverted');
    assert.strictEqual(disk.data.accent, 'lime');
    assert.strictEqual(disk.data.gymFolder, 'Gym Shared 2', 'the device folder reached data.json, or A\'s folder was reverted');
    assert.strictEqual(b.settings.skin, 'calm', 'this device\'s own Style was knocked off');
    assert.strictEqual(b.settings.gymFolder, 'Gym Anna', 'this device\'s own folder was knocked off');
    assert.strictEqual(b.sharedGymFolder(), 'Gym Shared 2');
    assert.strictEqual(b._sharedLook.skin, 'floor');
  });

  await check('3 no data.json yet, or an unreadable one: this device\'s settings are written whole, as before', async () => {
    const disk = { data: null };
    const b = makePlugin(disk);
    await b.loadSettings();
    b.settings.weekStart = 'sat';
    await b.saveSettings();
    assert.strictEqual(disk.data.weekStart, 'sat');
    assert.strictEqual(disk.data.gymFolder, 'Gym');
    const c = makePlugin({ data: { weekStart: 'mon' } });
    await c.loadSettings();
    c.loadData = async () => { throw new Error('disk'); };
    const e = console.error; console.error = () => {};
    let wrote = null;
    c.saveData = async d => { wrote = d; };
    try { c.settings.weekStart = 'sun'; await c.saveSettings(); } finally { console.error = e; }
    assert.strictEqual(wrote.weekStart, 'sun');
  });

  await check('3 saves queue: two quick saves both land and neither reverts the other', async () => {
    const disk = { data: { gymFolder: 'Gym', weekStart: 'mon' } };
    const b = makePlugin(disk);
    await b.loadSettings();
    b.settings.rewards = false;
    const one = b.saveSettings();
    b.settings.quietMotion = true;
    const two = b.saveSettings();
    await Promise.all([one, two]);
    assert.strictEqual(disk.data.rewards, false);
    assert.strictEqual(disk.data.quietMotion, true);
  });

  /* ---- the Playlists row ---- */
  const added = { texts: {}, buttons: [], removes: [] };
  class Setting {
    setName() { return this; } setDesc() { return this; } setHeading() { return this; }
    addText(fn) {
      const t = { inputEl: { addEventListener() {} }, setValue() { return this; }, setPlaceholder(p) { this.ph = p; return this; }, onChange(f) { this._change = f; return this; } };
      fn(t); added.texts[t.ph] = t; return this;
    }
    addDropdown() { return this; } addToggle() { return this; }
    addButton(fn) {
      const b = { setButtonText(x) { this.label = x; return this; }, setCta() { return this; }, setWarning() { return this; }, setDisabled() { return this; }, onClick(f) { this._click = f; return this; } };
      fn(b); added.buttons.push(b); return this;
    }
    addExtraButton(fn) {
      const b = { setIcon() { return this; }, setTooltip() { return this; }, onClick(f) { this._click = f; return this; } };
      fn(b); added.removes.push(b); return this;
    }
  }
  const el = () => ({ empty() {}, createDiv: () => el(), createEl: () => el(), createSpan: () => el(), addClass() {}, setText() {}, appendChild() {}, append() {}, addEventListener() {}, style: {}, textContent: '' });
  const origLoad = Module._load;
  Module._load = (req, ...rest) => (req === 'obsidian'
    ? { Setting, PluginSettingTab: class { constructor(app, plugin) { this.app = app; this.plugin = plugin; this.containerEl = el(); } }, Notice: class {}, setIcon: () => {}, normalizePath: p => p, Platform: { isMobile: false } }
    : origLoad(req, ...rest));
  delete require.cache[require.resolve('../src/settings-tab')];   // main.js already loaded one against the f3 stub
  let GymSettingTab;
  try { ({ GymSettingTab } = require('../src/settings-tab')); } finally { Module._load = origLoad; }

  const mkTab = playlists => {
    const plugin = {
      settings: { gymFolder: 'Gym', planRepo: 'https://x.example', weekStart: 'mon', skin: 'floor', accent: 'lime', musicApp: 'spotify', playlists, countBack: 'off', voice: 'default', guideMinutes: 30 },
      async saveSettings() {}, refreshViews() {}, hasGymData: () => true,
      app: { vault: {}, workspace: { getLeavesOfType: () => [] } },
    };
    const tab = new GymSettingTab({ vault: {}, workspace: {} }, plugin);
    added.texts = {}; added.buttons = []; added.removes = [];
    tab.display();
    return { plugin, tab };
  };
  const A = { name: 'Run', url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M' };
  const B = { name: 'Lift', url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM6N' };
  const C = { name: 'Walk', url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM7P' };

  await check('3 Playlists "Add" reads the CURRENT list: one that arrived after display() is kept', async () => {
    const { plugin } = mkTab([A]);
    plugin.settings.playlists = [A, B];   // another device's change reloaded the settings; the tab was not redrawn
    added.texts.Name._change('Walk');
    added.texts['https://open.spotify.com/playlist/…']._change(C.url);
    await added.buttons.filter(b => b.label === 'Add').pop()._click();
    assert.deepStrictEqual(plugin.settings.playlists.map(p => p.name), ['Run', 'Lift', 'Walk']);
  });

  await check('3 Playlists "Remove" removes that entry from the CURRENT list, not by a stale index', async () => {
    const { plugin } = mkTab([A, B]);
    plugin.settings.playlists = [C, A, B];   // a new one landed in front: index 1 is now Run, not Lift
    await added.removes[1]._click();         // the Lift row drawn at display() time
    assert.deepStrictEqual(plugin.settings.playlists.map(p => p.name), ['Walk', 'Run']);
  });

  const failed = results.filter(r => r[1]);
  for (const [n, e] of results) console.log(e ? `  FAIL ${n}\n       ${String(e.message).split('\n').join('\n       ')}` : `  ok   ${n}`);
  if (failed.length) { console.log(`audit-1205b data settings merge: ${failed.length} of ${results.length} FAILED`); process.exit(1); }
  console.log(`audit-1205b data settings merge OK (${results.length} checks)`);
})();
