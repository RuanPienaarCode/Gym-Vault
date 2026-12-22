'use strict';
/* EXERCISE SWAPS, part 2: the exercise form can say what kind of exercise it is, the app never
   writes that to a note by itself, and Settings asks which equipment there is. The real data
   layer over a fake vault. Made-up exercises. */
const assert = require('node:assert');
const V = require('./gym-fake-vault.js');
const { makeVault, makePlugin, makeRunner, loadSrc, obsidianStub } = V;
const t = makeRunner();

const rows = [];
class Setting {
  constructor() { this.row = { name: '', desc: '', toggle: null }; rows.push(this.row); }
  setName(n) { this.row.name = n; return this; } setDesc(d) { this.row.desc = d; return this; } setHeading() { this.row.heading = true; return this; }
  addToggle(fn) { const x = { setValue(v) { this.value = v; return this; }, onChange(f) { this.change = f; return this; }, setDisabled() { return this; } }; fn(x); this.row.toggle = x; return this; }
}
const any = () => new Proxy(function () {}, { get: (o, k) => (k === Symbol.toPrimitive ? () => '' : any()), apply: () => any(), set: () => true });
for (const m of ['addText', 'addDropdown', 'addButton', 'addExtraButton', 'addTextArea', 'addSlider']) Setting.prototype[m] = function (fn) { if (m !== 'addDropdown' && m !== 'addText') return this; const x = { inputEl: { addEventListener() {} }, addOption() { return this; }, setValue() { return this; }, setPlaceholder() { return this; }, onChange() { return this; } }; fn(x); return this; };
const div = () => ({ empty() {}, createDiv: () => div(), createEl: () => div(), createSpan: () => div(), addClass() {}, setText() {}, append() {}, appendChild() {}, addEventListener() {}, style: {}, textContent: '' });
obsidianStub.Setting = Setting;
obsidianStub.PluginSettingTab = class { constructor(app, plugin) { this.app = app; this.plugin = plugin; this.containerEl = div(); } };
obsidianStub.Platform = { isMobile: false };
let modal = null;
obsidianStub.Modal.prototype.open = function () { modal = this; };

const { makeIo } = loadSrc('data.js');
const page = loadSrc('page-exercises.js');
const { traits } = loadSrc('swap.js');
const { GymSettingTab } = loadSrc('settings-tab.js');
const { DEFAULT_SETTINGS } = loadSrc('constants.js');

const SQUAT = '---\ntype: strength\nmuscles: [quads]\nequipment: kettlebell\nunit: kg\n---\n\nMy own words.\n';
const FILE = 'Gym/Exercises/Goblet Squat.md';
async function boot(files) {
  const v = makeVault(files || [[FILE, SQUAT]]);
  const plugin = makePlugin(v); const io = makeIo(plugin);
  const data = await io.loadAll();
  return { v, plugin, io, ctx: { app: plugin.app, data, io, settings: plugin.settings, notice() {}, reload() {} }, ex: n => data.exercises.find(e => e.name === n) };
}
const text = (b, p) => b.v._disk.get(p);
const FIELDS = ['pattern', 'difficulty', 'explosive'];

t.check('the exercise form has the three fields, and says what a built-in exercise uses', async () => {
  const f = page.exerciseFields(null, '', null, 'kg').filter(x => FIELDS.includes(x.key));
  assert.deepStrictEqual(f.map(x => [x.key, x.kind, x.value]), FIELDS.map(k => [k, 'dropdown', '']));
  assert.ok(f.every(x => x.options[0][0] === '' && x.options[0][1] === 'Not set'));
  const b = page.exerciseFields({}, 'Goblet Squat', null, 'kg').filter(x => FIELDS.includes(x.key));
  assert.deepStrictEqual(b.map(x => x.options[0][1]), ['Built in: squat', 'Built in: 2', 'Built in: no']);
});
t.check('saving the form without touching them adds no key to the note', async () => {
  const b = await boot();
  page.editExercise(b.ctx, b.ex('Goblet Squat')); await modal.onSubmit(modal.values);
  assert.strictEqual(text(b, FILE), SQUAT);
});
t.check('setting them writes the note, they read back, and "Not set" takes them out again', async () => {
  const b = await boot([['Gym/Exercises/My Own Move.md', SQUAT]]);
  page.editExercise(b.ctx, b.ex('My Own Move')); await modal.onSubmit({ ...modal.values, pattern: 'squat', difficulty: '3', explosive: 'no' });
  const again = (await b.io.loadAll()).exercises[0];
  assert.deepStrictEqual(traits(again.name, again.fm), { pattern: 'squat', difficulty: 3, explosive: false });
  page.editExercise(b.ctx, again); assert.deepStrictEqual(FIELDS.map(k => modal.values[k]), ['squat', '3', 'no']);
  await modal.onSubmit({ ...modal.values, pattern: '', difficulty: '', explosive: '' });
  assert.strictEqual(text(b, 'Gym/Exercises/My Own Move.md'), SQUAT);
});
t.check('a second pattern written by hand stays when the main one is not changed', async () => {
  const hand = SQUAT.replace('unit: kg', 'unit: kg\npattern: [squat, push]');
  const b = await boot([[FILE, hand]]);
  page.editExercise(b.ctx, b.ex('Goblet Squat')); assert.strictEqual(modal.values.pattern, 'squat');
  await modal.onSubmit(modal.values); assert.strictEqual(text(b, FILE), hand);
});
t.check('a new exercise made in the form keeps them', async () => {
  const b = await boot();
  await b.io.createExercise({ name: 'New Move', type: 'strength', unit: 'reps', pattern: 'push', difficulty: 4, explosive: true });
  const e = (await b.io.loadAll()).exercises.find(x => x.name === 'New Move');
  assert.deepStrictEqual(traits(e.name, e.fm), { pattern: 'push', difficulty: 4, explosive: true });
});
t.check('setting up the gym writes none of the three keys: built-in values are looked up, never copied', async () => {
  const b = await boot(); const before = text(b, FILE);
  await b.io.scaffold();
  assert.strictEqual(text(b, FILE), before, 'an existing note is not touched');
  assert.ok(text(b, 'Gym/Exercises/Push-ups.md')); assert.ok(!/^(pattern|difficulty|explosive):/m.test(text(b, 'Gym/Exercises/Push-ups.md')));
});

const tab = async (settings, exercises) => {
  rows.length = 0; const log = [];
  const plugin = { settings: { ...DEFAULT_SETTINGS, ...settings }, saveSettings: async () => { log.push('saved'); }, refreshViews: () => { log.push('refreshed'); }, forEachView: fn => fn({ ctx: { data: { exercises } } }) };
  new GymSettingTab({}, plugin).display(); await V.sleep(0);
  const at = rows.findIndex(r => r.name === 'Equipment I have');
  return { plugin, log, at, head: rows[at], on: name => rows.find(r => r.name === name) };
};
const LIB = [{ name: 'A', fm: { equipment: 'kettlebell' } }, { name: 'B', fm: { equipment: 'treadmill or road' } }, { name: 'C', fm: { equipment: 'bodyweight' } }];
t.check('Settings has "Equipment I have", with a switch for each thing the library uses', async () => {
  const s = await tab({}, LIB);
  assert.ok(s.head, 'no row'); assert.ok(/swap/i.test(s.head.desc));
  assert.deepStrictEqual(['Kettlebell', 'Road', 'Treadmill'].map(x => s.on(x) && s.on(x).toggle.value), [false, false, false]); assert.ok(!s.on('Bodyweight'));
});
t.check('a switch is saved, and one for something no longer in the library can still be turned off', async () => {
  const s = await tab({ equipmentHave: ['box'] }, LIB);
  assert.strictEqual(s.on('Box or step').toggle.value, true);
  await s.on('Kettlebell').toggle.change(true); assert.deepStrictEqual(s.plugin.settings.equipmentHave, ['box', 'kettlebell']);
  await s.on('Box or step').toggle.change(false); assert.deepStrictEqual(s.plugin.settings.equipmentHave, ['kettlebell']);
  assert.deepStrictEqual(s.log, ['saved', 'refreshed', 'saved', 'refreshed']);
  assert.deepStrictEqual(DEFAULT_SETTINGS.equipmentHave, [], 'the default is not filled in, and is not written into');
});
t.run('swap-library');
