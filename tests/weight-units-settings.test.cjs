'use strict';
/* ISSUE #29: THE "Weight unit" ROW (drives the REAL GymSettingTab against a
   Setting stub, the same one audit-1125-settings-layout uses).

   Under Workouts, right after "Week starts on": two choices, Kilograms (the
   default) and Pounds. Its description says plainly that a saved
   note is never changed but is shown converted, that a plan target in the other unit is converted for the
   weight box, and that body measurements stay metric, so nobody fears for
   their notes. Choosing writes `weightUnit`, saves and redraws. */
const assert = require('node:assert');
const Module = require('node:module');
const { DEFAULT_SETTINGS } = require('../src/constants');

const rows = [];
class Setting {
  constructor() { this.row = { name: '', desc: '', heading: false }; rows.push(this.row); }
  setName(n) { this.row.name = n; return this; }
  setDesc(d) { this.row.desc = d; return this; }
  setHeading() { this.row.heading = true; return this; }
  addText(fn) { fn({ inputEl: { addEventListener() {} }, setValue() { return this; }, setPlaceholder() { return this; }, onChange() { return this; } }); return this; }
  addDropdown(fn) { const row = this.row; row.options = []; fn({ addOption(k, l) { row.options.push([k, l]); return this; }, setValue(v) { row.value = v; return this; }, onChange(f) { row.change = f; return this; }, selectEl: { empty() {} } }); return this; }
  addToggle(fn) { const row = this.row; fn({ setValue() { return this; }, setDisabled() { return this; }, onChange(f) { row.change = f; return this; } }); return this; }
  addButton(fn) { fn({ setButtonText() { return this; }, setCta() { return this; }, setWarning() { return this; }, setDisabled() { return this; }, onClick() { return this; } }); return this; }
  addExtraButton(fn) { fn({ setIcon() { return this; }, setTooltip() { return this; }, onClick() { return this; } }); return this; }
}
const node = () => ({ empty() {}, createDiv: () => node(), createEl: () => node(), createSpan: () => node(), addClass() {}, setText() {}, appendChild() {}, append() {}, addEventListener() {}, style: {} });
const origLoad = Module._load;
Module._load = (req, ...rest) => (req === 'obsidian'
  ? { Setting, PluginSettingTab: class { constructor(app, plugin) { this.app = app; this.plugin = plugin; this.containerEl = node(); } }, Notice: class {}, setIcon: () => {}, normalizePath: p => p, Platform: { isMobile: false } }
  : origLoad(req, ...rest));
const { GymSettingTab } = require('../src/settings-tab');
Module._load = origLoad;
global.window = global.window || {};

const open = settings => {
  const calls = [];
  const plugin = { settings: Object.assign({}, DEFAULT_SETTINGS, settings), deviceLook: null, async saveSettings() { calls.push(['save']); }, refreshViews() {} };
  plugin.setLook = async (f, v) => { calls.push([f, v]); plugin.settings[f] = v; };
  const tab = new GymSettingTab({}, plugin);
  tab.display = (real => () => { rows.length = 0; return real(); })(tab.display.bind(tab));
  tab.display();
  return { plugin, calls, rows: rows.slice() };
};
/* The rows between heading `h` and the next heading. */
const section = (list, h) => {
  const at = list.findIndex(r => r.heading && r.name === h);
  if (at < 0) return null;
  const out = [];
  for (let i = at + 1; i < list.length && !list[i].heading; i++) out.push(list[i].name);
  return out;
};
const DEVICE = 'Look and feel on this device only';

let n = 0;
const check = async (name, fn) => { await fn(); n++; console.log(`  ok   ${name}`); };

(async () => {
  await check('"Weight unit" sits under Workouts, right after "Week starts on"', () => {
    const work = section(open({}).rows, 'Workouts');
    const i = work.indexOf('Weight unit');
    assert.ok(i > 0, `no Weight unit row under Workouts: ${work.join(', ')}`);
    assert.strictEqual(work[i - 1], 'Week starts on');
  });
  await check('two choices, kilograms first; a fresh install shows kilograms', () => {
    const row = open({}).rows.find(r => r.name === 'Weight unit');
    assert.deepStrictEqual(row.options, [['kg', 'Kilograms (kg)'], ['lb', 'Pounds (lb)']]);
    assert.strictEqual(row.value, 'kg');
    assert.strictEqual(open({ weightUnit: 'lb' }).rows.find(r => r.name === 'Weight unit').value, 'lb');
    assert.strictEqual(open({ weightUnit: 'stone' }).rows.find(r => r.name === 'Weight unit').value, 'kg', 'a hand-edited value shows as kg');
  });
  await check('the description says saved notes never change but are shown converted, targets are converted, and body stays metric', () => {
    const { desc } = open({}).rows.find(r => r.name === 'Weight unit');
    assert.ok(/saved notes are never changed/i.test(desc), desc);
    assert.ok(/logged in the other unit is shown converted/i.test(desc), desc);
    assert.ok(/plan targets/i.test(desc) && /converted for the weight box/i.test(desc), desc);
    assert.ok(/body measurements stay metric/i.test(desc), desc);
  });
  await check('choosing Pounds writes weightUnit, saves and redraws the gym', async () => {
    const t = open({});
    let refreshed = 0;
    t.plugin.refreshViews = () => { refreshed++; };
    await t.rows.find(r => r.name === 'Weight unit').change('lb');
    assert.strictEqual(t.plugin.settings.weightUnit, 'lb');
    assert.ok(t.calls.some(c => c[0] === 'save'), 'not saved');
    assert.strictEqual(refreshed, 1);
  });
  console.log(`weight unit setting: ${n} checks passed`);
})().catch(e => { console.error(e); process.exitCode = 1; });
