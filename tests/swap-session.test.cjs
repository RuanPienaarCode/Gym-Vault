'use strict';
/* EXERCISE SWAPS, part 4: the screens. "See swaps" on the set screen, on the log and in the
   pain sheet, what a pick does to the session, and what the next session suggests. Real
   controller, pages and sheets (live-session-harness). Made-up plans and sessions. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const F = require('./overlap-fixtures');
const { PainSheet } = require('../src/pain-ui');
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
const EX = [H.ex('Goblet Squat', { unit: 'kg', equipment: 'dumbbells' }), H.ex('Bodyweight Squat'), H.ex('Wall Sit', { unit: 'seconds' }),
  H.ex('Burpees'), H.ex('Box Jumps', { equipment: 'box' }), H.ex('Plank', { unit: 'seconds' }), H.ex('Dead Bug'), H.ex('Push-ups'), H.ex('My Squat Thing')];
const PLAN = '## Day A (any)\n\n- Goblet Squat | 3 x 10 @ 20kg\n- Push-ups | 2 x 10\n';
const ago = n => addDays(todayISO(), -n);
const row = (exercise, set, o) => Object.assign({ exercise, set, reps: '', weight_kg: '', seconds: '', note: '', distance_km: '' }, o);
const rec = (exercise, o) => Object.assign({ exercise, score: null, area: '', sharp: false, nerve: false }, o);
const old = (rows, pain, n) => Object.assign(H.workout(ago(n || 3), rows), { pain: pain || [] });
const HURT = o => [old([row('Goblet Squat', 1, { reps: '10', weight_kg: '20' })], [rec('Goblet Squat', o)])];

async function boot(o) {
  H.killProcess(); H.modals.length = 0; H.notices.length = 0; H.speech.length = 0;
  return H.boot({ planBody: PLAN, exercises: EX, ...o, settings: { soundMode: 'silent', guideRestSeconds: 0, rewards: false, ...(o && o.settings) } });
}
const enter = b => { H.click(H.page(b.ctx).querySelectorAll('button').find(x => /^Start/.test(x.textContent.trim()))); H.advance(6000); return b; };
async function guided(o, plan) {
  const b = await boot(o); const p = b.ctx.data.plans[plan || 0];
  b.ctx.startGuided(p, p.model.days[0]); return enter(b);
}
async function log(o, plan) { const b = await boot(o); const p = b.ctx.data.plans[plan || 0]; b.ctx.startLog(p, p.model.days[0]); return b; }
const page = b => H.page(b.ctx);
const btn = (root, re) => root.querySelectorAll('button').find(x => re.test(x.textContent.trim()) || re.test(x.getAttribute('aria-label') || ''));
const tap = (root, re) => { const n = btn(root, re); assert.ok(n, `no button ${re} in "${root.textContent}"`); assert.ok(!n.disabled, `${re} is off`); H.click(n); return n; };
const swaps = () => H.modals.filter(m => m.modalEl && m.modalEl._cls.has('gv-sheet-swap')).pop();
const pain = () => H.modals.filter(m => m instanceof PainSheet).pop();
const offered = () => swaps().contentEl.querySelectorAll('.gv-swap-row').map(r => r.querySelector('.gv-swap-name').textContent);
const pick = name => { const r = swaps().contentEl.querySelectorAll('.gv-swap-row').find(x => x.querySelector('.gv-swap-name').textContent === name); assert.ok(r, `${name} is not offered: ${offered()}`); H.click(r); };
const see = b => tap(page(b), /^See swaps$/);
const draft = b => b.ctx.state.logDraft;
const shape = b => draft(b).entries.map(e => [e.exercise, e.sets.length, e.target]);
const name = b => page(b).querySelector('.gv-session-exname').textContent;
/* The count-in first: a tap during it only ends it. */
const doSet = b => { H.advance(6000); for (let i = 0; i < 3; i++) { H.tapZone(page(b).querySelector('.gv-rc-zone')); H.advance(1000); } tap(page(b), /^(Done|Tick set)$/); H.advance(6000); };
const finish = async b => { require('../src/page-log').finishSession(b.ctx, draft(b)); await H.flush(); return b.saved[b.saved.length - 1]; };
const rowsOf = s => s.rows.map(r => [r.exercise, r.set, String(r.reps), String(r.weight_kg)]);
/* Skip the exercise on screen, answer the pain question, and go on from its last buttons. */
const skipAndSay = (b, ...answers) => { tap(page(b), /^Skip this exercise$/); tap(page(b), /Felt pain in/); tap(pain().contentEl, /^Not sure where$/); for (const a of answers) tap(pain().contentEl, a); };

/* ---- the set screen ---- */
t.check('one quiet "See swaps" on the set screen, and none during a rest', async () => {
  const b = await guided({ settings: { guideRestSeconds: 60 } });
  assert.strictEqual(page(b).querySelectorAll('button').filter(x => /See swaps/.test(x.textContent)).length, 1);
  assert.ok(!page(b).querySelector('.gv-swap-hurt'), 'nothing to suggest');
  const kids = page(b).querySelector('.gv-session-page').children;
  assert.strictEqual(kids.findIndex(n => n.matches('.gv-swap-ask')), kids.findIndex(n => n.matches('.gv-session-exblock')) + 1, 'right after the exercise');
  doSet(b); assert.strictEqual(b.ctx.state.session.phase, 'resting'); assert.ok(!btn(page(b), /See swaps/));
});
t.check('the sheet: what it is for, that the plan stays, each offer with its level, kit and history, and skip at the bottom', async () => {
  const b = await guided({ workouts: [old([row('Wall Sit', 1, { seconds: '45' }), row('Wall Sit', 2, { seconds: '45' })])] });
  see(b); const c = swaps().contentEl;
  assert.strictEqual(c.querySelector('.gv-sheet-name').textContent, 'Goblet Squat');
  for (const re of [/Swap, 3 sets left/, /Today only\. Your plan stays the same\./]) assert.ok(re.test(c.textContent), `${re} in ${c.textContent}`);
  assert.deepStrictEqual(offered(), ['Wall Sit', 'Bodyweight Squat', 'Burpees']);
  const [sit, squat, burpee] = c.querySelectorAll('.gv-swap-row').map(r => r.textContent);
  assert.ok(/Same level, no kit/.test(sit) && /Last time 2 × 0:45|Last time .*45/.test(sit), sit); assert.ok(/Easier, no kit/.test(squat) && /First time/.test(squat), squat);
  assert.ok(/Harder/.test(burpee) && /Explosive/.test(burpee), burpee); assert.ok(!/Harder|Explosive/.test(sit + squat));
  assert.ok(btn(c, /^Skip this exercise$/));
  assert.ok(!offered().includes('My Squat Thing'), 'the user\'s own is not known');
});
t.check('a pick puts it in for this session: its name, what it is for, and "First time" said', async () => {
  const b = await guided(); see(b); pick('Bodyweight Squat');
  assert.strictEqual(name(b), 'Bodyweight Squat'); assert.ok(/In for Goblet Squat, today only/.test(page(b).textContent), page(b).textContent); assert.ok(/Your first time\. Start easy\./.test(page(b).textContent));
  assert.deepStrictEqual(shape(b), [['Bodyweight Squat', 3, '10'], ['Push-ups', 2, '10']]);
});
t.check('sets already done are saved under the original, later ones under the new exercise, without the old weight', async () => {
  const b = await guided(); doSet(b); see(b); pick('Bodyweight Squat'); doSet(b); doSet(b);
  assert.strictEqual(name(b), 'Push-ups', 'and the session goes on');
  const s = await finish(b);
  assert.deepStrictEqual(rowsOf(s), [['Goblet Squat', 1, '3', '20'], ['Bodyweight Squat', 1, '3', ''], ['Bodyweight Squat', 2, '3', '']]);
  assert.deepStrictEqual(s.swapped, ['Goblet Squat > Bodyweight Squat']);
});
t.check('swapped before any set: the original leaves no line in the note', async () => {
  const b = await guided(); see(b); pick('Bodyweight Squat'); doSet(b);
  assert.deepStrictEqual(rowsOf(await finish(b)).map(r => r[0]), ['Bodyweight Squat']);
});
t.check('a weighted exercise that comes in starts at its own last weight, never the old one', async () => {
  const ex = EX.concat(H.ex('Example Squat', { unit: 'kg', equipment: 'dumbbells', pattern: 'squat', difficulty: 2, explosive: false }));
  const b = await guided({ exercises: ex, workouts: [old([row('Example Squat', 1, { reps: '8', weight_kg: '12' })])] });
  see(b); pick('Example Squat');
  const [e] = draft(b).entries; assert.ok(!/20/.test(e.target)); assert.deepStrictEqual(e.sets.map(s => String(s.weight_kg)), ['12', '', '']);
  const c = await guided({ exercises: ex }); see(c); pick('Example Squat');
  assert.ok(draft(c).entries[0].sets.every(s => s.weight_kg === ''), 'no history: blank');
});
t.check('reps to a hold: the target is blank and the screen is a hold', async () => {
  const b = await guided(); see(b); pick('Wall Sit');
  assert.deepStrictEqual(shape(b)[0], ['Wall Sit', 3, '']); assert.ok(draft(b).entries[0].duration); assert.ok(!page(b).querySelector('.gv-session-target'));
});
t.check('records and "last time" are the new exercise\'s own', async () => {
  const b = await guided({ workouts: [old([row('Goblet Squat', 1, { reps: '1', weight_kg: '20' }), row('Bodyweight Squat', 1, { reps: '2' })])] });
  see(b); pick('Bodyweight Squat'); assert.ok(!/first time/i.test(page(b).textContent)); doSet(b);
  assert.ok(b.ctx.state.session.records.length > 0, '3 beats 2'); assert.ok(b.ctx.state.session.records.every(r => r.exercise === 'Bodyweight Squat'));
});
t.check('the plan does not change, and the next session has the original again', async () => {
  const b = await guided(); const before = JSON.stringify(b.ctx.data.plans[0].model); see(b); pick('Bodyweight Squat'); doSet(b); await finish(b);
  assert.strictEqual(JSON.stringify(b.ctx.data.plans[0].model), before);
  const p = b.ctx.data.plans[0]; b.ctx.startLog(p, p.model.days[0]); assert.strictEqual(draft(b).entries[0].exercise, 'Goblet Squat');
});
t.check('the swap survives the app being closed, before any set of it is done', async () => {
  const storage = H.makeStorage(); const b = await guided({ storage }); see(b); pick('Bodyweight Squat');
  H.killProcess(); const c = await H.boot({ planBody: PLAN, exercises: EX, storage, settings: { soundMode: 'silent', rewards: false } });
  assert.ok(draft(c), 'the session came back'); assert.deepStrictEqual(shape(c)[0], ['Bodyweight Squat', 3, '10']); assert.strictEqual(draft(c).entries[0].swap.for, 'Goblet Squat');
});
t.check('Undo gives the exercise back, and goes once a set is done', async () => {
  const b = await guided(); doSet(b); see(b); pick('Bodyweight Squat'); tap(page(b), /^Undo/);
  assert.strictEqual(name(b), 'Goblet Squat'); assert.deepStrictEqual(shape(b)[0], ['Goblet Squat', 3, '10 @ 20kg']); assert.strictEqual(b.ctx.state.session.pos.setIndex, 1);
  see(b); pick('Bodyweight Squat'); doSet(b); assert.ok(!btn(page(b), /^Undo/)); assert.ok(/In for Goblet Squat/.test(page(b).textContent));
});
t.check('closing the sheet changes nothing, and a count under way waits', async () => {
  const b = await guided(); const was = JSON.stringify(shape(b));
  H.tapZone(page(b).querySelector('.gv-rc-zone')); H.advance(1000); H.tapZone(page(b).querySelector('.gv-rc-zone')); H.advance(1000);
  see(b); assert.ok(!page(b).querySelector('.gv-rc-zone'), 'the set waits under the sheet'); swaps().close();
  assert.strictEqual(JSON.stringify(shape(b)), was); assert.strictEqual(b.ctx.state.session.counter.count, 2);
});
t.check('a new exercise at the same place counts in again', async () => {
  const b = await guided(); see(b); pick('Bodyweight Squat'); H.advance(100);
  assert.strictEqual(b.ctx.state.session.countInStartedFor, '0:0');
});
t.check('"Skip this exercise" in the sheet skips it', async () => {
  const b = await guided(); see(b); tap(swaps().contentEl, /^Skip this exercise$/); assert.strictEqual(name(b), 'Push-ups'); assert.ok(draft(b).entries[0].sets.every(s => s.skipped));
});
t.check('no swap in a circuit on the clock', async () => {
  const b = await boot({ settings: { guideMode: 'timed' } }); const p = b.ctx.data.plans[0]; b.ctx.startGuided(p, p.model.days[0]); enter(b);
  assert.ok(draft(b).timed); for (let i = 0; i < 8; i++) { assert.ok(!btn(page(b), /See swaps/)); H.advance(15000); }
});
t.check('with nothing to offer there is no "See swaps"', async () => {
  const b = await guided({ planBody: '## Day A (any)\n\n- My Squat Thing | 2 x 10\n' }); assert.ok(!btn(page(b), /See swaps/));
});
t.check('"Equipment I have" decides what is offered', async () => {
  const b = await guided({ settings: { equipmentHave: ['box'] } }); see(b); assert.ok(offered().includes('Box Jumps'), offered());
});

/* ---- pain ---- */
t.check('6 or more with sets left: the pain sheet says "See swaps", then "Skip it" and "Carry on anyway"', async () => {
  for (const [answer, why] of [[/^7$/, /You put it at 7\. Swap it for another, or leave it out\./], [/^Sharp/, /You marked sharp pain\. Swap it for another, or leave it out\./]]) {
    const b = await guided(); skipAndSay(b, answer); const c = pain().contentEl;
    assert.ok(why.test(c.textContent), c.textContent);
    assert.deepStrictEqual(c.querySelector('.gv-sheet-foot').querySelectorAll('button').map(x => x.textContent), ['See swaps', 'Skip it', 'Carry on anyway']);
  }
});
t.check('because of pain: only the same level or easier, never explosive, and the answer is saved', async () => {
  const b = await guided(); doSet(b); skipAndSay(b, /^7$/); tap(pain().contentEl, /^See swaps$/);
  assert.deepStrictEqual(offered(), ['Bodyweight Squat', 'Wall Sit']); assert.ok(/Swap, 2 sets left/.test(swaps().contentEl.textContent));
  pick('Bodyweight Squat');
  assert.deepStrictEqual(shape(b).map(x => x.slice(0, 2)), [['Goblet Squat', 1], ['Bodyweight Squat', 2], ['Push-ups', 2]]); assert.strictEqual(name(b), 'Bodyweight Squat');
  assert.strictEqual(draft(b).entries[1].swap.because, 'pain'); assert.strictEqual(draft(b).pain[0].score, 7);
});
t.check('from the pain sheet: closing the swaps leaves the exercise skipped', async () => {
  const b = await guided(); skipAndSay(b, /^7$/); tap(pain().contentEl, /^See swaps$/); swaps().close();
  assert.strictEqual(name(b), 'Push-ups'); assert.ok(draft(b).entries[0].sets.every(s => s.skipped)); assert.ok(page(b).querySelector('.gv-rc-zone'), 'and the next set is there');
});
t.check('the last exercise skipped: the question at the end offers swaps too, and the session goes on', async () => {
  const b = await guided({ planBody: '## Day A (any)\n\n- Goblet Squat | 2 x 10\n' }); tap(page(b), /^Skip this exercise$/);
  tap(page(b), /Felt pain today|Felt pain in/); tap(pain().contentEl, /^Not sure where$/); tap(pain().contentEl, /^7$/); tap(pain().contentEl, /^See swaps$/); pick('Bodyweight Squat');
  assert.strictEqual(name(b), 'Bodyweight Squat'); assert.ok(page(b).querySelector('.gv-rc-zone'));
});
t.check('tingling, numbness or weakness today: skip only, never a swap, also after carrying on', async () => {
  const b = await guided(); skipAndSay(b, /^Tingling/); const c = pain().contentEl;
  assert.ok(!/swap/i.test(c.textContent)); assert.ok(btn(c, /^Skip it today$/)); tap(c, /^Carry on anyway$/);
  assert.strictEqual(name(b), 'Goblet Squat'); assert.ok(!btn(page(b), /See swaps/)); assert.ok(!/swap/i.test(page(b).textContent));
});
t.check('stopped but carried on: the swap is still suggested on its screen', async () => {
  const b = await guided(); skipAndSay(b, /^7$/); tap(pain().contentEl, /^Carry on anyway$/);
  const s = page(b).querySelector('.gv-swap-hurt'); assert.ok(s && /Pain 7 today/.test(s.textContent), page(b).textContent); tap(s, /^See swaps$/); assert.deepStrictEqual(offered(), ['Bodyweight Squat', 'Wall Sit']);
});
t.check('when no exercise fits, the pain sheet offers skip and no swap', async () => {
  const b = await guided({ exercises: [EX[0], EX[7], EX[3]] }); skipAndSay(b, /^7$/); const c = pain().contentEl;
  assert.ok(btn(c, /^Skip this exercise$/) && !/swap/i.test(c.textContent), c.textContent);
});
t.check('next time after 6 or more: a swap or an easier version is suggested first', async () => {
  const b = await guided({ workouts: HURT({ score: 7 }) }); const s = page(b).querySelector('.gv-swap-hurt');
  assert.ok(s && /Pain 7 last time/.test(s.textContent) && /Swap it, or do an easier version\./.test(s.textContent), page(b).textContent); assert.ok(!/doctor/.test(s.textContent));
  tap(s, /^See swaps$/); assert.deepStrictEqual(offered(), ['Bodyweight Squat', 'Wall Sit']);
});
t.check('next time after tingling, numbness or weakness: the swap, and to get it checked', async () => {
  const b = await guided({ workouts: HURT({ score: 2, nerve: true }) }); const s = page(b).querySelector('.gv-swap-hurt');
  assert.ok(s && /Get this checked by a doctor or physio\./.test(s.textContent), page(b).textContent); tap(s, /^See swaps$/); assert.deepStrictEqual(offered(), ['Bodyweight Squat', 'Wall Sit']);
});
t.check('next time with nothing that fits: an easier version, or leave it out', async () => {
  const b = await guided({ exercises: [EX[0], EX[7]], workouts: HURT({ sharp: true }) }); const s = page(b).querySelector('.gv-swap-hurt');
  assert.ok(s && /Do an easier version, or leave it out\./.test(s.textContent), page(b).textContent); assert.ok(!btn(s, /See swaps/)); tap(s, /^Skip it$/); assert.strictEqual(name(b), 'Push-ups');
});
t.check('at 3 to 5 it is on hold: the quiet button only, and it is still because of pain', async () => {
  const b = await guided({ workouts: HURT({ score: 4 }) }); assert.ok(!page(b).querySelector('.gv-swap-hurt')); see(b); assert.deepStrictEqual(offered(), ['Bodyweight Squat', 'Wall Sit']);
});
t.check('an exercise on hold itself is not offered', async () => {
  const b = await guided({ workouts: [old([row('Wall Sit', 1, { seconds: '30' })], [rec('Wall Sit', { score: 3 })])] }); see(b); assert.deepStrictEqual(offered(), ['Bodyweight Squat', 'Burpees']);
});

/* ---- the log ---- */
const card = (b, i) => page(b).querySelectorAll('.gv-log-card')[i];
t.check('the log has it on each card: a pick, and undo', async () => {
  const b = await log(); H.click(card(b, 0).querySelector('.gv-set-done')); tap(card(b, 0), /^See swaps$/); assert.ok(/Swap, 2 sets left/.test(swaps().contentEl.textContent)); pick('Bodyweight Squat');
  assert.deepStrictEqual(shape(b), [['Goblet Squat', 1, '10 @ 20kg'], ['Bodyweight Squat', 2, '10'], ['Push-ups', 2, '10']]);
  assert.ok(/In for Goblet Squat, today only/.test(card(b, 1).textContent)); assert.ok(!btn(card(b, 0), /See swaps/), 'nothing left to swap there');
  tap(card(b, 1), /^Undo/); assert.deepStrictEqual(shape(b)[0], ['Goblet Squat', 3, '10 @ 20kg']);
});
t.check('the log suggests it first after a stop, and never in a saved session being edited', async () => {
  const b = await log({ workouts: HURT({ score: 8 }) }); assert.ok(/Pain 8 last time/.test(card(b, 0).querySelector('.gv-swap-hurt').textContent));
  const c = await boot({ workouts: HURT({ score: 8 }) }); require('../src/page-log').startEdit(c.ctx, c.ctx.data.workouts[0]); assert.ok(page(c).querySelector('.gv-log-card')); assert.ok(!/See swaps|Swap it/.test(page(c).textContent));
});

/* ---- two plans ---- */
const two = (main, addon, workouts) => ({ data: { plans: [F.MAIN(main), F.ADDON(addon)], workouts: workouts || [] } });
t.check('the new exercise is in another plan today: once or both is asked in the sheet', async () => {
  const b = await log(two('- Plank | 3 x 40s\n- Push-ups | 2 x 10', '- Dead Bug | 2 x 8')); tap(card(b, 0), /^See swaps$/); pick('Dead Bug');
  const c = swaps().contentEl; assert.ok(/Both plans have Dead Bug today/.test(c.textContent), c.textContent); assert.strictEqual(draft(b).entries[0].exercise, 'Plank', 'not yet');
  const go = btn(c, /^Pick a target first$/); assert.ok(!go || go.disabled); if (go) tap(c, /^8$/);
  tap(c, /^Swap it in$/); assert.strictEqual(draft(b).entries[0].exercise, 'Dead Bug');
  assert.deepStrictEqual(draft(b).overlap, [{ exercise: 'Dead Bug', lines: ['Example Add-on > Core > Dead Bug'] }]);
  H.click(card(b, 0).querySelector('.gv-set-done')); const s = await finish(b); assert.deepStrictEqual(s.also_done, ['Example Add-on > Core > Dead Bug']);
});
t.check('"Do both" for the new exercise is remembered as well', async () => {
  const b = await log(two('- Plank | 3 x 40s', '- Dead Bug | 2 x 8')); tap(card(b, 0), /^See swaps$/); pick('Dead Bug'); tap(swaps().contentEl, /^Do both$/); tap(swaps().contentEl, /^Swap it in$/);
  assert.deepStrictEqual([shape(b)[0], draft(b).both, draft(b).overlap], [['Dead Bug', 3, ''], ['Example Add-on > Core > Dead Bug'], undefined]);
});
t.check('an exercise another plan\'s log already did today is not offered', async () => {
  const b = await log(two('- Plank | 3 x 40s', '- Push-ups | 2 x 8', [F.note(todayISO(), 'Example Add-on', 'Core', F.rows('Dead Bug', 2, { reps: '8' }))]));
  const s = btn(card(b, 0), /^See swaps$/); if (s) { H.click(s); assert.ok(!offered().includes('Dead Bug'), offered()); }
});
const away = (painToday) => [Object.assign(F.note(todayISO(), 'Example Plan', 'Lower A', F.rows('Dead Bug', 3, { reps: '8' })), { pain: painToday || [] })].map(w => { w.fm.swapped = ['Plank > Dead Bug']; return w; });
const both = () => H.modals.filter(m => m.modalEl && m.modalEl._cls.has('gv-sheet-both')).pop();
t.check('swapped away before any set: the second plan asks again, and nothing is marked done', async () => {
  const b = await log(two(null, '- Plank | 2 x 30s\n- Side Plank | 2 x 20s', away()), 1); const c = both().contentEl;
  assert.ok(/Plank was swapped today/.test(c.textContent) && /Example Plan did Dead Bug instead, so Plank is not done yet\./.test(c.textContent), c.textContent);
  assert.deepStrictEqual(c.querySelectorAll('[role=radio]').map(r => [r.textContent, r.getAttribute('aria-checked')]), [['Leave it out', 'false'], ['Do it here', 'true']]);
  tap(c, /^Start session$/); assert.deepStrictEqual(shape(b).map(x => x[0]), ['Plank', 'Side Plank']); assert.deepStrictEqual(b.counted, []);
});
t.check('and when that was for pain, the advice comes first and it is left out unless chosen', async () => {
  const b = await log(two(null, '- Plank | 2 x 30s\n- Side Plank | 2 x 20s', away([rec('Plank', { score: 7 })])), 1); const body = both().contentEl.querySelector('.gv-sheet-body');
  assert.ok(body.children[0].matches('.gv-holds') && /Best to sit this one out/.test(body.children[0].textContent), body.textContent);
  tap(both().contentEl, /^Start session$/); assert.deepStrictEqual(shape(b).map(x => x[0]), ['Side Plank']);
  const g = await boot(two(null, null, away([rec('Plank', { score: 7 })]))); const p = g.ctx.data.plans[1]; g.ctx.startGuided(p, p.model.days[0]);
  const text = page(g).textContent; assert.ok(text.indexOf('Best to sit this one out') >= 0 && text.indexOf('Best to sit this one out') < text.indexOf('Plank was swapped today'), text);
});
t.check('swapped partway: the note counts the shared exercise for both plans', async () => {
  const b = await log(two('- Plank | 3 x 40s\n- Push-ups | 2 x 10', '- Plank | 2 x 30s')); tap(both().contentEl, /^Start session$/);
  H.click(card(b, 0).querySelector('.gv-set-done')); tap(card(b, 0), /^See swaps$/); pick('Dead Bug'); H.click(card(b, 1).querySelector('.gv-set-done'));
  const s = await finish(b); assert.deepStrictEqual([s.also_done, s.swapped], [[F.LINE], ['Plank > Dead Bug']]); assert.deepStrictEqual(s.rows.map(r => r.exercise), ['Plank', 'Dead Bug']);
});
/* ---- from the review ---- */
const nudge = (b, v) => { const w = page(b).querySelector('input.gv-session-weight'); w.value = v; H.fire(w, 'input'); };
t.check('a weight changed but no set done: every set goes over, also when two plans have the new one', async () => {
  const b = await guided(two('- Goblet Squat | 3 x 10\n- Push-ups | 2 x 10', '- Bodyweight Squat | 2 x 10')); nudge(b, '25'); see(b);
  assert.ok(/Swap, 3 sets left/.test(swaps().contentEl.textContent), swaps().contentEl.textContent); pick('Bodyweight Squat'); tap(swaps().contentEl, /^Do both$/); tap(swaps().contentEl, /^Swap it in$/);
  assert.deepStrictEqual(shape(b)[0].slice(0, 2), ['Bodyweight Squat', 3]);
});
t.check('a weight changed, then skipped for pain and swapped: no set of the original is made up', async () => {
  const b = await guided(); nudge(b, '25'); skipAndSay(b, /^7$/); tap(pain().contentEl, /^See swaps$/); pick('Bodyweight Squat');
  assert.deepStrictEqual(shape(b).map(x => x.slice(0, 2)), [['Bodyweight Squat', 3], ['Push-ups', 2]]);
});
t.check('the log: a count put aside with Later is not a set that is left', async () => {
  const b = await log(); draft(b).entries[0].sets[0].parked = { reps: 5 }; b.ctx.rerender(); tap(card(b, 0), /^See swaps$/);
  assert.ok(/Swap, 2 sets left/.test(swaps().contentEl.textContent), swaps().contentEl.textContent); pick('Bodyweight Squat'); assert.deepStrictEqual(shape(b).slice(0, 2).map(x => x.slice(0, 2)), [['Goblet Squat', 1], ['Bodyweight Squat', 2]]);
  const c = await log({ planBody: '## Day A (any)\n\n- Goblet Squat | 1 x 10\n' }); draft(c).entries[0].sets[0].parked = { reps: 5 }; c.ctx.rerender(); assert.ok(!btn(card(c, 0), /See swaps/), 'nothing left to swap');
});
t.check('picking does not start the old exercise again for a moment', async () => {
  const b = await guided(); see(b); const seen = []; const draw = b.ctx.rerender; b.ctx.rerender = (...a) => { const r = draw(...a); seen.push([name(b), !!page(b).querySelector('.gv-rc-zone')]); return r; };
  pick('Bodyweight Squat'); assert.deepStrictEqual(seen, [['Bodyweight Squat', true]]);
});
t.check('"Skip this exercise" in the sheet leaves no half count behind', async () => {
  const b = await guided(); H.tapZone(page(b).querySelector('.gv-rc-zone')); H.advance(1000); see(b); tap(swaps().contentEl, /^Skip this exercise$/);
  assert.ok(!draft(b).entries[0].sets.some(s => s.parked)); assert.deepStrictEqual((await finish(b) || { rows: [] }).rows, []);
});
t.check('closing the sheet puts the keyboard back on "See swaps"', async () => {
  const b = await guided(); see(b); const P = Object.getPrototypeOf(page(b)), focus = P.focus; const got = [];
  P.focus = function () { got.push(this.textContent); }; try { swaps().close(); } finally { P.focus = focus; }
  assert.ok(got.includes('See swaps'), JSON.stringify(got));
});
const focused = run => { const P = Object.getPrototypeOf(document.createElement('button')), focus = P.focus, got = []; P.focus = function () { got.push(this.textContent); }; try { run(); } finally { P.focus = focus; } return got; };
t.check('the last set with only its weight changed: "See swaps" and the pain suggestion are still there after closing', async () => {
  const one = '## Day A (any)\n\n- Goblet Squat | 1 x 10\n';
  const b = await guided({ planBody: one }); nudge(b, '25'); see(b); assert.ok(/Swap, 1 set left/.test(swaps().contentEl.textContent)); assert.ok(focused(() => swaps().close()).includes('See swaps')); assert.ok(btn(page(b), /^See swaps$/), page(b).textContent);
  const c = await guided({ planBody: one, workouts: HURT({ score: 7 }) }); nudge(c, '25'); see(c); swaps().close(); assert.ok(page(c).querySelector('.gv-swap-hurt'), page(c).textContent);
});
t.check('the log: a set put aside, then typed into and cleared, is still a set that is left', async () => {
  const b = await log(); Object.assign(draft(b).entries[0].sets[0], { parked: { reps: 5 }, reps: '', weight_kg: '', touched: true }); b.ctx.rerender(); tap(card(b, 0), /^See swaps$/);
  assert.ok(/Swap, 3 sets left/.test(swaps().contentEl.textContent), swaps().contentEl.textContent); pick('Bodyweight Squat'); assert.deepStrictEqual(shape(b)[0].slice(0, 2), ['Bodyweight Squat', 3]);
});
t.check('closing the list at the finish screen puts the keyboard back too', async () => {
  const b = await guided({ planBody: '## Day A (any)\n\n- Goblet Squat | 2 x 10\n' }); tap(page(b), /^Skip this exercise$/);
  tap(page(b), /Felt pain today|Felt pain in/); tap(pain().contentEl, /^Not sure where$/); tap(pain().contentEl, /^7$/); tap(pain().contentEl, /^See swaps$/);
  assert.ok(focused(() => swaps().close()).length, 'focus went nowhere');
});
t.check('the log: a figure typed after the card was drawn is not a set that is left', async () => {
  const type = (b, v, si) => { const i = card(b, 0).querySelectorAll('.gv-log-set')[si].querySelector('input'); i.value = v; H.fire(i, 'input'); };
  const b = await log(two('- Goblet Squat | 3 x 10\n- Push-ups | 2 x 10', '- Bodyweight Squat | 2 x 10')); type(b, '10', 0); tap(card(b, 0), /^See swaps$/);
  assert.ok(/Swap, 2 sets left/.test(swaps().contentEl.textContent), swaps().contentEl.textContent); pick('Bodyweight Squat'); tap(swaps().contentEl, /^Do both$/); tap(swaps().contentEl, /^Swap it in$/);
  assert.deepStrictEqual(shape(b).slice(0, 2).map(x => x.slice(0, 2)), [['Goblet Squat', 1], ['Bodyweight Squat', 2]]);
  const c = await log({ planBody: '## Day A (any)\n\n- Goblet Squat | 1 x 10\n' }); H.modals.length = 0; type(c, '10', 0); tap(card(c, 0), /^See swaps$/);
  assert.ok(!swaps(), 'nothing left to swap'); assert.ok(!btn(card(c, 0), /^See swaps$/));
});
t.check('a weight changed and then a count: closing the list keeps both', async () => {
  const b = await guided(); nudge(b, '25'); for (let i = 0; i < 4; i++) { H.tapZone(page(b).querySelector('.gv-rc-zone')); H.advance(1000); }
  see(b); swaps().close(); tap(page(b), /^(Done|Tick set)$/); const s = draft(b).entries[0].sets[0];
  assert.deepStrictEqual([String(s.reps), String(s.weight_kg)], ['4', '25']);
});
t.check('Undo still works when only the weight of the new exercise was changed', async () => {
  const back = { ...{ planBody: '## Day A (any)\n\n- Bodyweight Squat | 3 x 10\n- Push-ups | 2 x 10\n' }, settings: { equipmentHave: ['bodyweight', 'dumbbells'] } };
  const b = await guided(back); see(b); pick('Goblet Squat'); H.advance(6000); nudge(b, '25'); tap(page(b), /^Undo/); assert.strictEqual(name(b), 'Bodyweight Squat');
  const c = await guided(back); see(c); pick('Goblet Squat'); H.advance(6000); nudge(c, '25'); c.ctx.rerender(); tap(page(c), /^Undo/); assert.strictEqual(name(c), 'Bodyweight Squat');
});
t.check('a count put aside on another set stays with the first exercise, from the set screen and after a stop', async () => {
  const want = [['Goblet Squat', 1], ['Bodyweight Squat', 2]], aside = b => { draft(b).entries[0].sets[1].parked = { reps: 5 }; };
  const check = b => { assert.deepStrictEqual(shape(b).slice(0, 2).map(x => x.slice(0, 2)), want); assert.strictEqual(draft(b).entries[0].sets[0].reps, '5'); };
  const b = await guided(); aside(b); b.ctx.rerender(); see(b); assert.ok(/Swap, 2 sets left/.test(swaps().contentEl.textContent), swaps().contentEl.textContent); pick('Bodyweight Squat'); check(b);
  const c = await guided(); aside(c); skipAndSay(c, /^7$/); tap(pain().contentEl, /^See swaps$/); assert.ok(/Swap, 2 sets left/.test(swaps().contentEl.textContent), swaps().contentEl.textContent); pick('Bodyweight Squat'); check(c);
});
t.run('swap-session');
