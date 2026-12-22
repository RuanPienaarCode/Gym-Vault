'use strict';
/* PAIN CHECK, part 4: the screens. Where the question is asked, where it is not, the
   sheet (body, then score), the two choices for an exercise on hold, and Running's
   "Check again". Real controller, pages and sheet (live-session-harness). Made-up data. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const B = require('../src/pain-body');
const D = require('../src/draft-store');
const { PainSheet } = require('../src/pain-ui');
const { renderComplete } = require('../src/page-session');
const { todayISO, addDays } = require('../src/dates');

/* Its own small runner: gym-fake-vault.js replaces window.setTimeout with the real
   one when it loads, which stops this harness's fake clock. */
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
const ago = n => addDays(todayISO(), -n);
const rec = (exercise, o) => Object.assign({ exercise, score: null, area: '', sharp: false, nerve: false }, o);
const row = (exercise, set, o) => Object.assign({ exercise, set, reps: '', weight_kg: '', seconds: '', note: '', distance_km: '' }, o);
const old = pain => Object.assign(H.workout(ago(3), [row('Push-ups', 1, { reps: '12' }), row('Plank', 1, { seconds: '40' })]), { pain });
const HELD = [old([rec('Push-ups', { score: 4, area: 'left knee' })])];
const PLAN = '## Day A (any)\n\n- Push-ups | 2 x 10\n- Plank | 2 x 30s\n';
async function boot(o) {
  H.killProcess(); H.modals.length = 0; H.notices.length = 0; H.speech.length = 0;
  return H.boot({ planBody: PLAN, ...o, settings: { soundMode: 'silent', guideRestSeconds: 60, ...(o && o.settings) } });
}
async function guided(o) {
  const b = await boot(o);
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
  H.advance(6000);
  return b;
}
const q = (b, sel) => H.page(b.ctx).querySelector(sel);
const txt = b => H.page(b.ctx).textContent;
const btn = (root, re) => root.querySelectorAll('button').find(x => re.test(x.textContent) || re.test(x.getAttribute('aria-label') || ''));
const sheet = () => H.modals.filter(m => m instanceof PainSheet).pop();
const tap = (root, re) => { const n = btn(root, re); assert.ok(n, `no button ${re} in "${root.textContent}"`); H.click(n); };
const inSheet = re => tap(sheet().contentEl, re);
/* Do one set: put a figure in and press the primary button. */
const doSet = b => { for (let i = 0; i < 3; i++) { H.tapZone(H.page(b.ctx).querySelector('.gv-rc-zone')); H.advance(1000); } tap(H.page(b.ctx), /^(Done|Tick set)$/); };
const toRest = async o => { const b = await guided(o); doSet(b); const mid = !!q(b, '.gv-pain-ask'); tap(H.page(b.ctx), /^Next$/); H.advance(6000); const live = !!q(b, '.gv-pain-ask'); doSet(b); return { b, mid, live }; };
const painOf = b => (b.ctx.state.logDraft.pain || []).map(r => [r.exercise, r.score, r.area, r.sharp, r.nerve]);

t.check('nothing about pain during a set or between sets of one exercise; one button when it ends', async () => {
  const { b, mid, live } = await toRest();
  assert.strictEqual(mid, false, 'between two sets'); assert.strictEqual(live, false, 'during a set');
  const kids = q(b, '.gv-session-rest').children;
  const at = cls => kids.findIndex(n => n.matches(cls));
  assert.strictEqual(at('.gv-pain-end'), at('.gv-session-nextwrap') + 1, 'right below Next, outside its slab');
  assert.strictEqual(q(b, '.gv-pain-end').querySelector('button').getAttribute('aria-label'), 'Felt pain in Push-ups?');
});
t.check('an unanswered question never stops the rest clock, and saves nothing', async () => {
  const { b } = await toRest();
  H.advance(61000);
  assert.strictEqual(b.ctx.state.session.phase, 'active'); assert.strictEqual(b.ctx.state.session.pos.entryIndex, 1);
  assert.deepStrictEqual(painOf(b), []);
});
t.check('the rest clock runs on under an open sheet, and the next set waits for it to close', async () => {
  const { b } = await toRest();
  tap(H.page(b.ctx), /Felt pain/);
  assert.ok(/Rest 1:00|Rest 0:5\d/.test(sheet().contentEl.textContent));
  H.advance(20000); assert.ok(/Rest 0:4\d|Rest 0:3\d/.test(sheet().contentEl.textContent), sheet().contentEl.textContent);
  H.advance(60000);
  assert.ok(/Rest over/.test(sheet().contentEl.textContent)); assert.strictEqual(b.ctx.state.session.phase, 'resting');
  sheet().close(); H.advance(1500);
  assert.strictEqual(b.ctx.state.session.phase, 'active');
});
t.check('body then score: the answer is saved on the session and shown in the same spot', async () => {
  const { b } = await toRest();
  tap(H.page(b.ctx), /Felt pain/);
  inSheet(/^Left knee$/); inSheet(/Left knee: how much/); inSheet(/^4$/);
  assert.ok(/Keep it where it is/.test(sheet().contentEl.textContent)); assert.ok(/General guidance only\. You decide\./.test(sheet().contentEl.textContent));
  inSheet(/^Done$/);
  assert.deepStrictEqual(painOf(b), [['Push-ups', 4, 'left knee', false, false]]);
  assert.ok(/Push-ups: pain 4, left knee/.test(q(b, '.gv-pain-end').textContent));
  tap(H.page(b.ctx), /Change the pain note/); inSheet(/Sharp pain/); inSheet(/^Done$/);
  assert.deepStrictEqual(painOf(b), [['Push-ups', 4, 'left knee', true, false]]);
});
t.check('closing without a score is not recorded, never 0', async () => {
  const { b } = await toRest();
  tap(H.page(b.ctx), /Felt pain/); inSheet(/^Left knee$/); sheet().close();
  assert.deepStrictEqual(painOf(b), []);
  assert.ok(btn(q(b, '.gv-pain-end'), /Felt pain/), 'the question is still there');
});
t.check('a place that is not known can be left out', async () => {
  const { b } = await toRest();
  tap(H.page(b.ctx), /Felt pain/); inSheet(/Not sure where/); inSheet(/^2$/); inSheet(/^Done$/);
  assert.deepStrictEqual(painOf(b), [['Push-ups', 2, '', false, false]]);
});
const skipped = async o => { const b = await guided(o); tap(H.page(b.ctx), /Skip exercise/); return b; };
t.check('after Skip exercise the next screen asks once, until its first set starts', async () => {
  const b = await skipped();
  assert.ok(/Skipped Push-ups/.test(q(b, '.gv-pain-skip').textContent));
  b.ctx.rerender(); assert.ok(q(b, '.gv-pain-skip'), 'a redraw keeps it');
  H.advance(3000); assert.ok(q(b, '.gv-pain-skip'), 'still there in the count-in'); H.advance(4000); assert.ok(!q(b, '.gv-pain-skip'), 'gone once the first set starts');
  b.ctx.rerender(); assert.ok(!q(b, '.gv-pain-skip'));
});
t.check('6 or more with sets left offers "Skip this exercise" and "Carry on anyway", and no swap', async () => {
  const b = await skipped();
  tap(q(b, '.gv-pain-skip'), /Felt pain/);
  assert.ok(/Skipped, 2 sets left/.test(sheet().contentEl.textContent));
  inSheet(/Not sure where/); inSheet(/^7$/);
  const s = sheet().contentEl;
  assert.ok(/Stop this one for today/.test(s.textContent)); assert.ok(btn(s, /^Skip this exercise$/)); assert.ok(!/swap/i.test(s.textContent));
  inSheet(/^Skip this exercise$/);
  assert.strictEqual(b.ctx.state.session.pos.entryIndex, 1); assert.deepStrictEqual(painOf(b)[0].slice(0, 2), ['Push-ups', 7]);
});
t.check('"Carry on anyway" goes back to the exercise: advice, never a lock', async () => {
  const b = await skipped();
  tap(q(b, '.gv-pain-skip'), /Felt pain/); inSheet(/Not sure where/); inSheet(/^8$/); inSheet(/^Carry on anyway$/);
  assert.deepStrictEqual(b.ctx.state.session.pos, { entryIndex: 0, setIndex: 0 });
  assert.ok(b.ctx.state.logDraft.entries[0].sets.every(s => !s.skipped));
  assert.strictEqual(painOf(b)[0][1], 8, 'the score is kept');
});
t.check('sharp pain stops at any score; tingling, numbness or weakness says who to see and never offers a swap', async () => {
  const b = await skipped();
  tap(q(b, '.gv-pain-skip'), /Felt pain/); inSheet(/Not sure where/); inSheet(/^1$/); inSheet(/Sharp pain/);
  assert.ok(/Stop this one for today.*You marked sharp pain/.test(sheet().contentEl.textContent));
  inSheet(/Tingling/);
  const s = sheet().contentEl;
  assert.ok(/Get this checked by a doctor or physio\./.test(s.textContent)); assert.ok(btn(s, /^Skip it today$/)); assert.ok(!/swap/i.test(s.textContent));
});
t.check('on a short screen the sheet stays where it was scrolled, with the choice just made in view', async () => {
  const b = await skipped(); const seen = [];
  tap(q(b, '.gv-pain-skip'), /Felt pain/); inSheet(/Not sure where/);
  const was = H.N.prototype.scrollIntoView;
  H.N.prototype.scrollIntoView = function (o) { seen.push([this.getAttribute('data-key'), o && o.block]); };
  try { inSheet(/Tingling/); inSheet(/^7$/); } finally { H.N.prototype.scrollIntoView = was; }
  assert.deepStrictEqual(seen, [['nerve', 'nearest'], ['n7', 'nearest']]);
});
t.check('after the last set a stop only offers Done', async () => {
  const { b } = await toRest();
  tap(H.page(b.ctx), /Felt pain/); inSheet(/Not sure where/); inSheet(/^9$/);
  assert.ok(!btn(sheet().contentEl, /Skip|Carry on|swap/i)); assert.ok(btn(sheet().contentEl, /^Done$/));
});

/* ---- on hold ---- */
t.check('on hold: "No pain today" saves a 0 with no flag and clears; the normal question is not shown', async () => {
  const { b } = await toRest({ workouts: HELD });
  const box = q(b, '.gv-pain-hold');
  assert.ok(/Push-ups: your left knee\?/.test(box.textContent)); assert.ok(/On hold after pain 4 last time\./.test(box.textContent)); assert.ok(!q(b, '.gv-pain-ask'));
  tap(box, /^No pain today$/);
  assert.deepStrictEqual(painOf(b), [['Push-ups', 0, '', false, false]]);
  assert.ok(/Off hold\. Your normal target is back\./.test(q(b, '.gv-pain-end').textContent));
});
t.check('on hold: "Still sore" opens the body on the last spot, and closing without a score keeps the hold', async () => {
  const { b } = await toRest({ workouts: HELD });
  tap(q(b, '.gv-pain-hold'), /^Still sore$/);
  assert.strictEqual(btn(sheet().contentEl, /^Left knee$/).getAttribute('aria-pressed'), 'true');
  sheet().close();
  assert.deepStrictEqual(painOf(b), []); assert.ok(q(b, '.gv-pain-hold'));
});

/* ---- log and finish ---- */
t.check('log: asked at the end of a card only once its sets are ticked', async () => {
  const b = await boot(); const plan = b.ctx.activePlan(); b.ctx.startLog(plan, plan.model.days[0]);
  assert.ok(!q(b, '.gv-pain-logend'));
  const card = () => q(b, '.gv-log-card');
  H.click(card().querySelectorAll('.gv-set-done')[0]); assert.ok(!q(b, '.gv-pain-logend'), 'one of two');
  H.click(card().querySelectorAll('.gv-set-done')[1]);
  const kids = card().children; assert.ok(kids[kids.length - 1].matches('.gv-pain-logend'));
  assert.strictEqual(H.page(b.ctx).querySelectorAll('.gv-pain-logend').length, 1);
  tap(card(), /Felt pain/); inSheet(/Not sure where/); inSheet(/^3$/); inSheet(/^Done$/);
  assert.ok(/Push-ups: pain 3/.test(card().textContent));
});
const finished = (b, done) => {
  const d = b.ctx.state.logDraft; d.entries.forEach((e, i) => e.sets.forEach(s => { if (done.includes(i)) { s.done = true; s.touched = true; } }));
  const root = new H.N('div'); renderComplete(b.ctx, root, d, b.ctx.state.session); return root;
};
t.check('finish: one "Felt pain today?" that asks which exercise, then who else', async () => {
  const b = await guided();
  let root = finished(b, [0, 1]);
  assert.strictEqual(root.querySelectorAll('.gv-pain-ask').length, 1);
  tap(root, /^Felt pain today\?$/);
  assert.ok(/Which one hurt\?/.test(sheet().contentEl.textContent)); inSheet(/^Plank$/); inSheet(/Not sure where/); inSheet(/^5$/); inSheet(/^Done$/);
  root = finished(b, []);
  assert.ok(/Plank: pain 5/.test(root.textContent)); assert.ok(btn(root, /^Pain anywhere else\?$/));
});
t.check('finish: an exercise on hold is asked about there too, for a circuit or no rest', async () => {
  const b = await guided({ workouts: HELD, settings: { guideRestSeconds: 0 } });
  assert.ok(finished(b, [0]).querySelector('.gv-pain-hold')); assert.ok(!finished(b, []).querySelector('.gv-pain-ask-none'));
});
t.check('a timed circuit asks nothing until it is over', async () => {
  const b = await guided({ workouts: HELD, settings: { guideMode: 'timed' } });
  for (let i = 0; i < 40; i++) { assert.ok(!q(b, '.gv-pain-ask') && !q(b, '.gv-pain-hold'), 'mid-circuit'); H.advance(5000); if (b.ctx.state.session.phase !== 'timed' && !b.ctx.state.session.timed) break; }
});
t.check('the reward card is worked out again after an answer', async () => {
  const b = await guided(); const s = b.ctx.state.session;
  s.rewardsPreview = { done: true };
  const root = finished(b, []); tap(root, /Felt pain today|Pain anywhere/);
  const first = btn(sheet().contentEl, /^Push-ups/); if (first) H.click(first);
  inSheet(/Not sure where/); inSheet(/^7$/); inSheet(/^Done$/);
  assert.strictEqual(painOf(b)[0][1], 7); assert.ok(!s.rewardsPreview || !s.rewardsPreview.done, 'the old card was kept');
});
t.check('"Carry on anyway" gives the skipped sets back as they were typed', async () => {
  const b = await guided(); const set = b.ctx.state.logDraft.entries[0].sets[0];
  Object.assign(set, { reps: '7', touched: true, typed: { reps: true } });
  tap(H.page(b.ctx), /^Skip this exercise$/); assert.strictEqual(set.touched, false);
  tap(H.page(b.ctx), /Felt pain/); inSheet(/Not sure where/); inSheet(/^7$/); inSheet(/^Carry on anyway$/);
  assert.ok(!set.skipped); assert.strictEqual(set.touched, true); assert.deepStrictEqual(set.typed, { reps: true });
});
t.check('a paused rest that comes back after the app was closed still asks about the exercise just done', async () => {
  const { b } = await toRest();
  tap(H.page(b.ctx), /^Pause/);
  const raw = JSON.parse(JSON.stringify(D.snapshotDraft(b.ctx.state.logDraft, Date.now())));
  const back = D.restoreDraft(raw, Date.now());
  assert.strictEqual(back.live.paused.after, 0);
  b.ctx.state.logDraft = back; b.ctx.state.session = null; b.ctx.state.sessionCarry = null;
  b.ctx.enterGuided(); 
  assert.strictEqual(b.ctx.state.session.phase, 'resting');
  assert.strictEqual(q(b, '.gv-pain-end').querySelector('button').getAttribute('aria-label'), 'Felt pain in Push-ups?');
});
t.check('a clear answer on one run does not say "off hold" while another run of the session is sore', async () => {
  const ex = ['Long Run', 'Easy Run'].map(n => H.ex(n, { unit: 'km', type: 'cardio' }));
  const w = { ...H.workout(ago(3), [row('Long Run', 1, { distance_km: '4' })]), pain: [rec('Long Run', { score: 4 })] };
  const b = await guided({ planBody: '## Day A (any)\n\n- Long Run | 1 x 3 km\n- Easy Run | 1 x 3 km\n', exercises: ex, workouts: [w] });
  const say = pain => { b.ctx.state.logDraft.pain = pain; return finished(b, []).textContent; };
  assert.ok(/Off hold/.test(say([rec('Easy Run', { score: 0 })])));
  const both = say([rec('Easy Run', { score: 0 }), rec('Long Run', { score: 7 })]);
  assert.ok(!/Off hold/.test(both) && /Runs stay on hold/.test(both), both);
});
t.check('the Profile calendar opens the session of a day, not its pain check', async () => {
  const day = (name, rows, o) => ({ ...H.workout(todayISO(), rows), name, ...o });
  const b = await boot({ workouts: [day('Day A', [row('Plank', 1, { seconds: '40' })]), day('Pain check', [], { pain: [rec('Plank', { score: 1 })] })] });
  b.ctx.io.listPhotos = async () => []; b.ctx.nav('profile', { tab: 'progress' });
  const went = []; b.ctx.nav = (...a) => { went.push(a); };
  H.click(H.page(b.ctx).querySelectorAll('.gv-pg-day').find(n => n.getAttribute('data-date') === todayISO()));
  assert.deepStrictEqual(went, [['history', { session: 'Day A' }]]);
});
t.check('stopped before the first set: the pain can still be saved', async () => {
  const b = await guided();
  let root = finished(b, []);
  assert.ok(/Nothing logged yet/.test(root.textContent));
  b.ctx.state.logDraft.pain = [rec('Push-ups', { score: 8 })];
  root = finished(b, []);
  tap(root, /^Save pain check$/); await H.flush();
  assert.strictEqual(b.saved.length, 1); assert.strictEqual(b.saved[0].rows.length, 0); assert.strictEqual(b.saved[0].pain[0].score, 8);
});
t.check('history shows the answer under its exercise', async () => {
  const w = Object.assign(old([rec('Push-ups', { score: 4, area: 'left knee' })]), { name: 'one' });
  const b = await boot({ workouts: [w] }); b.ctx.nav('history', { session: 'one' });
  assert.ok(/Pain 4, left knee/.test(q(b, '.gv-set-table').textContent)); assert.ok(!/not recorded/i.test(txt(b)));
});

/* ---- the body ---- */
t.check('a tap picks the nearest area; both sides make "both"; tapping again takes one off', () => {
  const front = B.spots('male', false), knee = front.find(s => s.name === 'Knee' && s.side === 'Left');
  assert.strictEqual(B.nearest(front, knee.x * B.W + 9, knee.y * B.H - 14), knee);
  let s = B.pick(null, knee); assert.deepStrictEqual(s, { name: 'Knee', side: 'Left' });
  s = B.pick(s, front.find(x => x.name === 'Knee' && x.side === 'Right')); assert.strictEqual(s.side, 'Both');
  s = B.pick(s, knee); assert.strictEqual(s.side, 'Right');
  assert.strictEqual(B.pick(s, front.find(x => x.name === 'Knee' && x.side === 'Right')), null);
  assert.deepStrictEqual(B.pick(s, front.find(x => x.name === 'Neck')), { name: 'Neck', side: '' });
});
t.check('left and right are the person\'s own: they swap between front and back', () => {
  for (const body of ['male', 'female']) {
    const x = (back, side) => B.spots(body, back).find(s => s.name === 'Knee' && s.side === side).x;
    assert.ok(x(false, 'Left') > 0.5 && x(true, 'Left') < 0.5); assert.ok(x(false, 'Right') < 0.5 && x(true, 'Right') > 0.5);
    assert.ok(!B.spots(body, false).some(s => /back/i.test(s.name))); assert.strictEqual(B.spots(body, true).filter(s => /back/i.test(s.name)).length, 2);
  }
});
/* Where the chin ends on the front pictures, in px of the 221 x 400 figure: measured on them. */
const CHIN = { male: 57, female: 56 }, COLLARBONES = { male: 79, female: 76 };
t.check('from the front the neck lights the throat, below the chin and down to the collarbones', () => {
  for (const body of ['male', 'female']) {
    const neck = B.spots(body, false).find(s => s.name === 'Neck');
    const top = neck.y * B.H - neck.ry, bottom = neck.y * B.H + neck.ry;
    assert.ok(top > CHIN[body], `${body}: the ring starts at ${top.toFixed(1)}, on the face (the chin ends at ${CHIN[body]})`);
    assert.ok(Math.abs(bottom - COLLARBONES[body]) <= 1.5, `${body}: the ring ends at ${bottom.toFixed(1)}`);
  }
});
t.check('from behind the neck stays where it was, and no tap changes its area', () => {
  const was = { male: [0.152, 24, 17], female: [0.15, 22, 16] };
  for (const body of ['male', 'female']) {
    const [y, rx, ry] = was[body], back = B.spots(body, true).find(s => s.name === 'Neck');
    assert.deepStrictEqual([back.y, back.rx, back.ry], [y, rx, ry]);
    for (const turned of [false, true]) {
      const list = B.spots(body, turned), far = (s, px, py) => (s.x * B.W - px) ** 2 + ((s.name === 'Neck' ? y : s.y) * B.H - py) ** 2;
      for (let py = 0; py <= B.H; py += 2) for (let px = 0; px <= B.W; px += 2) {
        const best = list.reduce((b, s) => (far(s, px, py) < far(b, px, py) ? s : b));
        assert.strictEqual(B.nearest(list, px, py), best, `${body} ${turned ? 'back' : 'front'} at ${px},${py}`);
      }
      assert.strictEqual(B.nearest(list, B.W / 2, 6).name, 'Neck', 'the top of the head');
    }
  }
});
t.check('exerciseBody picks the pictures and the tap points, and the saved area reads the same', async () => {
  const seen = {};
  for (const body of ['male', 'female']) {
    const { b } = await toRest({ settings: { guideRestSeconds: 60, exerciseBody: body } });
    tap(H.page(b.ctx), /Felt pain/);
    const pt = btn(sheet().contentEl, /^Left shoulder$/);
    const imgs = sheet().contentEl.querySelector('.gv-fig').querySelectorAll('img').map(i => i.getAttribute('src'));
    seen[body] = { left: pt.getAttribute('style'), imgs };
    assert.deepStrictEqual(imgs, [B.pictures(body, false).dark, B.pictures(body, false).light]); assert.ok(imgs.every(s => /^data:image\/webp;base64,/.test(s)));
    H.click(pt); inSheet(/how much/); inSheet(/^3$/); inSheet(/^Done$/);
    assert.deepStrictEqual(painOf(b), [['Push-ups', 3, 'left shoulder', false, false]]);
    b.settings.exerciseBody = body === 'male' ? 'female' : 'male'; b.ctx.rerender();
    assert.deepStrictEqual(painOf(b), [['Push-ups', 3, 'left shoulder', false, false]], 'changing the setting changes no answer');
  }
  assert.notStrictEqual(seen.male.left, seen.female.left); assert.notStrictEqual(seen.male.imgs[0], seen.female.imgs[0]);
});
t.check('every area is a labelled button, and the page around the figure says whose left it is', async () => {
  const { b } = await toRest(); tap(H.page(b.ctx), /Felt pain/);
  const pts = () => sheet().contentEl.querySelectorAll('.gv-pain-pt').map(n => n.getAttribute('aria-label'));
  assert.strictEqual(pts().length, 13); assert.ok(pts().every(Boolean));
  assert.ok(/Your\s*right.*Your\s*left/.test(sheet().contentEl.querySelector('.gv-pain-stage').textContent));
  inSheet(/^Back$/); assert.strictEqual(pts().length, 15);
  assert.ok(/Your\s*left.*Your\s*right/.test(sheet().contentEl.querySelector('.gv-pain-stage').textContent));
});

/* ---- running ---- */
const RUNS = [H.ex('Long Run', { unit: 'km', type: 'cardio' }), H.ex('Easy Run', { unit: 'km', type: 'cardio' })];
t.check('running on hold keeps "Check again", also for a rest and the nerve flag, and a clear answer lifts the hold', async () => {
  for (const o of [{ score: 4 }, { score: 7 }, { score: 0, nerve: true }]) {
    const run = { ...H.workout(ago(8), [row('Easy Run', 1, { distance_km: '4' })]), pain: [rec('Easy Run', { area: 'left ankle', ...o })] };
    const b = await boot({ workouts: [run], exercises: RUNS });
    const plan = b.ctx.data.plans[0]; Object.assign(plan.fm, { kind: 'run', ladder: [4, 5, 6], start_date: ago(28) }); b.ctx.runPlan = () => plan;
    const calls = []; b.ctx.io.savePain = async (...a) => { calls.push(a); };
    b.ctx.nav('running'); tap(H.page(b.ctx), /^Check again$/);
    assert.strictEqual(btn(sheet().contentEl, /^Left ankle$/).getAttribute('aria-pressed'), 'true');
    sheet().close(); assert.strictEqual(calls.length, 0, 'no answer, nothing written');
    tap(H.page(b.ctx), /^Check again$/); inSheet(/how much/); inSheet(/0, no pain/); inSheet(/^Done$/); await H.flush();
    assert.strictEqual(calls.length, 1); const [file, date, r] = calls[0];
    assert.strictEqual(file, null); assert.strictEqual(date, todayISO()); assert.strictEqual(r.exercise, 'Easy Run'); assert.strictEqual(r.score, 0);
  }
});
t.run('pain-session').then(() => process.exit(process.exitCode || 0));
