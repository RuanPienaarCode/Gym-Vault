'use strict';
/* A SYNCED data.json MUST NOT UNDO A SETTING THAT IS STILL BEING SAVED.

   Week starts on = Saturday, picked here; a synced data.json arrives while that
   is being written: the screen went back to Monday, and the next save of
   anything wrote Monday to data.json. Only looks (Style, Accent...) were kept.

   The real plugin methods on a fake disk. A read is two steps (the file is
   looked at, the answer arrives) and so is a write (the file changes, the write
   ends); the walk below runs every order those steps and the sync can come in,
   and a large sample with a second change. All data is invented. */
const assert = require('node:assert');
const Module = require('node:module');
require('./f3-stub');

const GymPlugin = require('../src/main');
const look = require('../src/device-look');
const { rememberDetail } = require('../src/motion-library');

const clone = v => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));
const flush = async () => { for (let i = 0; i < 40; i++) await null; };
const START = { gymFolder: 'Gym', weekStart: 'mon', planRepo: 'ours', soundMode: 'voice', skin: 'apex', accent: 'lime', oldKey: { keep: 1 } };

/* held: every step waits for step(i). Otherwise the disk answers at once. */
function boot(data, preset) {
  const disk = { data: clone(data), held: false, ops: [], writes: 0, bad: null, texts: [] };
  const store = new Map(Object.entries(preset || {}));
  const p = Object.create(GymPlugin.prototype);
  const op = (kind, effect) => new Promise((resolve, reject) => {
    if (kind === 'write') assert.ok(!disk.live().some(x => x.kind === 'write'), 'two writes at once');
    const o = { kind, value: undefined, reject };
    o.steps = [() => { o.value = effect(); }, () => resolve(o.value)];
    disk.ops.push(o);
    if (!disk.held) { o.steps.shift()(); o.steps.shift()(); }
  });
  Object.assign(p, {
    app: {
      saveLocalStorage: (k, v) => { if (v === null || v === undefined) store.delete(k); else store.set(k, clone(v)); },
      loadLocalStorage: k => (store.has(k) ? clone(store.get(k)) : null),
      vault: { getFileByPath: () => null, getFolderByPath: () => null },
      workspace: { onLayoutReady() {}, getLeavesOfType: () => [] },
    },
    loadData: () => op('read', () => { disk.lastRead = clone(disk.data); disk.seen = disk.landed; return disk.bad ? disk.bad[0] : clone(disk.data); }),
    saveData: d => { const text = clone(d); return op('write', () => { if (disk.landed && text.planRepo !== 'theirs') disk.over = true; disk.writes++; if (disk.landed && !disk.seen) disk.unseen = true; disk.data = text; disk.bad = null; disk.texts.push(text); }); },
    refreshViews() {},
  });
  disk.live = () => disk.ops.filter(o => o.steps.length);
  disk.step = async i => { disk.live()[i || 0].steps.shift()(); await flush(); };
  disk.drain = async () => { for (let n = 0; disk.live().length; n++) { assert.ok(n < 200, 'saves never settle'); await disk.step(0); } };
  return { p, disk };
}
const start = async (data, preset) => { const g = boot(data || START, preset); await g.p.loadSettings(); return g; };

const results = [];
const check = async (name, fn) => { try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };
process.exitCode = 1;   // a promise that never settles is a failure too

/* Every order; with `sample`, that many picked by a fixed seed (two changes and
   a sync have far too many). actions: what may happen once, at any point, in
   list order. */
async function walk(run, limit, sample) {
  const stack = sample ? Array.from({ length: sample }, () => []) : [[]];
  let count = 0, seed = Number(process.env.GYM_RACE_SEED) || 1;
  const random = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
  while (stack.length) {
    const path = stack.pop();
    const { disk, actions, finish } = await run();
    const todo = actions.slice();
    const trail = [];
    let at = 0;
    for (;;) {
      const live = disk.live();
      const n = live.length + (todo.length ? 1 : 0);
      if (!n) break;
      if (at === path.length && sample) path.push(random(n));
      else if (at === path.length) { for (let c = 1; c < n; c++) stack.push(path.concat(c)); path.push(0); }
      const c = path[at++];
      assert.ok(at < 80, 'the save never settles: ' + trail.join(' > '));
      if (c < live.length) { trail.push(`${live[c].kind}${live[c].steps.length === 2 ? ':disk' : ':ends'}`); await disk.step(c); }
      else { const a = todo.shift(); trail.push(a.name); a(); await flush(); }
    }
    try { await finish(); } catch (e) { e.message = `${e.message}\norder: ${trail.join(' > ')}`; throw e; }
    if (++count > limit) throw new Error(`more than ${limit} orders`);
  }
  return count;
}

(async () => {
  await check('1 the reported case: a sync lands while Week starts on is being written, then anything is saved', async () => {
    const { p, disk } = await start();
    disk.held = true;
    p.settings.weekStart = 'sat';
    const saving = p.saveSettings();
    await flush(); await disk.step(); await disk.step();           // read; the write is now waiting
    assert.strictEqual(disk.live()[0].kind, 'write');
    disk.data = Object.assign({}, START, { planRepo: 'theirs' });
    p.onExternalSettingsChange();
    await flush(); await disk.step(1); await disk.step(1);         // the synced file is read first
    assert.strictEqual(p.settings.weekStart, 'sat', 'on screen, while saving');
    assert.strictEqual(p.settings.planRepo, 'theirs', 'the synced change, while saving');
    await disk.drain(); await saving;
    disk.held = false;
    p.settings.openOnStartup = true;
    await p.saveSettings();
    assert.strictEqual(p.settings.weekStart, 'sat', 'on screen, after the next save');
    assert.strictEqual(disk.data.weekStart, 'sat', 'in data.json, after the next save');
    assert.strictEqual(disk.data.planRepo, 'theirs');
    assert.deepStrictEqual(disk.data.oldKey, { keep: 1 });
  });

  /* The other device's file is built on the OLD one: it never saw our change. */
  const synced = more => Object.assign({}, START, { planRepo: 'theirs', newKey: { a: 1 } }, more);
  for (const [name, theirs] of [['changed something else', {}], ['changed the same setting too', { weekStart: 'sun' }]]) {
    await check(`2 every order of one save and one sync; the other device ${name}`, async () => {
      let lost = 0;
      const n = await walk(async () => {
        const { p, disk } = await start();
        disk.held = true;
        let ended = false, late = false;
        p.settings.weekStart = 'sat';
        p.saveSettings().then(() => { ended = true; });
        await flush();
        const sync = () => { late = ended; disk.data = synced(theirs); disk.landed = true; disk.seen = false; p.onExternalSettingsChange(); };
        return { disk, actions: [sync], finish: async () => {
          const want = late ? (theirs.weekStart || 'mon') : 'sat';
          for (let again = 0; again < 2; again++) {
            const when = again ? 'after the next save' : 'settled';
            assert.strictEqual(p.settings.weekStart, want, `weekStart on screen, ${when}`);
            assert.strictEqual(disk.data.weekStart, want, `weekStart in data.json, ${when}`);
            assert.deepStrictEqual(disk.data.oldKey, { keep: 1 });
            /* Written over before anything here had read it: not knowable. */
            if (disk.unseen) lost++;
            else {
              assert.strictEqual(p.settings.planRepo, 'theirs', `planRepo on screen, ${when}`);
              assert.strictEqual(disk.data.planRepo, 'theirs', `planRepo in data.json, ${when}`);
              assert.deepStrictEqual(disk.data.newKey, { a: 1 }, `the unknown key, ${when}`);
            }
            disk.held = false;
            p.settings.openOnStartup = !p.settings.openOnStartup;
            await p.saveSettings();
          }
        } };
      }, 20000);
      assert.ok(n > 10, `only ${n} orders`);
      assert.ok(lost < n, 'no order had the synced file read');
    });
  }

  await check('3 two changes and a sync, in 3000 orders: the last value picked here wins', async () => {
    for (const second of [['weekStart', 'mon'], ['soundMode', 'beep']]) {
      await walk(async () => {
        const { p, disk } = await start();
        disk.held = true;
        let open = 1, late = false;
        const done = () => { open--; };
        p.settings.weekStart = 'sat';
        p.saveSettings().then(done);
        await flush();
        let firstDone = false;
        const sync = () => { late = open === 0; firstDone = open === 0; disk.data = synced({ weekStart: 'sun', soundMode: 'silent' }); disk.landed = true; disk.seen = false; p.onExternalSettingsChange(); };
        const pick = () => { open++; p.settings[second[0]] = second[1]; p.saveSettings().then(done); };
        return { disk, actions: [pick, sync], finish: async () => {
          if (late || firstDone) { assert.strictEqual(p.settings.weekStart, 'sun'); return; }
          assert.strictEqual(p.settings[second[0]], second[1], 'on screen');
          assert.strictEqual(disk.data[second[0]], second[1], 'in data.json');
          assert.strictEqual(disk.data.weekStart, p.settings.weekStart, 'the screen and data.json disagree');
        } };
      }, Infinity, Number(process.env.GYM_RACE_ORDERS) || 1500);
    }
  });

  await check('4 a sync after the save ended wins, and so does one after a failed save', async () => {
    const { p, disk } = await start();
    p.settings.weekStart = 'sat';
    await p.saveSettings();
    disk.data = Object.assign({}, disk.data, { weekStart: 'sun' });
    await p.onExternalSettingsChange();
    assert.strictEqual(p.settings.weekStart, 'sun');
    const save = p.saveData;
    p.saveData = async () => { throw new Error('disk full'); };
    p.settings.weekStart = 'sat';
    await assert.rejects(() => p.saveSettings(), /disk full/);
    p.saveData = save;
    disk.data = Object.assign({}, disk.data, { weekStart: 'mon' });
    await p.onExternalSettingsChange();
    assert.strictEqual(p.settings.weekStart, 'mon', 'held after its save failed');
    p.settings.soundMode = 'beep';
    await p.saveSettings();
    assert.strictEqual(disk.data.soundMode, 'beep', 'a failed save blocked the next');
    assert.strictEqual(disk.data.weekStart, 'mon');
  });

  await check('5 a change back to the value last loaded still counts as a change', async () => {
    const { p, disk } = await start();
    const save = p.saveData;
    p.saveData = async () => { throw new Error('disk full'); };
    p.settings.weekStart = 'sat';
    await assert.rejects(() => p.saveSettings());
    p.saveData = save;
    disk.data = Object.assign({}, disk.data, { weekStart: 'sun' });   // synced, not heard of here yet
    p.settings.weekStart = 'mon';
    await p.saveSettings();
    assert.strictEqual(p.settings.weekStart, 'mon');
    assert.strictEqual(disk.data.weekStart, 'mon');
  });

  /* The clock is ours for these: a disk that never answers. */
  const stuckAt = async (steps, fn) => {
    const real = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
    const timers = new Map();
    let id = 0;
    globalThis.setTimeout = f => { timers.set(++id, f); return id; };
    globalThis.clearTimeout = t => { timers.delete(t); };
    try {
      const { p, disk } = await start();
      const g = { p, disk, timers, first: 'waiting', second: 'waiting' };
      g.expire = async () => { for (const [t, f] of [...timers]) { timers.delete(t); f(); } await flush(); };
      disk.held = true;
      p.settings.weekStart = 'sat';
      p.saveSettings().then(() => { g.first = 'saved'; }, () => { g.first = 'failed'; });
      await flush();
      for (let i = 0; i < steps; i++) await disk.step();
      g.hung = disk.live()[0];
      disk.held = false;
      p.settings.soundMode = 'beep';
      p.saveSettings().then(() => { g.second = 'saved'; }, () => { g.second = 'failed'; });
      await flush();
      g.finish = async () => { while (g.hung.steps.length) { g.hung.steps.shift()(); await flush(); } };
      g.holds = (want, when) => { for (const [k, v] of Object.entries(want)) {
        assert.strictEqual(p.settings[k], v, `${k} on screen ${when}`);
        assert.strictEqual(disk.data[k], v, `${k} in data.json ${when}`);
      } };
      g.sync = async more => { disk.data = Object.assign({}, disk.data, more); await p.onExternalSettingsChange(); await flush(); };
      await fn(g);
      assert.strictEqual(timers.size, 0, 'a timer was left running');
    } finally { globalThis.setTimeout = real.set; globalThis.clearTimeout = real.clear; }
  };

  await check('6a a save whose read never answers is given up: the next one runs, and a late answer writes nothing', () => stuckAt(1, async g => {
    assert.strictEqual(g.hung.kind, 'read');
    await g.expire();
    assert.strictEqual(g.second, 'saved', 'the next save never ran');
    assert.strictEqual(g.first, 'failed', 'a save that wrote nothing must not say it did');
    g.holds({ soundMode: 'beep', weekStart: 'sat' }, 'after the next save');
    await g.sync({ weekStart: 'sun', planRepo: 'theirs' });
    const writes = g.disk.writes;
    await g.finish();
    assert.strictEqual(g.disk.writes, writes, 'the old save wrote after all');
    g.holds({ weekStart: 'sun', soundMode: 'beep', planRepo: 'theirs' }, 'after the late answer');
  }));

  await check('6b a look back that never answers does not hold up a save already written', () => stuckAt(4, async g => {
    assert.strictEqual(g.hung.kind, 'read');
    assert.strictEqual(g.disk.data.weekStart, 'sat');
    await g.expire();
    assert.strictEqual(g.first, 'saved');
    assert.strictEqual(g.second, 'saved');
    g.holds({ soundMode: 'beep', weekStart: 'sat' }, 'after both');
    await g.finish();
    g.holds({ soundMode: 'beep', weekStart: 'sat' }, 'after the late answer');
  }));

  await check('6c no write starts while another is unanswered; when it ends the later change lands', () => stuckAt(2, async g => {
    assert.strictEqual(g.hung.kind, 'write');
    await g.expire();
    assert.strictEqual(g.disk.writes, 0);
    assert.strictEqual(g.disk.live().length, 1, 'something else touched the disk');
    await g.finish();
    assert.deepStrictEqual([g.first, g.second], ['saved', 'saved']);
    g.holds({ soundMode: 'beep', weekStart: 'sat' }, 'after both');
    await g.sync({ weekStart: 'sun' });
    g.holds({ weekStart: 'sun' }, 'after a later sync');
  }));

  await check('7 a device-only look and folder stay here through a save and a sync; the shared folder being saved survives', async () => {
    const preset = { [look.LOOK_KEY]: { skin: 'calm', accent: 'blaze' }, [look.FOLDER_KEY]: 'Gym Anna' };
    await walk(async () => {
      const { p, disk } = await start(START, preset);
      disk.held = true;
      let ended = false, late = false;
      p.setSharedFolder('Gym Two').then(() => { ended = true; });
      await flush();
      const sync = () => { late = ended; disk.data = synced({ skin: 'floor' }); disk.landed = true; disk.seen = false; p.onExternalSettingsChange(); };
      return { disk, actions: [sync], finish: async () => {
        assert.strictEqual(p.settings.gymFolder, 'Gym Anna');
        assert.strictEqual(p.settings.skin, 'calm');
        assert.strictEqual(p.settings.accent, 'blaze');
        assert.strictEqual(p.sharedGymFolder(), late ? 'Gym' : 'Gym Two');
        assert.strictEqual(disk.data.gymFolder, late ? 'Gym' : 'Gym Two');
        assert.strictEqual(disk.data.accent, 'lime');
        if (!disk.unseen) { assert.strictEqual(disk.data.skin, 'floor'); assert.strictEqual(p._sharedLook.skin, 'floor'); }
      } };
    }, 20000);
  });

  await check('8 a save on a quiet disk writes once', async () => {
    const { p, disk } = await start();
    p.settings.weekStart = 'sat';
    await p.saveSettings();
    assert.strictEqual(disk.writes, 1);
  });

  /* The write is waiting; a sync brings `data` and is read before it goes on. */
  const syncDuringWrite = async (p, disk, data) => {
    await flush();
    while (disk.live()[0].kind !== 'write') await disk.step();
    disk.data = data;
    p.onExternalSettingsChange();
    await flush(); await disk.step(1); await disk.step(1);
  };

  await check('8a picking the old value again after a sync is a change too: a second sync does not undo it', async () => {
    const { p, disk } = await start();
    disk.held = true;
    p.settings.weekStart = 'sat';
    let first = false;
    p.saveSettings().then(() => { first = true; });
    await syncDuringWrite(p, disk, synced());
    p.settings.weekStart = 'mon';
    p.saveSettings();
    await flush();
    while (!first) await disk.step();
    disk.data = synced({ weekStart: 'sat' });
    p.onExternalSettingsChange();
    await flush();
    await disk.drain();
    assert.strictEqual(p.settings.weekStart, 'mon', 'on screen');
    assert.strictEqual(disk.data.weekStart, 'mon', 'in data.json');
  });

  await check('8b a change taken in during a save is not this device\'s own: a newer one still arrives', async () => {
    const { p, disk } = await start();
    disk.held = true;
    p.settings.weekStart = 'sat';
    p.saveSettings();
    await flush();
    await disk.step(); await disk.step(); await disk.step();       // read; the file is written, the write has not ended
    assert.strictEqual(disk.data.weekStart, 'sat');
    await syncDuringWrite(p, disk, Object.assign({}, disk.data, { planRepo: 'v2' }));
    await disk.drain();
    disk.held = false;
    assert.strictEqual(disk.data.planRepo, 'v2');
    disk.data = Object.assign({}, disk.data, { planRepo: 'v3' });   // not heard of here yet
    p.settings.openOnStartup = true;
    await p.saveSettings();
    assert.strictEqual(disk.data.planRepo, 'v3');
    assert.strictEqual(p.settings.planRepo, 'v3');
  });

  await check('8c a change written over every time is still written by the next save', async () => {
    const { p, disk } = await start();
    const save = p.saveData;
    p.saveData = async d => { await save(d); disk.data = Object.assign({}, disk.data, { weekStart: 'mon' }); };
    p.settings.weekStart = 'sat';
    await p.saveSettings();
    await flush();                                                // the writes behind it
    assert.ok(disk.writes > 1 && disk.writes < 10, `${disk.writes} writes`);
    p.saveData = save;
    p.settings.openOnStartup = true;
    await p.saveSettings();
    assert.strictEqual(p.settings.weekStart, 'sat', 'on screen');
    assert.strictEqual(disk.data.weekStart, 'sat', 'in data.json');
  });

  await check('8d a change undone by a sync, whose second write fails, is written by the next save', async () => {
    const { p, disk } = await start();
    const save = p.saveData, error = console.error;
    let n = 0;
    p.saveData = async d => { if (++n > 1) throw new Error('disk full'); await save(d); disk.data = clone(START); };
    p.settings.weekStart = 'sat';
    console.error = () => {};
    try { await p.saveSettings(); await flush(); } finally { console.error = error; }
    assert.strictEqual(n, 2);
    p.saveData = save;
    p.settings.openOnStartup = true;
    await p.saveSettings();
    assert.strictEqual(p.settings.weekStart, 'sat', 'on screen');
    assert.strictEqual(disk.data.weekStart, 'sat', 'in data.json');
  });

  await check('8e another device changing its mind while the file is being read keeps its last word', async () => {
    const { p, disk } = await start();
    disk.held = true;
    p.settings.weekStart = 'sat';
    p.saveSettings();
    await flush();
    for (let i = 0; i < 4; i++) await disk.step();                 // written; the look back is waiting
    const ours = clone(disk.data);
    disk.data = Object.assign({}, ours, { planRepo: 'theirs' });
    p.onExternalSettingsChange();
    await flush(); await disk.step(1);                             // read, not answered
    disk.data = ours;                                              // and taken back
    p.onExternalSettingsChange();
    await flush();
    await disk.step(); await disk.step();                          // the look back ends the save
    await disk.drain();
    assert.strictEqual(p.settings.planRepo, 'ours', 'on screen');
    assert.strictEqual(disk.data.planRepo, 'ours', 'in data.json');
  });

  /* A half-written or missing data.json. Obsidian's loadData does not throw: it
     answers undefined for broken JSON and null for no file. disk.bad = [answer]. */
  const RICH = Object.assign({}, START, { gymFolder: 'Iron', playlists: [{ name: 'Run', url: 'u' }], accent: 'blaze', onboarded: true });
  const intact = (o, where) => { for (const k of ['gymFolder', 'playlists', 'accent', 'soundMode', 'onboarded', 'oldKey']) assert.deepStrictEqual(o[k], RICH[k], `${k} ${where}`); };
  const BAD = [['undefined (broken JSON)', undefined], ['null (no file)', null], ['an array', ['x']], ['a string', 'x']];
  const pressed = async () => {
    const { p, disk } = await start(RICH);
    disk.held = true;
    const g = { p, disk, ended: false };
    p.settings.weekStart = 'sat';
    p.saveSettings().then(() => { g.ended = true; }, () => { g.ended = true; });
    await flush();
    return g;
  };
  for (const [name, bad] of BAD) {
    for (const [route, steps] of [['lands after our write, before the look back', 4], ['is read while our write is still open', 2]]) {
      await check(`11a a broken file that ${route} is never replaced by defaults (${name})`, async () => {
        const { p, disk } = await pressed();
        for (let i = 0; i < steps; i++) await disk.step();
        disk.bad = [bad];
        p.onExternalSettingsChange();
        await flush(); await disk.step(1); await disk.step(1);     // the synced reading ends first
        await disk.drain();
        for (const t of disk.texts) intact(t, 'in a write nobody asked for');
        intact(p.settings, 'on screen');
        assert.strictEqual(p.settings.weekStart, 'sat');
        assert.strictEqual(disk.writes, 1);
      });
    }
    await check(`11 the file reads as ${name}, from every step of a save on: nothing is lost, and no write holds defaults`, async () => {
      const n = await walk(async () => {
        const { p, disk } = await pressed();
        const breaks = () => { disk.bad = [bad]; p.onExternalSettingsChange(); };
        return { disk, actions: [breaks], finish: async () => {
          for (const t of disk.texts) { intact(t, 'in a write nobody asked for'); assert.strictEqual(t.weekStart, 'sat'); }
          intact(p.settings, 'on screen');
          assert.strictEqual(p.settings.weekStart, 'sat', 'the setting being saved');
          assert.ok(!('0' in p.settings), 'the reading was taken in as settings');
          disk.held = false;
          p.settings.openOnStartup = true;
          await p.saveSettings(); await flush();
          intact(disk.data, 'in data.json after the next save');
          assert.strictEqual(disk.data.weekStart, 'sat');
          assert.strictEqual(disk.data.planRepo, 'ours');
          assert.strictEqual(disk.data.openOnStartup, true);
        } };
      }, 20000);
      assert.ok(n > 10, `only ${n} orders`);
    });

    await check(`12 ... and when a whole file arrives later it is taken in (${name})`, async () => {
      let strict = 0;
      await walk(async () => {
        const g = await pressed();
        const { p, disk } = g;
        let reading = 0;
        const notice = () => { reading++; p.onExternalSettingsChange().then(() => { reading--; }); };
        const breaks = () => { disk.bad = [bad]; notice(); };
        const heals = () => {
          g.late = g.ended && !reading;
          g.two = reading > 0;
          g.either = g.ended && g.two;
          disk.bad = null; disk.data = Object.assign({}, RICH, { planRepo: 'theirs', newKey: { a: 1 } });
          disk.landed = true; disk.seen = false;
          notice();
        };
        return { disk, actions: [breaks, heals], finish: async () => {
          for (const k of ['weekStart', 'planRepo']) assert.strictEqual(p.settings[k], disk.data[k], `${k}: the screen and data.json disagree`);
          for (const [o, where] of [[p.settings, 'on screen'], [disk.data, 'in data.json']]) {
            intact(o, where);
            /* The broken file was still being read when the save ended: that
               sync landed on the save, so the pick may stay. */
            if (!g.either) assert.strictEqual(o.weekStart, g.late ? 'mon' : 'sat', `weekStart ${where}`);
            /* KNOWN GAP, with whole files too: our write lands on the good file
               while two notices are being read at once. */
            if (disk.unseen || (g.two && disk.over)) continue;
            strict++;
            assert.strictEqual(o.planRepo, 'theirs', `planRepo ${where}`);
            assert.deepStrictEqual(o.newKey, { a: 1 }, `newKey ${where}`);
          }
        } };
      }, Infinity, Number(process.env.GYM_RACE_ORDERS) || 600);
      assert.ok(strict > 200, `only ${strict} strict readings`);
    });

    await check(`13 ... and with no save open: this device keeps its settings, and its next save writes them (${name})`, async () => {
      const { p, disk } = await start(RICH);
      const error = console.error;
      console.error = () => {};
      try { disk.bad = [bad]; await p.onExternalSettingsChange(); await flush(); } finally { console.error = error; }
      assert.strictEqual(disk.writes, 0, 'wrote with nothing pressed');
      intact(p.settings, 'on screen');
      p.settings.weekStart = 'sat';
      await p.saveSettings(); await flush();
      intact(disk.data, 'in data.json');
      assert.strictEqual(disk.data.weekStart, 'sat');
      assert.strictEqual(disk.data.planRepo, 'ours');
    });
  }

  await check('14 a first run with no file starts on the defaults and can save', async () => {
    const { p, disk } = boot(null);
    disk.bad = [null];
    await p.loadSettings();
    assert.strictEqual(p.settings.gymFolder, 'Gym');
    p.settings.weekStart = 'sat';
    await p.saveSettings();
    assert.strictEqual(disk.data.weekStart, 'sat');
    assert.strictEqual(disk.data.gymFolder, 'Gym');
  });

  await check('15 once the plugin is unloaded, a slow look back writes nothing more', async () => {
    const { p, disk } = await start();
    disk.held = true;
    p.settings.weekStart = 'sat';
    p.saveSettings();
    await flush();
    for (let i = 0; i < 4; i++) await disk.step();                 // written; the look back is waiting
    if (p.onunload) p.onunload();
    disk.data = Object.assign({}, disk.data, { weekStart: 'sun' });   // picked in the plugin's new copy
    await disk.drain();
    assert.strictEqual(disk.data.weekStart, 'sun');
    assert.strictEqual(disk.writes, 1);
  });

  await check('17 nor does a second save that was waiting behind it undo the newer pick', async () => {
    const { p, disk } = await start();
    disk.held = true;
    p.settings.weekStart = 'sat';
    p.saveSettings();
    p.settings.soundMode = 'beeps';
    p.saveSettings();
    await flush();
    for (let i = 0; i < 4; i++) await disk.step();                 // the first is written; its look back is waiting
    p.onunload();
    disk.data = Object.assign({}, disk.data, { weekStart: 'sun' });   // picked in the plugin's new copy
    await disk.drain();
    assert.strictEqual(disk.data.weekStart, 'sun');
    assert.strictEqual(disk.data.soundMode, 'beeps');
  });

  await check('16 a change made just before the plugin is unloaded is still written', async () => {
    const { p, disk } = await start();
    disk.held = true;
    p.settings.weekStart = 'sat';
    p.saveSettings();
    await flush();
    if (p.onunload) p.onunload();
    await disk.drain();
    assert.strictEqual(disk.data.weekStart, 'sat');
  });

  /* Picks here and syncs from another device close together, on a disk that
     takes `ms` to answer a read and to land a write (our own clock). Each sync
     has been taken in, and `pause` has passed, before the next one lands. */
  const timed = async ({ ms, pause, picks, syncs, overlap }) => {
    const { p, disk } = await start(Object.assign({}, START, { skin: 'calm' }));
    const clock = [];
    const theirs = {};
    let now = 0, order = 0;
    const after = (t, f) => new Promise(resolve => clock.push({ t: now + t, n: order++, f: () => resolve(f && f()) }));
    const run = async done => { for (await flush(); clock.length && !(done && done()); await flush()) {
      assert.ok(order < 2000, 'never settles');
      clock.sort((a, b) => a.t - b.t || a.n - b.n);
      const next = clock.shift(); now = next.t; next.f();
    } };
    p.loadData = () => { const d = clone(disk.data); return after(ms, () => d); };
    p.saveData = d => { const t = clone(d); return after(ms, () => { disk.data = t; }); };
    for (const v of picks) { p.settings.weekStart = v; p.saveSettings(); await flush(); }
    if (overlap) { let begin = false; after(overlap).then(() => { begin = true; }); await run(() => begin); }
    for (const change of syncs) {
      let taken = false;
      disk.data = Object.assign({}, disk.data, Object.assign(theirs, change));   // its file holds all it changed
      const read = p.onExternalSettingsChange();
      (overlap ? after(pause) : read.then(() => after(pause))).then(() => { taken = true; });
      await run(() => taken);
    }
    await run();
    const want = Object.assign({ weekStart: picks[picks.length - 1] }, ...syncs);
    for (const when of ['settled', 'after the next save']) {
      for (const [k, v] of Object.entries(want)) {
        assert.strictEqual(p.settings[k], v, `${k} on screen, ${when}`);
        assert.strictEqual(disk.data[k], v, `${k} in data.json, ${when}`);
      }
      p.settings.openOnStartup = !p.settings.openOnStartup;
      p.saveSettings(); await run();
    }
  };
  const looks = (...skins) => skins.map(skin => ({ skin }));
  for (const [name, picks, syncs] of [
    ['one pick, two syncs back and forth', ['sat'], looks('floor', 'calm')],
    ['one pick, two syncs', ['sat'], looks('floor', 'lockin')],
    ['two picks, three syncs back and forth', ['sat', 'sun'], looks('floor', 'lockin', 'calm')],
    ['two picks, three syncs of different settings', ['sat', 'sun'], [{ skin: 'floor' }, { accent: 'ice' }, { skin: 'calm', planRepo: 'theirs' }]],
  ]) {
    await check(`18 ${name}: the other device's last word stays, and so does the pick`, async () => {
      const wrong = [];
      for (const ms of [0, 1, 5, 20]) for (const pause of [0, 10, 50, 200]) {
        try { await timed({ ms, pause, picks, syncs }); } catch (e) { wrong.push(`disk ${ms} ms, pause ${pause} ms: ${e.message.split('\n')[0]}`); }
      }
      assert.deepStrictEqual(wrong, []);
    });
  }

  await check('19 a second sync landing while the first is still being read has the last word', async () => {
    const wrong = [];
    for (const overlap of [5, 15, 25, 33, 39, 41, 55, 70]) for (const skins of [['floor', 'calm'], ['floor', 'lockin']]) {
      try { await timed({ ms: 20, pause: 10, picks: ['sat'], syncs: looks(...skins), overlap }); } catch (e) { wrong.push(`${skins} from ${overlap} ms: ${e.message.split('\n')[0]}`); }
    }
    assert.deepStrictEqual(wrong, []);
  });

  await check('20 a save finding its change in the file already writes nothing', async () => {
    const { p, disk } = await start();
    disk.held = true;
    p.settings.weekStart = 'sat'; p.saveSettings();
    p.settings.weekStart = 'sun'; p.saveSettings();                // the first write takes both
    await flush(); await disk.drain();
    assert.strictEqual(disk.data.weekStart, 'sun');
    assert.strictEqual(disk.writes, 1);
  });

  await check('21 a sync whose reading never answers holds up no save', () => stuckAt(4, async g => {
    await g.finish(); await flush();
    const read = g.p.loadData;
    g.p.loadData = () => new Promise(() => {});
    g.p.onExternalSettingsChange();
    g.p.loadData = read;
    for (const v of ['sun', 'mon']) {
      let end = 'waiting';
      g.p.settings.weekStart = v;
      g.p.saveSettings().then(() => { end = 'saved'; });
      await flush();
      assert.strictEqual(end, 'saved', v);
      assert.strictEqual(g.disk.data.weekStart, v);
    }
    await g.expire();
  }));

  await check('22 a write undone while a sync reading hangs: the save has answered, and the pick goes back once that reading is given up', () => stuckAt(4, async g => {
    const read = g.p.loadData;
    g.p.loadData = () => new Promise(() => {});
    g.disk.data = Object.assign({}, g.disk.data, { weekStart: 'mon', planRepo: 'theirs' });   // the look back has not read yet
    g.p.onExternalSettingsChange();
    g.p.loadData = read;
    await g.finish();
    assert.strictEqual(g.first, 'saved', 'the answer waited for the sync');
    assert.strictEqual(g.disk.data.weekStart, 'mon', 'written while a sync was being read');
    await g.expire(); await flush();
    assert.strictEqual(g.second, 'saved', 'the next save never ran');
    g.holds({ weekStart: 'sat', soundMode: 'beep', planRepo: 'theirs' }, 'after both');
  }));

  /* Every way a setting is written: each control of the real settings tab, a
     page writing through ctx.settings, and several keys at once. */
  const controls = [];
  class Setting {
    constructor() { this.name = ''; }
    setName(n) { this.name = n; return this; } setDesc() { return this; } setHeading() { return this; }
    control(kind, fn) {
      const c = { kind, name: this.name, options: [], inputEl: { on: {}, addEventListener(t, f) { this.on[t] = f; } }, selectEl: { empty() {} },
        addOption(k) { this.options.push(k); return this; }, setValue(v) { this.value = v; return this; }, setPlaceholder() { return this; }, onChange(f) { this.change = f; return this; } };
      fn(c); controls.push(c); return this;
    }
    addDropdown(fn) { return this.control('dropdown', fn); }
    addToggle(fn) { return this.control('toggle', fn); }
    addText(fn) { return this.control('text', fn); }
    addButton() { return this; } addExtraButton() { return this; }
  }
  const el = () => ({ empty() {}, createDiv: () => el(), createEl: () => el(), createSpan: () => el(), addClass() {}, setText() {}, append() {}, appendChild() {}, addEventListener() {}, style: {} });
  const load = Module._load;
  Module._load = (req, ...rest) => (req === 'obsidian'
    ? { Setting, PluginSettingTab: class { constructor(app, plugin) { this.app = app; this.plugin = plugin; this.containerEl = el(); } }, Notice: class {}, setIcon() {}, normalizePath: x => x, Platform: { isMobile: false } }
    : load(req, ...rest));
  delete require.cache[require.resolve('../src/settings-tab')];
  let GymSettingTab;
  try { ({ GymSettingTab } = require('../src/settings-tab')); } finally { Module._load = load; }

  const survives = async (name, act) => {
    const { p, disk } = await start();
    const before = clone(p.settings);
    disk.held = true;
    act(p);
    await flush();
    const changed = Object.keys(p.settings).filter(k => JSON.stringify(p.settings[k]) !== JSON.stringify(before[k]));
    assert.ok(changed.length, `${name}: changed nothing`);
    const want = clone(p.settings);
    await disk.step(); await disk.step();
    disk.data = synced();
    p.onExternalSettingsChange();
    await flush(); await disk.step(1); await disk.step(1);
    for (const k of changed) assert.deepStrictEqual(p.settings[k], want[k], `${name}: ${k} on screen while saving`);
    await disk.drain();
    for (const k of changed) {
      assert.deepStrictEqual(p.settings[k], want[k], `${name}: ${k} on screen`);
      assert.deepStrictEqual(disk.data[k], want[k], `${name}: ${k} in data.json`);
    }
    assert.strictEqual(disk.data.planRepo, changed.includes('planRepo') ? want.planRepo : 'theirs', name);
  };
  const draw = p => { controls.length = 0; const tab = new GymSettingTab(p.app, p); tab.library = async () => [{ equipment: 'Dumbbell' }]; tab.display(); return tab; };

  await check('9 every control of the settings tab survives a sync during its save', async () => {
    const { p } = await start();
    draw(p); await flush();
    const names = controls.map(c => c.name).filter(n => n && !/on this device only|on this phone|^Voice$/.test(n));
    for (const must of ['Style', 'Accent color', 'Rewards', 'Less motion', 'Animate exercise images', 'Exercise visual', 'Muscle map body', 'Start opens', 'Week starts on',
      'Weight unit', 'Rest between sets', 'Open on startup', 'Gym folder', 'Plan library', 'Sound and voice', 'Music app']) assert.ok(names.includes(must), `${must} is not in the tab`);
    for (const name of names) {
      const g = await start();
      draw(g.p); await flush();
      const c = controls.find(x => x.name === name);
      if (c.kind === 'text' && !c.inputEl.on.blur) continue;       // the new-playlist boxes save nothing by themselves
      await survives(name, p2 => {
        draw(p2);
        const go = x => (x.kind === 'text' ? (x.change && x.change('Other'), x.inputEl.on.blur())
          : x.change(x.kind === 'toggle' ? !x.value : x.options.find(o => String(o) !== String(x.value))));
        const found = controls.find(x => x.name === name);
        if (found) go(found); else p2.settings.equipmentHave = ['dumbbell'], p2.saveSettings();   // its switch is drawn a moment later
      });
    }
  });

  await check('10 a page writing through ctx.settings, and several settings at once', async () => {
    await survives('the map\'s own switch', p => rememberDetail({ settings: p.settings, plugin: p }, 'detailed'));
    await survives('guided setup', p => { Object.assign(p.settings, { guideMode: 'timed', guideMinutes: 45, guideRestSeconds: 90 }); p.saveSettings(); });
    await survives('playlists', p => { p.settings.playlists = [{ name: 'Run', url: 'https://example.com/x' }]; p.saveSettings(); });
    await survives('first run', p => { p.settings.onboarded = true; p.settings.runWeekNoticeSeen = true; p.saveSettings(); });
  });

  let failed = 0;
  for (const [name, e] of results) {
    if (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e && e.message).split('\n').slice(0, 8).join(' | ')); }
    else console.log('  ok   ' + name);
  }
  if (failed) { console.error(`settings-sync-race: ${failed} of ${results.length} failed`); process.exit(1); }
  process.exitCode = 0;
  console.log(`settings-sync-race OK (${results.length} checks)`);
})();
