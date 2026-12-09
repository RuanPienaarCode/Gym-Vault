'use strict';
/* REMINDERS ARE PERSONAL TO ONE PHONE (refinement 5c, Dec 2026).

   Two people share this vault and its data.json. The reminder time, the days, "added on", the nudge switch, N and
   "hidden on" live in Obsidian's per-vault LOCAL storage (src/reminders-store.js, the pattern of src/device-look.js).

     S1  defaults: 18:00, no days, nothing added, nudge off, N = 3, nothing hidden.
     S2  it round-trips through the host's per-vault storage under ITS OWN key (not the look's, not the folder's).
     S3  no host storage: falls back to window.localStorage scoped by vault, so two vaults on one device never share.
     S4  junk is cleaned field by field: a bad time, an unknown day, N out of range, a bad date, a half-formed "added".
     S5  a patch merges; unknown keys do not survive.
     S6  NEVER data.json: saving a reminder setting does not call saveData / saveSettings and the settings object is
         unchanged (deep-equal to a copy taken before). Proved against the real page.
     S7  the store module never mentions plugin.settings or saveData. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { REMINDERS_KEY, DEFAULTS, cleanSettings, makeRemindersStore } = require('../src/reminders-store');
const { LOOK_KEY, FOLDER_KEY } = require('../src/device-look');

let failed = 0;
const queue = [];
const check = (name, fn) => queue.push([name, fn]);

const hostApp = () => {
  const mem = new Map();
  return { mem, saveLocalStorage: (k, v) => { if (v === null) mem.delete(k); else mem.set(k, JSON.parse(JSON.stringify(v))); }, loadLocalStorage: k => (mem.has(k) ? mem.get(k) : null) };
};

check('S1 defaults', () => {
  const s = makeRemindersStore(hostApp()).get();
  assert.deepStrictEqual(s, { time: '18:00', days: [], added: null, nudgeOn: false, nudgeAfter: 3, nudgeHiddenOn: '' });
  assert.deepStrictEqual(cleanSettings(null), s);
  assert.deepStrictEqual(cleanSettings('junk'), s);
  assert.deepStrictEqual(DEFAULTS.days, []);
});

check('S2 round-trips through the host storage under its own key', () => {
  const app = hostApp();
  const st = makeRemindersStore(app);
  st.set({ time: '06:45', days: ['wed', 'mon'], nudgeOn: true, nudgeAfter: 5, nudgeHiddenOn: '2026-12-08' });
  assert.ok(app.mem.has(REMINDERS_KEY));
  assert.notStrictEqual(REMINDERS_KEY, LOOK_KEY);
  assert.notStrictEqual(REMINDERS_KEY, FOLDER_KEY);
  assert.strictEqual(app.mem.size, 1, 'one key, nothing else written');
  const again = makeRemindersStore(app).get();
  assert.deepStrictEqual(again, { time: '06:45', days: ['mon', 'wed'], added: null, nudgeOn: true, nudgeAfter: 5, nudgeHiddenOn: '2026-12-08' });
});

check('S3 no host storage: window.localStorage scoped by vault', () => {
  const ls = new Map();
  global.window = { localStorage: { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) } };
  try {
    const a = { vault: { getName: () => 'Pienaar' } };
    const b = { vault: { getName: () => 'Susan' } };
    makeRemindersStore(a).set({ time: '07:00', days: ['sat'] });
    assert.deepStrictEqual(makeRemindersStore(a).get().days, ['sat']);
    assert.deepStrictEqual(makeRemindersStore(b).get().days, [], 'another vault on the same device has its own');
    assert.ok([...ls.keys()].every(k => k.indexOf(REMINDERS_KEY) > 0), 'keys are vault-prefixed');
  } finally { delete global.window; }
});

check('S4 junk is cleaned field by field', () => {
  const s = cleanSettings({ time: '7pm', days: ['mon', 'funday', 'mon', 'sun'], nudgeOn: 'yes', nudgeAfter: 99, nudgeHiddenOn: 'yesterday', added: { date: 'x' } });
  assert.deepStrictEqual(s, { time: '18:00', days: ['mon', 'sun'], added: null, nudgeOn: false, nudgeAfter: 14, nudgeHiddenOn: '' });
  assert.strictEqual(cleanSettings({ nudgeAfter: 0 }).nudgeAfter, 1);
  assert.strictEqual(cleanSettings({ nudgeAfter: 'abc' }).nudgeAfter, 3);
  assert.strictEqual(cleanSettings({ time: '24:00' }).time, '18:00');
  assert.strictEqual(cleanSettings({ time: '00:00' }).time, '00:00');
  const good = { date: '2026-12-08', time: '12:30', days: ['thu', 'mon'], at: '18:00', how: 'saved' };
  assert.deepStrictEqual(cleanSettings({ added: good }).added, { date: '2026-12-08', time: '12:30', days: ['mon', 'thu'], at: '18:00', how: 'saved' });
  assert.strictEqual(cleanSettings({ added: Object.assign({}, good, { days: [] }) }).added, null, 'an added with no days is no added');
  assert.strictEqual(cleanSettings({ added: Object.assign({}, good, { at: '6pm' }) }).added, null);
  assert.strictEqual(cleanSettings({ added: Object.assign({}, good, { how: 'weird' }) }).added.how, 'opened');
});

check('S5 a patch merges over what is stored and unknown keys do not survive', () => {
  const app = hostApp();
  const st = makeRemindersStore(app);
  st.set({ days: ['mon'] });
  st.set({ time: '05:30', secretFlag: true });
  const s = st.get();
  assert.deepStrictEqual(s.days, ['mon']);
  assert.strictEqual(s.time, '05:30');
  assert.strictEqual(s.secretFlag, undefined);
  assert.strictEqual(app.mem.get(REMINDERS_KEY).secretFlag, undefined);
});

check('S7 the store module never names the plugin settings or saveData', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'reminders-store.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/saveData|saveSettings|plugin\.settings|loadData/.test(src));
});

(async () => {
  for (const [name, fn] of queue) {
    try { await fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
  }
  if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
  console.log('reminders-device-store: all checks passed');
})();
