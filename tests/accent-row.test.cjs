'use strict';
/* ACCENT COLOR IS ONLY OFFERED WHILE IT DOES SOMETHING (Ruan, 24 Dec 2026).

   A Calm colour other than Sage brings its own accent, so the Accent color row
   under it changed nothing. It is hidden then, and back the moment a look that
   uses it is picked. The accent itself is never touched.

   Drives the real settings tab on the real plugin methods; only Obsidian's
   Setting rows, the disk and local storage are faked.
     1  the shared rule, and accentFor deciding by the same one, for every look
     2  the row is there exactly when the rule says so, for every look
     3  picking Calm colours hides it and brings it back in the open tab, with
        no redraw, so the list just used keeps the keyboard
     4  picking a Style does the same, and the new Style list has the keyboard
     5  ... but on a phone nothing is focused (it can open the picker again)
     6  the saved accent is kept through all of it, and wears again
     7  it holds after a reload
     8  a synced look moves the rows in the open tab, and a half-typed box stays
     9  a sync that brings Calm in puts its colour list under Style, once
     10 a look for this device only decides by this device's look, and the
        switch keeps the keyboard when it redraws the rows
     11 a closed tab is left alone by a sync
     12 the help text says where Accent color went
     13 a row that comes back was given its value while on screen: Obsidian
        sizes a list when its value is set, and a hidden one measures 0 */
const assert = require('node:assert');
const Module = require('node:module');
const H = require('./live-session-harness.js');

const make = (tag, parent) => {
  const n = document.createElement(tag);
  n.focus = () => { document.activeElement = n; };
  if (parent) parent.appendChild(n);
  return n;
};
const Platform = { isMobile: false };
class Setting {
  constructor(c) { this.settingEl = make('div', c); this.settingEl.row = this; this.name = ''; this.desc = ''; }
  setName(n) { this.name = n; return this; }
  setDesc(d) { this.desc = d; return this; }
  setHeading() { this.heading = true; return this; }
  _ctl(tag, extra) {
    const el = make(tag, this.settingEl);
    const c = Object.assign({ el, inputEl: el, selectEl: el, options: [],
      addOption(k, l) { c.options.push([k, l]); return c; }, setValue(v) { c.value = v; c.width = el.parentNode.style.display === 'none' ? 0 : 100; return c; }, onChange(f) { c.pick = f; return c; },
      setPlaceholder: () => c, setDisabled: () => c, setButtonText: () => c, setCta: () => c, setWarning: () => c, setIcon: () => c, setTooltip: () => c, onClick: () => c }, extra);
    this.ctl = c;
    return c;
  }
  addDropdown(f) { f(this._ctl('select')); return this; }
  addToggle(f) { f(this._ctl('input')); return this; }
  addText(f) { f(this._ctl('input')); return this; }
  addButton(f) { f(this._ctl('button')); return this; }
  addExtraButton(f) { f(this._ctl('button')); return this; }
}
class PluginSettingTab { constructor(app, plugin) { this.app = app; this.plugin = plugin; this.containerEl = make('div'); this.containerEl.createDiv = () => make('div', this.containerEl); } }

const load = Module._load;
Module._load = function (req, ...rest) {
  const m = load.call(this, req, ...rest);
  return req === 'obsidian' ? Object.assign({}, m, { Setting, PluginSettingTab, Platform }) : m;
};
const constants = require('../src/constants');
const { SKINS, ACCENTS, CALM_PALETTES, accentFor, accentApplies } = constants;
const GymPlugin = require('../src/main');
const { GymSettingTab } = require('../src/settings-tab');

const ACCENT = 'Accent color', CALM = 'Calm colour', DEVICE = 'Look and feel on this device only';

/* The real tab on the real plugin methods. `again` boots a second time on the same disk and storage. */
async function open(settings, again) {
  const disk = again ? again.disk : { data: Object.assign({ gymFolder: 'Gym', skin: 'apex', accent: 'blaze', soundMode: 'silent' }, settings) };
  const app = again ? again.app : Object.assign(H.makeStorage(), { appId: 'x', workspace: { getLeavesOfType: () => [] } });
  const plugin = Object.create(GymPlugin.prototype);
  Object.assign(plugin, { app, manifest: { id: 'gym-app' }, addCommand() {}, addRibbonIcon() {}, registerView() {}, registerEvent() {},
    loadData: async () => JSON.parse(JSON.stringify(disk.data)),
    saveData: async d => { disk.data = JSON.parse(JSON.stringify(d)); } });
  await plugin.loadSettings();
  const tab = new GymSettingTab(app, plugin);
  plugin.settingTab = tab;
  let draws = 0;
  const display = tab.display.bind(tab);
  tab.display = () => { draws++; return display(); };
  tab.display();
  const shown = () => tab.containerEl.childNodes.filter(n => n.row && n.style.display !== 'none').map(n => n.row);
  const g = { disk, app, plugin, tab, draws: () => draws,
    names: () => shown().map(r => r.name),
    row: name => shown().find(r => r.name === name),
    has: name => shown().some(r => r.name === name),
    /* what a person does: the list has the keyboard, then an option is picked */
    pick: async (name, v) => { const c = g.row(name).ctl; c.el.focus(); c.value = v; c.pick(v); },
    sync: async change => { Object.assign(disk.data, change); await plugin.onExternalSettingsChange(); } };
  return g;
}
const settle = async () => { for (let i = 0; i < 12; i++) await H.flush(); };

const failed = [];
const check = async (name, fn) => {
  try { document.activeElement = null; Platform.isMobile = false; await fn(); console.log('  ok   ' + name); }
  catch (e) { failed.push(name); console.log(`  FAIL ${name}\n       ${String(e.message).split('\n')[0]}`); }
};
process.exitCode = 1;   // a promise that never settles is a failure too

(async () => {
  const looks = [];
  for (const [skin] of SKINS) for (const [calmPalette] of CALM_PALETTES) looks.push({ skin, calmPalette });

  await check('1 one rule, and accentFor decides by it', () => {
    for (const s of looks) {
      const worn = new Set(ACCENTS.map(([accent]) => accentFor(Object.assign({ accent }, s))));
      assert.strictEqual(accentApplies(s), worn.size === ACCENTS.length, `${s.skin} ${s.calmPalette}`);
    }
    assert.strictEqual(accentApplies(null), true);
    assert.strictEqual(accentApplies({ skin: 'calm', calmPalette: 'neon' }), true, 'an unknown palette is Sage');
  });

  await check('2 the row is there exactly when it matters', async () => {
    for (const s of looks) {
      const g = await open(s);
      assert.strictEqual(g.has(ACCENT), s.skin !== 'calm' || s.calmPalette === 'accent', `${s.skin} ${s.calmPalette}`);
    }
  });

  await check('3 a Calm colour hides it and Sage brings it back, in the open tab', async () => {
    const g = await open({ skin: 'calm', calmPalette: 'accent' });
    const draws = g.draws(), list = g.row(CALM).ctl.el;
    assert.deepStrictEqual(g.names().slice(1, 5), ['Style', CALM, ACCENT, DEVICE]);
    await g.pick(CALM, 'sky');
    assert.deepStrictEqual(g.names().slice(1, 4), ['Style', CALM, DEVICE]);
    await g.pick(CALM, 'accent');
    assert.deepStrictEqual(g.names().slice(1, 5), ['Style', CALM, ACCENT, DEVICE]);
    assert.strictEqual(g.draws(), draws, 'the tab was redrawn');
    assert.strictEqual(document.activeElement, list, 'the list lost the keyboard');
  });

  await check('4 a Style does the same and its list keeps the keyboard', async () => {
    const g = await open({ skin: 'calm', calmPalette: 'sky' });
    for (const [skin, want] of [['floor', true], ['calm', false], ['apex', true]]) {
      await g.pick('Style', skin);
      assert.strictEqual(g.has(ACCENT), want, skin);
      assert.strictEqual(document.activeElement, g.row('Style').ctl.el, `${skin}: the Style list lost the keyboard`);
    }
  });

  await check('5 nothing is focused on a phone', async () => {
    const g = await open({ skin: 'calm', calmPalette: 'sky' });
    Platform.isMobile = true;
    await g.pick('Style', 'floor');
    assert.notStrictEqual(document.activeElement, g.row('Style').ctl.el);
  });

  await check('6 the saved accent is kept and applies again', async () => {
    const g = await open({ skin: 'apex', accent: 'punch' });
    await g.pick('Style', 'calm'); await g.pick(CALM, 'forest'); await settle();
    assert.strictEqual(g.disk.data.calmPalette, 'forest');
    assert.strictEqual(g.disk.data.accent, 'punch');
    assert.strictEqual(accentFor(g.plugin.settings), 'forest');
    await g.pick(CALM, 'accent'); await settle();
    assert.strictEqual(accentFor(g.plugin.settings), 'punch');
    assert.strictEqual(g.row(ACCENT).ctl.value, 'punch');
  });

  await check('7 it holds after a reload', async () => {
    const g = await open({ skin: 'calm', accent: 'punch' });
    await g.pick(CALM, 'sky'); await settle();
    const h = await open(null, g);
    assert.ok(!h.has(ACCENT));
    await h.pick(CALM, 'accent');
    assert.strictEqual(h.row(ACCENT).ctl.value, 'punch');
  });

  await check('8 a synced look moves the rows of the open tab, without a redraw', async () => {
    const g = await open({ skin: 'calm', calmPalette: 'accent' });
    const draws = g.draws();
    await g.sync({ calmPalette: 'sky' });
    assert.ok(!g.has(ACCENT));
    assert.strictEqual(g.row(CALM).ctl.value, 'sky');
    await g.sync({ skin: 'floor', accent: 'volt' });
    assert.ok(g.has(ACCENT)); assert.ok(!g.has(CALM));
    assert.strictEqual(g.row('Style').ctl.value, 'floor');
    assert.strictEqual(g.row(ACCENT).ctl.value, 'volt');
    assert.strictEqual(g.draws(), draws, 'a redraw drops what is half typed further down');
    /* the other way a synced value arrives: taken in by a save made here */
    Object.assign(g.disk.data, { skin: 'calm', calmPalette: 'sky' });
    await g.plugin.saveSettings();
    assert.ok(!g.has(ACCENT));
  });

  await check('9 a sync bringing Calm in puts its colours under Style, once', async () => {
    const g = await open({ skin: 'apex' });
    for (const skin of ['calm', 'floor', 'calm']) await g.sync({ skin, calmPalette: 'sea' });
    assert.deepStrictEqual(g.names().slice(1, 4), ['Style', CALM, DEVICE]);
    assert.strictEqual(g.row(CALM).ctl.value, 'sea');
    await g.pick(CALM, 'accent');
    assert.deepStrictEqual(g.names().slice(1, 5), ['Style', CALM, ACCENT, DEVICE]);
  });

  await check('10 a look for this device only', async () => {
    const g = await open({ skin: 'apex', accent: 'punch' });
    await g.pick(DEVICE, true);
    await g.pick('Style', 'calm'); await g.pick(CALM, 'sky'); await settle();
    assert.ok(!g.has(ACCENT));
    assert.strictEqual(g.disk.data.skin, 'apex');
    await g.sync({ skin: 'floor' });
    assert.ok(!g.has(ACCENT), 'the shared look decided for this device');
    const h = await open(null, g);
    assert.ok(!h.has(ACCENT), 'after a reload');
    assert.strictEqual(h.plugin.deviceLook.accent, 'punch');
    await h.pick(DEVICE, false);
    assert.ok(h.has(ACCENT), 'back on the shared look');
    assert.strictEqual(h.row(ACCENT).ctl.value, 'punch');
    assert.strictEqual(document.activeElement, h.row(DEVICE).ctl.el, 'the switch lost the keyboard');
  });

  await check('11 a closed tab is left alone', async () => {
    const g = await open({ skin: 'apex' });
    g.tab.hide();
    g.tab.containerEl.empty();
    await g.sync({ skin: 'calm', calmPalette: 'sky' });
    assert.deepStrictEqual(g.names(), []);
    g.tab.display();
    assert.ok(!g.has(ACCENT));
  });

  await check('12 the help text', async () => {
    const g = await open({ skin: 'calm', calmPalette: 'sky' });
    assert.match(g.row(CALM).desc, /Accent color is hidden/);
    await g.pick(CALM, 'accent');
    assert.doesNotMatch(g.row(ACCENT).desc, /ignores/, 'it is never shown while it is ignored');
  });

  await check('13 a row that comes back has its width', async () => {
    const g = await open({ skin: 'calm', calmPalette: 'accent' });
    await g.pick(CALM, 'sky'); await g.pick(CALM, 'accent');
    assert.strictEqual(g.row(ACCENT).ctl.width, 100, 'Accent color');
    for (const skin of ['floor', 'lockin', 'calm']) await g.sync({ skin });
    assert.strictEqual(g.row(CALM).ctl.width, 100, 'Calm colour');
  });

  if (failed.length) console.error(`accent-row: ${failed.length} failed`);
  else process.exitCode = 0;
})();
