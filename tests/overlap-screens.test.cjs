'use strict';
/* THE SAME EXERCISE IN TWO PLANS, part 4: the card on the setup screen, the sheet before the
   log, and what Plans and Today say after. Real controller and pages. Made-up plans. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const F = require('./overlap-fixtures');
const { todayISO, addDays } = require('../src/dates');

const queue = [];
const t = {
  check(name, fn) { queue.push([name, fn]); },
  async run(label) {
    let failed = 0;
    for (const [name, fn] of queue) {
      try { await fn(); console.log(`  ok   ${name}`); }
      catch (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message || e).split('\n').join('\n       ')}`); }
    }
    console.log(failed ? `${label}: ${failed} of ${queue.length} guard(s) FAILED` : `${label} OK (${queue.length} guards)`);
    if (failed) process.exitCode = 1;
  },
};
const EX = [H.ex('Plank', { unit: 'seconds' }), H.ex('Goblet Squat', { unit: 'kg' }), H.ex('Dead Bug'), H.ex('Hollow Hold', { unit: 'seconds' })];
/* The two plans in one vault, and the screen of one of them. */
async function boot(o) {
  H.killProcess(); H.modals.length = 0; H.notices.length = 0;
  const { plans = [F.MAIN(), F.ADDON()], workouts = [], settings, ...rest } = o || {};
  const b = await H.boot({ exercises: EX, ...rest, settings: { soundMode: 'silent', rewards: false, ...settings }, data: { plans, workouts } });
  b.plan = i => b.ctx.data.plans[i || 0];
  return b;
}
const page = b => H.page(b.ctx);
const btn = (root, re) => root.querySelectorAll('button').find(x => re.test(x.textContent.trim()) || re.test(x.getAttribute('aria-label') || ''));
const tap = (root, re) => { const n = btn(root, re); assert.ok(n, `no button ${re} in "${root.textContent}"`); assert.ok(!n.disabled, `${re} is disabled`); H.click(n); };
const setup = async (o, i) => { const b = await boot(o); b.ctx.startGuided(b.plan(i), b.plan(i).model.days[0]); return b; };
const log = async (o, i, opts) => { const b = await boot(o); b.ctx.startLog(b.plan(i), b.plan(i).model.days[0], opts); return b; };
const cards = root => root.querySelectorAll('.gv-both');
const sheet = () => H.modals.filter(m => m.modalEl && m.modalEl._cls.has('gv-sheet-both')).pop();
const draft = b => b.ctx.state.logDraft;
const sets = b => draft(b).entries.map(e => [e.exercise, e.sets.length, e.target]);
const OVER = [{ exercise: 'Plank', lines: [F.LINE] }];
const doneNote = (rows, also) => F.note(todayISO(), 'Example Plan', 'Lower A', rows || F.rows('Plank', 3, { seconds: '30' }), also);

t.check('guided: the card is there before the start, set to "Do it once"', async () => {
  const b = await setup();
  const [c, extra] = cards(page(b));
  assert.ok(c && !extra);
  for (const re of [/Both plans have Plank today/, /3 × 30s/, /The most sets of the two, for the shorter time\. Counts for both plans\./, /Example Plan: 3 × 40s/, /Example Add-on: 2 × 30s/]) assert.ok(re.test(c.textContent), `${re} in ${c.textContent}`);
  assert.deepStrictEqual(c.querySelectorAll('[role=radio]').map(r => [r.textContent, r.getAttribute('aria-checked')]), [['Do it once', 'true'], ['Do both', 'false']]);
  assert.strictEqual(draft(b), null, 'nothing has started');
});
t.check('guided: "Do it once" starts the one target, and the session knows both plans', async () => {
  const b = await setup();
  assert.ok(/2 exercises · 6 sets/.test(page(b).textContent), 'the line by the button says the same');
  tap(page(b), /^Start session$/);
  assert.deepStrictEqual(sets(b), [['Goblet Squat', 3, '10'], ['Plank', 3, '30s']]);
  assert.deepStrictEqual(draft(b).overlap, OVER);
});
t.check('guided on the clock: the choice goes with it too', async () => {
  const b = await setup({ settings: { guideMode: 'timed' } });
  tap(page(b), /^Start \d+ minutes?$/);
  assert.ok(draft(b).timed); assert.deepStrictEqual(draft(b).overlap, OVER);
  assert.strictEqual(draft(b).entries[1].target, '30s');
});
t.check('guided: "Do both" starts the plan as written and counts for that plan only', async () => {
  const b = await setup();
  tap(cards(page(b))[0], /^Do both$/);
  assert.ok(/3 × 40s\s*\+ 2 × 30s/.test(cards(page(b))[0].textContent), cards(page(b))[0].textContent);
  assert.ok(/Example Plan first, then Example Add-on/.test(cards(page(b))[0].textContent));
  tap(page(b), /^Start session$/);
  assert.deepStrictEqual(sets(b)[1], ['Plank', 3, '40s']); assert.ok(!('overlap' in draft(b)));
});
t.check('log: the same card comes up in a sheet, and closing it starts nothing', async () => {
  const b = await log();
  assert.ok(sheet(), 'no sheet'); assert.strictEqual(draft(b), null);
  assert.strictEqual(sheet().modalEl.getAttribute('role'), 'dialog');
  assert.strictEqual(cards(sheet().contentEl).length, 1);
  sheet().close();
  assert.strictEqual(draft(b), null); assert.notStrictEqual(b.ctx.state.page, 'log');
});
t.check('log: Start in the sheet opens the log with the choice', async () => {
  const b = await log();
  tap(sheet().contentEl, /^Start session$/);
  assert.strictEqual(b.ctx.state.page, 'log');
  assert.deepStrictEqual(sets(b)[1], ['Plank', 3, '30s']); assert.deepStrictEqual(draft(b).overlap, OVER);
  const c = await log();
  tap(sheet().contentEl, /^Do both$/); tap(sheet().contentEl, /^Start session$/);
  assert.deepStrictEqual(sets(c)[1], ['Plank', 3, '40s']); assert.ok(!('overlap' in draft(c)));
});
t.check('closing the sheet keeps a session that was already open', async () => {
  const b = await log();
  tap(sheet().contentEl, /^Start session$/); const was = draft(b);
  b.ctx.startLog(b.plan(1), b.plan(1).model.days[0]); sheet().close();
  assert.strictEqual(draft(b), was); assert.ok(!H.modals.some(m => m.kind === 'confirm'), 'and asked nothing');
});
t.check('an add-on "any day" section warns when the user starts it, both ways', async () => {
  const plans = () => [F.MAIN(), F.ADDON(null, 'any')];
  const b = await setup({ plans: plans() }, 1);
  assert.ok(/Example Add-on: 2 × 30s/.test(cards(page(b))[0].textContent));
  await log({ plans: plans() }, 1);
  assert.strictEqual(cards(sheet().contentEl).length, 1);
});
t.check('no warning for freestyle, a past date, a paused add-on or a written rest day', async () => {
  const b = await boot();
  b.ctx.startLog(null, null); assert.ok(!sheet()); assert.ok(draft(b));
  const past = await log(null, 0, { date: addDays(todayISO(), -1) });
  assert.ok(!sheet()); assert.deepStrictEqual(sets(past)[1], ['Plank', 3, '40s']);
  await log(null, 0, { date: todayISO() }); assert.ok(sheet(), 'today by name is today');
  const paused = F.ADDON(); paused.fm.paused = 'true';
  assert.strictEqual(cards(page(await setup({ plans: [F.MAIN(), paused] }))).length, 0);
  await log({ plans: [F.MAIN(), paused] }); assert.ok(!sheet());
  const rest = F.plan('Example Add-on', `## Rest (${F.wkToday()})\n\n- Plank | 2 x 30s\n`, { parallel: 'true' });
  assert.strictEqual(cards(page(await setup({ plans: [F.MAIN(), rest] }))).length, 0);
  assert.strictEqual(cards(page(await setup())).length, 1, 'and without any of those it does');
});

/* ---- targets to pick ---- */
const odd = () => [F.MAIN('- Goblet Squat | 3 x 10\n- Plank | 3 x 40s'), F.ADDON('- Plank | 2 x submax')];
t.check('targets that cannot be compared are both shown, and the picked one is used', async () => {
  const b = await setup({ plans: odd() });
  assert.deepStrictEqual(cards(page(b))[0].querySelectorAll('.gv-fchip').map(c => [c.textContent, c.getAttribute('aria-pressed')]), [['40s', 'true'], ['submax', 'false']]);
  tap(cards(page(b))[0], /^submax$/); tap(page(b), /^Start session$/);
  assert.deepStrictEqual(sets(b)[1], ['Plank', 3, 'submax']);
});
t.check('on hold after a pain check: none is picked, and Start waits for one', async () => {
  const old = { ...F.note(addDays(todayISO(), -3), 'Example Plan', 'Lower A', F.rows('Plank', 1, { seconds: '30' })), pain: [{ exercise: 'Plank', score: 4, area: '', sharp: false, nerve: false }] };
  const b = await setup({ plans: odd(), workouts: [old] });
  assert.ok(/on hold after pain 4/.test(cards(page(b))[0].textContent));
  assert.strictEqual(cards(page(b))[0].querySelectorAll('.gv-fchip').filter(c => c.getAttribute('aria-pressed') === 'true').length, 0);
  assert.strictEqual(btn(page(b), /^Pick a target first$/).disabled, true);
  tap(cards(page(b))[0], /^40s$/); tap(page(b), /^Start session$/);
  await log({ plans: odd(), workouts: [old] });
  assert.strictEqual(btn(sheet().contentEl, /^Pick a target first$/).disabled, true);
});
const warm = () => [F.MAIN('- Plank | 1 x 20s\n- Plank | 3 x 45s'), F.ADDON('- Plank | 2 x 30s\n- Dead Bug | 2 x 8')];
t.check('a warm-up line and heavier sets: both plans\' lines are on the card, and the picked ones start as written', async () => {
  const b = await setup({ plans: warm() });
  assert.deepStrictEqual(cards(page(b))[0].querySelectorAll('.gv-both-line').map(c => [c.textContent, c.getAttribute('aria-pressed')]), [['Example Plan1 × 20s3 × 45s', 'true'], ['Example Add-on2 × 30s', 'false']]);
  tap(page(b), /^Start session$/); assert.deepStrictEqual(sets(b), [['Plank', 1, '20s'], ['Plank', 3, '45s']]);
  assert.deepStrictEqual(draft(b).overlap, OVER);
  const c = await setup({ plans: warm() });
  tap(cards(page(c))[0], /^Example Add-on/); tap(page(c), /^Start session$/);
  assert.deepStrictEqual(sets(c), [['Plank', 2, '30s']]);
});
t.check('on hold, the clearly easier plan\'s lines say Suggested', async () => {
  const old = { ...F.note(addDays(todayISO(), -3), 'Example Plan', 'Lower A', F.rows('Plank', 1, { seconds: '30' })), pain: [{ exercise: 'Plank', score: 4, area: '', sharp: false, nerve: false }] };
  const b = await setup({ plans: [F.MAIN('- Plank | 2 x 30s\n- Plank | 3 x 45s'), F.ADDON('- Plank | 2 x 30s')], workouts: [old] });
  assert.deepStrictEqual(cards(page(b))[0].querySelectorAll('.gv-both-line').map(c => [/Suggested/.test(c.textContent), c.getAttribute('aria-pressed')]), [[false, 'false'], [true, 'true']]);
});
t.check('the set dial follows the choice', async () => {
  const b = await setup();
  tap(page(b), /One more set of every exercise/); tap(cards(page(b))[0], /^Do both$/); tap(cards(page(b))[0], /^Do it once$/);
  tap(page(b), /^Start session$/);
  assert.deepStrictEqual(sets(b), [['Goblet Squat', 3, '10'], ['Plank', 3, '30s']]);
});

/* ---- the second plan, after the first was logged ---- */
t.check('second plan the same day: what is done is left out and counted, in one write', async () => {
  const b = await setup({ workouts: [doneNote()] }, 1);
  assert.ok(/Plank is already done today/.test(cards(page(b))[0].textContent));
  assert.ok(/3 sets with Example Plan\. Left out here and counted for both plans\./.test(cards(page(b))[0].textContent));
  tap(page(b), /^Start session$/); await H.flush();
  assert.deepStrictEqual(sets(b), [['Dead Bug', 2, '8']]);
  assert.deepStrictEqual(b.counted, [[doneNote().file.path, [F.LINE]]]);
  assert.deepStrictEqual(b.ctx.data.workouts[0].fm.also_done, [F.LINE]);
});
t.check('"Do it again" starts it all and counts nothing', async () => {
  const b = await setup({ workouts: [doneNote()] }, 1);
  tap(cards(page(b))[0], /^Do it again$/); tap(page(b), /^Start session$/); await H.flush();
  assert.deepStrictEqual(sets(b).map(s => s[0]), ['Plank', 'Dead Bug']); assert.deepStrictEqual(b.counted, []);
});
t.check('when nothing is left to do it is counted with no empty session, from both ways in', async () => {
  const only = () => ({ plans: [F.MAIN(), F.ADDON('- Plank | 2 x 30s')], workouts: [doneNote()] });
  const b = await setup(only(), 1);
  assert.ok(/Everything here is already done today\./.test(page(b).textContent));
  tap(page(b), /^Count for both plans$/); H.advance(10); await H.flush();
  assert.strictEqual(draft(b), null); assert.strictEqual(b.counted.length, 1); assert.strictEqual(b.ctx.state.page, 'dashboard');
  const c = await log(only(), 1);
  tap(sheet().contentEl, /^Count for both plans$/); await H.flush();
  assert.strictEqual(draft(c), null); assert.strictEqual(c.counted.length, 1);
  const d = await setup({ ...only(), workouts: [doneNote(null, [F.LINE])] }, 1);
  assert.strictEqual(btn(page(d), /^All done for today$/).disabled, true, 'already counted: nothing to press');
});
t.check('a count that could not be saved is taken back and said', async () => {
  const b = await setup({ workouts: [doneNote()], addAlsoDone: async () => { throw new Error('no room'); } }, 1);
  tap(page(b), /^Start session$/); await H.flush(); await H.flush();
  assert.ok(!('also_done' in b.ctx.data.workouts[0].fm)); assert.ok(H.notices.some(n => /no room/.test(n)), H.notices.join());
});

t.check('guided with nothing left to do never costs an open session', async () => {
  const only = [F.MAIN(), F.ADDON('- Plank | 2 x 30s')];
  const open = async () => {
    const b = await boot({ plans: only, workouts: [doneNote()] });
    b.ctx.startLog(null, null); const was = draft(b); assert.ok(was);
    b.ctx.startGuided(b.plan(1), b.plan(1).model.days[0]);
    assert.ok(draft(b) === was); assert.ok(sheet(), 'the card is shown first');
    return { b, was };
  };
  const one = await open();
  tap(sheet().contentEl, /^Count for both plans$/); await H.flush();
  assert.ok(draft(one.b) === one.was, 'counted, and the open session is still there'); assert.strictEqual(one.b.counted.length, 1);
  const two = await open();
  tap(sheet().contentEl, /^Do it again$/); tap(sheet().contentEl, /^Start session$/);
  assert.ok(draft(two.b) === two.was, 'asked before it is given up');
  H.modals[H.modals.length - 1].opts.onConfirm();
  assert.strictEqual(two.b.ctx.state.page, 'setup');
  assert.strictEqual(btn(cards(page(two.b))[0], /^Do it again$/).getAttribute('aria-checked'), 'true', 'the choice came along');
});
t.check('the pressed choice keeps the focus on the setup screen, whatever the exercise is called', async () => {
  const lines = '- The "wide" one | 3 x 10', b = await setup({ plans: [F.MAIN(lines), F.ADDON(lines)] });
  const was = btn(cards(page(b))[0], /^Do both$/), proto = Object.getPrototypeOf(was), focus = proto.focus;
  proto.focus = function () { document.activeElement = this; };
  was.focus(); H.click(was);
  const now = btn(cards(page(b))[0], /^Do both$/);
  proto.focus = focus;
  assert.ok(now !== was, 'drawn again'); assert.ok(document.activeElement === now, 'and still focused');
});

t.check('a choice that leaves one exercise opens set by set, and a mode picked by hand stays', async () => {
  const on = re => btn(page(b), re).getAttribute('aria-checked') || String(/\bon\b/.test(btn(page(b), re).className));
  const b = await setup({ plans: [F.MAIN(), F.ADDON('- Plank | 2 x 30s')], workouts: [doneNote()], settings: { guideMode: 'timed' } }, 1);
  tap(cards(page(b))[0], /^Do it again$/);
  assert.strictEqual(b.ctx.state.setupUi.mode, 'reps', 'one exercise is not a circuit');
  tap(page(b), /^Timed circuit/); tap(cards(page(b))[0], /^Count it$/); tap(cards(page(b))[0], /^Do it again$/);
  assert.strictEqual(b.ctx.state.setupUi.mode, 'timed'); assert.strictEqual(on(/^Timed circuit/), 'true');
});

/* ---- finishing ---- */
const finish = async b => { tap(page(b), /^(Save session|Finish.*)$/); H.advance(2000); await H.flush(); };
t.check('finishing saves one note that names the other plan, only for what has a set', async () => {
  const b = await log(); tap(sheet().contentEl, /^Start session$/);
  draft(b).entries[1].sets[0].done = true;
  await finish(b);
  assert.strictEqual(b.saved.length, 1);
  assert.deepStrictEqual([b.saved[0].plan, b.saved[0].day, b.saved[0].also_done], ['Example Plan', 'Lower A', [F.LINE]]);
  const c = await log(); tap(sheet().contentEl, /^Start session$/);
  draft(c).entries[0].sets[0].done = true;
  await finish(c);
  assert.strictEqual(c.saved.length, 1); assert.ok(!('also_done' in c.saved[0]));
});
t.check('the choice survives the app being closed in the middle', async () => {
  const storage = H.makeStorage();
  const b = await setup({ storage }); tap(page(b), /^Start session$/);
  draft(b).entries[1].sets[0].done = true; b.ctx.persistDraft();
  const c = await boot({ storage });
  assert.deepStrictEqual(draft(c).overlap, OVER);
  c.ctx.nav('log'); await finish(c);
  assert.deepStrictEqual(c.saved[0].also_done, [F.LINE]);
});

t.check('"Do both" is saved with the session, also after the app was closed, and the second plan does not ask', async () => {
  const storage = H.makeStorage();
  const b = await setup({ storage }); tap(cards(page(b))[0], /^Do both$/); tap(page(b), /^Start session$/);
  draft(b).entries[1].sets[0].done = true; b.ctx.persistDraft();
  const c = await boot({ storage });
  c.ctx.nav('log'); await finish(c);
  assert.deepStrictEqual([c.saved[0].do_both, 'also_done' in c.saved[0]], [[F.LINE], false]);
  const note = doneNote(); note.fm.do_both = c.saved[0].do_both;
  const d = await setup({ workouts: [note] }, 1);
  assert.strictEqual(cards(page(d)).length, 0);
  tap(page(d), /^Start session$/); assert.deepStrictEqual(sets(d), [['Plank', 2, '30s'], ['Dead Bug', 2, '8']]);
  await log({ workouts: [note] }, 1); assert.ok(!sheet(), 'nor before the log');
});

/* ---- afterwards ---- */
const rowsOf = b => page(b).querySelectorAll('.gv-plan-row').map(r => [r._cls.has('done'), r.querySelector('.gv-plan-rowsub').textContent]);
t.check('Plans shows the exercise as done for the other plan, and the day only when all of it is', async () => {
  const b = await boot({ workouts: [doneNote(null, [F.LINE])] });
  b.ctx.nav('plans', { plan: b.plan(1).name });
  const [part] = rowsOf(b);
  assert.strictEqual(part[0], false); assert.ok(/Plank done/.test(part[1]), part[1]);
  const c = await boot({ plans: [F.MAIN(), F.ADDON('- Plank | 2 x 30s')], workouts: [doneNote(null, [F.LINE])] });
  c.ctx.nav('plans', { plan: c.plan(1).name });
  const [all] = rowsOf(c);
  assert.strictEqual(all[0], true); assert.ok(/done with Example Plan/.test(all[1]), all[1]);
});
t.check('Today says so on the other plan\'s card, which has no Start once all of it is done', async () => {
  const b = await boot({ workouts: [doneNote(null, [F.LINE])] });
  const card = () => page(b).querySelector('.gv-alsotoday');
  assert.ok(/Plank done with Example Plan/.test(card().textContent), card().textContent); assert.ok(btn(card(), /^Start$/));
  const c = await boot({ plans: [F.MAIN(), F.ADDON('- Plank | 2 x 30s')], workouts: [doneNote(null, [F.LINE])] });
  const all = page(c).querySelector('.gv-alsotoday');
  assert.ok(/Done today with Example Plan/.test(all.textContent), all.textContent); assert.ok(!btn(all, /^Start$/));
  const d = await boot({ workouts: [F.note(todayISO(), 'Example Add-on', 'Core', F.rows('Plank', 3, { seconds: '30' }), ['Example Plan > Lower A > Plank'])] });
  assert.ok(/Plank done with Example Add-on/.test(page(d).querySelector('.gv-hero').textContent));
});
t.check('on a phone the setup line gives the minutes itself while Start is asking for a choice', async () => {
  const old = { ...F.note(addDays(todayISO(), -3), 'Example Plan', 'Lower A', F.rows('Plank', 1, { seconds: '30' })), pain: [{ exercise: 'Plank', score: 4, area: '', sharp: false, nerve: false }] };
  const b = await setup({ plans: odd(), workouts: [old] });
  b.ctx.isNarrow = () => true; b.ctx.rerender(); tap(page(b), /^Timed circuit$/);
  const bar = page(b).querySelector('.gv-setup-bar').textContent;
  assert.match(bar, /Pick (one|a target) first/); assert.match(bar, /\d+ intervals?, \d+ min scheduled/);
});
t.check('the Start button names the choice that is still open, not one already made', () => {
  const { startState } = require('../src/overlap-ui'); const x = { key: 'a', pending: true, target: null, options: ['1', '2'], held: 'pain 4' };
  const lines = { ...x, key: 'b', blocks: [{}, {}], suggested: 1 }, open = { ...lines, suggested: null };
  assert.strictEqual(startState({ ready: false, list: [lines, x] }, {}).label, 'Pick a target first');
  assert.strictEqual(startState({ ready: false, list: [open] }, {}).label, 'Pick one first');
});
t.run('overlap-screens');
