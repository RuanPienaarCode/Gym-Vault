'use strict';
/* Audit 5 Dec 2026, data lane — #4 (settings-tab half) and #14.

   #4  settings-tab.js calls makeIo(plugin) for "Download images" and "Refresh
       media": an io of its own, with its own per-path save queue, so its writes
       were not serialised with the view's io. The queue now lives on the plugin
       (plugin._ioQueues): every io for one plugin waits on the same one.
   #14 One "next free numbered name" rule. saveExport, savePhoto and the
       exercise photo saver all go through data.js createNumberedAt (index AND
       disk, a failed create moves on, never overwrites) — a name that is only on
       disk (a fresh iCloud sync) used to throw "File already exists." for a
       photo and for an export.
   Everything is synthetic. */
const assert = require('node:assert');
const { loadSrc, makeVault, makePlugin, makeRunner } = require('./gym-fake-vault');

const { makeIo } = loadSrc('data.js');
const photo = loadSrc('exercise-photo.js');
const { todayISO } = require('../src/dates');
const { check, run } = makeRunner();

const P = 'Gym/Workouts/2026-11-20 Upper.md';
const NOTE = '---\ndate: 2026-11-20\nplan: Lunch\nday: Upper\n---\n\n| Exercise | Set | Reps | Weight (kg) | Time (s) | Note |\n|---|---|---|---|---|---|\n| Bench | 1 | 8 | 60 |  |  |\n';

check('#4 two ios made for one plugin save one note one at a time', async () => {
  const v = makeVault([[P, NOTE]], { delay: 5 });
  const plugin = makePlugin(v);
  const a = makeIo(plugin), b = makeIo(plugin);   // the view's io and the settings tab's
  await a.loadAll();
  const file = v.getFileByPath(P);
  const session = reps => ({ date: '2026-11-20', plan: 'Lunch', day: 'Upper', duration_min: 30, rows: [{ exercise: 'Bench', set: 1, reps, weight_kg: 60 }] });
  await Promise.all([a.updateWorkout(file, session(9)), b.updateWorkout(file, session(10)), a.updateWorkout(file, session(11)), b.updateWorkout(file, session(12))]);
  assert.deepStrictEqual(v.overlaps, [], `saves of one note overlapped in vault.process: ${v.overlaps.length}`);
  assert.ok(/\| 12 \|/.test(v._disk.get(P)), 'the saves did not land in the order they were made');
});

check('#4 the queue is per plugin: another plugin object does not wait on it', async () => {
  const v = makeVault([[P, NOTE]]);
  const p1 = makePlugin(v), p2 = makePlugin(v);
  makeIo(p1); makeIo(p2);
  assert.ok(p1._ioQueues instanceof Map && p2._ioQueues instanceof Map);
  assert.notStrictEqual(p1._ioQueues, p2._ioQueues);
  assert.strictEqual(makeIo(p1) && p1._ioQueues, p1._ioQueues);
});

check('#14 saveExport: a name that is only on disk (not indexed yet) moves on to " 2"', async () => {
  const d = todayISO();
  const first = `Gym/Exports/${d} gym summary.md`;
  const v = makeVault([], { unindexed: [[first, 'from the other phone']] });
  const out = await makeIo(makePlugin(v)).saveExport('mine', 'summary', 'md');
  assert.strictEqual(out, `Gym/Exports/${d} gym summary 2.md`);
  assert.strictEqual(v._disk.get(first), 'from the other phone');
  assert.strictEqual(v._disk.get(out), 'mine');
});

check('#14 savePhoto: names are <date>.<ext>, <date> 2.<ext>; an on-disk-only name is skipped', async () => {
  const v = makeVault([], { unindexed: [['Gym/Progress Photos/standing/2026-01-01.jpg', 'theirs']] });
  const io = makeIo(makePlugin(v));
  const a = await io.savePhoto('standing', '2026-01-01', new ArrayBuffer(2), 'jpg');
  const b = await io.savePhoto('standing', '2026-01-01', new ArrayBuffer(3), 'JPG');
  assert.strictEqual(a, 'Gym/Progress Photos/standing/2026-01-01 2.jpg');
  assert.strictEqual(b, 'Gym/Progress Photos/standing/2026-01-01 3.jpg');
  assert.strictEqual(v._disk.get('Gym/Progress Photos/standing/2026-01-01.jpg'), 'theirs');
});

check('#14 the exercise photo saver skips an on-disk-only name and records each write as the app\'s own', async () => {
  const taken = 'Gym/Attachments/Pull-ups/Pull-ups 2026-11-25.jpg';
  const v = makeVault([], { unindexed: [[taken, 'theirs']] });
  const stamps = [];
  const p = await photo.saveExercisePhoto({ vault: v }, { gymFolder: 'Gym', exercise: 'Pull-ups', bytes: new ArrayBuffer(2), dateISO: '2026-11-25', onWrite: x => stamps.push(x) });
  assert.strictEqual(p, 'Gym/Attachments/Pull-ups/Pull-ups 2026-11-25 2.jpg');
  assert.strictEqual(v._disk.get(taken), 'theirs');
  assert.ok(stamps.filter(x => x === p).length >= 2, 'the write must be recorded before and after');
});

check('#14 exercise-photo has no copy of the file helpers; markOwnWrite is data.js\'s and sets no _lastWrite', async () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'src', 'exercise-photo.js'), 'utf8');
  assert.ok(!/function (existingAt|ensureFolder)\b/.test(src), 'exercise-photo still carries its own copy of a file helper');
  assert.ok(!/_lastWrite/.test(src));
  const plugin = {};
  photo.markOwnWrite(plugin, 'Gym/x.jpg');
  assert.ok(plugin._ownWrites instanceof Map && plugin._ownWrites.has('Gym/x.jpg'));
  assert.strictEqual(plugin._lastWrite, undefined);
  photo.markOwnWrite(null, 'x');   // never throws
});

run('audit-1205 data shared queue');
