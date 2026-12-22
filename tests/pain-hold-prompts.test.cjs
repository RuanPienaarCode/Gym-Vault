'use strict';
/* PAIN CHECK, part 3: an exercise on hold is quiet everywhere. No prompt asks for more
   (Today's PB in reach, the live "Beat n", NEW BEST, GOAL HIT, record XP, the weekly
   quest's name, a challenge's beat text, the run distance), while the plan, the sets,
   the history and the Records stay as they are. Every prompt is first shown to appear
   WITHOUT the hold, so silence is never just a missing fixture. Real controller and
   pages (live-session-harness). Made-up data. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const P = require('../src/pain');
const progress = require('../src/progress');
const ladder = require('../src/run-ladder');
const rewardsFlow = require('../src/rewards-flow');
const { applyCompletion, renderComplete } = require('../src/page-session');
const { ChallengeModal } = require('../src/challenge-modal');
const { todayISO, addDays } = require('../src/dates');
const { makeRunner } = require('./gym-fake-vault.js');

const t = makeRunner();
const ago = n => addDays(todayISO(), -n);
const rec = (exercise, o) => Object.assign({ exercise, score: null, area: '', sharp: false, nerve: false }, o);
const row = (exercise, set, o) => Object.assign({ exercise, set, reps: '', weight_kg: '', seconds: '', note: '', distance_km: '' }, o);
const old = (pain, o) => Object.assign(H.workout(ago(3), [1, 2].map(n => row('Push-ups', n, { reps: '12' })).concat([row('Plank', 1, { seconds: '40' })])), { pain }, o);
const WEEK = (name, items) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `## ${name} (${d})\n\n${items}\n`).join('\n');
const PLAN = '## Day A (any)\n\n- Push-ups | 2 x 10-20\n- Plank | 1 x 30-90s\n';
const push = (score, o) => [rec('Push-ups', { score, ...o })];
async function boot(o) {
  H.killProcess(); H.modals.length = 0; H.notices.length = 0; H.speech.length = 0;
  return H.boot({ planBody: PLAN, ...o, settings: { guideRestSeconds: 0, ...(o && o.settings) } });
}
const q = (b, sel) => H.page(b.ctx).querySelector(sel);
const txt = b => H.page(b.ctx).textContent;
async function guided(o) {
  const b = await boot(o);
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  H.advance(6000);
  return b;
}
const both = async (fn, bad = push(4)) => [await fn([old([])]), await fn([old(bad)])];

t.check('hold hides "PB in reach" on Today and says why instead', async () => {
  const [free, held] = await both(async workouts => { const b = await boot({ workouts }); return [q(b, '.gv-pb-reach'), txt(b), q(b, '.gv-rx-hold')]; });
  assert.ok(free[0]); assert.ok(!free[2]);
  /* Plank may take the nudge over; Push-ups must not have it. */
  assert.ok(!held[0] || !/reps/.test(held[0].textContent), 'Push-ups on hold still got the nudge');
  assert.strictEqual(held[2].textContent, 'Pain 4 last time. Keep it where it is, no extra reps.');
});
t.check('hold hides the live "Beat n" target', async () => {
  const [free, held] = await both(async workouts => q(await guided({ workouts }), '.gv-pb-target'));
  assert.ok(free); assert.ok(!held);
});
const BAND = [{ name: '20 Push-ups', fm: { metric: 'exercise-reps', exercise: 'Push-ups', target: 20 }, file: { path: 'g.md' } },
  { name: 'One minute', fm: { metric: 'exercise-duration', exercise: 'Plank', target: 60 }, file: { path: 'h.md' } }];
const finish = (b, ei, values, kind) => {
  const d = b.ctx.state.logDraft;
  return applyCompletion(b.ctx, d, b.ctx.state.session, d.entries[ei].sets[0], d.entries[ei], values, { observed: [kind] });
};
t.check('a set done on hold announces no NEW BEST and no GOAL HIT, and still counts as a set', async () => {
  const [free, held] = await both(async workouts => { const b = await guided({ workouts, goals: BAND }); return { b, said: finish(b, 0, { reps: '25' }, 'reps') }; });
  assert.deepStrictEqual(free.said.map(s => s.split(' ·')[0]), ['NEW BEST', 'GOAL HIT']);
  assert.deepStrictEqual(held.said, []);
  assert.strictEqual(held.b.ctx.state.session.records.length, 0);
  assert.strictEqual(held.b.ctx.state.logDraft.entries[0].sets[0].reps, '25');
  assert.strictEqual(held.b.ctx.state.logDraft.entries[0].sets[0].done, true);
});
t.check('hold on one exercise does not silence another', async () => {
  const b = await guided({ workouts: [old(push(8))], goals: BAND });
  assert.deepStrictEqual(finish(b, 1, { seconds: '70' }, 'seconds').map(s => s.split(' ·')[0]), ['NEW BEST', 'GOAL HIT']);
});
t.check('a record broken before the pain was marked is neither shown nor paid', async () => {
  const b = await guided({ workouts: [old([])], goals: BAND });
  finish(b, 0, { reps: '25' }, 'reps');
  const draft = b.ctx.state.logDraft, sess = b.ctx.state.session;
  const see = () => { const root = new H.N('div'); renderComplete(b.ctx, root, draft, sess); return root.textContent; };
  assert.ok(/record broken · 1 goal hit/.test(see())); assert.strictEqual(rewardsFlow.sessionInputs(b.ctx, draft).records.length, 1);
  draft.pain = push(5);
  assert.ok(!/record|goal hit/i.test(see()), see());
  assert.deepStrictEqual(rewardsFlow.sessionInputs(b.ctx, draft).records, [], 'record XP');
  draft.pain = push(1);
  assert.strictEqual(rewardsFlow.sessionInputs(b.ctx, draft).records.length, 1, 'a corrected answer gives them back');
});
t.check('hold keeps the history, the Records and the sets', async () => {
  const b = await boot({ workouts: [old(push(7))] });
  assert.strictEqual(b.ctx.data.workouts[0].rows.length, 3);
  b.ctx.nav('records');
  assert.ok(/Push-ups/.test(txt(b)) && /12/.test(txt(b)));
});
t.check('the weekly quest does not name an exercise on hold', async () => {
  const [free, held] = await both(async workouts => {
    const b = await boot({ workouts, planBody: WEEK('Day A', '- Push-ups | 2 x 10') });
    return rewardsFlow.questFor(b.ctx, null);
  });
  assert.ok(/of Push-ups$/.test(free.title), free.title);
  assert.ok(/this week$/.test(held.title) && !/Push-ups/.test(held.title), held.title);
  assert.strictEqual(held.target, free.target, 'the total is the same');
});
const CH = [{ name: '50 Push-ups', fm: { metric: 'exercise-reps', exercise: 'Push-ups', target: 50, challenge: 'weekly', started: ago(20) }, file: { path: 'c.md' } }];
t.check('hold hides a challenge\'s beat text and "to go", shows On hold, and still opens it', async () => {
  const [free, held] = await both(async workouts => { const b = await boot({ workouts, goals: CH }); b.ctx.nav('goals'); return b; });
  assert.ok(/beat \d/i.test(q(free, '.gv-goal-challenge').textContent));
  assert.strictEqual(q(held, '.gv-goal-challenge').textContent, 'On hold after pain 4 last time.');
  H.modals.length = 0;
  H.click(q(held, '.gv-goal-start'));
  const m = H.modals[0];
  assert.ok(m instanceof ChallengeModal);
  assert.ok(/On hold/.test(m.contentEl.textContent));
  assert.ok(!/beat|to go/i.test(m.contentEl.textContent), m.contentEl.textContent);
  assert.strictEqual(m.target, null);
  const max = m.contentEl.querySelector('.gv-challenge-mode');
  assert.ok(!max.disabled, 'advice, never a lock');
  /* The run itself: a count past the goal is reported plainly. */
  m.begin('max', []);
  m.run = { ...m.run, sets: [60], current: 0 };
  m.finish();
  assert.ok(/60/.test(m.contentEl.textContent) && !/beat|goal reached|short of|baseline/i.test(m.contentEl.textContent), m.contentEl.textContent);
});
t.check('a challenge go on hold earns no record XP', async () => {
  const flow = require('../src/challenge-flow');
  const real = rewardsFlow.awardWithin;
  const [free, held] = await both(async workouts => {
    const b = await boot({ workouts, goals: CH });
    let got; rewardsFlow.awardWithin = async (_c, d) => { got = d.records; return null; };
    try { await flow.saveRun(b.ctx, CH[0], [30], 'max', Date.now()); } finally { rewardsFlow.awardWithin = real; }
    assert.strictEqual(b.saved.length, 1, 'the go is still saved');
    return got;
  });
  assert.strictEqual(free.length, 1); assert.deepStrictEqual(held, []);
});

/* ---- running ---- */
const RUNS = [H.ex('Long Run', { unit: 'km', type: 'cardio' }), H.ex('Easy Run', { unit: 'km', type: 'cardio' }), H.ex('Recovery Walk', { unit: 'km', type: 'cardio' })];
const run = (n, km, pain, name = 'Long Run') => ({ ...H.workout(ago(n), [row(name, 1, { distance_km: String(km) })]), pain: pain || [] });
const RUNPLAN = WEEK('Long run', '- Long Run | per the ladder');
async function running(workouts) {
  const b = await boot({ workouts, exercises: RUNS, planBody: RUNPLAN });
  const plan = b.ctx.data.plans[0];
  Object.assign(plan.fm, { kind: 'run', ladder: [4, 5, 6, 7], start_date: ago(28) });
  b.ctx.runPlan = () => plan;
  b.before = JSON.stringify(plan);
  b.ctx.nav('running');
  return b;
}
t.check('running: 3-5 shows the last completed ladder distance as a maximum, and the plan note is unchanged', async () => {
  const free = await running([run(8, 4)]), held = await running([run(8, 4, [rec('Long Run', { score: 4 })])]);
  assert.strictEqual(q(free, '.gv-hero-title').textContent, '5 km');
  assert.strictEqual(q(held, '.gv-hero-title').textContent, 'Up to 4 km');
  assert.ok(/pain 4.*4 km is the most.*not a goal/.test(q(held, '.gv-hero-sub').textContent));
  const week = H.page(held.ctx).querySelectorAll('.gv-runday-rx').map(n => n.textContent);
  assert.strictEqual(week.filter(x => x === 'Up to 4 km').length, 7);
  assert.ok(!week.some(x => /^\d+ km/.test(x)), week.join());
  assert.strictEqual(JSON.stringify(held.ctx.data.plans[0]), held.before);
});
t.check('running: on hold with no ladder to shorten, the page still says so', async () => {
  const b = await running([run(8, 4, [rec('Long Run', { score: 4 })])]);
  delete b.ctx.data.plans[0].fm.ladder; b.ctx.rerender();
  assert.ok(/Pain 4 last time\. Keep it where it is/.test(txt(b)));
});
t.check('running: a shorter distance from the after-a-break rule wins', () => {
  const hold = P.holdFor([run(40, 7, [rec('Long Run', { score: 4 })])], 'Long Run');
  assert.strictEqual(ladder.runLimit({ week: 1, km: 3, lastKm: 6 }, hold).km, 3);
  assert.strictEqual(ladder.runLimit({ week: 4, km: 7, lastKm: 6 }, hold).km, 6);
});
t.check('running: 6+ or a flag shows no distance and suggests resting; a walk is offered only without the nerve flag', async () => {
  const seven = await running([run(8, 4, [rec('Easy Run', { score: 7 })], 'Easy Run')]);
  assert.strictEqual(q(seven, '.gv-hero-title').textContent, 'Rest from runs');
  assert.ok(!/\d+ km/.test(q(seven, '.gv-hero').textContent + q(seven, '.gv-runday-rx').textContent));
  assert.ok(H.byText(H.page(seven.ctx), 'Recovery Walk, if walking doesn’t hurt'));
  assert.ok(q(seven, '.gv-runday').querySelector('button') || q(seven, '.gv-runday.done'), 'the Log button stays: advice, never a lock');
  const nerve = await running([run(8, 4, [rec('Long Run', { score: 0, nerve: true })])]);
  assert.ok(/doctor or physio/.test(q(nerve, '.gv-hero-sub').textContent));
  assert.ok(!/Recovery Walk/.test(txt(nerve)));
});
t.check('running: pain on a walk does not hold the runs, and a clear check on any run lifts it', async () => {
  assert.strictEqual(ladder.runHold({ workouts: [run(5, 2, [rec('Recovery Walk', { score: 8 })], 'Recovery Walk')], exercises: RUNS }), null);
  const two = [run(5, 2, [rec('Easy Run', { score: 8 })], 'Easy Run'), run(3, 2, [rec('Long Run', { score: 1 })])];
  assert.strictEqual(ladder.runHold({ workouts: two, exercises: RUNS }), null);
  const oneNote = [{ ...run(3, 2), pain: [rec('Easy Run', { score: 8 }), rec('Long Run', { score: 0 })] }];
  assert.strictEqual(ladder.runHold({ workouts: oneNote, exercises: RUNS }).level, 'stop', 'the worse answer of one session stands');
});
t.check('Today prints the run limit, not the ladder\'s target', async () => {
  const b = await running([run(8, 4, [rec('Long Run', { score: 4 })])]);
  b.ctx.nav('dashboard');
  const li = q(b, '.gv-rx').textContent + (q(b, '.gv-alsotoday') || { textContent: '' }).textContent;
  assert.ok(/Up to 4 km/.test(li) && !/Week 2/.test(li), li);
});

/* ---- before a session ---- */
t.check('setup lists the exercises on hold and why, before the clock starts', async () => {
  const open = async (pain, mode) => { const b = await boot({ workouts: [old(pain)], settings: { guideMode: mode } }); const pl = b.ctx.activePlan(); b.ctx.startGuided(pl, pl.model.days[0]); return b; };
  assert.ok(!q(await open([], 'timed'), '.gv-holds'));
  const b = await open([rec('Push-ups', { score: 4 }), rec('Plank', { score: 7 })], 'timed');
  const box = q(b, '.gv-holds').textContent;
  assert.ok(/Two to go easy on/.test(box), box);
  assert.ok(/Push-upsPain 4 last time\. Keep it where it is, no extra reps\./.test(box), box);
  assert.ok(/PlankPain 7 last time\. Best to sit this one out\./.test(box), box);
  assert.ok(/clock won’t stop to ask/.test(box), box);
  const reps = q(await open(push(4), 'reps'), '.gv-holds').textContent;
  assert.ok(/One to go easy on/.test(reps) && !/clock/.test(reps), reps);
});
t.check('pain on one run holds every run on every screen, and a walk not at all', async () => {
  const ex = [H.ex('Long Run', { unit: 'km', type: 'cardio' }), H.ex('Easy Run', { unit: 'km', type: 'cardio' }), H.ex('Recovery Walk', { unit: 'km', type: 'cardio' }), H.ex('Push-ups')];
  const body = '## Day A (any)\n\n- Easy Run | 1 x 3 km\n- Recovery Walk | 1 x 2 km\n- Push-ups | 2 x 10\n';
  const b = await boot({ planBody: body, exercises: ex, workouts: [{ ...H.workout(ago(3), [row('Long Run', 1, { distance_km: '4' })]), pain: [rec('Long Run', { score: 7 })] }] });
  assert.strictEqual(P.holdIn(b.ctx, 'Easy Run').level, 'stop');
  assert.strictEqual(P.holdIn(b.ctx, 'Recovery Walk'), null); assert.strictEqual(P.holdIn(b.ctx, 'Push-ups'), null);
  assert.deepStrictEqual(P.recordsOffHold(b.ctx, [{ exercise: 'Easy Run' }, { exercise: 'Push-ups' }]).map(r => r.exercise), ['Push-ups']);
  assert.strictEqual(P.holdFor(b.ctx.data.workouts, 'Easy Run', { exercises: ex }).score, 7);
  const pl = b.ctx.activePlan(); b.ctx.startGuided(pl, pl.model.days[0]);
  const box = q(b, '.gv-holds').textContent;
  assert.ok(/One to go easy on/.test(box) && /Easy Run/.test(box), box);
});
t.check('a ride, a row or a swim in km is no run: neither holds the other', () => {
  const km = n => H.ex(n, { unit: 'km', type: 'cardio' });
  const ex = ['Long Run', 'Easy Run', 'Cycling', 'Bike Ride', 'Rowing', 'Swim'].map(km);
  const at = (name, on) => P.holdFor([{ ...H.workout(ago(3), [row(on, 1, { distance_km: '4' })]), pain: [rec(on, { score: 7 })] }], name, { exercises: ex });
  for (const other of ['Cycling', 'Bike Ride', 'Rowing', 'Swim']) {
    assert.strictEqual(at('Long Run', other), null, other); assert.strictEqual(at(other, 'Long Run'), null, other);
    assert.ok(at(other, other), `${other} still holds itself`);
  }
  assert.ok(at('Easy Run', 'Long Run'));
});
t.check('a run spelled as in the plan is the run of its note', () => {
  const ex = [H.ex('Run-Walk', { unit: 'km' }), H.ex('Long Run', { unit: 'km' })];
  const ws = [{ ...H.workout(ago(3), [row('Run/Walk', 1, { seconds: '600' })]), pain: [rec('Run/Walk', { score: 7 })] }];
  assert.ok(P.holdFor(ws, 'Long Run', { exercises: ex }));
});
t.check('Today\'s last session is a session, not a pain check on its own', async () => {
  const check = { ...H.workout(ago(1), []), pain: [rec('Push-ups', { score: 1 })] }; check.fm.kind = P.CHECK_KIND;
  const b = await boot({ workouts: [old([]), check] });
  assert.ok(/Last: [^·]+ · 3 sets/.test(txt(b)), txt(b)); assert.ok(!/· 0 sets/.test(txt(b)), txt(b));
});
t.check('recordPrompt hears the answer given in the session in progress', () => {
  const item = { exercise: 'Push-ups', target: '10-20', sets: 2 }, plan = { name: 'p', fm: { active: 'true' } };
  const o = { plan, workouts: [old([])], exercises: [H.ex('Push-ups')], unit: 'kg', today: todayISO() };
  assert.ok(progress.recordPrompt(item, o));
  assert.strictEqual(progress.recordPrompt(item, { ...o, current: { date: todayISO(), pain: push(3) } }), null);
});
t.run('pain-hold-prompts').then(() => process.exit(process.exitCode || 0));   // a live screen's timers are still open
