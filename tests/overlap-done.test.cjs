'use strict';
/* THE SAME EXERCISE IN TWO PLANS, part 2: the note, the copy on the device, and each plan's
   week. The real data.js over a fake vault. Made-up plans and figures. */
const assert = require('node:assert');
const V = require('./gym-fake-vault.js');
const F = require('./overlap-fixtures');
const O = require('../src/overlap');
const D = require('../src/draft-store');
const S = require('../src/stats');
const { makeIo } = V.loadSrc('data.js');
const { buildWeek } = require('../src/plan-week');
const { todayISO, addDays } = require('../src/dates');
const t = V.makeRunner();

const T = todayISO();
const PLANK = n => F.rows('Plank', n, { seconds: '30' });
const NOTE = `Gym/Workouts/${T} Lower A.md`;
const SESSION = { date: T, plan: 'Example Plan', day: 'Lower A', duration_min: 20, rows: PLANK(3) };
const vault = files => { const v = V.makeVault(files || []); return { v, io: makeIo(V.makePlugin(v)) }; };
const read = async io => (await io.loadAll()).workouts;
const week = (plan, workouts) => buildWeek({ plan, workouts, today: T, weekStart: 'mon' });
const draft = o => ({ date: T, plan: 'Example Plan', day: 'Lower A', startedAt: 1, overlap: [{ exercise: 'Plank', lines: [F.LINE] }],
  entries: [{ exercise: 'Plank', target: '30s', duration: true, sets: [{ seconds: '30', done: true, touched: true }] }], ...o });

t.check('one log marks the exercise done for both plans', async () => {
  const { io } = vault();
  await io.saveWorkout({ ...SESSION, also_done: O.alsoDone(draft(), SESSION.rows) });
  const ws = await read(io);
  assert.strictEqual(ws.length, 1);
  assert.strictEqual(week(F.MAIN('- Plank | 3 x 40s'), ws).doneCount, 1, 'the plan it was logged in');
  const add = week(F.ADDON('- Plank | 2 x 30s'), ws);
  assert.strictEqual(add.doneCount, 1, 'the add-on');
  assert.deepStrictEqual(add.rows[0].done, { date: T, minutes: null, from: 'Example Plan' });
});
t.check('add-on day is done only when all its exercises are covered', () => {
  const add = F.ADDON(), both = F.rows('Plank', 3, { seconds: '30' }).concat(F.rows('Dead Bug', 2, { reps: '8' }));
  const part = week(add, [F.note(T, 'Example Plan', 'Lower A', both, [F.LINE])]);
  assert.strictEqual(part.doneCount, 0);
  assert.deepStrictEqual(part.rows[0].covered.map(c => [c.exercise, c.date, c.from]), [['Plank', T, 'Example Plan']]);
  assert.strictEqual(week(add, [F.note(T, 'Example Plan', 'Lower A', both, [F.LINE, 'Example Add-on > Core > Dead Bug'])]).doneCount, 1);
});
t.check('accepted overlap with no saved set marks nothing', async () => {
  assert.deepStrictEqual(O.alsoDone(draft(), PLANK(1)), [F.LINE], 'one set is enough');
  assert.deepStrictEqual(O.alsoDone(draft(), F.rows('Goblet Squat', 3, { reps: '10' })), []);
  const { v, io } = vault();
  await io.saveWorkout({ ...SESSION, rows: F.rows('Goblet Squat', 3, { reps: '10' }), also_done: [] });
  assert.ok(!/also_done/.test(v._disk.get(NOTE)), 'and nothing is written');
  assert.strictEqual(week(F.ADDON('- Plank | 2 x 30s'), [F.note(T, 'Example Plan', 'Lower A', F.rows('Goblet Squat', 1), [F.LINE])]).doneCount, 0);
});
t.check('"do both" is written in the note only when it was chosen, and read back as it was', async () => {
  const { v, io } = vault();
  await io.saveWorkout({ ...SESSION, ...O.noteLists(draft({ overlap: [], both: [F.LINE] }), SESSION.rows) });
  assert.deepStrictEqual((await read(io))[0].fm.do_both, [F.LINE]);
  assert.ok(!/also_done/.test(v._disk.get(NOTE)));
  assert.deepStrictEqual(O.noteLists(draft({ both: [F.LINE], pickedDate: true }), SESSION.rows), {}, 'a session moved to a past day says nothing');
  assert.deepStrictEqual(O.noteLists(draft(), SESSION.rows), { also_done: [F.LINE] });
});
t.check('a set removed in an edit takes the mark with it, and the edit keeps the line', async () => {
  const { v, io } = vault();
  await io.saveWorkout({ ...SESSION, also_done: [F.LINE] });
  const [w] = await read(io);
  await io.updateWorkout(w.file, { ...SESSION, rows: F.rows('Goblet Squat', 1, { reps: '10' }), baseRows: w.rows });
  assert.ok(v._disk.get(NOTE).includes(F.LINE));
  assert.strictEqual(week(F.ADDON('- Plank | 2 x 30s'), await read(io)).doneCount, 0);
});
t.check('plan names with a comma, a quote or " > " still match', async () => {
  for (const name of ['Core, the "short" one', "Ruth's > Add-on", 'A: B # C']) {
    const { io } = vault();
    const add = F.ADDON('- Plank | 2 x 30s', null, name);
    await io.saveWorkout({ ...SESSION, also_done: [O.coverText(name, 'Core', 'Plank'), F.LINE] });
    const ws = await read(io);
    assert.deepStrictEqual(ws[0].fm.also_done, [O.coverText(name, 'Core', 'Plank'), F.LINE]);
    assert.strictEqual(week(add, ws).doneCount, 1, name);
    assert.strictEqual(week(F.ADDON('- Plank | 2 x 30s'), ws).doneCount, 1, `${name}: and the plain one beside it`);
  }
});
t.check('a second heading of the same name needs its own log', () => {
  const add = F.plan('Example Add-on', '## Core (mon)\n\n- Plank | 2 x 30s\n\n## Core (thu)\n\n- Plank | 2 x 30s\n');
  const w = F.note(T, 'Example Plan', 'Lower A', PLANK(3), [F.LINE]);
  assert.strictEqual(week(add, [w]).doneCount, 1);
  assert.strictEqual(week(add, [w, { ...w, file: { path: 'other' } }]).doneCount, 2);
});
t.check('volume, sets and sessions are those of one log', async () => {
  const lift = F.rows('Goblet Squat', 3, { reps: '10', weight_kg: '20' });
  const one = [F.note(T, 'Example Plan', 'Lower A', lift)], two = [F.note(T, 'Example Plan', 'Lower A', lift, ['Example Add-on > Core > Goblet Squat'])];
  const recs = require('../src/records');
  assert.strictEqual(S.sessionCount(two), 1);
  assert.strictEqual(S.sessionVolume(two[0].rows), S.sessionVolume(one[0].rows));
  assert.ok(S.sessionVolume(two[0].rows) > 0);
  const ex = [{ name: 'Goblet Squat', fm: { unit: 'kg' } }];
  assert.ok(recs.allRecords(two, ex).length > 0);
  assert.deepStrictEqual(recs.allRecords(two, ex), recs.allRecords(one, ex));
  assert.strictEqual(week(F.ADDON('- Goblet Squat | 2 x 10'), two).doneCount, 1, 'while the add-on does count it');
});
t.check('old workout notes give the same week and the same bytes as before', async () => {
  const { v, io } = vault();
  await io.saveWorkout(SESSION);
  assert.strictEqual(v._disk.get(NOTE).split('---')[1], `\ndate: ${T}\nplan: Example Plan\nday: Lower A\nduration_min: 20\n`);
  const [row] = week(F.MAIN('- Plank | 3 x 40s'), await read(io)).rows;
  assert.deepStrictEqual(row.done, { date: T, minutes: 20 });
  assert.ok(!('covered' in row));
  assert.ok(!('covered' in week(F.ADDON(), await read(io)).rows[0]));
});
t.check('a plan note is never changed', async () => {
  const P = 'Gym/Plans/Example Add-on.md', body = `---\nparallel: true\n---\n\n## Core (any)\n\n- Plank | 2 x 30s\n`;
  const { v, io } = vault([[P, body]]);
  const path = await io.saveWorkout({ ...SESSION, also_done: [F.LINE] });
  await io.addAlsoDone(v.getFileByPath(path), ['Example Add-on > Core > Dead Bug']);
  assert.strictEqual(v._disk.get(P), body);
  assert.deepStrictEqual(v._log.filter(l => /Plans/.test(l[1])), []);
});

/* ---- counting a log that is already there ---- */
const ABOVE = `---\ndate: ${T}\nplan: Example Plan\nday: Lower A\nmood: "good # really"\ntags:\n  - gym\n---\n\n\nMy own words.\n\n| Exercise | Set | Reps | Time (s) |\n|---|---|---|---|\n| Plank | 1 |  | 30 |\n\nAfter.\n`;
t.check('counting an earlier log adds one line to that note and leaves the rest byte for byte', async () => {
  const { v, io } = vault([[NOTE, ABOVE]]);
  const f = v.getFileByPath(NOTE);
  await io.addAlsoDone(f, [F.LINE]);
  assert.strictEqual(v._disk.get(NOTE), ABOVE.replace('  - gym\n', `  - gym\nalso_done: ["${F.LINE}"]\n`));
  assert.strictEqual(week(F.ADDON('- Plank | 2 x 30s'), await read(io)).doneCount, 1);
});
t.check('counting it twice writes it once, and a second plan joins the first', async () => {
  const { v, io } = vault([[NOTE, ABOVE]]);
  const f = v.getFileByPath(NOTE);
  await Promise.all([io.addAlsoDone(f, [F.LINE]), io.addAlsoDone(f, [F.LINE.toUpperCase()]), io.addAlsoDone(f, ['B > Day > Plank'])]);
  assert.deepStrictEqual((await read(io))[0].fm.also_done, [F.LINE, 'B > Day > Plank']);
  const was = v._disk.get(NOTE);
  await io.addAlsoDone(f, [F.LINE]);
  assert.strictEqual(v._disk.get(NOTE), was);
  assert.deepStrictEqual(v.overlaps, []);
});
t.check('a note that is gone or not downloaded is not written, and says so', async () => {
  const { v, io } = vault([[NOTE, ABOVE]]);
  const f = v.getFileByPath(NOTE);
  v.undownload(NOTE);
  await assert.rejects(io.addAlsoDone(f, [F.LINE]), /downloaded/);
  v.externalTrash(NOTE);
  await assert.rejects(io.addAlsoDone(f, [F.LINE]), /deleted or moved/);
});

/* ---- the copy on the device ---- */
t.check('unsaved choice survives app close', () => {
  const kept = JSON.parse(JSON.stringify(D.snapshotDraft(draft())));
  const back = D.restoreDraft(kept);
  assert.deepStrictEqual(back.overlap, [{ exercise: 'Plank', lines: [F.LINE] }]);
  assert.deepStrictEqual(O.alsoDone(back, PLANK(2)), [F.LINE]);
});
t.check('a draft with no overlap, or a broken one, is kept as it always was', () => {
  assert.ok(!('overlap' in D.snapshotDraft(draft({ overlap: undefined })).draft));
  for (const bad of ['x', 7, {}, [null], [{ exercise: 'Plank' }], [{ exercise: '', lines: [F.LINE] }], [{ exercise: 'Plank', lines: [3, ''] }]]) {
    const s = D.snapshotDraft(draft()); s.draft.overlap = bad;
    const back = D.restoreDraft(s);
    assert.ok(back && !('overlap' in back), JSON.stringify(bad));
  }
  const s = D.snapshotDraft(draft()); s.draft.overlap = [{ exercise: 'Plank', lines: [F.LINE, 3], extra: 1 }, 5];
  assert.deepStrictEqual(D.restoreDraft(s).overlap, [{ exercise: 'Plank', lines: [F.LINE] }]);
});
t.check('a session moved to a past day counts for its own plan only', () => {
  assert.deepStrictEqual(O.alsoDone(draft({ date: addDays(T, -2), pickedDate: true }), PLANK(2)), []);
  assert.deepStrictEqual(O.alsoDone(draft({ date: addDays(T, -1) }), PLANK(2)), [F.LINE], 'begun before midnight still counts');
});
t.run('overlap-done');
