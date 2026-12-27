'use strict';
/* DEFAULTS MUST NEVER BE SAVED OVER SETTINGS THAT COULD NOT BE READ AT START.

   data.json broken, half-written, hanging or not downloaded yet when Obsidian
   starts: the gym opened on the defaults and the next change to any setting
   wrote those defaults over the person's own settings.

   The real plugin on a fake disk that answers as Obsidian's loadData does
   (app.js 1.16.2): the parsed text, undefined for text that is not JSON, null
   for no file. All data is invented. */
const assert = require('node:assert');
require('./f3-stub');

const GymPlugin = require('../src/main');
const { GymSettingTab } = require('../src/settings-tab');
const { DEFAULT_SETTINGS } = require('../src/constants');

const DIR = '.obsidian/plugins/gym-app';
const clone = v => JSON.parse(JSON.stringify(v));
const flush = async () => { for (let i = 0; i < 60; i++) await null; };
/* The person's own settings: nothing here is a default. */
const REAL = {
  gymFolder: 'Training', weekStart: 'sun', planRepo: 'https://example.com/plans', soundMode: 'beep', skin: 'calm', accent: 'rose',
  onboarded: true, rewards: false, playlists: [{ name: 'Run', url: 'https://example.com/x' }], equipmentHave: ['dumbbell'], futureKey: { a: 1 },
};
const quiet = async fn => { const e = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = e; } };

/* A vault on a device. `text`: data.json as it is (null: none). */
function device(text, more) {
  const disk = Object.assign({ text, writes: [], placeholder: false, hang: null, fail: null, notes: false, refreshed: 0, held: false, ops: [], store: new Map(), layout: [] }, more);
  const op = (kind, effect) => new Promise((resolve, reject) => {
    const o = { kind, steps: [] };
    let value;
    o.steps = [() => { value = effect(); }, () => resolve(value)];
    disk.ops.push(o);
    if (!disk.held) { o.steps.shift()(); o.steps.shift()(); }
  });
  disk.live = () => disk.ops.filter(o => o.steps.length);
  disk.step = async i => { disk.live()[i || 0].steps.shift()(); await flush(); };
  disk.start = () => {
    const p = Object.create(GymPlugin.prototype);
    Object.assign(p, {
      app: {
        saveLocalStorage: (k, v) => { if (v === null || v === undefined) disk.store.delete(k); else disk.store.set(k, JSON.stringify(v)); },
        loadLocalStorage: k => (disk.store.has(k) ? JSON.parse(disk.store.get(k)) : null),
        vault: {
          getFileByPath: () => (disk.notes ? {} : null), getFolderByPath: () => null,
          adapter: { exists: async path => (path === `${DIR}/data.json` ? disk.text !== null : path === `${DIR}/.data.json.icloud` ? disk.placeholder : false) },
        },
        workspace: { onLayoutReady: fn => disk.layout.push(fn), getLeavesOfType: () => [] },
      },
      manifest: { id: 'gym-app', dir: DIR },
      registerView() {}, addRibbonIcon() {}, addSettingTab() {}, addCommand() {},
      loadData: async () => {
        if (disk.hang) await disk.hang;
        if (disk.fail) throw disk.fail;
        return op('read', () => {
          disk.unread = false;
          if (disk.text === null) return null;
          try { return JSON.parse(disk.text); } catch (e) { return undefined; }
        });
      },
      saveData: d => { const t = JSON.stringify(d); return op('write', () => { if (disk.unread) disk.unseen = true; disk.text = t; disk.writes.push(JSON.parse(t)); }); },
      refreshViews() { disk.refreshed++; },
    });
    return p;
  };
  disk.data = () => JSON.parse(disk.text);
  disk.arrive = data => { disk.text = JSON.stringify(data || REAL); disk.placeholder = false; disk.unread = true; };
  return disk;
}
const boot = async (text, more) => { const disk = device(text, more); const p = disk.start(); await quiet(() => p.loadSettings()); return { p, disk }; };
const pick = (p, values) => { Object.assign(p.settings, values); return p.saveSettings(); };
/* Everything of the person's own, but for what was picked. */
const mine = (o, picked, where) => {
  const want = Object.assign({}, REAL, picked);
  for (const k of Object.keys(want)) assert.deepStrictEqual(o[k], want[k], `${k} ${where}`);
};
const both = (g, picked, when) => { mine(g.p.settings, picked, `on screen ${when}`); mine(g.disk.data(), picked, `in data.json ${when}`); };

/* Our own clock: `run(ms)` lets that much time pass. */
async function clocked(fn) {
  const real = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
  const timers = new Map();
  let id = 0, now = 0;
  globalThis.setTimeout = (f, ms) => { timers.set(++id, { f, at: now + (ms || 0) }); return id; };
  globalThis.clearTimeout = t => { timers.delete(t); };
  const run = async ms => {
    const end = now + ms;
    for (;;) {
      await flush();
      const next = [...timers].filter(t => t[1].at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]); now = next[1].at; next[1].f();
    }
    now = end;
  };
  try { await quiet(() => fn({ run, timers })); } finally { globalThis.setTimeout = real.set; globalThis.clearTimeout = real.clear; }
}

const results = [];
const check = async (name, fn) => { try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };
process.exitCode = 1;   // a promise that never settles is a failure too

(async () => {
  const BROKEN = [['empty', ''], ['half-written', JSON.stringify(REAL).slice(0, 60)], ['a list', '["x"]'], ['a word', '"x"'], ['the word null', 'null']];

  for (const [name, text] of BROKEN) {
    await check(`1 the file is ${name} at start: a change writes nothing over it`, async () => {
      const g = await boot(text);
      assert.strictEqual(g.p.settings.gymFolder, 'Gym', 'the gym opens, on the defaults');
      await quiet(() => pick(g.p, { weekStart: 'sat' }));
      await quiet(() => pick(g.p, { openOnStartup: true }));
      assert.strictEqual(g.p.settings.weekStart, 'sat', 'the pick is on screen');
      assert.deepStrictEqual(g.disk.writes, [], 'defaults were written');
      assert.strictEqual(g.disk.text, text);
    });
    await check(`1 ... and the real file is taken in when it can be read, with only what was picked on top (${name})`, async () => {
      const g = await boot(text);
      await quiet(() => pick(g.p, { weekStart: 'sat' }));
      g.disk.arrive();
      await g.p.onExternalSettingsChange(); await flush();
      both(g, { weekStart: 'sat' }, 'after the notice');
      assert.ok(g.disk.refreshed > 0, 'the open gym was not redrawn');
      /* From here on it is an ordinary start: a later sync wins. */
      g.disk.arrive(Object.assign({}, REAL, { weekStart: 'mon' }));
      await g.p.onExternalSettingsChange(); await flush();
      both(g, { weekStart: 'mon' }, 'after a later sync');
      assert.strictEqual(g.disk.store.size, 0, 'something was left behind on the device');
    });
  }

  await check('1a no notice came (Obsidian goes by the file\'s date): the next save takes the real file in', async () => {
    const g = await boot('');
    await quiet(() => pick(g.p, { weekStart: 'sat' }));
    g.disk.arrive();
    await pick(g.p, { soundMode: 'silent' });
    both(g, { weekStart: 'sat', soundMode: 'silent' }, 'after the save');
    assert.ok(g.disk.refreshed > 0);
  });

  await check('1b a pick that goes back to the default is still a pick', async () => {
    const g = await boot('');
    await quiet(() => pick(g.p, { weekStart: 'sat' }));
    await quiet(() => pick(g.p, { weekStart: DEFAULT_SETTINGS.weekStart }));
    g.disk.arrive();
    await g.p.onExternalSettingsChange(); await flush();
    both(g, { weekStart: DEFAULT_SETTINGS.weekStart }, 'after the notice');
  });

  await check('1c nothing picked: the real file is taken in as it is, and nothing is written', async () => {
    for (const text of ['', null]) {
      const g = await boot(text);
      g.disk.arrive();
      await g.p.onExternalSettingsChange(); await flush();
      both(g, {}, 'after the notice');
      assert.deepStrictEqual(g.disk.writes, []);
    }
  });

  await check('1d Obsidian is closed before the file can be read: the pick is there at the next start, and goes in later', async () => {
    const g = await boot('');
    await quiet(() => pick(g.p, { weekStart: 'sat' }));
    const again = g.disk.start();
    await quiet(() => again.loadSettings());
    assert.strictEqual(again.settings.weekStart, 'sat', 'the pick was dropped');
    assert.strictEqual(g.disk.text, '');
    g.disk.arrive();
    const third = g.disk.start();
    await third.loadSettings(); await flush();
    both({ p: third, disk: g.disk }, { weekStart: 'sat' }, 'at the start after that');
    assert.strictEqual(g.disk.store.size, 0, 'the kept pick would undo a later sync');
  });

  await check('1e a pick that cannot be written and cannot be kept on the device either is a failed save, not a silent one', async () => {
    const g = await boot('');
    g.p.app.saveLocalStorage = () => { throw new Error('full'); };
    await quiet(() => assert.rejects(() => pick(g.p, { weekStart: 'sat' })));
    g.disk.arrive();
    await g.p.onExternalSettingsChange(); await flush();
    both(g, { weekStart: 'sat' }, 'after the notice');
  });

  await check('1f a look or folder for this device only stays here, and out of the kept picks', async () => {
    const disk = device('');
    disk.store.set('gym-app-device-look', '{"skin":"floor"}');
    disk.store.set('gym-app-device-folder', '"Gym Anna"');
    const p = disk.start();
    await quiet(() => p.loadSettings());
    await quiet(() => pick(p, { weekStart: 'sat' }));
    disk.arrive();
    await p.onExternalSettingsChange(); await flush();
    mine(p.settings, { weekStart: 'sat', skin: 'floor', gymFolder: 'Gym Anna' }, 'on screen');
    mine(disk.data(), { weekStart: 'sat' }, 'in data.json');
  });

  await check('2 a true first run: every change is saved at once, and is there at the next start', async () => {
    const g = await boot(null);
    await pick(g.p, { weekStart: 'sat' });
    assert.strictEqual(g.disk.data().weekStart, 'sat');
    await pick(g.p, { soundMode: 'silent' });
    assert.strictEqual(g.disk.data().soundMode, 'silent');
    assert.strictEqual(g.disk.store.size, 0, 'saved, so nothing need be kept on the device');
    const again = g.disk.start();
    await again.loadSettings();
    assert.strictEqual(again.settings.weekStart, 'sat');
    assert.strictEqual(again.settings.soundMode, 'silent');
  });

  await check('2a iCloud\'s placeholder says the file is on its way: nothing is written, the pick is kept', async () => {
    const g = await boot(null, { placeholder: true });
    await quiet(() => pick(g.p, { weekStart: 'sat' }));
    assert.deepStrictEqual(g.disk.writes, []);
    g.disk.arrive();
    await g.p.onExternalSettingsChange(); await flush();
    both(g, { weekStart: 'sat' }, 'after the notice');
  });

  await check('2b an existing gym found at start is adopted without writing defaults where a file is late', async () => {
    for (const more of [{ text: '' }, { text: null }, { text: null, placeholder: true }]) await clocked(async () => {
      const disk = device(more.text, Object.assign({ notes: true }, more));
      const p = disk.start();
      await p.onload();
      for (const fn of disk.layout) await fn();
      await flush();
      assert.strictEqual(p.settings.onboarded, true);
      assert.deepStrictEqual(disk.writes, [], 'written with nothing pressed');
      disk.arrive(Object.assign({}, REAL, { onboarded: false }));
      await p.onExternalSettingsChange(); await flush();
      mine(disk.data(), { onboarded: false }, 'in data.json');
      p.onunload();
    });
  });

  for (const [name, take] of [['with a notice', g => g.p.onExternalSettingsChange()], ['with no notice, at the next save', g => pick(g.p, { openOnStartup: true })]]) {
    await check(`3 the real file arrives after a first-run save, ${name}: it wins, but for what was picked in this session`, async () => {
      const g = await boot(null);
      await pick(g.p, { weekStart: 'sat' });
      await pick(g.p, { soundMode: 'silent' });
      g.disk.arrive();
      await take(g); await flush();
      both(g, { weekStart: 'sat', soundMode: 'silent' }, 'after it arrived');
      g.disk.arrive(Object.assign({}, REAL, { weekStart: 'mon' }));
      await g.p.onExternalSettingsChange(); await flush();
      both(g, { weekStart: 'mon' }, 'after a later sync');
    });
  }

  await check('3a hearing of our own first-run save changes nothing, and is not taken for the real file', async () => {
    const g = await boot(null);
    await pick(g.p, { weekStart: 'sat' });
    const redrawn = g.disk.refreshed;
    await g.p.onExternalSettingsChange(); await flush();
    assert.strictEqual(g.disk.refreshed, redrawn);
    assert.strictEqual(g.disk.writes.length, 1);
    g.disk.arrive();
    await g.p.onExternalSettingsChange(); await flush();
    both(g, { weekStart: 'sat' }, 'after it arrived');
  });

  /* Every order one save and the real file's arrival can come in. A read and a
     write are two steps each: at the disk, and the answer. */
  for (const [name, text, more] of [['broken', '', {}], ['missing', null, {}], ['a placeholder', null, { placeholder: true }]]) {
    await check(`3b the file is ${name}; the real one arrives at any step of a save: nothing of either is lost`, async () => {
      let orders = 0, unseen = 0;
      const stack = [[]];
      while (stack.length) {
        const path = stack.pop();
        const g = await boot(text, clone(more));
        const { p, disk } = g;
        disk.held = true;
        quiet(() => pick(p, { weekStart: 'sat' })).catch(() => {});
        await flush();
        let todo = 1;
        const trail = [];
        for (let at = 0; ; at++) {
          const live = disk.live(), n = live.length + todo;
          if (!n) break;
          assert.ok(at < 80, 'the save never settles: ' + trail.join(' > '));
          if (at === path.length) { for (let c = 1; c < n; c++) stack.push(path.concat(c)); path.push(0); }
          const c = path[at];
          if (c < live.length) { trail.push(live[c].kind); await disk.step(c); }
          else { todo = 0; trail.push('arrives'); disk.arrive(); p.onExternalSettingsChange(); await flush(); }
        }
        disk.held = false;
        await pick(p, { openOnStartup: true }); await flush();
        assert.ok(++orders < 20000);
        assert.deepStrictEqual(p.settings.weekStart, 'sat', trail.join(' > '));
        /* Our first-run write landed on the file before anything here could have read it. */
        if (disk.unseen && name === 'missing') { unseen++; continue; }
        both(g, { weekStart: 'sat' }, trail.join(' > '));
      }
      assert.ok(orders > 10, `only ${orders} orders`);
      assert.ok(unseen < orders / 2, `${unseen} of ${orders} orders not knowable`);
    });
  }

  await check('4 {} holds no settings: at start it can be saved over, and the real file still wins later', async () => {
    const g = await boot('{}');
    await pick(g.p, { weekStart: 'sat' });
    assert.strictEqual(g.disk.data().weekStart, 'sat', 'there is nothing in {} to lose');
    g.disk.arrive();
    await g.p.onExternalSettingsChange(); await flush();
    both(g, { weekStart: 'sat' }, 'after it arrived');
  });

  await check('4a {} arriving while the gym is open does not put the defaults back', async () => {
    const g = await boot(JSON.stringify(REAL));
    g.disk.text = '{}';
    await quiet(() => g.p.onExternalSettingsChange()); await flush();
    mine(g.p.settings, {}, 'on screen');
    await quiet(() => pick(g.p, { weekStart: 'sat' }));
    both(g, { weekStart: 'sat' }, 'after the next save');
  });

  await check('5 a file that never answers does not keep the gym closed; it is taken in when it does', () => clocked(async clock => {
    let answer;
    const disk = device(JSON.stringify(REAL), { hang: new Promise(r => { answer = r; }) });
    const p = disk.start();
    let open = false;
    p.onload().then(() => { open = true; });
    await clock.run(10000);
    assert.strictEqual(open, true, 'still waiting after 10 seconds');
    assert.strictEqual(p.settings.gymFolder, 'Gym');
    let saved = null;
    pick(p, { weekStart: 'sat' }).then(() => { saved = true; }, () => { saved = false; });
    await clock.run(40000);
    assert.strictEqual(saved, true, 'the pick is kept on the device, so the save has an answer');
    assert.deepStrictEqual(disk.writes, []);
    const redrawn = disk.refreshed;
    disk.hang = null; answer();
    await clock.run(1000);
    both({ p, disk }, { weekStart: 'sat' }, 'once it answered');
    assert.ok(disk.refreshed > redrawn, 'the open gym was not redrawn');
    p.onunload();
  }));

  await check('5a a disk that throws at start does not keep the gym closed either', async () => {
    const g = await boot(JSON.stringify(REAL), { fail: new Error('disk') });
    assert.strictEqual(g.p.settings.gymFolder, 'Gym');
    await quiet(() => pick(g.p, { weekStart: 'sat' }));
    assert.deepStrictEqual(g.disk.writes, []);
    g.disk.fail = null;
    await g.p.onExternalSettingsChange(); await flush();
    both(g, { weekStart: 'sat' }, 'once it answered');
  });

  const starting = async disk => { const p = disk.start(); await p.loadSettings(); return p; };
  const opened = async disk => { const p = disk.start(); await p.onload(); for (const fn of disk.layout) await fn(); await flush(); return p; };
  for (const [name, text, more] of [['broken', '', {}], ['missing', null, {}], ['a placeholder', null, { placeholder: true }]]) {
    await check(`5b the file was ${name}; the real one comes with no notice and nothing is pressed: it shows by itself`, () => clocked(async clock => {
      const disk = device(text, more);
      const p = await opened(disk);
      await pick(p, { weekStart: 'sat' });
      await clock.run(20 * 60000);
      disk.arrive();
      await clock.run(2 * 60000);
      both({ p, disk }, { weekStart: 'sat' }, 'after two minutes');
      assert.strictEqual(clock.timers.size, 0, 'still looking for a file it has');
    }));
  }

  await check('5c the placeholder goes away and no file comes: the kept pick is saved after all', () => clocked(async clock => {
    const disk = device(null, { placeholder: true });
    const p = await opened(disk);
    await pick(p, { weekStart: 'sat' });
    disk.placeholder = false;
    await clock.run(2 * 60000);
    assert.strictEqual(disk.data().weekStart, 'sat');
    assert.strictEqual(disk.store.size, 0);
    p.onunload();
    assert.strictEqual(clock.timers.size, 0, 'a timer outlived the plugin');
  }));

  await check('5d an ordinary start looks once and leaves nothing running', () => clocked(async clock => {
    const disk = device(JSON.stringify(REAL));
    await opened(disk);
    await clock.run(10 * 60000);
    assert.strictEqual(disk.ops.length, 1);
    assert.strictEqual(clock.timers.size, 0);
  }));

  await check('6 the settings tab, if open, is drawn again with the real settings', async () => {
    for (const take of [g => g.p.onExternalSettingsChange(), g => pick(g.p, { openOnStartup: true })]) {
      const g = await boot('');
      const seen = [];
      g.p.settingTab = { syncLookRows() {}, redrawOpen: () => seen.push(g.p.settings.gymFolder) };
      g.disk.arrive();
      await take(g); await flush();
      assert.deepStrictEqual(seen, ['Training']);
      await pick(g.p, { weekStart: 'sat' });
      assert.strictEqual(seen.length, 1, 'only when the first real file is taken in');
    }
  });

  /* A settings tab that is on screen, with nothing in it but what redrawOpen looks at. */
  const tabOn = (log, more) => Object.assign(Object.create(GymSettingTab.prototype), {
    _lookRows: { accent: {} }, _pendingCommits: [() => log.push('committed by the redraw')], containerEl: { contains: x => !!x && x.mine }, display() { log.push('drawn'); },
  }, more);
  const textBox = () => ({ mine: true, tagName: 'INPUT', type: 'text', on: [], addEventListener(ev, f) { if (ev === 'blur') this.on.push(f); }, leave() { this.on.splice(0).forEach(f => f()); } });
  const focus = async fn => { const was = document.activeElement; try { await fn(b => { document.activeElement = b; }); } finally { document.activeElement = was; } };

  await check('6a a box being typed in is left alone: the tab is drawn again when it is left, after its own commit', () => focus(on => clocked(async clock => {
    const log = [], box = textBox(), tab = tabOn(log);
    box.addEventListener('blur', () => { log.push('left'); tab._pendingCommits = []; });
    on(box);
    tab.redrawOpen();
    await clock.run(60000);
    assert.deepStrictEqual(log, [], 'half-typed text was committed');
    on(null); box.leave();
    assert.deepStrictEqual(log, ['left'], 'drawn under the finger: the button being tapped is gone before the tap lands');
    await clock.run(2000);
    assert.deepStrictEqual(log, ['left', 'drawn']);
  })));

  await check('6b moving on to another box waits for that one too', () => focus(on => clocked(async clock => {
    const log = [], one = textBox(), two = textBox(), tab = tabOn(log, { _pendingCommits: [] });
    on(one); tab.redrawOpen();
    on(null); one.leave(); on(two);
    await clock.run(5000);
    assert.deepStrictEqual(log, [], 'the second box was taken away');
    on(null); two.leave();
    await clock.run(2000);
    assert.deepStrictEqual(log, ['drawn']);
  })));

  await check('6c a playlist half filled in is still there after the redraw, and gone once the settings are closed', async () => {
    const log = [];
    const tab = tabOn(log, { _pendingCommits: [], _draft: { name: 'Run', url: '' }, display() { log.push(this._draft && this._draft.name); } });
    tab.redrawOpen();
    assert.deepStrictEqual(log, ['Run']);
    tab.hide();
    assert.ok(!tab._draft || !tab._draft.name);
  });

  await check('7 Open on startup still opens the gym when the file is only slow', () => clocked(async clock => {
    let answer, opened = 0;
    const disk = device(JSON.stringify(Object.assign({}, REAL, { openOnStartup: true })), { hang: new Promise(r => { answer = r; }) });
    const p = disk.start();
    p.activateView = async () => { opened++; };
    p.onload();
    await clock.run(6000);
    disk.hang = null; answer();
    await clock.run(100);
    for (const fn of disk.layout) await fn();
    assert.strictEqual(opened, 1);
    p.onunload();
  }));

  await check('7a a slow file does not open the gym a second time when it was already told to open', () => clocked(async clock => {
    let answer, opened = 0;
    const own = JSON.stringify(Object.assign({}, REAL, { openOnStartup: true }));
    const disk = device('');
    await pick(await starting(disk), { openOnStartup: true });           // kept on the device
    disk.text = own; disk.layout.length = 0;
    disk.hang = new Promise(r => { answer = r; });
    const p = disk.start();
    p.activateView = async () => { opened++; };
    p.onload();
    await clock.run(6000);
    disk.hang = null; answer();
    await clock.run(100);
    for (const fn of disk.layout) await fn();
    assert.strictEqual(opened, 1);
    p.onunload();
  }));

  await check('8 our own first-run save, read back before its write has ended, is not taken for the real file', async () => {
    const g = await boot(null);
    g.disk.held = true;
    const saving = pick(g.p, { weekStart: 'sat' });
    await flush();
    while (g.disk.live()[0].kind === 'read') await g.disk.step();
    await g.disk.step();                                            // in the file; the write has not ended
    g.p.onExternalSettingsChange();
    await flush(); await g.disk.step(1); await g.disk.step(1);
    while (g.disk.live().length) await g.disk.step();
    await saving;
    g.disk.held = false;
    g.disk.arrive();
    await g.p.onExternalSettingsChange(); await flush();
    both(g, { weekStart: 'sat' }, 'after the real one arrived');
  });

  await check('9 one look that never answers does not end the looking', () => clocked(async clock => {
    const disk = device('');
    const p = await opened(disk);
    disk.hang = new Promise(() => {});
    await clock.run(3000);
    disk.hang = null;
    disk.arrive();
    await clock.run(2 * 60000);
    both({ p, disk }, {}, 'after two minutes');
  }));

  /* ---- The review of 26 Dec 2026 ---- */
  /* Another device: it has the file as it is, changes something in it, and that syncs here. */
  const phone = async (g, values, notice) => { g.disk.text = JSON.stringify(Object.assign(g.disk.data(), values)); g.disk.unread = true; if (notice !== false) await g.p.onExternalSettingsChange(); await flush(); };
  const holds = (g, want, when) => { for (const k of Object.keys(want)) { assert.deepStrictEqual(g.disk.data()[k], want[k], `${k} in data.json ${when}`); assert.deepStrictEqual(g.p.settings[k], want[k], `${k} on screen ${when}`); } };

  for (const [name, also] of [['alone', {}], ['with another setting changed too', { soundMode: 'silent', planRepo: 'https://example.com/other' }], ['back to the default', { weekStart: 'mon' }]]) {
    await check(`10 a first run, saved; another device changes the same setting, ${name}: the newer choice stays`, async () => {
      const g = await boot(null);
      await pick(g.p, { weekStart: 'sat', skin: 'calm' });
      const theirs = Object.assign({ skin: 'floor', weekStart: 'sun' }, also);
      await phone(g, theirs);
      holds(g, theirs, 'after the notice');
      await pick(g.p, { accent: 'rose' });
      holds(g, Object.assign({ accent: 'rose' }, theirs), 'after the next save here');
    });
  }

  await check('10a the same with no notice: met by the next save, or by our own look', () => clocked(async clock => {
    for (const meet of [p => pick(p, { accent: 'rose' }), () => clock.run(2 * 60000)]) {
      const disk = device(null), p = disk.start();
      await p.onload(); for (const fn of disk.layout) await fn(); await flush();
      await pick(p, { skin: 'calm' });
      await phone({ p, disk }, { skin: 'floor' }, false);
      await meet(p); await flush();
      holds({ p, disk }, { skin: 'floor' }, 'later');
      p.onunload();
    }
  }));

  await check('10b another device on a first version of the plugin, which writes every setting it knows and keeps the rest', async () => {
    const g = await boot(null);
    await pick(g.p, { skin: 'calm' });
    const has = g.disk.data();
    for (const k of ['guideRounds', 'quietMotion', 'calmPalette', 'voiceURI']) delete has[k];
    g.disk.text = JSON.stringify(has);
    await phone(g, { skin: 'floor' });
    holds(g, { skin: 'floor' }, 'after the notice');
  });

  await check('10c an unrelated file still loses to what was picked here, also after another device changed ours', async () => {
    const g = await boot(null);
    await pick(g.p, { weekStart: 'sat' });
    await phone(g, { soundMode: 'silent' });
    g.disk.arrive();
    await g.p.onExternalSettingsChange(); await flush();
    both(g, { weekStart: 'sat' }, 'after the real one arrived');
    await phone(g, { weekStart: 'mon' });
    both(g, { weekStart: 'mon' }, 'after a later sync');
  });

  await check('10d two devices, both on a first run, over many rounds: the last choice always stays, on both', async () => {
    const a = await boot(null), b = await boot(null);
    await pick(a.p, { skin: 'calm', weekStart: 'sat' });
    await pick(b.p, { skin: 'floor', soundMode: 'silent' });       // before a's file reached it
    const sync = async (from, to) => { to.disk.text = from.disk.text; to.disk.unread = true; await to.p.onExternalSettingsChange(); await flush(); };
    await sync(a, b);                                              // a's file lands on b's
    holds(b, { skin: 'floor', soundMode: 'silent', weekStart: 'sat' }, 'on b');
    await sync(b, a);
    holds(a, { skin: 'floor', soundMode: 'silent', weekStart: 'sat' }, 'on a');
    let [here, there] = [a, b];
    for (let i = 0; i < 12; i++) {
      const v = { skin: ['apex', 'calm', 'floor'][i % 3], planRepo: `https://example.com/${i}` };
      await pick(here.p, v); await sync(here, there);
      holds(there, v, `round ${i}`); holds(here, v, `round ${i}`);
      if (i % 5) [here, there] = [there, here];
    }
  });

  for (const [name, change] of [
    ['one setting fewer', f => { delete f.guideRounds; }],
    ['one setting more', f => { f.newerSetting = 1; }],
    ['the settings in another order', f => { for (const k of Object.keys(f).reverse()) { const v = f[k]; delete f[k]; f[k] = v; } }],
  ]) {
    await check(`10e a first run; the other device writes the file with ${name}: the gym is not redrawn at every look`, () => clocked(async clock => {
      const disk = device(null), p = disk.start();
      await p.onload(); for (const fn of disk.layout) await fn(); await flush();
      await pick(p, { skin: 'calm' });
      const file = disk.data(), was = disk.text;
      change(file); disk.text = JSON.stringify(file);
      assert.notStrictEqual(disk.text, was);
      await clock.run(3 * 60000);                                   // taken in by now
      const drawn = disk.refreshed, reads = disk.ops.length;
      await clock.run(10 * 60000);
      assert.ok(disk.ops.length >= reads + 9, 'it did not look');
      assert.strictEqual(disk.refreshed - drawn, 0, 'redrawn with nothing new in the file');
      await phone({ p, disk }, { skin: 'floor' }, false);
      await clock.run(2 * 60000);
      holds({ p, disk }, { skin: 'floor' }, 'after a real change');
      assert.strictEqual(disk.refreshed - drawn, 1, 'a real change is drawn, once');
      p.onunload();
    }));
  }

  await check('11 the gym says it is waiting while a file is there but cannot be read, or is on its way; never on a true first run', () => clocked(async clock => {
    const late = async (text, more) => { const d = device(text, more), p = d.start(); p.onload(); await clock.run(6000); for (const fn of d.layout) await fn(); return { p, disk: d }; };
    for (const [name, text, more] of [['empty', '', {}], ['half', '{"a', {}], ['placeholder', null, { placeholder: true }], ['slow', JSON.stringify(REAL), { hang: new Promise(() => {}) }], ['failing', '{}', { fail: new Error('disk') }]]) {
      const g = await late(text, more);
      assert.strictEqual(g.p.settingsLate, true, name);
      g.disk.hang = g.disk.fail = null;
      const drawn = g.disk.refreshed;
      g.disk.arrive();
      await g.p.onExternalSettingsChange(); await flush();
      assert.strictEqual(g.p.settingsLate, false, `${name}, arrived`);
      assert.ok(g.disk.refreshed > drawn);
      g.p.onunload();
    }
    for (const text of [null, '{}', JSON.stringify(REAL)]) { const g = await late(text); assert.strictEqual(g.p.settingsLate, false, String(text)); g.p.onunload(); }
    /* The placeholder goes and no file comes: the setup card is drawn after all. */
    const g = await late(null, { placeholder: true });
    g.disk.placeholder = false;
    const drawn = g.disk.refreshed;
    await clock.run(2 * 60000);
    assert.strictEqual(g.p.settingsLate, false);
    assert.ok(g.disk.refreshed > drawn, 'still showing the waiting card');
    g.p.onunload();
  }));

  await check('11a settings that arrive in the middle of the setup do not split the notes over two folders', async () => {
    const { makeIo } = require('../src/data');
    const p = { settings: { gymFolder: 'Gym' }, _ownWrites: new Map() }, made = new Set();
    p.app = { vault: {
      adapter: { exists: async () => false }, getAbstractFileByPath: () => null, getFileByPath: () => null, getFolderByPath: () => null, getFiles: () => [], getMarkdownFiles: () => [], getRoot: () => ({ children: [] }),
      createFolder: async x => { made.add(x.split('/')[0]); }, create: async x => { made.add(x.split('/')[0]); if (/Exercises/.test(x)) p.settings.gymFolder = 'Training'; return { path: x }; },
    } };
    await makeIo(p).scaffold();
    assert.deepStrictEqual([...made], ['Gym']);
  });

  await check('12 a copy of the plugin that was unloaded does not write its late pick over a newer one', () => clocked(async clock => {
    let answer;
    const disk = device(JSON.stringify(REAL), { hang: new Promise(r => { answer = r; }) });
    const old = disk.start();
    old.onload(); await clock.run(6000);
    pick(old, { weekStart: 'sat' }); await flush();
    old.onunload();
    disk.hang = null;
    const p = disk.start(); await p.onload(); await flush();
    both({ p, disk }, { weekStart: 'sat' }, 'after the reload');
    await pick(p, { weekStart: 'mon' });
    answer(); await clock.run(60000);
    both({ p, disk }, { weekStart: 'mon' }, 'after the old copy woke up');
  }));

  await check('13 Obsidian is closed right after the kept pick went into the file: it does not beat a newer choice at the next start', async () => {
    const g = await boot('');
    await quiet(() => pick(g.p, { weekStart: 'sat' }));
    g.disk.arrive(); g.disk.held = true;
    g.p.onExternalSettingsChange(); await flush();
    while (!g.disk.writes.length) await g.disk.step();
    g.p.onunload(); g.disk.ops = []; g.disk.held = false;
    g.disk.text = JSON.stringify(Object.assign(g.disk.data(), { weekStart: 'mon' }));
    const p = g.disk.start(); await p.loadSettings(); await flush();
    both({ p, disk: g.disk }, { weekStart: 'mon' }, 'after the next start');
    assert.strictEqual(g.disk.store.size, 0);
  });

  await check('13a a pick kept later than the one that is in the file is still put in', async () => {
    const g = await boot(null);
    await pick(g.p, { weekStart: 'sat' });
    const saved = g.disk.text;
    g.disk.text = saved.slice(0, 40);
    await quiet(() => pick(g.p, { soundMode: 'silent' }));
    assert.strictEqual(g.disk.text, saved.slice(0, 40), 'written over a file that cannot be read');
    g.disk.text = JSON.stringify(Object.assign(JSON.parse(saved), { weekStart: 'sun' }));
    const p = g.disk.start(); await p.loadSettings(); await flush();
    holds({ p, disk: g.disk }, { weekStart: 'sun', soundMode: 'silent' }, 'at the next start');
    assert.strictEqual(g.disk.store.size, 0);
  });

  await check('13b a pick is not undone by a reading that began before its save had ended', async () => {
    const g = await boot('');
    await quiet(() => pick(g.p, { weekStart: 'sat' }));             // kept: that save has ended
    g.disk.arrive();
    g.disk.held = true;
    const saving = g.p.saveSettings();                              // our own look does this
    await flush();
    const [read] = g.disk.live();
    const run = async (o, n) => { for (let i = 0; i < n; i++) { o.steps.shift()(); await flush(); } };
    await run(read, 2);                                             // the save has read the real file
    g.p.onExternalSettingsChange(); await flush();
    const slow = g.disk.live().find(o => o.kind === 'read');
    await run(slow, 1);                                             // so has this reading, but its answer is slow
    while (g.disk.live().some(o => o !== slow)) await run(g.disk.live().find(o => o !== slow), 2);
    await saving;
    assert.strictEqual(g.disk.data().weekStart, 'sat');
    g.disk.held = false;
    await run(slow, 1);
    both(g, { weekStart: 'sat' }, 'after the slow answer');
  });

  await check('13c the same as 13, but the file is late again at that next start and a save is what meets it', async () => {
    const g = await boot('');
    await quiet(() => pick(g.p, { weekStart: 'sat' }));
    const kept = new Map(g.disk.store);
    g.disk.arrive(); await g.p.onExternalSettingsChange(); await flush();
    const inFile = Object.assign(g.disk.data(), { weekStart: 'sun' });
    for (const [k, v] of kept) g.disk.store.set(k, v);              // closed before it was cleared
    g.disk.text = '';
    const p = g.disk.start(); await quiet(() => p.loadSettings());
    g.disk.text = JSON.stringify(inFile);
    await pick(p, { accent: 'cyan' }); await flush();
    both({ p, disk: g.disk }, { weekStart: 'sun', accent: 'cyan' }, 'after the save');
  });

  await check('13d a change made as the plugin unloads is saved once the real settings are in, whatever is still kept', async () => {
    const g = await boot('');
    await quiet(() => pick(g.p, { weekStart: 'sat' }));
    g.disk.arrive(); g.disk.held = true;
    g.p.onExternalSettingsChange(); await flush();
    while (!g.disk.live().some(o => o.kind === 'write')) await g.disk.step();
    const saving = pick(g.p, { soundMode: 'silent' });
    g.p.onunload();
    g.disk.held = false;
    while (g.disk.live().length) await g.disk.step();
    await saving; await flush();
    assert.strictEqual(g.disk.data().soundMode, 'silent');
  });

  await check('13e the stamp stays short, and never drops the device that has just saved', async () => {
    const g = await boot(null);
    await pick(g.p, { weekStart: 'sat' });
    const [mineId] = Object.keys(g.disk.data().pickedBy), many = { [mineId]: 1 };
    for (let i = 0; i < 40; i++) many[`other${i}`] = 1;
    await phone(g, { pickedBy: many });
    await pick(g.p, { soundMode: 'silent' });
    const ids = Object.keys(g.disk.data().pickedBy);
    assert.ok(ids.length <= 20 && ids.indexOf(mineId) >= 0, ids.join());
  });

  await check('14a the open gym is drawn again after a save met the real file, also when only this device\'s look changed', async () => {
    const g = await boot('');
    g.p.setDeviceLook(true);
    let drawn = null;
    g.p.refreshViews = () => { drawn = [g.p.settings.skin, g.p.settingsLate]; };
    g.disk.arrive();
    await pick(g.p, { soundMode: 'silent' }); await flush();
    assert.deepStrictEqual(drawn, ['calm', false]);
  });

  for (const [name, text, take] of [['by a notice', '', g => g.p.onExternalSettingsChange()], ['by a save', '', g => pick(g.p, { soundMode: 'silent' })], ['after a first run', null, g => g.p.onExternalSettingsChange()]]) {
    await check(`14 "this device only", switched on while on the defaults, does not keep the defaults when the real settings come ${name}`, async () => {
      const g = await boot(text);
      g.p.setDeviceLook(true);
      g.p.setDeviceFolder(g.p.settings.gymFolder);
      await g.p.setLook('accent', 'cyan');                           // picked, so it stays
      g.disk.arrive();
      await quiet(() => take(g)); await flush();
      assert.deepStrictEqual([g.p.settings.skin, g.p.settings.accent, g.p.settings.rewards, g.p.settings.gymFolder], ['calm', 'cyan', false, 'Training']);
      assert.ok(g.p.deviceLook && g.p.deviceFolder === 'Training', 'the switches went off');
      assert.deepStrictEqual([g.disk.data().skin, g.disk.data().accent, g.disk.data().gymFolder], ['calm', 'rose', 'Training']);
    });
  }

  await check('15 an open list in the settings is not redrawn under the finger either', () => focus(on => clocked(async clock => {
    const log = [], list = Object.assign(textBox(), { tagName: 'SELECT', type: 'select-one' }), tab = tabOn(log, { _pendingCommits: [] });
    on(list); tab.redrawOpen();
    await clock.run(60000);
    assert.deepStrictEqual(log, []);
    on(null); list.leave();
    await clock.run(2000);
    assert.deepStrictEqual(log, ['drawn']);
  })));

  let failed = 0;
  for (const [name, e] of results) {
    if (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e && e.message).split('\n').slice(0, 6).join(' | ')); }
    else console.log('  ok   ' + name);
  }
  if (failed) { console.error(`cold-start-settings: ${failed} of ${results.length} failed`); process.exit(1); }
  process.exitCode = 0;
  console.log(`cold-start-settings OK (${results.length} checks)`);
})();
