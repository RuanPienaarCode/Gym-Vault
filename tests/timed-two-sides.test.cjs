'use strict';
/* A ONE-SIDED EXERCISE GETS TIME FOR BOTH SIDES (28 Dec 2026).

   `3 x 8/side` got one work interval per set, so the guided circuit only gave
   time for one side. A target naming a side ("/side", "/leg", "each side") now
   plays left, a short switch pause, right - each with the full time - and still
   writes ONE set. Every other target schedules exactly as before.

   The scheduler first (pure), then the REAL controller and timed screen
   (tests/live-session-harness.js: fake clock). */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const T = require('../src/timed-plan');
const Before = require('./timed-plan-before-sides.js');
const timing = require('../src/timing');

const results = [];
const check = async (name, fn) => {
  H.killProcess();
  H.speech.length = 0;
  try { await fn(); results.push([name, null]); }
  catch (e) { results.push([name, e]); }
};

const item = (exercise, target, extra) => Object.assign({ exercise, target, unit: 'reps', sets: 3 }, extra || {});
const CFG = { minutes: 10, workSeconds: 45, transitionSeconds: 10, leadInSeconds: 5 };
const build = (items, cfg) => T.buildSchedule(items, Object.assign({}, CFG, cfg || {}));
const shape = s => s.intervals.map(i => `${i.kind}${i.side ? `-${i.side}` : ''}:${i.seconds}`);
const works = s => s.intervals.filter(i => i.kind === 'work');
/* Every side is half of a whole pair: left, switch, right, same set. */
const assertPairs = s => s.intervals.forEach((iv, i) => {
  if (iv.side === 'left') {
    const sw = s.intervals[i + 1], r = s.intervals[i + 2];
    assert.ok(sw && sw.kind === 'switch' && r && r.side === 'right', `interval ${i}: left without switch and right`);
    assert.deepStrictEqual([r.entryIndex, r.setIndex, r.seconds], [iv.entryIndex, iv.setIndex, iv.seconds], 'the sides differ');
  }
  if (iv.side === 'right') assert.strictEqual(s.intervals[i - 2] && s.intervals[i - 2].side, 'left', `interval ${i}: right without left`);
  if (iv.kind === 'switch') assert.ok(s.intervals[i - 1].side === 'left' && s.intervals[i + 1].side === 'right', 'a switch outside a pair');
});

(async () => {
  /* ---------- the schedule ---------- */

  await check('a timed target "30s/side" is 30 s left, a 5 s switch, 30 s right', () => {
    const s = build([item('Side Plank', '30s/side', { sets: 1, unit: 'seconds' })], { rounds: 1 });
    assert.deepStrictEqual(shape(s), ['transition:5', 'work-left:30', 'switch:5', 'work-right:30']);
    assert.strictEqual(T.SWITCH_SECONDS, 5);
    assert.strictEqual(s.totalSeconds, 70, 'the time shown before starting counts both sides and the pause');
    assert.strictEqual(s.workTotalSeconds, 60);
    assert.deepStrictEqual(s.setsPerEntry, [1], 'both sides are ONE set');
  });

  await check('"8/side" is the general work time twice', () => {
    const s = build([item('Split Squat', '8/side')], { rounds: 1 });
    assert.deepStrictEqual(shape(s), ['transition:5', 'work-left:45', 'switch:5', 'work-right:45']);
  });

  for (const target of ['8/side', '8/leg', '3-5/leg', '30s/side', '10 each side', '30-40s each side', '8 / Side', '10 each side @ 20kg']) {
    await check(`"${target}" is two sides`, () => assert.ok(T.isTwoSided(item('X', target))));
  }
  for (const target of ['8', '30s', 'submax', '10 each', '30s each position', '8 sidesteps', '20 side bends', '', undefined]) {
    await check(`"${target}" is not two sides`, () => assert.ok(!T.isTwoSided(item('X', target))));
  }
  await check('a run is never split into sides', () => assert.ok(!T.isTwoSided(item('Run', '1 km/leg', { unit: 'km' }))));

  await check('circuits and rounds: every pass plays both sides, one set each, with a pause only between exercises and sides', () => {
    const s = build([item('Split Squat', '8/leg'), item('Push-ups', '10')], { rounds: 3 });
    assertPairs(s);
    assert.deepStrictEqual(s.setsPerEntry, [3, 3]);
    assert.strictEqual(works(s).length, 9);
    assert.strictEqual(s.rounds, 3);
    assert.deepStrictEqual(shape(s).slice(0, 6), ['transition:5', 'work-left:45', 'switch:5', 'work-right:45', 'transition:10', 'work:45']);
  });

  await check('a rest break counts a two-sided exercise as ONE exercise', () => {
    const s = build([item('Split Squat', '8/leg'), item('Push-ups', '10')], { rounds: 2, restBreaks: true, restEvery: 2, restSeconds: 30 });
    assert.strictEqual(s.intervals.filter(i => i.kind === 'rest').length, 1);
    assert.strictEqual(s.intervals[s.intervals.findIndex(i => i.kind === 'rest') - 1].kind, 'work');
    assertPairs(s);
  });

  await check('the minutes budget: a pair fits whole or is left out whole, at every dial', () => {
    const items = [item('Split Squat', '8/leg'), item('Push-ups', '10'), item('Side Plank', '30s/side', { unit: 'seconds' })];
    for (let minutes = 1; minutes <= 45; minutes++) {
      for (const cfg of [{}, { transitions: false }, { shuffle: true, seed: 7 }, { warmup: true, cooldown: true, warmupItems: ['A'], cooldownItems: ['B'] }]) {
        const s = build(items, Object.assign({ minutes }, cfg));
        assertPairs(s);
        assert.strictEqual(s.totalSeconds, s.intervals.reduce((n, i) => n + i.seconds, 0));
        if (works(s).length > 2) assert.ok(s.totalSeconds <= minutes * 60, `${minutes} min: ran over (${s.totalSeconds}s)`);
      }
    }
  });

  await check('a small leftover is shared between the two sides of the last pair', () => {
    /* 5 + 95 = 100, 14 s left over on a 114 s dial */
    const s = build([item('Split Squat', '8/leg')], { minutes: 1.9 });
    assert.deepStrictEqual(shape(s), ['transition:5', 'work-left:52', 'switch:5', 'work-right:52']);
  });

  await check('an odd leftover second goes on the switch, so the sides stay equal', () => {
    const s = build([item('Split Squat', '8/leg')], { minutes: 113 / 60 });
    assert.deepStrictEqual(shape(s), ['transition:5', 'work-left:51', 'switch:6', 'work-right:51']);
    assert.strictEqual(s.totalSeconds, 113);
  });

  await check('a pair that does not fit is left out, and the set before is not stretched by a whole side', () => {
    /* 5 + 45 = 50, then 90 s left: not enough for 10 + 95 */
    const s = build([item('Push-ups', '10'), item('Split Squat', '8/leg')], { minutes: 140 / 60 });
    assert.deepStrictEqual(shape(s), ['transition:5', 'work:45']);
    assert.deepStrictEqual(s.setsPerEntry, [1, 0]);
  });

  await check('a one-minute dial still plays the whole first pair', () => {
    const s = build([item('Split Squat', '8/leg')], { minutes: 1 });
    assert.deepStrictEqual(shape(s), ['transition:5', 'work-left:45', 'switch:5', 'work-right:45']);
  });

  await check('warm-up and cool-down moves have no targets, so they stay single', () => {
    const s = build([item('Push-ups', '10')], { warmup: true, cooldown: true, warmupItems: ['Hip Flexor Stretch'], cooldownItems: ['IT Band Stretch'] });
    assert.ok(s.intervals.every(i => !i.side && i.kind !== 'switch'));
  });

  await check('plans with no side named schedule EXACTLY as before (build, skip, replay)', () => {
    const plans = [
      [item('Push-ups', '10'), item('Squats', '12'), item('Plank', '90s', { sets: 1, unit: 'seconds' })],
      [item('Easy Run', '5 min easy', { sets: 1, unit: 'km' }), item('Burpees', '30s each position'), item('Lunge', '10 each')],
      [item('Easy Run', '30 min', { sets: 1, unit: 'km' })],
      [item('Jacks', 'submax'), item('Hold', '2 min'), item('Sprint', '6 x', { unit: 'km', sets: 6 })],
    ];
    let compared = 0;
    for (const items of plans) {
      for (const minutes of [1, 5, 12, 30, 44]) {
        for (const extra of [{}, { transitions: false }, { shuffle: true, seed: 3 }, { rounds: 3 },
          { restBreaks: true, restEvery: 2 }, { warmup: true, cooldown: true, warmupItems: ['A', 'B'], cooldownItems: ['C'] }]) {
          const cfg = Object.assign({}, CFG, extra, { minutes });
          const now = T.buildSchedule(items, cfg), then = Before.buildSchedule(items, cfg);
          assert.deepStrictEqual(now, then);
          const at = Math.min(3, now.intervals.length - 1);
          const a = T.giveTimeBack(now, 20, at), b = Before.giveTimeBack(then, 20, at);
          assert.deepStrictEqual(a, b);
          assert.deepStrictEqual(T.takeTimeBack(a, 10, at), Before.takeTimeBack(b, 10, at));
          compared++;
        }
      }
    }
    assert.strictEqual(compared, 120);
  });

  await check('a skipped side hands its time back without moving what was played or splitting a pair', () => {
    const s = build([item('Split Squat', '8/leg'), item('Push-ups', '10')]);
    for (let i = 0; i < s.intervals.length; i++) {
      const next = T.giveTimeBack(s, s.intervals[i].seconds, i);
      assertPairs(next);
      for (let k = 0; k < i; k++) assert.strictEqual(next.intervals[k].kind, s.intervals[k].kind, `skip at ${i} moved ${k}`);
      assert.strictEqual(next.intervals[i].side, s.intervals[i].side);
    }
  });

  await check('a timing change made on the left side keeps the whole pair', () => {
    const s = build([item('Split Squat', '8/leg'), item('Push-ups', '10')]);
    const left = s.intervals.findIndex(i => i.side === 'left');
    for (const reached of [left, left + 1, left + 2]) {
      const next = timing.applyAhead(s, reached, Object.assign(timing.timingFromConfig(s.source.config), { workSeconds: 30 }));
      assertPairs(next);
      assert.deepStrictEqual(shape(next).slice(0, left + 3), shape(s).slice(0, left + 3));
      assert.strictEqual(next.setsPerEntry[0], works(next).filter(i => i.entryIndex === 0).length / 2, 'one set per pair');
    }
  });

  /* ---------- the real timed screen ---------- */

  const SETTINGS = { soundMode: 'voice', guideMode: 'timed', guideWarmup: false, guideCooldown: false, guideTransitions: true };
  const PLAN = '## D (any)\n\n- Split Squat | 1 x 8/leg\n- Push-ups | 1 x 10\n';
  const EXS = [H.ex('Split Squat'), H.ex('Push-ups')];
  async function circuit(planBody, exercises) {
    const b = await H.boot({ planBody: planBody || PLAN, exercises: exercises || EXS, settings: Object.assign({}, SETTINGS, { guideMinutes: 5 }) });
    const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
    { const card = H.page(b.ctx).querySelectorAll('[role=radio]').find(c => c.getAttribute('aria-label') === 'Timed circuit'); if (card && card.getAttribute('aria-checked') !== 'true') H.click(card); }
    H.click(H.page(b.ctx).querySelectorAll('button').find(x => /^Start/.test(x.textContent.trim())));
    return b;
  }
  const tp = b => b.ctx.state.session.timed;
  const draft = b => b.ctx.state.logDraft;
  const now = b => draft(b).timed.intervals[tp(b).index];
  const text = (b, sel) => { const n = H.page(b.ctx).querySelector(sel); return n ? n.textContent : null; };
  const btn = (b, label) => H.byLabel(H.page(b.ctx), label);
  const skip = b => H.click(btn(b, 'Skip this interval') || btn(b, 'Skip ahead'));
  /* Run the clock until the live interval matches, then `into` ms into it. */
  function runTo(b, pred, into) {
    for (let g = 0; g < 9000 && !(now(b) && pred(now(b))); g++) H.advance(200);
    assert.ok(now(b) && pred(now(b)), 'fixture: never reached that interval');
    if (into) H.advance(into);
  }
  const isLeft = iv => iv.side === 'left', isRight = iv => iv.side === 'right', isSwitch = iv => iv.kind === 'switch';
  const sets = b => draft(b).entries[0].sets;

  await check('the screen says Left side, then Switch sides (and speaks it), then Right side', async () => {
    const b = await circuit();
    runTo(b, isLeft);
    assert.strictEqual(text(b, '.gv-timed-side'), 'Left side');
    runTo(b, isSwitch);
    assert.strictEqual(text(b, '.gv-session-exname'), 'Switch sides');
    assert.ok(H.spoken().includes('Switch sides'), `spoken: ${H.spoken().join(' | ')}`);
    H.speech.length = 0;
    runTo(b, isRight);
    assert.strictEqual(text(b, '.gv-timed-side'), 'Right side');
    assert.ok(!H.spoken().includes('Split Squat'), 'the right side does not announce the exercise again');
    assert.strictEqual(H.page(b.ctx).querySelector('.gv-pain'), null);
  });

  await check('muted: nothing is spoken at the switch', async () => {
    const b = await circuit();
    b.ctx.state.session.muted = true;
    H.speech.length = 0;
    runTo(b, isRight);
    assert.deepStrictEqual(H.spoken(), []);
  });

  await check('played through, both sides log ONE set holding one side of seconds', async () => {
    const b = await circuit();
    runTo(b, isRight, 1000);
    assert.ok(!sets(b)[0].done, 'nothing is logged between the sides');
    const perSide = now(b).seconds;
    runTo(b, iv => iv.entryIndex === 1);
    assert.strictEqual(sets(b).length, draft(b).timed.intervals.filter(i => i.side === 'left').length, 'one draft set per pair');
    assert.strictEqual(sets(b)[0].done, true);
    assert.strictEqual(sets(b)[0].seconds, String(perSide));
  });

  await check('skip on the left goes to the switch then the right side, and the set still logs once', async () => {
    const b = await circuit();
    runTo(b, isLeft, 2000);
    skip(b);
    assert.ok(isSwitch(now(b)));
    assert.ok(!sets(b)[0].skipped, 'the set is still open');
    runTo(b, isRight);
    runTo(b, iv => iv.entryIndex === 1);
    assert.strictEqual(sets(b)[0].done, true);
    assert.ok(!sets(b)[0].skipped);
  });

  await check('skipping both sides skips the set', async () => {
    const b = await circuit();
    runTo(b, isLeft);
    skip(b); skip(b); skip(b);
    assert.strictEqual(now(b).kind, 'transition', 'past both sides, on to the next exercise');
    assert.strictEqual(sets(b)[0].skipped, true);
    assert.ok(!sets(b)[0].done);
  });

  await check('left played, right skipped: the work done is one set', async () => {
    const b = await circuit();
    runTo(b, isRight, 2000);
    skip(b);
    assert.strictEqual(sets(b)[0].done, true);
    assert.ok(!sets(b)[0].skipped);
  });

  await check('back and forward again never logs a second set or claims twice', async () => {
    const b = await circuit();
    runTo(b, isRight, 2000);
    skip(b);
    H.click(btn(b, 'Previous interval'));
    assert.ok(isRight(now(b)));
    sets(b)[0].seconds = 'marker';
    runTo(b, iv => iv.entryIndex === 1);
    assert.strictEqual(sets(b)[0].seconds, 'marker', 'written once');
  });

  for (const [where, pred] of [['the left side', isLeft], ['the switch', isSwitch], ['the right side', isRight]]) {
    await check(`pause and resume during ${where}: the clock holds, then carries on`, async () => {
      const b = await circuit();
      runTo(b, pred, 1200);
      const at = tp(b).index;
      H.click(btn(b, 'Pause'));
      const frozen = text(b, '.gv-timed-count');
      H.advance(60000);
      assert.strictEqual(tp(b).index, at);
      assert.strictEqual(text(b, '.gv-timed-count'), frozen);
      H.click(btn(b, 'Resume'));
      H.advance(1500);
      assert.notStrictEqual(text(b, '.gv-timed-count'), frozen);
    });

    await check(`paused on ${where}, left and re-entered: same place, and the played left side still counts`, async () => {
      const b = await circuit();
      runTo(b, pred, 1200);
      const at = tp(b).index;
      H.click(btn(b, 'Pause'));
      b.ctx.nav('dashboard'); H.advance(60000); b.ctx.enterGuided();
      assert.strictEqual(tp(b).index, at);
      H.click(btn(b, 'Resume'));
      if (now(b).side === 'left') runTo(b, isSwitch);
      if (now(b).kind === 'switch') runTo(b, isRight);
      skip(b); // the right side skipped
      assert.strictEqual(sets(b)[0].done, true, 'the left side was done');
      assert.ok(!sets(b)[0].skipped);
    });
  }

  await check('reps typed on the left, then left for the log: the right side is still to play', async () => {
    for (const pause of [false, true]) {
      H.killProcess();
      const b = await circuit();
      runTo(b, isLeft, 1000);
      sets(b)[0].reps = '7'; sets(b)[0].touched = true;
      if (pause) H.click(btn(b, 'Pause'));
      const at = tp(b).index;
      b.ctx.nav('dashboard'); H.advance(1000); b.ctx.enterGuided();
      assert.ok(tp(b).index <= at, `resumed past the pair, at ${tp(b).index} (paused: ${pause})`);
      if (pause) assert.strictEqual(tp(b).index, at);
      else { runTo(b, iv => iv.kind === 'work'); assert.strictEqual(now(b).side, 'left'); }
    }
  });

  await check('with Transitions off the screen reader still hears which side', async () => {
    const b = await circuit();
    b.ctx.nav('dashboard');
    const sch = draft(b).timed;
    draft(b).timed = T.buildSchedule(sch.source.items, Object.assign({}, sch.source.config, { transitions: false, leadInSeconds: 0 }));
    b.ctx.enterGuided();
    assert.strictEqual(now(b).side, 'left', 'fixture');
    assert.match(text(b, '[aria-live=assertive]'), /Left side/);
  });

  await check('left during the right side while running: the set is still open and the pair starts again', async () => {
    const b = await circuit();
    runTo(b, isRight, 2000);
    b.ctx.nav('dashboard'); H.advance(60000); b.ctx.enterGuided();
    assert.ok(!sets(b)[0].done && !sets(b)[0].skipped);
    runTo(b, iv => iv.kind === 'work');
    assert.strictEqual(now(b).side, 'left');
  });

  const failed = results.filter(([, e]) => e);
  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n  ${e.message}` : ''}`);
  if (failed.length) process.exit(1);
  console.log(`timed two sides OK (${results.length} checks)`);
  process.exit(0);
})();
