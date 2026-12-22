'use strict';
/* Audit 22 Dec 2026, item 1: A SAVE NEVER LANDS ON A NOTE THAT HAS NOT DOWNLOADED.

   On iCloud a note can be listed (size > 0) before its text is on this device; it
   then reads as ''. Every save here is applied to the note's CURRENT text, so
   "current" was an empty string and the save replaced the whole note. applyToFile
   now aborts from inside process() - nothing is written, not even '' - and the
   user is told. A note that really is empty (size 0) still saves. */
const assert = require('node:assert');
const { loadSrc, makeVault, makePlugin, makeRunner, notices } = require('./gym-fake-vault');
const { makeIo } = loadSrc('data.js');

const PROFILE = 'Gym/Profile.md';
const BODY = 'Gym/Body Log.md';
const EX = 'Gym/Exercises/Alpha Hold.md';
const GOAL = 'Gym/Goals/Hold 60.md';
const A = 'Gym/Plans/A.md';
const B = 'Gym/Plans/B.md';
const LOG = 'Gym/Workouts/2026-12-01 Core.md';
const files = () => [
  [PROFILE, '---\nname: Test\n---\nMy own words.\n'],
  [BODY, '| Date | Weight (kg) |\n|---|---|\n| 2026-01-01 | 50 |\n'],
  [EX, '---\ntype: strength\nunit: seconds\n---\nHow-to.\n'],
  [GOAL, '---\nmetric: exercise-duration\nexercise: Alpha Hold\ntarget: 60\n---\nGoal note.\n'],
  [A, '---\nactive: true\n---\n## Core (mon)\n\n- Alpha Hold | 3 x 30s\n'],
  [B, '---\nactive: false\n---\n## Core (tue)\n\n- Alpha Hold | 3 x 30s\n'],
  [LOG, '---\ndate: 2026-12-01\nplan: A\nday: Core\n---\n| Exercise | Set | Reps | Weight (kg) | Seconds | Distance (km) | Notes |\n|---|---|---|---|---|---|---|\n| Alpha Hold | 1 | | | 30 | | |\n'],
];
const NOT_HERE = /downloaded/;
const { check, run } = makeRunner();

/* Load, then iCloud evicts `path`; run `save`; the bytes on disk must be the ones that were there. */
async function evicted(path, save) {
  const v = makeVault(files());
  const io = makeIo(makePlugin(v));
  const data = await io.loadAll();
  const before = new Map(v._disk);
  v.undownload(path);
  notices.length = 0;
  const out = { v, io, data, before };
  try { out.result = await save(io, data); } catch (e) { out.error = e; }
  assert.strictEqual(v._disk.get(path), before.get(path), `${path} was overwritten while it had not downloaded`);
  assert.ok(notices.some(n => NOT_HERE.test(n)) || NOT_HERE.test(String(out.error && out.error.message)),
    `the user was not told: ${JSON.stringify(notices)} ${out.error}`);
  return out;
}

check('saveProfile leaves an undownloaded profile alone, and says so', async () => {
  const r = await evicted(PROFILE, (io, d) => io.saveProfile({ ...d.profile.fm, name: 'New' }, d.profile.body));
  assert.strictEqual(r.result, false);
});
check('a refused saveProfile can be saved again once the note is here', async () => {
  const r = await evicted(PROFILE, (io, d) => { d.next = { ...d.profile.fm, name: 'New' }; return io.saveProfile(d.next, d.profile.body); });
  r.v.download(PROFILE);
  assert.strictEqual(await r.io.saveProfile(r.data.next, r.data.profile.body), true);
  assert.match(r.v._disk.get(PROFILE), /name: New/);
  assert.match(r.v._disk.get(PROFILE), /My own words\./);
});
check('appendBodyRow leaves an undownloaded Body Log alone, and says so', async () => {
  const r = await evicted(BODY, io => io.appendBodyRow({ date: '2026-01-02', weight_kg: '51' }));
  assert.ok(r.error, 'must refuse, as it does for a table that is not ours');
});
check('saveExercise leaves an undownloaded exercise note alone, and says so', async () => {
  const r = await evicted(EX, (io, d) => { d.exercises[0].fm.motion_sensitivity = 'high'; return io.saveExercise(d.exercises[0]); });
  assert.strictEqual(r.result, false);
});
check('saveGoal leaves an undownloaded goal note alone, and says so', async () => {
  const r = await evicted(GOAL, (io, d) => { d.goals[0].fm.target = 90; return io.saveGoal(d.goals[0]); });
  assert.strictEqual(r.result, false);
});
check('setActivePlan: the plan to switch ON is not here - no plan changes', async () => {
  const r = await evicted(B, (io, d) => io.setActivePlan(d.plans, d.plans.find(p => p.name === 'B')));
  assert.strictEqual(r.result, false);
  assert.strictEqual(r.v._disk.get(A), r.before.get(A), 'plan A was switched off although B could not be switched on');
});
check('setActivePlan: a plan to switch OFF is not here - it is left alone, and named', async () => {
  const r = await evicted(A, (io, d) => io.setActivePlan(d.plans, d.plans.find(p => p.name === 'B')));
  assert.ok(notices.some(n => /"A"/.test(n)), JSON.stringify(notices));
  assert.match(r.v._disk.get(B), /active: true/);
});
check('savePlan, setPaused, setFavourite and setPlanRole leave an undownloaded plan alone', async () => {
  const plan = d => d.plans.find(p => p.name === 'A');
  for (const save of [(io, d) => io.savePlan(plan(d)), (io, d) => io.setPaused(plan(d), true), (io, d) => io.setFavourite(plan(d), true), (io, d) => io.setPlanRole(plan(d), 'fallback')]) {
    assert.strictEqual((await evicted(A, save)).result, false);
  }
});
check('updateWorkout leaves an undownloaded session note alone, and says so', async () => {
  const r = await evicted(LOG, (io, d) => io.updateWorkout(d.workouts[0].file, { date: '2026-12-01', plan: 'A', day: 'Core', rows: [] }));
  assert.ok(r.error);
});
check('setActivePlan: only a main plan that stays on is named, and the switch is not called unsaved', async () => {
  const run2 = async (fm, only) => {
    const v = makeVault(files().map(([p, t]) => [p, p === A ? `---\n${fm}\n---\n## Core (mon)\n\n- Alpha Hold | 3 x 30s\n` : t]));
    const io = makeIo(makePlugin(v)), d = await io.loadAll();
    v.undownload(A); notices.length = 0;
    assert.strictEqual(await io.setActivePlan(only ? d.plans.filter(p => p.name === 'B') : d.plans, d.plans.find(p => p.name === 'B')), true);
    return notices.slice();
  };
  const main = await run2('active: true');
  assert.strictEqual(main.length, 1); assert.match(main[0], /"A" hasn't downloaded.*still be switched on/); assert.doesNotMatch(main[0], /nothing was saved|active again/);
  assert.deepStrictEqual(await run2('parallel: true'), []);
  assert.deepStrictEqual(await run2('parallel: true', true), [], 'the pages hand over the main plans only');
});
check('a note that was never read (loaded while undownloaded) is not rebuilt from nothing', async () => {
  const v = makeVault(files(), { emptyRead: [A, EX] });
  const io = makeIo(makePlugin(v));
  const d = await io.loadAll();
  const before = new Map(v._disk);
  await io.savePlan(d.plans.find(p => p.name === 'A'));
  d.exercises[0].fm.motion = 'on';
  await io.saveExercise(d.exercises[0]);
  assert.strictEqual(v._disk.get(A), before.get(A));
  assert.strictEqual(v._disk.get(EX), before.get(EX));
});
check('a note that really is empty (size 0) still saves, for every caller', async () => {
  const v = makeVault(files().map(([p]) => [p, '']));
  const io = makeIo(makePlugin(v));
  const d = await io.loadAll();
  notices.length = 0;
  assert.strictEqual(await io.saveProfile({ ...d.profile.fm, name: 'New' }, ''), true);
  await io.appendBodyRow({ date: '2026-01-02', weight_kg: '51' });
  d.exercises[0].fm.type = 'strength';
  assert.strictEqual(await io.saveExercise(d.exercises[0]), true);
  d.goals[0].fm.target = 90;
  assert.strictEqual(await io.saveGoal(d.goals[0]), true);
  await io.setActivePlan(d.plans, d.plans.find(p => p.name === 'B'));
  assert.match(v._disk.get(PROFILE), /name: New/);
  assert.match(v._disk.get(BODY), /2026-01-02/);
  assert.match(v._disk.get(EX), /type: strength/);
  assert.match(v._disk.get(GOAL), /target: 90/);
  assert.match(v._disk.get(B), /active: true/);
  assert.deepStrictEqual(notices, []);
});
check('a note that does not exist yet is still created', async () => {
  const v = makeVault([]);
  const io = makeIo(makePlugin(v));
  assert.strictEqual(await io.saveProfile({ name: 'New' }, ''), true);
  await io.appendBodyRow({ date: '2026-01-02', weight_kg: '51' });
  assert.ok(v._disk.has(PROFILE) && v._disk.has(BODY));
});

run('audit-1222 not downloaded');
