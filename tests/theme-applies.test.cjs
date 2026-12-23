'use strict';
/* A STYLE OR COLOUR PICKED IN SETTINGS SHOWS AT ONCE ("Gym vault themes doesn't
   appear to work", 21 Dec 2026).

   The pick was saved, but the screen changed only after data.json had been
   written AND every note in the gym folder had been read again, one by one. In
   a large vault on a slow disk (iCloud) that is many seconds with nothing
   happening; one read or write that never answered meant never. And a synced
   data.json landing while the pick was being saved put the old look back.

   Drives the real controller and the real plugin methods; the vault is
   synthetic and only the host's disk is faked.
     1  the look changes while data.json is still being written
     2  ... and while the notes are still being read again
     3  ... and when the write fails
     4  the page itself is redrawn in the new style, from the notes already held
     5  a reload that changes no look does not redraw before its notes are in
     6  the first load never draws a page with no notes behind it
     7  a sync landing during the save keeps the pick, on screen and on disk
     8  a pick made while a synced file is being read is kept
     9  a synced look shows without waiting for the notes
     10 a look for this device only shows at once and stays out of data.json
     11 the progress photo window wears the style and accent
     12 a synced file that never answers does not stop a pick being saved
     13 a pick made while a save takes in another device's value is kept
     14 a synced file read from before a save landed does not undo that save
     15 picking a style and going straight back keeps the last pick through a sync
     16 a pick whose save has ended does not hold off a later synced look */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const { PhotoCaptureModal } = require('../src/photo-capture');

let GymPlugin = null;   // required after the first boot, so the controller gets the harness's vault io

const never = () => new Promise(() => {});
const settle = async () => { for (let i = 0; i < 12; i++) await H.flush(); };
const look = root => root.className.split(/\s+/).filter(c => /^gv-(skin|accent)-/.test(c) && c !== 'gv-skin-poster').sort().join(' ');

/* The real view on the real plugin methods, over a fake disk. */
async function open(settings) {
  const disk = { data: Object.assign({ gymFolder: 'Gym', skin: 'apex', accent: 'lime', soundMode: 'silent', musicApp: 'none' }, settings) };
  const plugin = Object.create(GymPlugin.prototype);
  const app = Object.assign(H.makeStorage(), { appId: 'x', vault: { on: () => ({}) }, metadataCache: { on: () => ({}) }, workspace: { getLeaf: () => ({ openFile() {} }), getLeavesOfType: () => [] } });
  Object.assign(plugin, {
    app, manifest: { id: 'gym-app' }, _lastWrite: 0,
    loadData: async () => JSON.parse(JSON.stringify(disk.data)),
    saveData: async d => { disk.data = JSON.parse(JSON.stringify(d)); },
  });
  await plugin.loadSettings();
  const b = await H.boot({ view: { plugin } });
  plugin.forEachView = fn => fn(b.ctl);
  return { disk, plugin, ctx: b.ctx, root: b.contentEl, io: b.ctx.io };
}

const results = [];
const check = async (name, fn) => { try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };

/* A promise that never settles lets node exit quietly: that is a failure too. */
process.exitCode = 1;

(async () => {
  await H.boot();
  GymPlugin = require('../src/main');

  await check('1 the look changes while data.json is still being written', async () => {
    const g = await open();
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-apex');
    g.plugin.saveData = never;
    g.plugin.setLook('skin', 'calm');
    await settle();
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-calm');
  });

  await check('2 the look changes while the notes are still being read again', async () => {
    const g = await open();
    g.io.loadAll = never;
    for (const [field, value, want] of [
      ['accent', 'blaze', 'gv-accent-blaze gv-skin-apex'], ['skin', 'lockin', 'gv-accent-blaze gv-skin-lockin'],
      ['skin', 'calm', 'gv-accent-blaze gv-skin-calm'], ['calmPalette', 'sky', 'gv-accent-sky gv-skin-calm']]) {
      g.plugin.setLook(field, value);
      await settle();
      assert.strictEqual(look(g.root), want, `${field} ${value}`);
    }
    g.plugin.setLook('quietMotion', true);
    await settle();
    assert.ok(g.root.classList.contains('gv-quiet-motion'), 'Less motion waited for the notes');
  });

  await check('3 the look changes when the write fails', async () => {
    const g = await open();
    g.plugin.saveData = async () => { throw new Error('disk full'); };
    await assert.rejects(() => g.plugin.setLook('skin', 'editorial'), /disk full/);
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-editorial');
  });

  await check('4 the page is redrawn in the new style from the notes already held', async () => {
    const g = await open();
    const before = H.page(g.ctx).children[0];
    g.io.loadAll = never;
    g.plugin.setLook('skin', 'calm');
    await settle();
    const page = H.page(g.ctx);
    assert.ok(page.children.length, 'the page went blank');
    assert.notStrictEqual(page.children[0], before, 'the page still shows what the old style drew');
    assert.ok(page.querySelectorAll('button').length, 'no controls on the redrawn page');
  });

  await check('5 a reload with the same look waits for its notes before redrawing', async () => {
    const g = await open();
    const before = H.page(g.ctx).children[0];
    g.io.loadAll = never;
    g.ctx.reload();
    await settle();
    assert.strictEqual(H.page(g.ctx).children[0], before);
  });

  await check('6 a look picked before the first load ends draws no page yet', async () => {
    const g = await open();
    g.ctx.data = null;
    const before = H.page(g.ctx).children[0];
    g.io.loadAll = never;
    g.plugin.setLook('skin', 'floor');
    await settle();
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-floor');
    assert.strictEqual(H.page(g.ctx).children[0], before);
  });

  await check('7 a sync landing during the save keeps the pick', async () => {
    const g = await open();
    let write;
    const save = g.plugin.saveData;
    g.plugin.saveData = d => new Promise(r => { write = () => save(d).then(r); });
    const saving = g.plugin.setLook('skin', 'calm');
    await settle();
    g.disk.data = Object.assign({}, g.disk.data, { weekStart: 'sat' });
    const synced = g.plugin.onExternalSettingsChange();
    await settle();
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-calm', 'while saving');
    write();
    await Promise.all([saving, synced]);
    await settle();
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-calm', 'after saving');
    assert.strictEqual(g.disk.data.skin, 'calm');
  });

  await check('8 a pick made while a synced file is being read is kept', async () => {
    const g = await open();
    let answer;
    const read = g.plugin.loadData;
    const old = JSON.parse(JSON.stringify(Object.assign({}, g.disk.data, { weekStart: 'sat' })));
    g.disk.data = old;
    g.plugin.loadData = () => new Promise(r => { answer = () => r(JSON.parse(JSON.stringify(old))); });
    const synced = g.plugin.onExternalSettingsChange();
    await settle();
    const saving = g.plugin.setLook('accent', 'punch');
    g.plugin.loadData = read;
    answer();
    await Promise.all([synced, saving]);
    await settle();
    assert.strictEqual(look(g.root), 'gv-accent-punch gv-skin-apex');
    assert.strictEqual(g.disk.data.accent, 'punch', 'the pick never reached data.json');
    assert.strictEqual(g.plugin.settings.weekStart, 'sat', 'the synced change was lost');
    assert.strictEqual(g.disk.data.weekStart, 'sat');
  });

  await check('9 a synced look shows without waiting for the notes', async () => {
    const g = await open();
    g.io.loadAll = never;
    g.disk.data = Object.assign({}, g.disk.data, { skin: 'calm', calmPalette: 'forest' });
    await g.plugin.onExternalSettingsChange();
    await settle();
    assert.strictEqual(look(g.root), 'gv-accent-forest gv-skin-calm');
  });

  await check('10 a look for this device only shows at once and stays out of data.json', async () => {
    const g = await open();
    g.plugin.setDeviceLook(true);
    g.io.loadAll = never;
    g.plugin.setLook('skin', 'lockin');
    await settle();
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-lockin');
    await g.plugin.onExternalSettingsChange();
    assert.strictEqual(g.disk.data.skin, 'apex');
    assert.strictEqual(g.plugin._sharedLook.skin, 'apex');
    g.plugin.setDeviceLook(false);
    await settle();
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-apex');
  });

  await check('11 the progress photo window wears the style and accent', async () => {
    for (const [skin, accent, poster] of [['calm', 'sky', false], ['lockin', 'blaze', true]]) {
      const m = new PhotoCaptureModal({}, { pose: 'standing', skin, accent });
      m.onOpen();
      assert.strictEqual(look(m.modalEl), `gv-accent-${accent} gv-skin-${skin}`);
      assert.strictEqual(m.modalEl.classList.contains('gv-skin-poster'), poster);
    }
  });

  await check('12 a synced file that never answers does not stop a pick being saved', async () => {
    const g = await open();
    const read = g.plugin.loadData;
    g.plugin.loadData = never;
    g.plugin.onExternalSettingsChange();
    await settle();
    g.plugin.loadData = read;
    g.plugin.setLook('skin', 'calm');
    await settle();
    assert.strictEqual(g.disk.data.skin, 'calm');
  });

  await check('13 a pick made while a save takes in another device\'s value is kept', async () => {
    const g = await open();
    g.disk.data = Object.assign({}, g.disk.data, { accent: 'volt' });      // synced, not heard of here yet
    const save = g.plugin.saveData;
    let write;
    g.plugin.saveData = d => new Promise(r => { write = () => save(d).then(r); });
    g.plugin.settings.weekStart = 'sat';
    const first = g.plugin.saveSettings();
    await settle();
    g.plugin.saveData = save;
    const pick = g.plugin.setLook('accent', 'punch');
    write();
    await Promise.all([first, pick]);
    await settle();
    assert.strictEqual(look(g.root), 'gv-accent-punch gv-skin-apex');
    assert.strictEqual(g.disk.data.accent, 'punch');
  });

  await check('14 a synced file read from before a save landed does not undo that save', async () => {
    const g = await open();
    const read = g.plugin.loadData, old = await read();
    let answer;
    g.plugin.loadData = () => new Promise(r => { answer = () => r(old); });
    const synced = g.plugin.onExternalSettingsChange();
    await settle();
    g.plugin.loadData = read;
    await g.plugin.setLook('skin', 'calm');
    answer();
    await synced;
    await settle();
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-calm');
    assert.strictEqual(g.plugin.settings.skin, 'calm');
  });

  await check('15 picking a style and going straight back keeps the last pick through a sync', async () => {
    const g = await open();
    const save = g.plugin.saveData;
    let write;
    g.plugin.saveData = d => new Promise(r => { write = () => { g.plugin.saveData = save; r(); }; g.disk.data = JSON.parse(JSON.stringify(d)); });
    const one = g.plugin.setLook('skin', 'calm');
    await settle();
    const two = g.plugin.setLook('skin', 'apex');
    await g.plugin.onExternalSettingsChange();   // the file already holds calm
    await settle();
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-apex', 'while saving');
    write();
    await Promise.all([one, two]);
    await settle();
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-apex', 'after saving');
    assert.strictEqual(g.disk.data.skin, 'apex');
  });

  await check('16 a pick whose save has ended does not hold off a later synced look', async () => {
    const g = await open();
    await g.plugin.setLook('skin', 'calm');
    g.disk.data = Object.assign({}, g.disk.data, { skin: 'floor' });
    await g.plugin.onExternalSettingsChange();
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-floor');
    const save = g.plugin.saveData;
    g.plugin.saveData = async () => { throw new Error('disk full'); };
    await assert.rejects(() => g.plugin.setLook('skin', 'calm'));
    g.plugin.saveData = save;
    g.disk.data = Object.assign({}, g.disk.data, { skin: 'lockin' });
    await g.plugin.onExternalSettingsChange();
    assert.strictEqual(look(g.root), 'gv-accent-lime gv-skin-lockin', 'after a failed save');
  });

  let failed = 0;
  for (const [name, e] of results) {
    if (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e && e.message).split('\n').slice(0, 6).join(' | ')); }
    else console.log('  ok   ' + name);
  }
  if (failed) { console.error(`theme-applies: ${failed} failed`); process.exit(1); }
  process.exitCode = 0;
  console.log('theme-applies OK');
})();
