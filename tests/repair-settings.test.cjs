'use strict';
/* THE REPAIR BUTTON FOR A SETTINGS FILE THAT IS BROKEN FOR GOOD.

   The real plugin on a fake disk that holds bytes and answers as Obsidian does
   (app.js 1.16.2): loadData gives undefined for text that is not JSON and null
   for no file; saveData swallows a write that failed. All data is invented.

   The cases:
    1  offered only for a file that is there, cannot be read as settings, and
       has held the same bytes over three minutes of looking
    2  never for a slow or failing file, a placeholder, no file, {} or a file
       that keeps changing
    3  repaired: a proven copy beside it, then fresh settings with the picks
    4  readable or changed by the time of the press: nothing is replaced
    5  no copy, no repair; an earlier copy is never touched
    6  the real file from another device afterwards wins, but for the picks
    7  a gym in another folder is found again, when there is exactly one, and
       only what the question said is saved */
const assert = require('node:assert');
require('./f3-stub');

const GymPlugin = require('../src/main');
const { DEFAULT_SETTINGS } = require('../src/constants');

const DIR = '.obsidian/plugins/gym-app', DATA = `${DIR}/data.json`;
const flush = async () => { for (let i = 0; i < 80; i++) await null; };
const REAL = { gymFolder: 'Training', weekStart: 'sun', soundMode: 'beep', skin: 'calm', accent: 'rose', onboarded: true, rewards: false, playlists: [{ name: 'Run', url: 'https://example.com/x' }], futureKey: { a: 1 } };
/* Half a file, cut in the middle of a letter: no text round trip gives these bytes back. */
const HALF = Buffer.concat([Buffer.from('{"gymFolder":"Training","playlists":[{"name":"Caf'), Buffer.from([0xc3])]);
const bufferOf = b => { const u = new Uint8Array(b.length); u.set(b); return u.buffer; };

function device(data, more) {
  const disk = Object.assign({ files: new Map(), saves: 0, hang: null, fail: null, notes: [], drawn: 0, tab: 0, store: new Map(), layout: [], on: {} }, more);
  disk.put = v => { if (v === null) disk.files.delete(DATA); else disk.files.set(DATA, Buffer.isBuffer(v) ? v : Buffer.from(typeof v === 'string' ? v : JSON.stringify(v))); };
  disk.put(data);
  disk.data = () => JSON.parse(disk.files.get(DATA).toString());
  disk.copies = () => [...disk.files.keys()].filter(k => k !== DATA && !/icloud$/.test(k));
  const is = (path, dir) => disk.notes.some(n => (dir ? n.indexOf(`${path}/`) === 0 : n === path));
  const slow = async () => { if (disk.hang) await disk.hang; if (disk.fail) throw disk.fail; };
  disk.start = () => {
    const p = Object.create(GymPlugin.prototype);
    Object.assign(p, {
      app: {
        saveLocalStorage: (k, v) => { if (v === null || v === undefined) disk.store.delete(k); else disk.store.set(k, JSON.stringify(v)); },
        loadLocalStorage: k => (disk.store.has(k) ? JSON.parse(disk.store.get(k)) : null),
        vault: {
          getFileByPath: x => (is(x) ? {} : null), getFolderByPath: x => (is(x, true) ? {} : null),
          getMarkdownFiles: () => disk.notes.filter(n => /\.md$/.test(n)).map(path => ({ path, name: path.split('/').pop() })),
          adapter: {
            exists: async path => disk.files.has(path),
            readBinary: async path => { await slow(); if (disk.on.read) disk.on.read(path); if (!disk.files.has(path)) throw new Error('ENOENT'); return bufferOf(disk.files.get(path)); },
            writeBinary: async (path, b) => { if (disk.on.write) { const r = disk.on.write(path, b); if (r !== undefined) return r; } disk.files.set(path, Buffer.from(new Uint8Array(b))); },
          },
        },
        workspace: { onLayoutReady: fn => disk.layout.push(fn), getLeavesOfType: () => [] },
      },
      manifest: { id: 'gym-app', dir: DIR },
      registerView() {}, addRibbonIcon() {}, addSettingTab() {}, addCommand() {},
      loadData: async () => { await slow(); if (!disk.files.has(DATA)) return null; try { return JSON.parse(disk.files.get(DATA).toString()); } catch (e) { return undefined; } },
      saveData: async d => { disk.saves++; if (disk.full) return; disk.put(d); },
      refreshViews() { disk.drawn++; },
    });
    return p;
  };
  return disk;
}

/* Our own clock. A phone that sleeps is `sleep(ms)`: time goes by, and what was due then fires once, on waking. */
async function clocked(fn) {
  const real = { set: globalThis.setTimeout, clear: globalThis.clearTimeout, err: console.error };
  const timers = new Map();
  let id = 0, now = 0;
  globalThis.setTimeout = (f, ms) => { timers.set(++id, { f, at: now + (ms || 0) }); return id; };
  globalThis.clearTimeout = t => { timers.delete(t); };
  console.error = () => {};
  const run = async ms => {
    const end = now + ms;
    for (;;) {
      await flush();
      const next = [...timers].filter(t => t[1].at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]); now = Math.max(now, next[1].at); next[1].f();
    }
    now = end;
  };
  try { await fn({ run, sleep: ms => { now += ms; } }); } finally { globalThis.setTimeout = real.set; globalThis.clearTimeout = real.clear; console.error = real.err; }
}
const MIN = 60000;
const open = async (disk, clock) => {
  const p = disk.start();
  p.onload(); await clock.run(6000);
  p.settingTab = { redrawOpen() { disk.tab++; }, syncLookRows() {} };
  for (const fn of disk.layout.splice(0)) await fn();
  await flush();
  return p;
};
const pick = (p, values) => { Object.assign(p.settings, values); return p.saveSettings(); };
const same = (a, b, msg) => assert.ok(Buffer.compare(a, b) === 0, msg || 'other bytes');

const results = [];
const check = async (name, fn) => { try { await clocked(fn); results.push([name, null]); } catch (e) { results.push([name, e]); } };
process.exitCode = 1;   // a promise that never settles is a failure too

(async () => {
  const BROKEN = [['cut off', HALF], ['empty', ''], ['a list', '["x"]'], ['the word null', 'null']];
  /* A device whose file has been broken long enough, with the button on screen. */
  const broken = async (clock, data, more) => { const disk = device(data === undefined ? HALF : data, more), p = await open(disk, clock); await clock.run(4 * MIN); assert.strictEqual(p.settingsBroken, true, 'precondition: offered'); return { p, disk }; };

  for (const [name, data] of BROKEN) {
    await check(`1 the file is ${name}: offered after three minutes of the same bytes, not before, and drawn when it is`, async clock => {
      const disk = device(data), p = await open(disk, clock);
      await clock.run(2.5 * MIN);
      assert.ok(!p.settingsBroken, 'called broken too soon');
      const drawn = disk.drawn, tab = disk.tab;
      await clock.run(1.5 * MIN);
      assert.strictEqual(p.settingsBroken, true);
      assert.strictEqual(disk.drawn, drawn + 1, 'the gym is drawn again, once');
      assert.strictEqual(disk.tab, tab + 1, 'and the settings page');
      await clock.run(20 * MIN);
      assert.strictEqual(disk.drawn, drawn + 1, 'and then left alone');
      assert.strictEqual(disk.saves, 0);
      p.onunload();
    });
  }

  await check('1a hours asleep count as the one wait they fell in, not as hours', async clock => {
    const disk = device(HALF), p = await open(disk, clock);
    await clock.run(MIN);
    clock.sleep(8 * 60 * MIN);
    await clock.run(1000);
    assert.ok(!p.settingsBroken);
    await clock.run(4 * MIN);
    assert.strictEqual(p.settingsBroken, true);
    p.onunload();
  });

  await check('2 never for a slow or failing file, a placeholder, no file, {}, or a healthy one', async clock => {
    for (const [name, data, more] of [['slow', HALF, { hang: new Promise(() => {}) }], ['failing', HALF, { fail: new Error('disk') }], ['missing', null], ['{}', '{}'], ['healthy', REAL]]) {
      const disk = device(data, more), p = await open(disk, clock);
      await clock.run(30 * MIN);
      assert.ok(!p.settingsBroken, name);
      p.onunload();
    }
    for (const data of [null, HALF]) {
      const disk = device(data);
      disk.files.set(`${DIR}/.data.json.icloud`, Buffer.from('x'));
      const p = await open(disk, clock);
      await clock.run(30 * MIN);
      assert.ok(!p.settingsBroken, 'placeholder');
      p.onunload();
    }
  });

  await check('2a a file still being written: every change starts the time again', async clock => {
    const disk = device('{'), p = await open(disk, clock), text = JSON.stringify(REAL);
    for (let i = 2; i < 12; i++) { await clock.run(2 * MIN); assert.ok(!p.settingsBroken, `after ${i} pieces`); disk.put(text.slice(0, i * 3)); }
    disk.put(REAL);
    await clock.run(2 * MIN);
    assert.ok(!p.settingsBroken && p.settings.gymFolder === 'Training');
    p.onunload();
  });

  await check('2b the offer goes when the file changes, goes away or can be read', async clock => {
    for (const [next, folder] of [['{"other', 'Gym'], [null, 'Gym'], [REAL, 'Training']]) {
      const g = await broken(clock), drawn = g.disk.drawn, tab = g.disk.tab;
      g.disk.put(next);
      await clock.run(1.5 * MIN);
      assert.ok(!g.p.settingsBroken);
      assert.ok(g.disk.drawn > drawn && g.disk.tab > tab, 'still on screen');
      assert.strictEqual(g.p.settings.gymFolder, folder);
      g.p.onunload();
    }
  });

  for (const [name, data] of BROKEN) {
    await check(`3 repaired (${name}): the copy is the broken file to the byte, the new file is fresh with the picks on top, and all works on`, async clock => {
      const g = await broken(clock, data), was = g.disk.files.get(DATA);
      await pick(g.p, { weekStart: 'sat', accent: 'cyan' });
      assert.strictEqual(g.disk.saves, 0, 'precondition: kept on the device');
      const drawn = g.disk.drawn, tab = g.disk.tab;
      const r = await g.p.repairSettings();
      assert.strictEqual(r.end, 'done');
      const [copy] = g.disk.copies();
      assert.ok(/^\.obsidian\/plugins\/gym-app\/data\.old-\d{4}-\d\d-\d\d-\d{6}\.json$/.test(copy), copy);
      assert.strictEqual(r.copy, copy.split('/').pop());
      same(g.disk.files.get(copy), was);
      for (const [k, v] of Object.entries(Object.assign({}, DEFAULT_SETTINGS, { weekStart: 'sat', accent: 'cyan' }))) assert.deepStrictEqual(g.disk.data()[k], v, k);
      assert.ok(!g.p.settingsBroken && !g.p.settingsLate, 'the message is still there');
      assert.ok(g.disk.drawn > drawn && g.disk.tab > tab, 'not drawn again');
      assert.strictEqual(g.disk.store.size, 0, 'the picks are in the file, so not on the device too');
      await pick(g.p, { soundMode: 'silent' });
      assert.strictEqual(g.disk.data().soundMode, 'silent', 'a change after the repair is saved at once');
      const again = await open(g.disk, clock);
      assert.deepStrictEqual([again.settings.weekStart, again.settings.soundMode, again.settingsLate], ['sat', 'silent', false], 'at the next start');
      await clock.run(10 * MIN);
      assert.ok(!g.p.settingsBroken && !again.settingsBroken && g.disk.copies().length === 1);
      g.p.onunload(); again.onunload();
    });
  }

  await check('3a pressed twice: one repair, one copy', async clock => {
    const g = await broken(clock);
    const [a, b] = await Promise.all([g.p.repairSettings(), g.p.repairSettings()]);
    assert.deepStrictEqual([a.end, b.end, g.disk.copies().length, g.disk.saves], ['done', 'done', 1, 1]);
    g.p.onunload();
  });

  await check('3b broken a second time: offered again, and the first copy stays as it was', async clock => {
    const g = await broken(clock);
    await g.p.repairSettings();
    const [first] = g.disk.copies();
    g.disk.put('{"again');
    await clock.run(6 * MIN);
    assert.strictEqual(g.p.settingsBroken, true);
    assert.strictEqual((await g.p.repairSettings()).end, 'done');
    assert.strictEqual(g.disk.copies().length, 2);
    same(g.disk.files.get(first), HALF);
    g.p.onunload();
  });

  await check('4 the file can be read by the time of the press: it is loaded and nothing is replaced', async clock => {
    const g = await broken(clock);
    g.disk.put(REAL);
    assert.strictEqual((await g.p.repairSettings()).end, 'read');
    assert.deepStrictEqual(g.disk.data(), REAL);
    assert.deepStrictEqual([g.disk.saves, g.disk.copies().length, g.p.settings.gymFolder, g.p.settingsLate], [0, 0, 'Training', false]);
    g.p.onunload();
  });

  await check('4a it has other bytes, still broken, or is gone: a sync is at work, so nothing is replaced', async clock => {
    for (const next of ['{"gymFolder":"Tr', null]) {
      const g = await broken(clock);
      g.disk.put(next);
      assert.strictEqual((await g.p.repairSettings()).end, 'changed');
      assert.deepStrictEqual([g.disk.saves, g.disk.copies().length], [0, 0]);
      g.p.onunload();
    }
  });

  await check('4b the real file lands while the copy is being made: it is not written over', async clock => {
    const g = await broken(clock);
    await pick(g.p, { weekStart: 'sat' });
    g.disk.on.write = () => { g.disk.put(REAL); };
    assert.strictEqual((await g.p.repairSettings()).end, 'read');
    assert.deepStrictEqual([g.disk.data().gymFolder, g.disk.data().skin, g.disk.data().weekStart], ['Training', 'calm', 'sat']);
    assert.strictEqual(g.p.settings.gymFolder, 'Training');
    g.p.onunload();
  });

  await check('4c other broken bytes land after the copy: nobody has a copy of those, so they stay', async clock => {
    const g = await broken(clock);
    g.disk.on.write = () => { g.disk.put('{"newer half'); };
    assert.strictEqual((await g.p.repairSettings()).end, 'unsaved');
    assert.strictEqual(g.disk.files.get(DATA).toString(), '{"newer half');
    assert.strictEqual(g.disk.saves, 0);
    g.p.onunload();
  });

  for (const [name, write] of [
    ['is refused', () => { throw new Error('no room'); }],
    ['comes out short', (path, b, disk) => { disk.files.set(path, Buffer.from(new Uint8Array(b)).subarray(0, 5)); return null; }],
    ['comes out changed', (path, b, disk) => { const c = Buffer.from(new Uint8Array(b)); c[3] ^= 1; disk.files.set(path, c); return null; }],
    ['is not there', () => null],
    ['never answers', () => new Promise(() => {})],
  ]) {
    await check(`5 the copy ${name}: nothing is changed, and it can be tried again`, async clock => {
      const g = await broken(clock);
      g.disk.on.write = (path, b) => write(path, b, g.disk);
      let r; g.p.repairSettings().then(x => { r = x; });
      await clock.run(MIN);
      assert.strictEqual(r && r.end, 'uncopied');
      same(g.disk.files.get(DATA), HALF);
      assert.strictEqual(g.disk.saves, 0);
      assert.strictEqual(g.p.settingsBroken, true);
      g.disk.on = {};
      await clock.run(1000);
      assert.strictEqual((await g.p.repairSettings()).end, 'done');
      g.p.onunload();
    });
  }

  await check('5a a copy with that name is there already: the new one gets another name', async clock => {
    const g = await broken(clock), real = Date.now, D = globalThis.Date;
    globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(2026, 11, 27, 9, 5, 7); } };
    try {
      const taken = `${DIR}/data.old-2026-12-27-090507.json`;
      g.disk.files.set(taken, Buffer.from('earlier'));
      const r = await g.p.repairSettings();
      assert.deepStrictEqual([r.end, r.copy], ['done', 'data.old-2026-12-27-090507-2.json']);
      assert.strictEqual(g.disk.files.get(taken).toString(), 'earlier');
      same(g.disk.files.get(`${DIR}/${r.copy}`), HALF);
    } finally { globalThis.Date = D; Date.now = real; }
    g.p.onunload();
  });

  await check('5b the new settings do not reach the disk (Obsidian says nothing of that): said, and still offered', async clock => {
    const g = await broken(clock, undefined, { notes: ['Training/Profile.md', 'Training/Exercises/A.md', 'Training/Plans/P.md'] });
    g.disk.full = true;
    assert.strictEqual((await g.p.repairSettings()).end, 'unsaved');
    same(g.disk.files.get(DATA), HALF);
    assert.deepStrictEqual([g.p.settingsBroken, g.p.settings.gymFolder], [true, 'Gym']);
    g.p.onunload();
  });

  await check('5c a plugin that was unloaded meanwhile writes no settings', async clock => {
    const g = await broken(clock);
    g.disk.on.write = () => { g.p.onunload(); };
    await g.p.repairSettings();
    assert.strictEqual(g.disk.saves, 0);
    same(g.disk.files.get(DATA), HALF);
  });

  await check('5d an ordinary save never writes over it, also while a repair is under way', async clock => {
    const g = await broken(clock);
    let copied = false;
    g.disk.on.write = () => { copied = true; g.disk.on = {}; pick(g.p, { weekStart: 'sat' }); assert.strictEqual(g.disk.saves, 0); };
    assert.strictEqual((await g.p.repairSettings()).end, 'done');
    await flush();
    assert.ok(copied && g.disk.data().weekStart === 'sat');
    g.p.onunload();
  });

  for (const [name, take] of [['with a notice', g => g.p.onExternalSettingsChange()], ['at the next save', g => pick(g.p, { openOnStartup: true })], ['at our own look', (g, clock) => clock.run(2 * MIN)]]) {
    await check(`6 the real file comes from another device after the repair, ${name}: it wins, but for what was picked`, async clock => {
      const g = await broken(clock, undefined, { notes: ['Other/Profile.md', 'Other/Exercises/A.md', 'Other/Plans/P.md'] });
      await pick(g.p, { weekStart: 'sat' });
      await g.p.repairSettings();
      g.disk.put(REAL);
      await take(g, clock); await flush();
      const want = Object.assign({}, REAL, { weekStart: 'sat' });
      for (const k of Object.keys(want)) { assert.deepStrictEqual(g.p.settings[k], want[k], `${k} on screen`); assert.deepStrictEqual(g.disk.data()[k], want[k], `${k} in data.json`); }
      g.p.onunload();
    });
  }

  await check('6a a second device with the same broken file: the repaired one is taken in, its own picks on top, and the offer goes', async clock => {
    const a = await broken(clock), b = await broken(clock);
    await pick(a.p, { weekStart: 'sat', accent: 'cyan' });
    await pick(b.p, { soundMode: 'silent', accent: 'rose' });
    await a.p.repairSettings();
    b.disk.put(a.disk.files.get(DATA));
    await b.p.onExternalSettingsChange(); await flush();
    assert.ok(!b.p.settingsBroken && !b.p.settingsLate);
    for (const s of [b.p.settings, b.disk.data()]) assert.deepStrictEqual([s.weekStart, s.soundMode, s.accent], ['sat', 'silent', 'rose']);
    a.p.onunload(); b.p.onunload();
  });

  await check('7 a gym in another folder is found again, and that is no pick: the real file still wins over it', async clock => {
    const notes = ['Fitness/Training/Profile.md', 'Fitness/Training/Exercises/A.md', 'Fitness/Training/Plans/P.md', 'People/Profile.md'];
    const g = await broken(clock, undefined, { notes });
    assert.deepStrictEqual(g.p.repairFolder(), { folder: 'Fitness/Training', found: true, sure: false, own: null });
    await g.p.repairSettings();
    assert.deepStrictEqual([g.p.settings.gymFolder, g.disk.data().gymFolder], ['Fitness/Training', 'Fitness/Training']);
    g.disk.put(Object.assign({}, REAL, { gymFolder: 'Elsewhere' }));
    await g.p.onExternalSettingsChange(); await flush();
    assert.strictEqual(g.p.settings.gymFolder, 'Elsewhere');
    g.p.onunload();
  });

  await check('7a not guessed: two gyms, none, a gym already open, or a folder picked here', async clock => {
    const gym = f => [`${f}/Profile.md`, `${f}/Exercises/A.md`, `${f}/Plans/P.md`];
    for (const [notes, prepare] of [
      [gym('Anna').concat(gym('Ben'))], [['Profile.md', 'Exercises/A.md', 'Plans/P.md']], [['School/Profile.md', 'School/Exercises/A.md']], [gym('Gym').concat(gym('Old'))],
      [gym('Old'), p => pick(p, { gymFolder: 'New' })],
    ]) {
      const g = await broken(clock, undefined, { notes });
      if (prepare) await prepare(g.p);
      const was = g.p.settings.gymFolder;
      assert.deepStrictEqual(g.p.repairFolder(), { folder: was, found: false, sure: was === 'New', own: null }, notes[0]);
      await g.p.repairSettings();
      assert.strictEqual(g.p.settings.gymFolder, was);
      g.p.onunload();
    }
  });

  await check('7b this device has a folder of its own: the shared one is found beside it, for the other devices, and this device stays where it is', async clock => {
    const gym = f => [`${f}/Profile.md`, `${f}/Exercises/A.md`, `${f}/Plans/P.md`];
    const g = await broken(clock, undefined, { notes: gym('Susan').concat(gym('Training')) });
    g.p.setDeviceFolder('Susan');
    assert.deepStrictEqual(g.p.repairFolder(), { folder: 'Training', found: true, sure: false, own: 'Susan' });
    assert.strictEqual((await g.p.repairSettings()).end, 'done');
    assert.deepStrictEqual([g.disk.data().gymFolder, g.p.settings.gymFolder, g.p.sharedGymFolder()], ['Training', 'Susan', 'Training']);
    await pick(g.p, { weekStart: 'sat' });
    assert.strictEqual(g.disk.data().gymFolder, 'Training');
    g.p.setDeviceFolder(null);
    assert.strictEqual(g.p.settings.gymFolder, 'Training');
    g.p.onunload();
  });

  await check('7c a leftover at "Gym" beside a whole gym elsewhere: nothing is switched, and it is not called sure', async clock => {
    const g = await broken(clock, undefined, { notes: ['Gym/Exercises/A.md', 'Training/Profile.md', 'Training/Exercises/A.md', 'Training/Plans/P.md'] });
    assert.deepStrictEqual(g.p.repairFolder(), { folder: 'Gym', found: false, sure: false, own: null });
    g.p.onunload();
    const one = await broken(clock, undefined, { notes: ['Gym/Profile.md', 'Gym/Exercises/A.md', 'Gym/Plans/P.md'] });
    assert.deepStrictEqual(one.p.repairFolder(), { folder: 'Gym', found: false, sure: true, own: null });
    one.p.onunload();
  });

  await check('7d any other folder that could be a gym is a reason for doubt, also half of one', async clock => {
    const whole = ['Gym/Profile.md', 'Gym/Exercises/A.md', 'Gym/Plans/P.md'];
    for (const [other, sure] of [['Old/Profile.md', false], ['Old/Exercises/Legs/A.md', false], ['Old/Plans/P.md', true], ['Exercises/A.md', true], ['Gym/Exercises/Profile.md', true]]) {
      const g = await broken(clock, undefined, { notes: whole.concat(other) });
      assert.deepStrictEqual(g.p.repairFolder(), { folder: 'Gym', found: false, sure, own: null }, other);
      g.p.onunload();
    }
  });

  await check('7d2 a gym below a folder that is itself called Exercises is found', async clock => {
    const root = 'Health/Exercises/Gym', g = await broken(clock, undefined, { notes: [`${root}/Profile.md`, `${root}/Exercises/A.md`, `${root}/Plans/P.md`] });
    assert.strictEqual(g.p.repairFolder().folder, root);
    g.p.onunload();
  });

  await check('7e notes come or go while the question is open: nothing is changed, not even a copy, and the new answer is saved after a new yes', async clock => {
    const gym = f => [`${f}/Profile.md`, `${f}/Exercises/A.md`, `${f}/Plans/P.md`];
    for (const [name, before, after, own, then] of [
      ['an archive arrives', [], gym('Archive/Gym 2024'), null, 'Archive/Gym 2024'],
      ['a second gym arrives', gym('Training'), gym('Training').concat(gym('Old')), null, 'Gym'],
      ['the gym goes', gym('Training'), [], null, 'Gym'],
      ['a second one, on a device with its own', gym('Susan').concat(gym('Training')), gym('Susan').concat(gym('Training'), gym('Old')), 'Susan', 'Gym'],
    ]) {
      const g = await broken(clock, undefined, { notes: before });
      if (own) g.p.setDeviceFolder(own);
      const asked = g.p.repairFolder();
      g.disk.notes = after;
      assert.strictEqual((await g.p.repairSettings(asked)).end, 'ask', name);
      same(g.disk.files.get(DATA), HALF, name);
      assert.deepStrictEqual([g.disk.saves, g.disk.copies().length, g.p.settingsBroken], [0, 0, true], name);
      assert.strictEqual((await g.p.repairSettings(g.p.repairFolder())).end, 'done', name);
      assert.strictEqual(g.disk.data().gymFolder, then, name);
      g.p.onunload();
    }
  });

  await check('7f notes arrive after the yes, while the copy is made: what was agreed is saved', async clock => {
    const gym = f => [`${f}/Profile.md`, `${f}/Exercises/A.md`, `${f}/Plans/P.md`];
    for (const [before, after, want] of [[gym('Training'), gym('Training').concat(gym('Old')), 'Training'], [[], gym('Old'), 'Gym']]) {
      const g = await broken(clock, undefined, { notes: before });
      g.disk.on.write = () => { g.disk.notes = after; };
      assert.strictEqual((await g.p.repairSettings(g.p.repairFolder())).end, 'done');
      assert.deepStrictEqual([g.disk.data().gymFolder, g.p.settings.gymFolder], [want, want]);
      g.p.onunload();
    }
  });

  await check('7g a folder picked while the copy is made is newer than the one that was found', async clock => {
    const g = await broken(clock, undefined, { notes: ['Training/Profile.md', 'Training/Exercises/A.md', 'Training/Plans/P.md'] });
    g.disk.on.write = () => { pick(g.p, { gymFolder: 'Mine' }); };
    await g.p.repairSettings(g.p.repairFolder()); await flush();
    assert.deepStrictEqual([g.disk.data().gymFolder, g.p.settings.gymFolder], ['Mine', 'Mine']);
    g.p.onunload();
  });

  await check('7h a yes to another folder while a repair runs is not told that one was saved', async clock => {
    const gym = f => [`${f}/Profile.md`, `${f}/Exercises/A.md`, `${f}/Plans/P.md`];
    const g = await broken(clock, undefined, { notes: gym('Training') }), first = g.p.repairFolder();
    let second;
    g.disk.on.write = () => { g.disk.on = {}; g.disk.notes = gym('Old'); second = g.p.repairSettings(g.p.repairFolder()); };
    assert.strictEqual((await g.p.repairSettings(first)).end, 'done');
    assert.strictEqual((await second).end, 'read');
    assert.deepStrictEqual([g.disk.data().gymFolder, g.disk.copies().length], ['Training', 1]);
    g.p.onunload();
  });

  await check('8 the file gives an error at the press: not called changed', async clock => {
    const g = await broken(clock);
    g.disk.fail = new Error('EIO');
    await assert.rejects(g.p.repairSettings(), /EIO/);
    assert.deepStrictEqual([g.disk.saves, g.disk.copies().length], [0, 0]);
    g.p.onunload();
  });

  await check('8a an older question answered after the repair: the settings can be read, and no second copy is made', async clock => {
    const g = await broken(clock);
    await g.p.repairSettings();
    assert.strictEqual((await g.p.repairSettings()).end, 'read');
    assert.deepStrictEqual([g.disk.saves, g.disk.copies().length], [1, 1]);
    g.p.onunload();
  });

  await check('8b the file goes and a save finds that out: the settings page is drawn again too', async clock => {
    const g = await broken(clock), tab = g.disk.tab;
    g.disk.put(null);
    await pick(g.p, { weekStart: 'sat' });
    assert.ok(!g.p.settingsBroken && g.disk.tab > tab, 'the button is still there');
    g.p.onunload();
  });

  await check('8c gone and then half a file within the minute: the three minutes start again', async clock => {
    const g = await broken(clock);
    g.disk.put(null);
    await g.p.onExternalSettingsChange();
    g.disk.put('{"half');
    await g.p.onExternalSettingsChange();
    assert.ok(g.p.settingsLate && !g.p.settingsBroken, 'offered at once');
    g.p.onunload();
  });

  await check('8d the write never answers: the press still ends, and says it is not saved', async clock => {
    const g = await broken(clock);
    g.p.saveData = () => new Promise(() => {});
    let r; g.p.repairSettings().then(x => { r = x; });
    await clock.run(2 * MIN);
    assert.strictEqual(r && r.end, 'unsaved');
    same(g.disk.files.get(DATA), HALF);
    assert.strictEqual(g.disk.copies().length, 1);
    g.p.onunload();
  });

  await check('8e the real settings are taken in while the copy is made: no folder is looked for any more', async clock => {
    const g = await broken(clock, undefined, { notes: ['Other/Profile.md', 'Other/Exercises/A.md', 'Other/Plans/P.md'] });
    g.disk.on.write = async (path, b) => { g.disk.on = {}; g.disk.files.set(path, Buffer.from(new Uint8Array(b))); g.disk.put(REAL); await g.p.onExternalSettingsChange(); g.disk.fail = new Error('EIO'); return null; };
    const read = g.p.app.vault.adapter.readBinary;
    g.p.app.vault.adapter.readBinary = async path => { const f = g.disk.fail; g.disk.fail = null; try { return await read(path); } finally { g.disk.fail = f; } };
    assert.strictEqual((await g.p.repairSettings()).end, 'read');
    assert.strictEqual(g.p.settings.gymFolder, 'Training');
    assert.deepStrictEqual(g.disk.data(), REAL);
    g.disk.fail = null;
    g.p.onunload();
  });

  const failed = results.filter(([, e]) => e);
  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n       ${String(e.message).split('\n')[0]}` : ''}`);
  if (failed.length) { console.error(`${failed.length} of ${results.length} repair checks failed`); process.exit(1); }
  process.exitCode = 0;
  console.log(`settings repair OK (${results.length} checks)`);
})();
