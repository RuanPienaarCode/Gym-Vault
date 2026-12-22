'use strict';
/* THE RUNNING PLAN FOLLOWS THE RUNS YOU LOG (audit 22 Dec 2026, item 3).

   The ladder used to step up with the calendar: a plan switched on nine weeks
   after setup opened on week 10, with nothing ever run.

   CONTRACT
     run-ladder.js, pure
       ladderOf(plan)            -> [km...]
       runWeek(plan, o)          -> null | { week, km, weeks, manual, done, calendarWeek }
           o = { workouts, exercises, today, weekStart }
           null: no ladder, no start (start_date missing or ahead, and no
           chosen week).
       runWeekOn(plan, day, o)   -> the same for a long-run day, null for any other day
     io.setRunWeek(plan, week, from)   writes ladder_week + ladder_week_from, nothing else
     Made-up data only. */
const assert = require('node:assert');
const T = require('./f3-stub');
const fake = require('./gym-fake-vault');
const opened = [];
Object.assign(T.stub, fake.obsidianStub);   // one TFile class for the pages and the fake vault
T.stub.Modal = class { constructor(app) { this.app = app; } open() { opened.push(this); } close() {} };
const L = require('../src/run-ladder');
const running = require('../src/page-running');
const dashboard = require('../src/page-dashboard');
const exportMod = require('../src/export');
const { SEED_RUN_PLAN } = require('../src/seed');
const { parsePlanBody } = require('../src/plan-parse');
const { addDays } = require('../src/dates');
const { check, run } = fake.makeRunner();

const START = '2026-06-01';   // a Monday
const exercises = [{ name: 'Long Trail Run', fm: { unit: 'km' } }, { name: 'Easy Run', fm: { unit: 'km' } }, { name: 'Recovery Walk', fm: { unit: 'km' } }];
const mk = fm => ({ name: SEED_RUN_PLAN.name, file: { path: 'Gym/Plans/Trail.md' }, fm: { ...SEED_RUN_PLAN.fm, start_date: START, ...fm }, model: parsePlanBody(SEED_RUN_PLAN.body) });
const went = (date, ...kms) => ({ name: date, file: { path: `${date}.md` }, fm: { date }, rows: kms.map(km => (Array.isArray(km) ? { exercise: km[0], distance_km: km[1] } : { exercise: 'Long Trail Run', distance_km: km })) });
const sat = n => addDays(START, (n - 1) * 7 + 5);   // the Saturday of calendar week n
const at = (today, workouts, fm, weekStart = 'mon') => L.runWeek(mk(fm), { workouts, exercises, today, weekStart });
const LADDER = SEED_RUN_PLAN.fm.ladder;
/* Weeks 1..n of the ladder all run, on their Saturdays. */
const through = n => LADDER.slice(0, n).map((km, i) => went(sat(i + 1), km));

check('switched on nine weeks after setup with no runs: week 1, 4 km', () => {
  const s = at(addDays(START, 63), []);
  assert.strictEqual(s.week, 1); assert.strictEqual(s.km, 4); assert.strictEqual(s.calendarWeek, 10);
});
check('two short runs do not finish a week', () => {
  assert.strictEqual(at(addDays(START, 8), [went(addDays(START, 1), 2.5), went(sat(1), 2.5)]).week, 1);
  assert.strictEqual(at(addDays(START, 8), [went(sat(1), 2.5, 2.5)]).week, 1, 'nor two rows of one session');
});
check('one run of 90% finishes the week, from the NEXT calendar week; just under does not', () => {
  const w = [went(sat(1), 3.6)];
  assert.strictEqual(at(sat(1), w).week, 1); assert.strictEqual(at(sat(1), w).done, true);
  assert.strictEqual(at(addDays(START, 7), w).week, 2);
  assert.strictEqual(at(addDays(START, 7), [went(sat(1), 3.5)]).week, 1);
});
check('90% is not lost to float arithmetic on any rung', () => {
  for (const km of LADDER) assert.strictEqual(L.runWeek(mk({ ladder: [km, 99] }), { workouts: [went(sat(1), Math.round(km * 90) / 100)], exercises, today: addDays(START, 7), weekStart: 'mon' }).week, 2, `${km}`);
});
check('a longer run never skips weeks, and two long runs in a week move on one', () => {
  assert.strictEqual(at(addDays(START, 7), [went(START, 15), went(sat(1), 15)]).week, 2);
});
check('a walk never finishes a week', () => {
  assert.strictEqual(at(addDays(START, 7), [went(sat(1), ['Recovery Walk', 6])]).week, 1);
});
check('the step-down weeks 4 and 8 still work', () => {
  assert.strictEqual(at(addDays(START, 21), through(3)).km, 5);
  assert.strictEqual(at(addDays(START, 28), through(4)).km, 7);
  assert.strictEqual(at(addDays(START, 49), through(7)).km, 6);
  assert.strictEqual(at(addDays(START, 56), through(8)).km, 10);
});
check('paused changes nothing: a paused plan does not move on, a run logged while paused counts', () => {
  assert.strictEqual(at(addDays(START, 70), [], { paused: true }).week, 1);
  assert.strictEqual(at(addDays(START, 7), through(1), { paused: true }).week, 2);
});
check('step back: last completed 10 km, 13 days hold, 20 days give week 6 (8 km), 30 days week 2 (5 km)', () => {
  const w = through(9), last = sat(9);
  assert.strictEqual(at(addDays(last, 13), w).week, 10);
  const a = at(addDays(last, 20), w); assert.deepStrictEqual([a.week, a.km], [6, 8]);
  const b = at(addDays(last, 30), w); assert.deepStrictEqual([b.week, b.km], [2, 5]);
  assert.strictEqual(at(addDays(last, 14), w).week, 6); assert.strictEqual(at(addDays(last, 27), w).week, 6); assert.strictEqual(at(addDays(last, 28), w).week, 2);
});
check('a run of any length resets the clock, and the step back is not undone by it', () => {
  const w = through(9), last = sat(9);
  assert.strictEqual(at(addDays(last, 20), w.concat(went(addDays(last, 10), 2))).week, 10, 'a short run ten days in: hold');
  assert.strictEqual(at(addDays(last, 21), w.concat(went(addDays(last, 20), 2))).week, 6, 'a short run after the gap: still week 6');
  assert.strictEqual(at(addDays(last, 28), w.concat(went(addDays(last, 21), 8))).week, 7, 'week 6 run after the gap: on to 7');
});
check('nothing low enough gives week 1, and the step back never moves forward', () => {
  assert.strictEqual(at(addDays(sat(1), 14), through(1)).week, 1);
  for (let done = 1; done <= 12; done++) for (const gap of [14, 28, 90]) {
    const w = through(done);
    assert.ok(at(addDays(sat(done), gap), w).week <= at(addDays(sat(done), 8), w).week, `${done}/${gap}`);
  }
});
check('never later than the old calendar week, whatever day the week starts on', () => {
  for (const ws of ['mon', 'sat', 'sun']) for (let d = 0; d < 90; d++) {
    const today = addDays(START, d);
    const w = []; for (let i = 0; i <= d; i++) w.push(went(addDays(START, i), 20));
    const s = at(today, w, {}, ws);
    assert.ok(s.week <= Math.min(12, Math.floor(d / 7) + 1), `${ws} day ${d}: ${s.week}`);
  }
});
check('the last rung stays the last rung; a run after today is not counted', () => {
  assert.strictEqual(at(addDays(START, 84), through(12)).week, 12);
  assert.strictEqual(at(START, [went(sat(1), 4)]).done, false);
});
check('no ladder, no start or a start ahead: null', () => {
  assert.strictEqual(at(START, [], { ladder: undefined }), null);
  assert.strictEqual(at(START, [], { start_date: '' }), null);
  assert.strictEqual(at(addDays(START, -1), []), null);
});
check('a chosen week: counts on from its date, resets the clock, works without a start date', () => {
  const from = addDays(START, 63);
  const fm = { ladder_week: '5', ladder_week_from: from };
  assert.deepStrictEqual([at(from, [], fm).week, at(from, [], fm).manual], [5, true]);
  assert.strictEqual(at(addDays(from, 13), [], fm).week, 5);
  assert.strictEqual(at(addDays(from, 7), [went(addDays(from, 5), 7)], fm).week, 6);
  assert.strictEqual(at(addDays(from, 7), [went(addDays(from, -1), 7)], fm).week, 5, 'a run before the choice is not counted');
  assert.strictEqual(at(from, [], { ...fm, start_date: '' }).week, 5);
  assert.ok(at(addDays(from, 14), [], fm).week < 5, 'two weeks off after the choice steps back');
  assert.strictEqual(at(from, [], { ladder_week: 'x', ladder_week_from: from }).week, 1, 'an unreadable choice is no choice');
  assert.strictEqual(at(from, [], { ladder_week: '99', ladder_week_from: from }).week, 1);
});

/* ---- the note ---- */
const NOTE = ['---', 'parallel: true', 'ladder: [4, 5, 6, 5, 7]', `start_date: ${START}`, 'my_key: keep me', '---', '', 'Prose [[Link]].', '', '## Long Run (sat)', '', '- Long Trail Run | 1 x per the ladder', ''].join('\n');
const PATH = 'Gym/Plans/Trail.md';
const { makeIo } = fake.loadSrc('data.js');
check('a chosen week survives a reload; only its two lines are written', async () => {
  const v = fake.makeVault([[PATH, NOTE]]); const io = makeIo(fake.makePlugin(v));
  const from = addDays(START, 30);
  const rec = (await io.loadAll()).plans[0];
  assert.strictEqual(await io.setRunWeek(rec, 3, from), true);
  const text = v._disk.get(PATH);
  assert.strictEqual(text.replace('ladder_week: 3\n', '').replace(`ladder_week_from: ${from}\n`, ''), NOTE);
  const again = (await makeIo(fake.makePlugin(v)).loadAll()).plans[0];
  for (const p of [rec, again]) assert.strictEqual(L.runWeek(p, { workouts: [], exercises, today: from, weekStart: 'mon' }).week, 3);
});
check('a chosen week is not written over a note that has not downloaded', async () => {
  const v = fake.makeVault([[PATH, NOTE]]); const io = makeIo(fake.makePlugin(v));
  const rec = (await io.loadAll()).plans[0];
  v.undownload(PATH);
  assert.strictEqual(await io.setRunWeek(rec, 3, START), false);
  assert.strictEqual(v._disk.get(PATH), NOTE);
});

/* ---- the screens ---- */
const RealDate = Date;
function on(iso, fn) {
  const [y, m, d] = iso.split('-').map(Number), fixed = new RealDate(y, m - 1, d, 12).getTime();
  global.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(fixed); } static now() { return fixed; } };
  try { return fn(); } finally { global.Date = RealDate; }
}
const norm = s => s.replace(/\s+/g, ' ').trim();
function rig(workouts, fm, settings) {
  const plan = mk(fm); const saved = [];
  const ctx = {
    app: {}, data: { workouts, exercises, plans: [plan], goals: [], body: [], profile: { fm: {}, body: '' } }, settings: { weekStart: 'mon', ...settings }, state: {},
    nav() {}, startLog() {}, runPlan: () => plan, notice() {}, rerender() {}, reload: async () => {},
    io: { setRunWeek: async (p, week, from) => { saved.push([week, from]); return true; } },
  };
  ctx.plugin = { settings: ctx.settings, saveSettings: async () => { ctx.savedSettings = true; } };
  return { plan, ctx, saved };
}
const page = (r, today) => on(today, () => T.render(running, r.ctx));
const button = (root, label) => T.findAll(root, 'gv-btn').find(b => norm(b.textContent) === label);
const headline = root => norm(T.findAll(root, 'gv-mark')[0].textContent);

check('Running: headline, week list and strip say the same week', () => {
  const root = page(rig(through(2)), addDays(START, 63 + 1));
  assert.strictEqual(headline(root), '4 km', 'long gap: back at week 1');
  const r2 = page(rig(through(2)), addDays(START, 14));
  assert.strictEqual(headline(r2), '6 km');
  assert.match(norm(T.findAll(r2, 'gv-hero-sub')[0].textContent), /^Week 3 of 12/);
  assert.ok(T.findAll(r2, 'gv-runday').some(n => /Long Trail Run.*6 km/.test(norm(n.textContent))));
  assert.match(norm(T.findAll(r2, 'gv-rung').find(n => /now/.test(n.className)).textContent), /w3$/);
});
check('"Set my week" offers every rung and saves the pick with today\'s date', async () => {
  const r = rig([]); const today = addDays(START, 20);
  const root = page(r, today);
  opened.length = 0; button(root, 'Set my week').click();
  const f = opened[0].fields[0];
  assert.strictEqual(f.options.length, 12); assert.strictEqual(f.options[2][1], 'Week 3 · 6 km'); assert.strictEqual(String(f.value), '1');
  await on(today, () => opened[0].onSubmit({ week: '3' }));
  assert.deepStrictEqual(r.saved, [[3, today]]);
});
check('"Repeat this week" after the long run keeps the week next week too', async () => {
  const r = rig(through(1)); const today = sat(1);
  on(today, () => button(T.render(running, r.ctx), 'Repeat this week').click()); await null;
  assert.deepStrictEqual(r.saved, [[1, addDays(START, 7)]]);
  const fm = { ladder_week: 1, ladder_week_from: addDays(START, 7) };
  assert.strictEqual(at(today, through(1), fm).week, 1);
  assert.strictEqual(at(addDays(START, 8), through(1), fm).week, 1, 'the run already done does not count again');
  assert.strictEqual(at(addDays(START, 14), through(1).concat(went(sat(2), 4)), fm).week, 2);
});
check('"Repeat this week" before the long run counts from today', async () => {
  const r = rig(through(1)); const today = addDays(START, 8);
  on(today, () => button(T.render(running, r.ctx), 'Repeat this week').click()); await null;
  assert.deepStrictEqual(r.saved, [[2, today]]);
});
const NOTICE = /Your running plan now follows the runs you log\. You're on week 3 \(6 km\)\. Ran more than that\? Set your week\./;
check('a plan already under way: one notice, no write to the note, gone once seen or once a week is chosen', async () => {
  const w = [went(sat(3), 4), went(sat(4), 5), went(sat(5), 2)], today = addDays(START, 35);
  const r = rig(w); const root = page(r, today);
  assert.match(norm(root.textContent), NOTICE); assert.deepStrictEqual(r.saved, []);
  button(root, 'Got it').click(); await null;
  assert.ok(r.ctx.savedSettings); assert.doesNotMatch(norm(page(r, today).textContent), /now follows the runs/);
  assert.doesNotMatch(norm(page(rig(w, { ladder_week: 3, ladder_week_from: today }), today).textContent), /now follows the runs/);
});
check('no notice when the runs kept up with the calendar', () => {
  assert.doesNotMatch(norm(page(rig(through(2)), addDays(START, 14)).textContent), /now follows the runs/);
});
check('Today and the export say the same week', () => {
  const today = sat(3), r = rig(through(2));
  const o = { workouts: r.ctx.data.workouts, exercises, today, weekStart: 'mon' };
  const long = r.plan.model.days.find(d => /long/i.test(d.name)), easy = r.plan.model.days.find(d => !/long/i.test(d.name));
  assert.strictEqual(L.runWeekOn(r.plan, long, o).km, 6); assert.strictEqual(L.runWeekOn(r.plan, easy, o), null);
  /* The run as the day's own session, then as the card beside a lifting day. */
  const lift = { plan: { name: 'Lifts', fm: { active: true }, model: { days: [] } }, day: { name: 'Push', weekday: 'sat', items: [{ exercise: 'Dips', sets: 3, target: '8' }], notes: [] } };
  const todayRoot = days => on(today, () => T.render(dashboard, { ...r.ctx, activePlan: () => r.plan, activePlanIsImplicit: () => false, mainPlans: () => [r.plan], parallelPlans: () => [], fallbackPlans: () => [], daysOn: () => days }));
  const own = { plan: r.plan, day: long };
  assert.match(norm(T.findAll(todayRoot([own]), 'gv-rx')[0].textContent), /Long Trail Run.*Week 3 · 6 km$/);
  assert.match(norm(T.findAll(todayRoot([lift, own]), 'gv-alsotoday')[0].textContent), /Week 3 · 6 km/);
  const md = exportMod.buildSummary(r.ctx.data, { today, weekStart: 'mon', days: 0 });
  assert.match(md, /Currently week 3 of 12 — target 6 km\./);
  assert.strictEqual(JSON.parse(exportMod.buildJson(r.ctx.data, { today, weekStart: 'mon', days: 0 })).plans[0].ladder_week_now, 3);
});
check('"Repeat this week" pressed again after the long run still repeats it', async () => {
  const today = sat(1), from = addDays(START, 7), r = rig(through(1), { ladder_week: 1, ladder_week_from: from });
  on(today, () => button(T.render(running, r.ctx), 'Repeat this week').click()); await null;
  assert.deepStrictEqual(r.saved, [[1, from]]);
});
run('audit-1222 running ladder');
