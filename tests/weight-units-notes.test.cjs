'use strict';
/* ISSUE #29: KILOGRAMS OR POUNDS, THE NOTES.

   The unit is written into every session note, in the weight column's header.
   So: a new note takes the chosen unit's header; an old note reads back exactly
   as before; a `Weight (lb)` note reads back into the same `weight_kg` key (the
   key is a name), converted when the setting is the other unit, with the note's own
   cells kept beside them (units.ownRows); and an in-app edit starts from those and keeps the
   note's OWN header, so editing an old kg note while set to pounds never
   relabels it. No saved note is rewritten by the setting itself. The Body Log
   is untouched: body weight stays in kg. Everything is synthetic. */
const assert = require('node:assert');
const { loadSrc, makeVault, makePlugin, makeRunner } = require('./gym-fake-vault');

const { makeIo } = loadSrc('data.js');
const { BODY_COLUMNS } = loadSrc('constants.js');
const { ownRows } = loadSrc('units.js');
const { check, run } = makeRunner();

const KG_HEAD = '| Exercise | Set | Reps | Weight (kg) | Time (s) | Note | Distance (km) |';
const LB_HEAD = '| Exercise | Set | Reps | Weight (lb) | Time (s) | Note | Distance (km) |';
const rows = [{ exercise: 'Bench', set: '1', reps: '8', weight_kg: '100' }];
const session = { date: '2026-12-13', plan: 'Lunch', day: 'Upper', duration_min: 30, rows };

const rig = async (files = [], settings = {}) => {
  const v = makeVault(files, { delay: 1 });
  const plugin = makePlugin(v, settings);
  const io = makeIo(plugin);
  return { v, io, plugin };
};

check('kg (the default): a new session note is written exactly as before', async () => {
  const { v, io } = await rig();
  const p = await io.saveWorkout(session);
  const text = v._disk.get(p);
  assert.ok(text.includes(KG_HEAD + '\n'), text);
  assert.ok(text.includes('| Bench | 1 | 8 | 100 |'), text);
});

check('lb: a new session note says Weight (lb), and the number is the one typed', async () => {
  const { v, io } = await rig([], { weightUnit: 'lb' });
  const p = await io.saveWorkout(session);
  const text = v._disk.get(p);
  assert.ok(text.includes(LB_HEAD + '\n'), text);
  assert.ok(text.includes('| Bench | 1 | 8 | 100 |'), 'the number was converted');
});

check('a Weight (lb) note reads back into weight_kg in the unit of the setting, its own cells kept, with no extra column', async () => {
  const P = 'Gym/Workouts/2026-12-13 Upper.md';
  const text = `---\ndate: 2026-12-13\n---\n\n${LB_HEAD}\n|---|---|---|---|---|---|---|\n| Bench | 1 | 8 | 135 |  |  |  |\n`;
  for (const unit of ['kg', 'lb']) {
    const { io } = await rig([[P, text]], { weightUnit: unit });
    const w = (await io.loadAll()).workouts.find(x => x.file.path === P);
    assert.strictEqual(w.rows[0].weight_kg, unit === 'lb' ? '135' : '61.2', `setting ${unit}`);
    assert.strictEqual(ownRows(w)[0].weight_kg, '135', `setting ${unit}: the note's own cell`);
    assert.strictEqual(w.weightUnit, 'lb');
    assert.ok(!w.rows[0][Symbol.for('gv.rowExtra')] && !Object.getOwnPropertySymbols(w.rows[0]).length, 'the lb column was read as a column of the user\'s own');
  }
});

check('a hand-made table with Weight (lb) moved to another place is still read by its header', async () => {
  const P = 'Gym/Workouts/2026-12-12 Legs.md';
  const text = '---\ndate: 2026-12-12\n---\n\n| Exercise | Weight (lb) | Reps |\n|---|---|---|\n| Squat | 225 | 5 |\n';
  const { io } = await rig([[P, text]], { weightUnit: 'lb' });
  const w = (await io.loadAll()).workouts.find(x => x.file.path === P);
  assert.strictEqual(w.rows[0].weight_kg, '225');
  assert.strictEqual(w.rows[0].reps, '5');
});

check('editing an OLD kg note while set to lb keeps Weight (kg): the setting never relabels a saved note', async () => {
  const P = 'Gym/Workouts/2026-11-20 Upper.md';
  const text = `---\ndate: 2026-11-20\nplan: Lunch\nday: Upper\nduration_min: 30\n---\n\n${KG_HEAD}\n|---|---|---|---|---|---|---|\n| Bench | 1 | 8 | 60 |  |  |  |\n`;
  const { v, io } = await rig([[P, text]], { weightUnit: 'lb' });
  const w = (await io.loadAll()).workouts.find(x => x.file.path === P);
  await io.updateWorkout(w.file, { date: '2026-11-20', plan: 'Lunch', day: 'Upper', duration_min: 30, rows: ownRows(w).map(r => ({ ...r, reps: '10' })) });
  const out = v._disk.get(P);
  assert.ok(out.includes(KG_HEAD), out);
  assert.ok(!out.includes('Weight (lb)'), out);
  assert.ok(out.includes('| Bench | 1 | 10 | 60 |'), out);
});

check('editing an lb note while set back to kg keeps Weight (lb)', async () => {
  const P = 'Gym/Workouts/2026-12-13 Upper.md';
  const text = `---\ndate: 2026-12-13\nplan: Lunch\nday: Upper\nduration_min: 30\n---\n\n${LB_HEAD}\n|---|---|---|---|---|---|---|\n| Bench | 1 | 8 | 135 |  |  |  |\n`;
  const { v, io } = await rig([[P, text]], { weightUnit: 'kg' });
  const w = (await io.loadAll()).workouts.find(x => x.file.path === P);
  await io.updateWorkout(w.file, { date: '2026-12-13', plan: 'Lunch', day: 'Upper', duration_min: 30, rows: ownRows(w) });
  const out = v._disk.get(P);
  assert.ok(out.includes(LB_HEAD), out);
  assert.ok(out.includes('| Bench | 1 | 8 | 135 |'), out);
});

check('an edit of a note with no table yet takes the setting\'s header', async () => {
  const P = 'Gym/Workouts/2026-12-11 Pull.md';
  const text = '---\ndate: 2026-12-11\nplan: Lunch\nday: Pull\nduration_min: 20\n---\n';
  const { v, io } = await rig([[P, text]], { weightUnit: 'lb' });
  const w = (await io.loadAll()).workouts.find(x => x.file.path === P);
  await io.updateWorkout(w.file, { date: '2026-12-11', plan: 'Lunch', day: 'Pull', duration_min: 20, rows });
  assert.ok(v._disk.get(P).includes(LB_HEAD), v._disk.get(P));
});

check('the Body Log is untouched by the setting: its weight column stays Weight (kg)', async () => {
  const { v, io } = await rig([], { weightUnit: 'lb' });
  await io.appendBodyRow({ date: '2026-12-13', weight_kg: '82.4' });
  const text = [...v._disk.entries()].find(([k]) => /Body Log/i.test(k))[1];
  assert.ok(text.startsWith(`| ${BODY_COLUMNS.map(c => c.label).join(' | ')} |`), text);
  assert.ok(text.includes('Weight (kg)') && !text.includes('Weight (lb)'), text);
});

check('a Body Log whose header says Weight (lb) is NOT read as kilograms by name: body weight is kg only', async () => {
  const P = 'Gym/Body Log.md';
  const text = '| Date | Waist (cm) | Weight (lb) |\n|---|---|---|\n| 2026-12-13 | 90 | 180 |\n';
  const { io } = await rig([[P, text]], { weightUnit: 'lb' });
  const data = await io.loadAll();
  const row = (data.body || [])[0];
  assert.ok(row, 'the row was not read');
  assert.notStrictEqual(row.weight_kg, '180', 'a pounds column was taken as the kg body weight');
});

run('weight units in notes');
