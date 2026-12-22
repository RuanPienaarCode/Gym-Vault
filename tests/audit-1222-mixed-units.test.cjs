'use strict';
/* Audit 22 Dec 2026, item 5: A HISTORY IN BOTH UNITS IS COMPARED IN ONE.

   Each workout note says which unit its weights were written in (its table header).
   loadAll now reads every note into the unit set in Settings, so bests, 1RM, volume,
   the recap and the last-time fill-in compare like with like. The notes on disk are
   never rewritten, and an edit works on the note's own numbers. Made-up data only. */
const assert = require('node:assert');
const { loadSrc, makeVault, makePlugin, makeRunner } = require('./gym-fake-vault');
const { makeIo } = loadSrc('data.js');
const S = require('../src/stats');
const R = require('../src/records');
const { check, run } = makeRunner();

const note = (date, unit, ...sets) => [`Gym/Workouts/${date} Push.md`,
  `---\ndate: ${date}\nplan: P\nday: Push\n---\n| Exercise | Set | Reps | Weight (${unit}) | Seconds | Distance (km) | Notes |\n|---|---|---|---|---|---|---|\n`
  + sets.map(([reps, w], i) => `| Bench Press | ${i + 1} | ${reps} | ${w} | | | |`).join('\n') + '\n'];
const goal = extra => ['Gym/Goals/Big bench.md', `---\nmetric: exercise-weight\nexercise: Bench Press\ntarget: 110\ncreated: 2026-11-02\n${extra || ''}---\n`];
const FILES = () => [
  ['Gym/Exercises/Bench Press.md', '---\nunit: kg\n---\n'],
  note('2026-11-01', 'kg', [5, 100], [8, 80]),
  note('2026-11-08', 'lb', [5, 200]),
];
async function load(unit, files) {
  const v = makeVault(files || FILES());
  const plugin = makePlugin(v);
  plugin.settings.weightUnit = unit;
  const io = makeIo(plugin);
  return { v, io, plugin, data: await io.loadAll() };
}

check('200 lb after 100 kg is not a new best, in either setting', async () => {
  const kg = await load('kg'), lb = await load('lb');
  assert.strictEqual(S.exerciseBests(kg.data.workouts, 'Bench Press').weight, 100);
  assert.strictEqual(S.exerciseBests(lb.data.workouts, 'Bench Press').weight, 220.5);
  for (const d of [kg, lb]) {
    assert.strictEqual(R.recordHistory(d.data.workouts, 'Bench Press', 'weight').length, 1);
    assert.strictEqual(R.allRecords(d.data.workouts, d.data.exercises).find(r => r.kind === 'weight').date, '2026-11-01');
  }
});
check('1RM, volume and the recap are in the unit shown', async () => {
  const { data } = await load('lb');
  assert.strictEqual(S.best1RM(data.workouts, 'Bench Press'), S.epley1RM(220.5, 5));
  assert.strictEqual(S.sessionVolume(data.workouts[0].rows), Math.round(5 * 220.5 + 8 * 176.4));
  assert.strictEqual(S.sessionVolume(data.workouts[1].rows), 1000, 'a note in the same unit is the numbers as written');
  assert.deepStrictEqual(loadSrc('recap.js').exerciseRecap(data.workouts, 'Bench Press').best, { weight: 220.5, reps: 5 });
});
check('reading never changes a note, and same-unit rows are the cells as written', async () => {
  const { v, data } = await load('lb');
  assert.deepStrictEqual([...v._disk.entries()].filter(([p]) => /Workouts/.test(p)), FILES().slice(1));
  assert.strictEqual(data.workouts[1].rows[0].weight_kg, '200');
});
check('switching the setting and loading again reads the same notes the other way', async () => {
  const x = await load('kg');
  x.plugin.settings.weightUnit = 'lb';
  const d = await x.io.loadAll();
  assert.strictEqual(S.exerciseBests(d.workouts, 'Bench Press').weight, 220.5);
});
check('an edit of a kg note under pounds works on its own kilograms and saves them back', async () => {
  const { v, io, data } = await load('lb');
  const { editDraftFrom, buildRows } = loadSrc('page-log.js');
  const w = data.workouts[0];
  const draft = editDraftFrom({ data, settings: { weightUnit: 'lb' } }, w);
  assert.strictEqual(draft.weightUnit, 'kg');
  assert.strictEqual(draft.entries[0].sets[0].weight_kg, '100');
  draft.entries[0].sets[1].reps = '9';
  await io.updateWorkout(w.file, { date: draft.date, plan: draft.plan, day: draft.day, rows: buildRows(draft), baseRows: draft.baseRows });
  const text = v._disk.get(w.file.path);
  assert.match(text, /Weight \(kg\)/);
  assert.match(text, /\| 9 \| 80 \|/);
  assert.match(text, /\| 5 \| 100 \|/);
});
check('the last-time fill-in is converted to a weight that can be loaded', async () => {
  const { lastWeight } = require('../src/units');
  const lb = await load('lb', FILES().slice(0, 2)), kg = await load('kg');
  const last = d => { const w = d.workouts[d.workouts.length - 1]; return i => lastWeight(w, w.rows[i]); };
  assert.strictEqual(last(lb.data)(0), '220');
  assert.strictEqual(last(lb.data)(1), '175');
  assert.strictEqual(last(kg.data)(0), '90', '200 lb is 90.7 kg: 90 on the bar');
});
check('a weight goal is measured in the unit it was set in, whatever the setting says', async () => {
  for (const extra of ['', 'weight_unit: kg\n']) for (const unit of ['kg', 'lb']) {
    const { data } = await load(unit, [...FILES(), goal(extra)]);
    const g = data.goals[0];
    const cur = S.goalCurrent(g, { workouts: data.workouts, exercises: data.exercises, today: '2026-12-01' });
    assert.strictEqual(cur, 100, `${unit} ${extra}`);
    assert.ok(S.goalProgress(g, cur) < 1, 'switching to pounds must not complete a 110 kg goal');
  }
  const lbs = await load('kg', [FILES()[0], note('2026-11-01', 'lb', [5, 135]), ['Gym/Goals/G.md', '---\nmetric: exercise-weight\nexercise: Bench Press\ntarget: 135\nweight_unit: lb\n---\n']]);
  assert.strictEqual(S.goalCurrent(lbs.data.goals[0], { workouts: lbs.data.workouts }), 135, 'exact: not there and back through a rounding');
});
check('a new weight goal says its unit in its note; editing one keeps it', () => {
  const { goalFm } = loadSrc('page-goals.js');
  const v = { metric: 'exercise-weight', exercise: 'Bench Press', target: '200', start_value: '', direction: 'increase' };
  assert.strictEqual(goalFm(v, {}, [], 'lb').weight_unit, 'lb');
  assert.ok(!('weight_unit' in goalFm({ ...v, metric: 'exercise-reps' }, {}, [], 'lb')));
});
check('a session keeps the unit it started in when the setting changes under it', async () => {
  const { v, io, plugin, data } = await load('kg');
  const log = loadSrc('page-log.js'), { snapshotDraft, restoreDraft } = loadSrc('draft-store.js');
  const ctx = { data, settings: plugin.settings, state: {} };
  log.startDraft(ctx, { name: 'P' }, { name: 'Pull', items: [{ exercise: 'Bench Press', sets: 1, target: '5 @ 100kg' }] });
  const set = ctx.state.logDraft.entries[0].sets[0]; set.done = set.touched = true;
  const draft = restoreDraft(JSON.parse(JSON.stringify(snapshotDraft(ctx.state.logDraft))));
  assert.strictEqual(draft.weightUnit, 'kg', 'also after the app was closed');
  plugin.settings.weightUnit = 'lb';
  const path = await io.saveWorkout({ date: '2026-12-01', plan: 'P', day: 'Pull', duration_min: 1, rows: log.buildRows(draft), weightUnit: draft.weightUnit });
  assert.match(v._disk.get(path && path.path ? path.path : path), /Weight \(kg\)[^]*\| 100 \|/);
});
check('history re-read in the session\'s unit is the notes\' own numbers', async () => {
  const { workoutsIn, lastWeight } = loadSrc('units.js');
  const { data } = await load('lb');
  const kg = workoutsIn(data.workouts, 'lb', 'kg');
  assert.strictEqual(kg[0].rows[0].weight_kg, '100'); assert.strictEqual(lastWeight(kg[0], kg[0].rows[0]), '100');
  assert.strictEqual(kg[1].rows[0].weight_kg, '90.7'); assert.strictEqual(lastWeight(kg[1], kg[1].rows[0]), '90');
});
check('the unit of a weight goal can be corrected in its form', () => {
  const { goalFm, goalFields } = loadSrc('page-goals.js');
  const g = { fm: { metric: 'exercise-weight', exercise: 'Bench Press', target: 225 }, weightUnit: 'kg' };
  const f = goalFields({ data: { exercises: [] }, settings: { weightUnit: 'lb' } }, g).find(x => x.key === 'weight_unit');
  assert.strictEqual(f.value, 'kg');
  const v = { metric: 'exercise-weight', exercise: 'Bench Press', target: '225', start_value: '', direction: 'increase', weight_unit: 'lb' };
  assert.strictEqual(goalFm(v, g.fm, undefined, 'kg').weight_unit, 'lb');
  assert.ok(!goalFields({ data: { exercises: [] }, settings: {} }, { fm: { metric: 'exercise-reps' } }).some(x => x.key === 'weight_unit'));
});
check('the loaded data says which unit it was read in, and a note naming no unit is never converted', async () => {
  const plain = note('2026-11-20', 'kg', [5, 70]); plain[1] = plain[1].replace('Weight (kg)', 'Weight');
  const { data } = await load('lb', [...FILES(), plain]);
  assert.strictEqual(data.weightUnit, 'lb');
  assert.strictEqual(data.workouts[2].weightUnit, null, 'fixture');
  assert.strictEqual(loadSrc('units.js').workoutsIn(data.workouts, 'lb', 'kg')[2].rows[0].weight_kg, '70');
});
run('audit-1222 mixed units');
