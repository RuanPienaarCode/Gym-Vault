'use strict';
/* THE ONE WRITE (refinement 5c, Dec 2026). "Add to calendar" writes ONE file, only on the tap.

   Driven against the real writer (src/reminders-file.js) over the fake vault (tests/gym-fake-vault.js, which copies the
   write timing and the "File already exists" refusal of Obsidian 1.14).

     W1  one tap = exactly one vault write, at exactly `<gym folder>/Gym Vault reminders.ics`; nothing else is created,
         modified, trashed or written through the adapter. The gym folder is the configured one, never a hard-coded Gym.
     W2  a second tap overwrites ONLY that file (a modify of the same path); every other file is byte-for-byte what it was.
     W3  what lands on disk is the pure text (CRLF, one event per day).
     W4  the phone is asked to open THAT path (app.openWithDefaultApp). With no such route, or when it throws, the file is
         still written and the answer is 'saved', so the page can say "open it yourself" instead of losing the file.
     W5  a write that FAILS rejects with the host's error and leaves nothing behind: no other file, no half file.
     W6  nothing valid to write (no day, a bad time) throws BEFORE any write.
     W7  the path is stamped as the plugin's own write, before and after the write, so the watcher skips its events.
     W8  a file on disk the index has not caught up with is written through the adapter (create would refuse it), still
         one write; a file under another letter case is modified, not duplicated.
     W9  the .ics is never parsed as a workout or a plan: loadAll gives the same data with it as without it.
     W10 a folder in the way is refused, nothing written.
     W11 the page never writes to disk any other way: the writer is the only module of this feature that touches the vault. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadSrc, makeVault, makePlugin, makeRunner } = require('./gym-fake-vault');

const { addToCalendar, calendarPath } = loadSrc('reminders-file.js');
const { makeIo } = loadSrc('data.js');
const { buildIcs } = loadSrc('reminders.js');

const NOW = new Date(2026, 11, 8, 12, 30, 0);
const OPTS = { time: '18:00', days: ['mon', 'wed', 'thu'], now: NOW };
const PATH = 'Gym/Gym Vault reminders.ics';

const withApp = (plugin, extra) => { Object.assign(plugin.app, extra); return plugin; };
const snapshot = v => JSON.stringify([...v._disk.entries()].sort());

const { check, run } = makeRunner();

check('W1 one tap = exactly one write, at exactly <gym folder>/Gym Vault reminders.ics', async () => {
  const v = makeVault([['Gym/Profile.md', '---\nname: X\n---\n']]);
  const plugin = withApp(makePlugin(v), { openWithDefaultApp() {} });
  await addToCalendar(plugin, OPTS);
  assert.deepStrictEqual(v._log, [['create', PATH]]);
  assert.strictEqual(calendarPath(plugin), PATH);
});

check('W1 the gym folder is the configured one: Health/Training, never a hard-coded Gym', async () => {
  const v = makeVault([['Health/Training/Profile.md', 'x']]);
  const plugin = withApp(makePlugin(v, { gymFolder: 'Health/Training' }), { openWithDefaultApp() {} });
  await addToCalendar(plugin, OPTS);
  assert.deepStrictEqual(v._log, [['create', 'Health/Training/Gym Vault reminders.ics']]);
  assert.ok(![...v._disk.keys()].some(k => k.startsWith('Gym/')), 'nothing under Gym/');
});

check('W2 a second tap overwrites only that file; every other file is untouched', async () => {
  const v = makeVault([['Gym/Profile.md', 'p'], ['Gym/Workouts/2026-12-01.md', 'w'], ['Gym/Plans/Main.md', 'plan']]);
  const plugin = withApp(makePlugin(v), { openWithDefaultApp() {} });
  await addToCalendar(plugin, OPTS);
  const before = new Map(v._disk);
  v._log.length = 0;
  await addToCalendar(plugin, Object.assign({}, OPTS, { time: '06:45', days: ['tue'] }));
  assert.deepStrictEqual(v._log, [['process', PATH]]);
  for (const [k, text] of before) if (k !== PATH) assert.strictEqual(v._disk.get(k), text, `${k} changed`);
  assert.strictEqual(v._disk.size, before.size, 'no new file');
  assert.ok(v._disk.get(PATH).indexOf('DTSTART:20261208T064500') > 0, 'the file now holds the new time');
  assert.ok(v._disk.get(PATH).indexOf('BYDAY=MO') < 0);
});

check('W3 what lands on disk is the pure text', async () => {
  const v = makeVault([]);
  await addToCalendar(withApp(makePlugin(v), { openWithDefaultApp() {} }), OPTS);
  assert.strictEqual(v._disk.get(PATH), buildIcs(OPTS));
  assert.ok(v._disk.get(PATH).endsWith('\r\n'));
  assert.strictEqual((v._disk.get(PATH).match(/BEGIN:VEVENT/g) || []).length, 3);
});

check('W4 the phone is asked to open that path', async () => {
  const v = makeVault([]);
  const asked = [];
  const r = await addToCalendar(withApp(makePlugin(v), { openWithDefaultApp: p => { asked.push(p); } }), OPTS);
  assert.deepStrictEqual(asked, [PATH]);
  assert.strictEqual(r.how, 'opened');
  assert.strictEqual(r.path, PATH);
});

check('W4 an async open that resolves is "opened"; the file was written BEFORE it was asked to open', async () => {
  const v = makeVault([]);
  let seenOnDisk = null;
  const r = await addToCalendar(withApp(makePlugin(v), { openWithDefaultApp: async p => { seenOnDisk = v._disk.has(p); } }), OPTS);
  assert.strictEqual(seenOnDisk, true);
  assert.strictEqual(r.how, 'opened');
});

check('W4 no open route: the file is written and the answer is "saved"', async () => {
  const v = makeVault([]);
  const r = await addToCalendar(makePlugin(v), OPTS); // makePlugin's app has no openWithDefaultApp
  assert.strictEqual(r.how, 'saved');
  assert.ok(v._disk.has(PATH));
});

check('W4 an open that throws (sync or rejected): the file stays written, the answer is "saved", nothing is thrown', async () => {
  for (const open of [() => { throw new Error('no app'); }, () => Promise.reject(new Error('no app'))]) {
    const v = makeVault([]);
    const r = await addToCalendar(withApp(makePlugin(v), { openWithDefaultApp: open }), OPTS);
    assert.strictEqual(r.how, 'saved');
    assert.ok(v._disk.has(PATH));
    assert.deepStrictEqual(v._log, [['create', PATH]]);
  }
});

check('W5 a failed write rejects and leaves nothing behind (create refused)', async () => {
  const v = makeVault([['Gym/Profile.md', 'p']]);
  const was = snapshot(v);
  v.create = async p => { v._log.push(['create-attempt', p]); throw new Error('disk full'); };
  const plugin = withApp(makePlugin(v), { openWithDefaultApp() { throw new Error('must not open a file that was not written'); } });
  await assert.rejects(() => addToCalendar(plugin, OPTS), /disk full/);
  assert.strictEqual(snapshot(v), was, 'the vault is exactly as it was');
  assert.deepStrictEqual(v._log, [['create-attempt', PATH]], 'one attempt, at the one path');
});

check('W5 a failed overwrite (process refused) leaves the OLD file as it was', async () => {
  const v = makeVault([['Gym/Gym Vault reminders.ics', 'OLD']]);
  v.process = async f => { v._log.push(['process-attempt', f.path]); throw new Error('read only'); };
  await assert.rejects(() => addToCalendar(makePlugin(v), OPTS), /read only/);
  assert.strictEqual(v._disk.get(PATH), 'OLD');
  assert.deepStrictEqual(v._log, [['process-attempt', PATH]]);
});

check('W5 the host not opening is not a failed write: the file is there and one write was made', async () => {
  const v = makeVault([]);
  await addToCalendar(makePlugin(v), OPTS);
  assert.strictEqual(v._log.length, 1);
});

check('W6 nothing valid to write throws before any write', async () => {
  const v = makeVault([['Gym/Profile.md', 'p']]);
  const was = snapshot(v);
  await assert.rejects(() => addToCalendar(makePlugin(v), { time: '18:00', days: [], now: NOW }), /day/i);
  await assert.rejects(() => addToCalendar(makePlugin(v), { time: 'late', days: ['mon'], now: NOW }), /time/i);
  assert.deepStrictEqual(v._log, []);
  assert.strictEqual(snapshot(v), was);
});

check('W7 the path is stamped as an own write, before and after the write', async () => {
  const v = makeVault([]);
  const plugin = withApp(makePlugin(v), { openWithDefaultApp() {} });
  plugin._ownWrites = new Map();
  const seen = [];
  const create = v.create.bind(v);
  v.create = async (p, t) => { seen.push(plugin._ownWrites.has(p)); await create(p, t); };
  const t0 = Date.now();
  await addToCalendar(plugin, OPTS);
  assert.deepStrictEqual(seen, [true], 'stamped before the vault saw the write');
  assert.ok(plugin._ownWrites.has(PATH));
  assert.ok(plugin._ownWrites.get(PATH) >= t0);
  assert.deepStrictEqual([...plugin._ownWrites.keys()], [PATH], 'only this path is stamped');
});

check('W8 a file on disk the index has not caught up with is written through the adapter, in one write', async () => {
  const v = makeVault([], { unindexed: [[PATH, 'OLD']] });
  await addToCalendar(makePlugin(v), OPTS);
  assert.deepStrictEqual(v._log, [['adapter-write', PATH]]);
  assert.strictEqual(v._disk.get(PATH), buildIcs(OPTS));
});

check('W8 the same file under another letter case is modified, never duplicated', async () => {
  const v = makeVault([['Gym/gym vault REMINDERS.ics', 'OLD']]);
  await addToCalendar(makePlugin(v), OPTS);
  assert.deepStrictEqual(v._log, [['process', 'Gym/gym vault REMINDERS.ics']]);
  assert.strictEqual(v._disk.size, 1);
});

check('W9 the .ics is never parsed as a workout or a plan: the loaded data is identical with it', async () => {
  const v = makeVault([]);
  const plugin = makePlugin(v);
  await makeIo(plugin).scaffold();
  const strip = d => JSON.stringify({ w: d.workouts.length, p: d.plans.map(x => x.name), e: d.exercises.length, g: d.goals.length, u: d.unreadable, present: d.present, wn: d.workouts.map(x => x.name) });
  const before = await makeIo(plugin).loadAll();
  await addToCalendar(withApp(plugin, { openWithDefaultApp() {} }), OPTS);
  assert.ok(v._disk.has(PATH));
  const after = await makeIo(plugin).loadAll();
  assert.strictEqual(strip(after), strip(before));
  assert.strictEqual(after.unreadable, 0);
  assert.ok(!after.workouts.some(w => /ics|reminders/i.test(w.name)) && !after.plans.some(p => /reminders/i.test(p.name)));
  assert.ok(!after.exercises.some(e => /reminders/i.test(e.name)));
});

check('W10 a folder in the way is refused and nothing is written', async () => {
  const v = makeVault([]);
  v.createFolder(PATH);
  await new Promise(r => setImmediate(r));
  const was = snapshot(v);
  v._log.length = 0;
  await assert.rejects(() => addToCalendar(makePlugin(v), OPTS), /folder/i);
  assert.deepStrictEqual(v._log, []);
  assert.strictEqual(snapshot(v), was);
});

check('W11 only the writer touches the vault: no other reminders module calls a vault write or Node API', () => {
  const src = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const f of ['reminders.js', 'reminders-store.js', 'page-reminders.js']) {
    const s = src(f);
    assert.ok(!/\bvault\.(create|modify|process|createBinary|modifyBinary|trash|createFolder|rename|delete)\b|adapter\.|fileManager|\bio\.(save|write|append|set|create|delete|rename)\w*/.test(s), `${f} writes to the vault`);
    assert.ok(!/require\('(fs|path|os|child_process|electron)'\)/.test(s), `${f} uses a Node API`);
    assert.ok(!/saveData|saveSettings/.test(s), `${f} writes data.json`);
  }
  /* the writer may write its one vault file, but never data.json or the settings object */
  const w = src('reminders-file.js');
  assert.ok(!/saveData|saveSettings|settings\.\w+\s*=[^=]/.test(w), 'reminders-file.js writes data.json or the settings object');
  assert.ok(!/require\('(fs|path|os|child_process|electron)'\)/.test(w), 'reminders-file.js uses a Node API');
});

run('reminders-write');
