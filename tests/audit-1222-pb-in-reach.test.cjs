'use strict';
/* "PB IN REACH" ONLY WHEN IT IS (audit 22 Dec 2026, item 6).

   Today picked the first exercise with any history and asked for more than its
   best: 102.5 kg on a day the plan said 60, after weeks off, on a stretch.

   CONTRACT (progress.js)
     recordPrompt(item, o)  -> null | { kind, best, target, ceiling }
     pbInReach(items, o)    -> null | { index, exercise, kind, best, target }   the first item that has one
     breakNote(item, o)     -> '' | "Back after a break: ..."
         o = { plan, workouts, exercises, unit, today }
     The live "Beat n" target asks recordPrompt too. Made-up data only. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const P = require('../src/progress');
const { addDays, todayISO } = require('../src/dates');

const results = [];
const check = async (name, fn) => { H.killProcess(); try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };

const TODAY = '2026-12-22', ago = n => addDays(TODAY, -n);
const ex = (name, unit, fm) => ({ name, fm: { unit, type: 'strength', ...fm } });
const LIB = [ex('Bench', 'kg'), ex('Curl', 'kg'), ex('Push-ups', 'reps'), ex('Plank', 'seconds'), ex('Hip Opener', 'reps', { type: 'mobility' }), ex('Side Plank', 'seconds')];
const did = (date, exercise, ...sets) => ({ name: date, fm: { date }, rows: sets.map((s, i) => ({ exercise, set: String(i + 1), reps: '', weight_kg: '', seconds: '', ...s })) });
const lift = (kg, ...reps) => reps.map(r => ({ reps: String(r), weight_kg: String(kg) }));
const reps = (...n) => n.map(r => ({ reps: String(r) }));
const secs = (...n) => n.map(s => ({ seconds: String(s) }));
const it = (exercise, target, sets = 3) => ({ exercise, sets, target });
const MAIN = { name: 'Main', fm: { active: true } };
const ask = (item, workouts, o) => P.recordPrompt(item, { plan: MAIN, workouts, exercises: LIB, unit: 'kg', today: TODAY, ...o });

(async () => {
  await check('case 1: a 3 x 8 at 60 kg plan with a 100 kg best shows no record prompt', () => {
    assert.strictEqual(ask(it('Bench', '8 @ 60kg'), [did(ago(5), 'Bench', ...lift(100, 8, 8, 8))]), null);
  });
  await check('case 2: 20 days off shows none, and says to start lighter when the plan names no weight', () => {
    const w = [did(ago(20), 'Bench', ...lift(100, 10, 10, 10))], o = { plan: MAIN, workouts: w, exercises: LIB, unit: 'kg', today: TODAY };
    assert.strictEqual(ask(it('Bench', '8-10'), w), null);
    assert.strictEqual(P.breakNote(it('Bench', '8-10'), o), 'Back after a break: start lighter than last time.');
    assert.strictEqual(P.breakNote(it('Bench', '8-10 @ 60kg'), o), '');
    assert.strictEqual(P.breakNote(it('Push-ups', '8-10'), o), '', 'no weight to lighten, never logged');
    assert.strictEqual(P.breakNote(it('Bench', '8-10'), { ...o, today: ago(7) }), '', '13 days is not a break');
    assert.ok(P.breakNote(it('Bench', '8-10'), { ...o, today: ago(6) }), '14 days is');
  });
  await check('case 3: a mobility exercise shows none, whatever the notes switch on', () => {
    const w = [did(ago(5), 'Hip Opener', ...reps(8, 8, 8))];
    assert.strictEqual(ask(it('Hip Opener', '5-12'), w), null);
    assert.strictEqual(ask(it('Hip Opener', '5-12'), w, { plan: { name: 'M', fm: { records: true } } }), null);
  });
  await check('case 4: a target with no number (submax, holds, 65% max) shows none', () => {
    for (const t of ['submax', 'holds', '', '65% max', 'AMRAP']) assert.strictEqual(ask(it('Push-ups', t), [did(ago(5), 'Push-ups', ...reps(9, 9, 9))]), null, t);
  });
  await check('case 5: a 5 kg best shows none (2.5 kg is half of it), and does not become a rep record', () => {
    const w = [did(ago(5), 'Curl', ...lift(5, 10, 10, 10))];
    assert.strictEqual(ask(it('Curl', '8-10'), w), null);
    assert.strictEqual(P.pbInReach([it('Curl', '8-10')], { plan: MAIN, workouts: w, exercises: LIB, unit: 'kg', today: TODAY }), null);
  });
  await check('3 x 8-10 at 100 kg, all sets 10, 5 days ago, best 100: shows 102.5 kg', () => {
    const w = [did(ago(5), 'Bench', ...lift(100, 10, 10, 10))];
    const r = P.pbInReach([it('Bench', '8-10')], { plan: MAIN, workouts: w, exercises: LIB, unit: 'kg', today: TODAY });
    assert.deepStrictEqual([r.index, r.kind, r.best, r.target], [0, 'weight', 100, 102.5]);
    assert.strictEqual(P.reachText(r, 'kg'), 'PB in reach if it feels good · best 100 kg, next 102.5 kg');
    assert.ok(ask(it('Bench', '8-10 @ 102.5kg'), w), 'a plan weight that allows it');
    assert.strictEqual(ask(it('Bench', '8-10 @ 100kg'), w), null, 'one that does not');
    assert.strictEqual(ask(it('Bench', '8-10 @ 230lb'), w).target, 102.5, 'a pounds plan weight is converted (104 kg)');
  });
  await check('the last session must have done every planned set at the best weight and the top of the range', () => {
    const top = [did(ago(12), 'Bench', ...lift(100, 10, 10, 10))];
    for (const last of [lift(100, 10, 10, 9), lift(100, 10, 10), lift(95, 10, 10, 10), [...lift(100, 10, 10), ...lift(95, 10)]]) {
      assert.strictEqual(ask(it('Bench', '8-10'), top.concat(did(ago(5), 'Bench', ...last))), null);
    }
    assert.ok(ask(it('Bench', '8-10'), top.concat(did(ago(5), 'Bench', ...lift(60, 10), ...lift(100, 10, 10, 10)))), 'a warm-up set beside them is fine');
  });
  await check('reps: best 10 on 3 x 8-12 shows 11; best 12 on 3 x 8 shows nothing; a set under the range shows nothing', () => {
    assert.strictEqual(ask(it('Push-ups', '8-12'), [did(ago(5), 'Push-ups', ...reps(10, 9, 8))]).target, 11);
    assert.strictEqual(ask(it('Push-ups', '8'), [did(ago(5), 'Push-ups', ...reps(12, 12, 12))]), null);
    assert.strictEqual(ask(it('Push-ups', '8-12'), [did(ago(5), 'Push-ups', ...reps(12, 12, 12))]), null, 'already at the top');
    assert.strictEqual(ask(it('Push-ups', '8-12'), [did(ago(5), 'Push-ups', ...reps(10, 9, 7))]), null);
  });
  await check('seconds: 5 more, within the range, minutes read as minutes', () => {
    assert.strictEqual(ask(it('Plank', '30-60s'), [did(ago(5), 'Plank', ...secs(40, 40, 30))]).target, 45);
    assert.strictEqual(ask(it('Plank', '30-45s'), [did(ago(5), 'Plank', ...secs(41, 41, 41))]), null, '46 is past 45');
    assert.strictEqual(ask(it('Plank', '1-2 min'), [did(ago(5), 'Plank', ...secs(70, 70, 60))]).target, 75);
  });
  await check('not again on a day it is already logged; 13 days still counts, 14 does not', () => {
    const w = [did(ago(5), 'Push-ups', ...reps(10, 10, 10))];
    assert.strictEqual(ask(it('Push-ups', '8-12'), w.concat(did(TODAY, 'Push-ups', ...reps(9)))), null);
    assert.ok(ask(it('Push-ups', '8-12'), w, { today: ago(-8) }));
    assert.strictEqual(ask(it('Push-ups', '8-12'), w, { today: ago(-9) }), null);
  });
  await check('a failed exercise hands on to the next one that qualifies', () => {
    const w = [did(ago(5), 'Curl', ...lift(5, 10, 10, 10)), did(ago(5), 'Push-ups', ...reps(10, 10, 10))];
    assert.strictEqual(P.pbInReach([it('Curl', '8-10'), it('Push-ups', '8-12')], { plan: MAIN, workouts: w, exercises: LIB, unit: 'kg', today: TODAY }).index, 1);
  });
  const SIDE = [did(ago(3), 'Side Plank', ...secs(30, 30, 30))];
  await check('add-on and gap plans are off unless records: true; any false wins', () => {
    const on = (fm, exFm) => !!ask(it('Side Plank', '20-60s'), SIDE, { plan: { name: 'X', fm }, exercises: [ex('Side Plank', 'seconds', exFm)] });
    assert.strictEqual(on({ active: true }), true, 'control: a main plan prompts');
    assert.strictEqual(on({ parallel: true }), false); assert.strictEqual(on({ fallback: 'true' }), false);
    assert.strictEqual(on({ parallel: true, records: true }), true); assert.strictEqual(on({ fallback: true, records: 'true' }), true);
    assert.strictEqual(on({ records: false }), false); assert.strictEqual(on({}, { records: false }), false);
    assert.strictEqual(on({ parallel: true, records: true }, { records: 'false' }), false);
    assert.strictEqual(on({ parallel: true }, { records: true }), false, 'an exercise note cannot switch an add-on on');
  });

  await check('two notes on the last day are one session, and a weekly-challenge go is not one', () => {
    const item = it('Push-ups', '8-15'), day = ago(3);
    const extra = did(day, 'Push-ups', ...reps(9));
    assert.ok(ask(item, [did(day, 'Push-ups', ...reps(10, 10, 10)), extra]));
    const go = did(ago(1), 'Push-ups', ...reps(11)); go.fm.kind = 'challenge';
    assert.ok(ask(item, [did(day, 'Push-ups', ...reps(10, 10, 10)), go]));
    assert.strictEqual(ask(item, [go]), null, 'a go alone is no last session');
  });

  await check('an exercise already done today, in a challenge go or a session, gets no prompt', () => {
    const go = did(TODAY, 'Push-ups', ...reps(11)); go.fm.kind = 'challenge';
    assert.strictEqual(ask(it('Push-ups', '8-15'), [did(ago(3), 'Push-ups', ...reps(10, 10, 10)), go]), null);
  });

  /* ---- the live screen ---- */
  const live = async (planBody, workouts, fm, exercises) => {
    const b = await H.boot({ planBody, workouts, exercises, settings: { guideRestSeconds: 0, soundMode: 'silent' } });
    const plan = b.ctx.data.plans[0]; if (fm) plan.fm = fm;
    b.ctx.startGuided(plan, plan.model.days[0]);
    H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
    H.advance(6000);
    return b;
  };
  const beat = b => { const n = H.page(b.ctx).querySelector('.gv-pb-target-label'); return n ? n.textContent : null; };
  await check('live: Side Plank in an add-on has no Beat target; in a main plan it does', async () => {
    const body = '## D (any)\n\n- Side Plank | 1 x 20-60s\n', w = [did(addDays(todayISO(), -3), 'Side Plank', ...secs(30))], lib = [H.ex('Side Plank', { unit: 'seconds' })];
    assert.strictEqual(beat(await live(body, w, { active: 'true' }, lib)), 'Beat 30s'); H.killProcess();
    assert.strictEqual(beat(await live(body, w, { parallel: 'true' }, lib)), null);
  });
  await check('live: no Beat target when Today would not prompt; the plan target is still on screen', async () => {
    const lib = [H.ex('Push-ups', { unit: 'reps' })];
    for (const [target, daysAgo] of [['8', 3], ['8-20', 20], ['8-12', 3]]) {
      const b = await live(`## D (any)\n\n- Push-ups | 1 x ${target}\n`, [did(addDays(todayISO(), -daysAgo), 'Push-ups', ...reps(12))], null, lib);
      assert.strictEqual(beat(b), null, `${target}, ${daysAgo} days ago`);
      assert.match(H.page(b.ctx).textContent, /Target 8 reps/); H.killProcess();
    }
  });
  await check('live: once this session reaches the top of the range, the next set has nothing to beat', async () => {
    const b = await live('## D (any)\n\n- Push-ups | 2 x 8-12\n', [did(addDays(todayISO(), -3), 'Push-ups', ...reps(10, 10))], null, [H.ex('Push-ups', { unit: 'reps' })]);
    assert.strictEqual(beat(b), 'Beat 10');
    const z = H.page(b.ctx).querySelector('.gv-session-zone'); for (let i = 0; i < 12; i++) { H.tapZone(z); H.advance(800); }
    H.click(H.byText(H.page(b.ctx), 'Done')); H.advance(6000);
    assert.strictEqual(beat(b), null);
  });
  for (const [n, e] of results) console.log(e ? `  FAIL ${n}\n       ${String(e.message).split('\n').slice(0, 3).join(' ')}` : `  ok   ${n}`);
  const bad = results.filter(r => r[1]).length;
  if (bad) { console.error(`${bad} of ${results.length} FAILED`); process.exit(1); }
  console.log(`audit-1222 PB in reach OK (${results.length})`); process.exit(0);
})();
