'use strict';
/* Audit 5 Dec 2026, data lane — #13 and #15, both in io.updateWorkout.

   #13 The Edit form is filled from the workout table as it was when Edit
       opened. updateWorkout replaced the whole table with no staleness check,
       so a note another phone changed since was overwritten by the form's copy.
       When the caller passes `session.baseRows` (those rows, as tableByHeader
       loaded them) the note's CURRENT table is compared with them on the
       WORKOUT_COLUMNS keys (trimmed text; row count and order matter); a note
       that differs is left alone and updateWorkout throws
       `"<basename>" changed outside the app — reopen it and make your edit
       again.` Without baseRows the old behaviour stands.
   #15 `date` was written unconditionally, so `date: 2026-11-20T09:30` became
       `2026-11-20` on an edit that did not change the day. It is now written
       only when the day changed (stats.workoutDate is the rule for "the day").
   Everything is synthetic. */
const assert = require('node:assert');
const { loadSrc, makeVault, makePlugin, makeRunner } = require('./gym-fake-vault');

const { makeIo, tableByHeader } = loadSrc('data.js');
const { parseFrontmatter } = loadSrc('markdown.js');
const { WORKOUT_COLUMNS } = loadSrc('constants.js');
const { check, run } = makeRunner();

const P = 'Gym/Workouts/2026-11-20 Upper.md';
const note = (date = '2026-11-20', extraRow = '') => [
  '---', `date: ${date}`, 'plan: Lunch', 'day: Upper', 'duration_min: 30', '---', '',
  'Felt strong.', '',
  '| Exercise | Set | Reps | Weight (kg) | Time (s) | Note | Distance (km) | Mine |',
  '|---|---|---|---|---|---|---|---|',
  '| Bench | 1 | 8 | 60 |  |  |  | a |',
  '| Bench | 2 | 8 | 60 |  |  |  | b |' + extraRow,
  '', 'After the table.', '',
].join('\n');

const rig = async text => {
  const v = makeVault([[P, text || note()]], { delay: 2 });
  const plugin = makePlugin(v);
  const io = makeIo(plugin);
  await io.loadAll();
  const file = v.getFileByPath(P);
  /* what the Edit form was opened with */
  const baseRows = tableByHeader(parseFrontmatter(v._disk.get(P)).body, WORKOUT_COLUMNS);
  const session = (extra = {}) => ({
    date: '2026-11-20', plan: 'Lunch', day: 'Upper', duration_min: 30,
    rows: baseRows.map((r, i) => (i === 1 ? { ...r, reps: '10' } : r)),
    baseRows,
    ...extra,
  });
  return { v, io, file, baseRows, session };
};
const MSG = '"2026-11-20 Upper" changed outside the app — reopen it and make your edit again.';
const repsOnDisk = v => tableByHeader(parseFrontmatter(v._disk.get(P)).body, WORKOUT_COLUMNS).map(r => r.reps);

/* ---------------------------------------------------------------- #13 */
check('#13 baseRows equal to the current table: the edit is written', async () => {
  const { v, io, file, session } = await rig();
  await io.updateWorkout(file, session());
  assert.deepStrictEqual(repsOnDisk(v), ['8', '10']);
});

check('#13 a row changed outside the app since Edit opened: nothing is written, the error says so', async () => {
  const { v, io, file, session } = await rig();
  const outside = note().replace('| Bench | 1 | 8 | 60 |', '| Bench | 1 | 12 | 60 |');
  v.externalWrite(P, outside);
  await assert.rejects(() => io.updateWorkout(file, session()), e => { assert.strictEqual(e.message, MSG); return true; });
  assert.strictEqual(v._disk.get(P), outside, 'the note was changed although it was stale');
});

check('#13 a row added, a row removed and rows reordered all count as changed', async () => {
  const added = note('2026-11-20', '\n| Squat | 1 | 5 | 100 |  |  |  | c |');
  const removed = note().replace('| Bench | 2 | 8 | 60 |  |  |  | b |\n', '');
  const swapped = note().replace('| Bench | 1 | 8 | 60 |  |  |  | a |\n| Bench | 2 | 8 | 60 |  |  |  | b |', '| Bench | 2 | 8 | 60 |  |  |  | b |\n| Bench | 1 | 8 | 60 |  |  |  | a |');
  for (const [what, outside] of [['added', added], ['removed', removed], ['swapped', swapped]]) {
    const { v, io, file, session } = await rig();
    v.externalWrite(P, outside);
    await assert.rejects(() => io.updateWorkout(file, session()), e => e.message === MSG, what);
    assert.strictEqual(v._disk.get(P), outside, `${what}: the note was written`);
  }
});

check('#13 only the WORKOUT_COLUMNS are compared: the user\'s own column and cell padding do not make it stale', async () => {
  const { v, io, file, session } = await rig();
  v.externalWrite(P, note().replace('| a |', '| changed mine |').replace('| Bench | 2 | 8 | 60 |', '|  Bench  | 2 |  8 | 60 |'));
  await io.updateWorkout(file, session());
  assert.deepStrictEqual(repsOnDisk(v), ['8', '10']);
});

check('#13 no baseRows: the old behaviour (the whole table is replaced) stands', async () => {
  const { v, io, file, session } = await rig();
  v.externalWrite(P, note().replace('| Bench | 1 | 8 | 60 |', '| Bench | 1 | 12 | 60 |'));
  await io.updateWorkout(file, session({ baseRows: undefined }));
  assert.deepStrictEqual(repsOnDisk(v), ['8', '10']);
});

/* ---------------------------------------------------------------- #15 */
check('#15 an edit that keeps the day leaves `date: 2026-11-20T09:30` as it is', async () => {
  const { v, io, file, session } = await rig(note('2026-11-20T09:30'));
  await io.updateWorkout(file, session({ date: '2026-11-20' }));
  const text = v._disk.get(P);
  assert.ok(/^date: "?2026-11-20T09:30"?$/m.test(text), `the date text was rewritten:\n${text}`);
  assert.deepStrictEqual(repsOnDisk(v), ['8', '10'], 'the edit itself must still land');
});

check('#15 an edit that changes the day writes the new date', async () => {
  const { v, io, file, session } = await rig(note('2026-11-20T09:30'));
  await io.updateWorkout(file, session({ date: '2026-11-19' }));
  assert.strictEqual(String(parseFrontmatter(v._disk.get(P)).fm.date), '2026-11-19');
});

check('#15 a note with no readable date gets the session date', async () => {
  const { v, io, file, session } = await rig(note('sometime'));
  await io.updateWorkout(file, session({ date: '2026-11-20' }));
  assert.strictEqual(String(parseFrontmatter(v._disk.get(P)).fm.date), '2026-11-20');
});

run('audit-1205 data update-workout');
