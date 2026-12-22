'use strict';
/* PAIN CHECK, part 1: the note. What is written under the workout table, how it is
   read back, and that nothing on the way (save, load, edit, a closed app, export)
   turns a skipped answer into a 0 or loses a real one. Real data.js over a fake
   vault, real log page and draft store. Every exercise and score is made up. */
const assert = require('node:assert');
const V = require('./gym-fake-vault.js');
const H = require('./live-session-harness.js');
const P = require('../src/pain');
const X = require('../src/export');
const store = require('../src/draft-store');
const units = require('../src/units');

const realIo = V.loadSrc('data.js').makeIo;
const t = V.makeRunner();
const rec = (exercise, o) => Object.assign({ exercise, score: null, area: '', sharp: false, nerve: false }, o);
const HEAD = '---\ndate: 2027-02-03\nplan: Example Plan\nday: Lower A\nduration_min: 32\n---\n\n';
const TABLE = '| Exercise | Set | Reps | Weight (kg) | Time (s) | Note | Distance (km) |\n|---|---|---|---|---|---|---|\n| Goblet Squat | 1 | 8 | 16 |  |  |  |\n| Plank | 1 |  |  | 40 |  |  |\n';
const PATH = 'Gym/Workouts/2027-02-03 Lower A.md';
const note = tail => HEAD + TABLE + (tail || '');
const open = async (files, o) => {
  const v = V.makeVault(files);
  const io = realIo(V.makePlugin(v, o));
  return { v, io, data: await io.loadAll() };
};
const row = (exercise, set, o) => Object.assign({ exercise, set, reps: '', weight_kg: '', seconds: '', note: '', distance_km: '' }, o);
const save = (io, pain, rows) => io.saveWorkout({ date: '2027-02-03', plan: 'Example Plan', day: 'Lower A', duration_min: 32, rows: rows || [row('Goblet Squat', 1, { reps: '8' }), row('Plank', 1, { seconds: '40' })], pain });

t.check('old note without a pain section loads with every score not recorded', async () => {
  const { data } = await open([[PATH, note()]]);
  assert.strictEqual(data.workouts[0].rows.length, 2);
  assert.deepStrictEqual(data.workouts[0].pain, []);
  assert.strictEqual(P.answerFor(data.workouts[0].pain, 'Goblet Squat'), null);
});
t.check('a session with no pain answer writes the note it always did', async () => {
  const { v, io } = await open([]);
  const p = await save(io, []);
  assert.ok(!/pain/i.test(v._disk.get(p)));
});
t.check('skipped question saves "not recorded", never 0', async () => {
  const { v, io } = await open([]);
  const p = await save(io, [rec('Goblet Squat', { score: 4 })]);
  const text = v._disk.get(p);
  assert.ok(text.endsWith('\n\n## Pain check\n\n- Goblet Squat | 4\n- Plank | not recorded\n'), text);
  const back = (await io.loadAll()).workouts[0].pain;
  assert.strictEqual(P.answerFor(back, 'Plank').score, null);
});
t.check('a real 0 saves and reads back as 0', async () => {
  const { io } = await open([]);
  await save(io, [rec('Plank', { score: 0 })]);
  assert.strictEqual(P.answerFor((await io.loadAll()).workouts[0].pain, 'Plank').score, 0);
});
t.check('junk or out-of-range score reads as not recorded', () => {
  for (const s of ['11', '-1', '4.5', 'ouch', '', ' ', '0x3', '1e1']) {
    assert.strictEqual(P.parsePain(`## Pain check\n\n- Plank | ${s}\n`)[0].score, null, JSON.stringify(s));
  }
  assert.strictEqual(P.parsePain('## Pain check\n- Plank\n')[0].score, null, 'a missing score');
});
t.check('area and both flags survive save, load, edit and save', async () => {
  const { v, io } = await open([]);
  const mine = rec('Goblet Squat', { score: 6, area: 'left knee', sharp: true, nerve: true });
  const p = await save(io, [mine]);
  assert.ok(v._disk.get(p).includes('- Goblet Squat | 6 | left knee | sharp pain | tingling, numbness or weakness\n'));
  const w = (await io.loadAll()).workouts[0];
  assert.deepStrictEqual(P.answerFor(w.pain, 'goblet squat'), mine);
  await io.updateWorkout(w.file, { date: '2027-02-03', plan: 'Example Plan', day: 'Lower A', rows: w.rows, baseRows: w.rows, pain: P.setAnswer(w.pain, rec('Plank', { score: 2 })), basePain: w.pain });
  const again = (await io.loadAll()).workouts[0].pain;
  assert.deepStrictEqual(P.answerFor(again, 'Goblet Squat'), mine);
  assert.strictEqual(P.answerFor(again, 'Plank').score, 2);
});
t.check('a flag with a skipped score is saved and read as a flag', () => {
  const text = P.painText([rec('Plank', { area: 'lower back', nerve: true })]);
  assert.ok(text.includes('- Plank | not recorded | lower back | tingling, numbness or weakness'));
  assert.deepStrictEqual(P.parsePain(text)[0], rec('Plank', { area: 'lower back', nerve: true }));
});
t.check('hand-edited section with different case and spacing still reads', () => {
  const got = P.parsePain('text\n\n###  PAIN   Check  \n\n*   goblet   SQUAT|7|Left Knee|Sharp  Pain\n+ plank | Not Recorded |  | NUMBNESS\n\n## Later\n\n- Not pain | 9\n');
  assert.deepStrictEqual(got.map(r => [r.score, r.area, r.sharp, r.nerve]), [[7, 'left knee', true, false], [null, '', false, true]]);
  assert.strictEqual(P.answerFor(got, 'Goblet Squat').score, 7);
});
t.check('an exercise name with a pipe in it survives', () => {
  assert.deepStrictEqual(P.parsePain(P.painText([rec('Press | wide', { score: 3 })]))[0], rec('Press | wide', { score: 3 }));
});
t.check('the last line for an exercise wins', () => {
  const got = P.parsePain('## Pain check\n- Plank | 7\n- plank | 1\n');
  assert.strictEqual(got.length, 1);
  assert.strictEqual(P.answerFor(got, 'Plank').score, 1);
});
t.check('text above and below the section is kept when a session is edited', async () => {
  const tail = '\nHow it went: fine.\n\n## Pain check\n\nMy own words here.\n\n- Goblet Squat | 4 | left knee\n- Old Name | 3\n\n## Thoughts\n\n- keep | me\n';
  const { v, io, data } = await open([[PATH, note(tail)]]);
  const w = data.workouts[0];
  const base = { date: '2027-02-03', plan: 'Example Plan', day: 'Lower A', duration_min: 32, rows: w.rows, baseRows: w.rows, basePain: w.pain };
  await io.updateWorkout(w.file, { ...base, pain: w.pain });
  assert.strictEqual(v._disk.get(PATH), note(tail), 'an edit that changes nothing changed the text');
  await io.updateWorkout(w.file, { ...base, pain: P.setAnswer(P.setAnswer(w.pain, rec('Goblet Squat', { score: 1 })), rec('Plank', { score: 5 })) });
  assert.strictEqual(v._disk.get(PATH), note(tail.replace('- Goblet Squat | 4 | left knee', '- Goblet Squat | 1').replace('- Old Name | 3', '- Old Name | 3\n- Plank | 5')));
});
t.check('an edit of a note with no section adds one after the text already there', async () => {
  const { v, io, data } = await open([[PATH, note('\nHow it went: fine.\n')]]);
  const w = data.workouts[0];
  await io.updateWorkout(w.file, { date: '2027-02-03', plan: 'Example Plan', day: 'Lower A', duration_min: 32, rows: w.rows, baseRows: w.rows, pain: [rec('Plank', { score: 2 })], basePain: w.pain });
  assert.strictEqual(v._disk.get(PATH), note('\nHow it went: fine.\n\n## Pain check\n\n- Plank | 2\n'));
});
t.check('pain lines changed outside the app are not overwritten by an edit', async () => {
  const { v, io, data } = await open([[PATH, note('\n## Pain check\n\n- Plank | 2\n')]]);
  const w = data.workouts[0];
  const theirs = note('\n## Pain check\n\n- Plank | 8\n');
  v.externalWrite(PATH, theirs);
  await assert.rejects(io.updateWorkout(w.file, { date: '2027-02-03', plan: 'Example Plan', day: 'Lower A', rows: w.rows, baseRows: w.rows, pain: P.setAnswer(w.pain, rec('Plank', { score: 1 })), basePain: w.pain }), /changed outside the app/);
  assert.strictEqual(v._disk.get(PATH), theirs);
});
t.check('reading a note in the other weight unit keeps its pain', () => {
  const w = { name: 'x', fm: { date: '2027-02-03' }, rows: [row('Goblet Squat', 1, { weight_kg: '16' })], pain: [rec('Goblet Squat', { score: 4 })] };
  assert.deepStrictEqual(units.workoutsIn([units.readWorkout(w, 'kg', 'lb')], 'lb', 'kg')[0].pain, w.pain);
});

/* ---- the edit page and the unsaved session ---- */
const live = pain => ({ date: '2027-02-03', plan: 'P', day: 'D', startedAt: H.clock.now, pain,
  entries: [{ exercise: 'Plank', target: '', duration: true, weighted: false, distance: false, sets: [{ reps: '', weight_kg: '', seconds: '30', done: false, touched: false }] }] });
t.check('unsaved session keeps pain after the app is closed', () => {
  const mine = [rec('Plank', { score: 6, area: 'neck', sharp: true })];
  const snap = JSON.parse(JSON.stringify(store.snapshotDraft(live(mine), H.clock.now)));
  assert.deepStrictEqual(store.restoreDraft(snap, H.clock.now).pain, mine);
  snap.draft.pain.push({ exercise: 5 }, null, { exercise: 'Row', score: 99, area: {}, sharp: 'yes' });
  assert.deepStrictEqual(store.restoreDraft(snap, H.clock.now).pain, mine, 'junk is dropped');
});
t.check('an unsaved session with nothing logged and no pain is still not kept', () => {
  assert.strictEqual(store.snapshotDraft(live([]), H.clock.now), null);
  assert.strictEqual(store.snapshotDraft(live(undefined), H.clock.now), null);
});
t.check('pain with no logged set is kept', async () => {
  H.killProcess(); H.notices.length = 0;
  const b = await H.boot({ settings: { soundMode: 'silent' } });
  const day = b.ctx.data.plans[0].model.days[0];
  b.ctx.startLog(b.ctx.data.plans[0], day);
  b.ctx.state.logDraft.pain = [rec('Plank', { score: 7, area: 'lower back' })];
  const flow = require('../src/rewards-flow'), real = flow.awardWithin;
  let awarded = 0;
  flow.awardWithin = async () => { awarded++; return null; };
  await Promise.all([require('../src/page-log').finishSession(b.ctx, b.ctx.state.logDraft), (async () => { for (let i = 0; i < 8; i++) { await H.flush(); H.advance(2000); } })()]);
  flow.awardWithin = real;
  assert.strictEqual(b.saved.length, 1, H.notices.join());
  assert.deepStrictEqual(b.saved[0].rows, []);
  assert.strictEqual(b.saved[0].pain[0].score, 7);
  assert.ok(!H.notices.some(n => /Strong work|XP/.test(n)), 'praised for a session with no set: ' + H.notices.join());
  assert.strictEqual(awarded, 0, 'a pain answer with no set earned XP');
});
t.check('a note holding only a pain answer is not a training session', () => {
  const S = require('../src/stats');
  const only = { name: 'p', fm: { date: '2027-02-03', plan: 'P', day: 'D' }, rows: [], pain: [rec('Plank', { score: 7 })] };
  assert.strictEqual(S.sessionCount([only]), 0);
  assert.deepStrictEqual(S.workoutDates([only]), []);
  assert.strictEqual(S.sessionCount([{ ...only, pain: [] }]), 1, 'an empty old note counts as it always did');
});
t.check('editing a saved session carries its pain and what it was loaded with', async () => {
  H.killProcess();
  const w = H.workout('2026-05-20', [row('Plank', 1, { seconds: '40' })]);
  w.pain = [rec('Plank', { score: 4 })];
  const b = await H.boot({ workouts: [w], settings: { soundMode: 'silent' } });
  const calls = [];
  b.ctx.io.updateWorkout = async (f, s) => { calls.push(s); };
  const log = require('../src/page-log');
  log.startEdit(b.ctx, w);
  const d = b.ctx.state.editDraft;
  const before = JSON.stringify(d.pain);
  d.pain = P.setAnswer(d.pain, rec('Plank', { score: 1 }));
  assert.strictEqual(JSON.stringify(w.pain), before, 'the edit changed the loaded record');
  H.click(H.byText(H.page(b.ctx), 'Discard changes'));
  assert.strictEqual(H.modals.length, 1, 'a changed pain score was thrown away without asking');
  H.click(H.byText(H.page(b.ctx), 'Save changes'));
  await H.flush();
  assert.strictEqual(calls[0].pain[0].score, 1);
  assert.strictEqual(calls[0].basePain[0].score, 4);
});

t.check('savePain adds to a note of today without touching the rest, or writes a note of its own', async () => {
  const own = note('\nMy own words.\n');
  const { v, io, data } = await open([[PATH, own]]);
  await io.savePain(data.workouts[0].file, '2027-02-03', rec('Plank', { score: 1 }));
  assert.strictEqual(v._disk.get(PATH), own + '\n## Pain check\n\n- Plank | 1\n');
  await io.savePain(null, '2027-02-04', rec('Plank', { score: 0 }));
  const all = (await io.loadAll()).workouts;
  assert.strictEqual(all.length, 2);
  const check = all.find(w => w.fm.kind === P.CHECK_KIND);
  assert.strictEqual(check.rows.length, 0); assert.strictEqual(check.pain[0].score, 0); assert.strictEqual(check.fm.date, '2027-02-04');
});

/* ---- export ---- */
t.check('export leaves pain out unless health data is switched on', () => {
  const data = Object.assign(H.makeData({ workouts: [] }), { profile: { fm: {}, body: '' } });
  const w = H.workout('2027-02-03', [row('Plank', 1, { seconds: '40' })]);
  w.pain = [rec('Plank', { score: 7, area: 'lower back', nerve: true })];
  data.workouts = [w];
  const o = { today: '2027-02-04', days: 30 };
  for (const make of [X.buildSummary, X.buildCsv, X.buildJson]) {
    for (const includeBody of [true, false]) assert.ok(!/pain|lower back|numbness/i.test(make(data, { ...o, includeBody })), make.name);
  }
  const on = { ...o, includeHealth: true };
  assert.ok(/Plank: pain 7, lower back, tingling, numbness or weakness/i.test(X.buildSummary(data, on)), X.buildSummary(data, on));
  assert.strictEqual(JSON.parse(X.buildJson(data, on)).workouts[0].pain[0].score, 7);
});
t.check('export without health data does not say that a pain check was made', () => {
  const data = Object.assign(H.makeData({ workouts: [] }), { profile: { fm: {}, body: '' } });
  const check = { name: '2027-02-03 Pain check', fm: { date: '2027-02-03', day: 'Pain check', kind: P.CHECK_KIND }, rows: [], pain: [rec('Plank', { score: 2 })] };
  data.workouts = [check];
  const o = { today: '2027-02-04', days: 30 };
  for (const make of [X.buildSummary, X.buildCsv, X.buildJson]) assert.ok(!/pain/i.test(make(data, o)), make.name);
  assert.strictEqual(JSON.parse(X.buildJson(data, { ...o, includeHealth: true })).workouts.length, 1);
});
t.check('a pain check on its own counts toward no medal', () => {
  const session = d => H.workout(d, [row('Plank', 1, { seconds: '40' })]);
  const check = d => ({ ...H.workout(d, []), pain: [rec('Plank', { score: 2 })] });
  const value = (ws, key) => require('../src/rewards').medals({ workouts: ws, exercises: [], weekStart: 'monday' }).find(m => m.key === key).progress.value;
  const real = [session('2027-02-01'), session('2027-02-02')], more = real.concat([check('2027-02-03'), check('2027-02-09')]);
  for (const key of ['iron-week', 'week-streak', 'century', 'consistency']) assert.strictEqual(value(more, key), value(real, key), key);
  assert.strictEqual(value(real, 'century'), 2);
});
t.run('pain-note');
