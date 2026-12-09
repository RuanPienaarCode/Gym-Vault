'use strict';
/* CHANGING THE TIMING WHILE THE CIRCUIT RUNS (refinement 5a, contract 6).

   Apply rebuilds ONLY the intervals after the one being played. Pure first (src/timing.js applyAhead on a src/timed-plan.js
   schedule), then the REAL controller and timed screen (tests/live-session-harness.js, fake clock) for what the player does:
   the sheet pauses the clock, closing it without Apply resumes exactly where it was (and leaves a clock that was already
   paused paused), Apply keeps the elapsed clock and the log, and "Keep for next time" decides whether the settings are written. */
const assert = require('node:assert');
const Module = require('node:module');
const H = require('./live-session-harness.js');
/* the harness's './modals' stub has no wearApp (nothing in its suite opens a sheet): add the one function, change nothing else */
{
  const prev = Module._load;
  Module._load = function (req, ...rest) {
    const m = prev.call(this, req, ...rest);
    return req === './modals' && !m.wearApp ? Object.assign({}, m, { wearApp: () => {} }) : m;
  };
}
const tp = require('../src/timed-plan');
const T = require('../src/timing');
const L = require('../src/session-lines');

const results = [];
const check = async (name, fn) => {
  H.killProcess();
  H.speech.length = 0;
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};
const item = (exercise, target, unit) => ({ exercise, target: target || '', unit: unit || null, sets: unit === 'km' ? 1 : 3 });
const THREE = [item('Push-ups', '15'), item('Squats', '25'), item('Lunges', '30')];
const clone = v => JSON.parse(JSON.stringify(v));
const NEW = { work: 20, between: 5, breaks: false, every: 6, rest: 30 };
const BASE = { minutes: 10, workSeconds: 40, transitionSeconds: 10, leadInSeconds: 5 };

(async () => {
  /* ---------- pure: the past is never touched ---------- */
  await check('the intervals up to and including the current one are identical after Apply, for every position', () => {
    const s = tp.buildSchedule(THREE, BASE);
    const before = clone(s.intervals);
    for (let i = 0; i < s.intervals.length; i++) {
      const a = T.applyAhead(s, i, NEW);
      assert.deepStrictEqual(clone(a.intervals.slice(0, i + 1)), before.slice(0, i + 1), `position ${i}`);
      assert.deepStrictEqual(clone(s.intervals), before, 'the schedule it was given is not mutated');
    }
  });

  await check('a slow new rhythm never stretches or shortens an interval of the past, whatever clock is left (sweep of dial lengths)', () => {
    const SLOW = { work: 180, between: 30, breaks: false, every: 6, rest: 30 };
    let swept = 0;
    for (const minutes of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15]) {
      const s = tp.buildSchedule(THREE, { ...BASE, minutes });
      const before = clone(s.intervals);
      for (let i = 0; i < s.intervals.length; i++) {
        const a = T.applyAhead(s, i, SLOW);
        assert.deepStrictEqual(clone(a.intervals.slice(0, i + 1)), before.slice(0, i + 1), `${minutes} min, position ${i}`);
        swept++;
      }
    }
    assert.ok(swept > 100);
  });

  await check('what follows the current interval uses the new values', () => {
    const s = tp.buildSchedule(THREE, BASE);
    const cur = s.intervals.findIndex(i => i.kind === 'work');
    const a = T.applyAhead(s, cur, NEW);
    const after = a.intervals.slice(cur + 1);
    assert.strictEqual(after[0].kind, 'transition');
    assert.strictEqual(after[0].seconds, 5);
    assert.ok(after.filter(i => i.kind === 'work').slice(0, -1).every(i => i.seconds === 20));
    assert.ok(after.filter(i => i.kind === 'transition').every(i => i.seconds === 5));
  });

  await check('the workout still lasts the time asked for; the total and the interval count follow the new schedule', () => {
    const s = tp.buildSchedule(THREE, BASE);
    const cur = s.intervals.findIndex(i => i.kind === 'work');
    const a = T.applyAhead(s, cur, NEW);
    assert.strictEqual(a.totalSeconds, 600);
    assert.strictEqual(a.totalSeconds, a.intervals.reduce((n, i) => n + i.seconds, 0));
    assert.ok(tp.workIntervals(a).length > tp.workIntervals(s).length, 'shorter work, more intervals');
    assert.strictEqual(a.rounds, tp.workIntervals(a).pop().round + 1);
  });

  await check('set numbering carries on from what was already played: every set has exactly one interval', () => {
    const s = tp.buildSchedule(THREE, BASE);
    for (const cur of [0, 1, 4, 9, 14]) {
      const a = T.applyAhead(s, cur, NEW);
      const seen = new Map();
      for (const iv of tp.workIntervals(a)) {
        const next = seen.get(iv.entryIndex) || 0;
        assert.strictEqual(iv.setIndex, next, `entry ${iv.entryIndex} at position ${cur}`);
        seen.set(iv.entryIndex, next + 1);
      }
      assert.deepStrictEqual(a.setsPerEntry, THREE.map((_, e) => seen.get(e) || 0));
    }
  });

  await check('on a transition the gap is already being played: the next exercise follows it without a second gap', () => {
    const s = tp.buildSchedule(THREE, BASE);
    const t = s.intervals.findIndex((i, n) => n > 1 && i.kind === 'transition');
    const a = T.applyAhead(s, t, NEW);
    assert.strictEqual(a.intervals[t].seconds, 10, 'the transition on screen keeps its length');
    assert.strictEqual(a.intervals[t + 1].kind, 'work');
    assert.strictEqual(a.intervals[t + 1].exercise, s.intervals[t + 1].exercise, 'it still leads into the same exercise');
    assert.strictEqual(a.intervals[t + 1].seconds, 20);
  });

  await check('rest breaks switched on mid-workout count the exercises already done, and never reach back', () => {
    const s = tp.buildSchedule(THREE, BASE);
    const worksBefore = i => s.intervals.slice(0, i + 1).filter(x => x.kind === 'work').length;
    const cur = s.intervals.findIndex((x, i) => x.kind === 'work' && worksBefore(i) === 3);
    const a = T.applyAhead(s, cur, { ...NEW, work: 40, between: 10, breaks: true, every: 4, rest: 30 });
    assert.ok(!a.intervals.slice(0, cur + 1).some(i => i.kind === 'rest'), 'nothing before or at the current interval became a rest');
    const rest = a.intervals.findIndex(i => i.kind === 'rest');
    assert.strictEqual(a.intervals.slice(0, rest).filter(i => i.kind === 'work').length, 4, 'the first rest comes after the 4th exercise of the workout');
  });

  await check('applying the same values again changes nothing; two applies keep the first one\'s past', () => {
    const s = tp.buildSchedule(THREE, BASE);
    const same = T.applyAhead(s, 4, T.timingFromConfig(s.source.config));
    assert.deepStrictEqual(clone(same.intervals), clone(s.intervals));
    const a = T.applyAhead(s, 4, NEW);
    const b = T.applyAhead(a, 9, { ...NEW, work: 60, between: 0 });
    assert.deepStrictEqual(clone(b.intervals.slice(0, 10)), clone(a.intervals.slice(0, 10)));
    assert.deepStrictEqual(clone(b.intervals.slice(0, 5)), clone(s.intervals.slice(0, 5)));
    assert.strictEqual(b.totalSeconds, 600);
  });

  await check('a skip after Apply rebuilds with the new timing and still leaves every played position alone', () => {
    const s = tp.buildSchedule(THREE, BASE);
    const a = T.applyAhead(s, 4, NEW);
    for (const idx of [2, 4, 6, 10]) {
      const g = tp.giveTimeBack(a, 12, idx);
      assert.deepStrictEqual(clone(g.intervals.slice(0, Math.max(idx, 4) + 1)), clone(a.intervals.slice(0, Math.max(idx, 4) + 1)), `skip at ${idx}`);
      assert.ok(g.totalSeconds >= a.totalSeconds);
      const t = tp.takeTimeBack(g, 12, idx);
      assert.deepStrictEqual(clone(t.intervals.slice(0, Math.max(idx, 4) + 1)), clone(a.intervals.slice(0, Math.max(idx, 4) + 1)));
    }
  });

  await check('a last interval that was cut to fit the clock is never stretched by the rebuild when it is the one in play', () => {
    const s = tp.buildSchedule(THREE, { ...BASE, minutes: 3 });
    const lastWork = s.intervals.map(i => i.kind).lastIndexOf('work');
    const a = T.applyAhead(s, lastWork, { ...NEW, work: 90 });
    assert.deepStrictEqual(clone(a.intervals.slice(0, lastWork + 1)), clone(s.intervals.slice(0, lastWork + 1)));
  });

  await check('on the warm-up the warm-up and the lead-in stay as built, and the exercises are rebuilt', () => {
    const cfg = { ...BASE, warmup: true, cooldown: true, warmupItems: ['Cat-Cow', 'Hip Circles'], cooldownItems: ['Child Pose'] };
    const s = tp.buildSchedule(THREE, cfg);
    const a = T.applyAhead(s, 0, NEW);
    const upTo = s.intervals.findIndex(i => i.kind === 'work');
    assert.deepStrictEqual(clone(a.intervals.slice(0, upTo)), clone(s.intervals.slice(0, upTo)), 'warm-up block and lead-in untouched');
    assert.ok(a.intervals[upTo].seconds === 20);
    assert.deepStrictEqual(clone(a.intervals.filter(i => i.kind === 'cooldown')), clone(s.intervals.filter(i => i.kind === 'cooldown')));
    assert.strictEqual(a.totalSeconds, s.totalSeconds);
  });

  await check('on the cool-down there is nothing to rebuild', () => {
    const cfg = { ...BASE, cooldown: true, cooldownItems: ['Child Pose', 'Calf Stretch'] };
    const s = tp.buildSchedule(THREE, cfg);
    const cd = s.intervals.findIndex(i => i.kind === 'cooldown');
    const a = T.applyAhead(s, cd, NEW);
    assert.deepStrictEqual(clone(a.intervals), clone(s.intervals));
  });

  await check('rounds mode: Apply keeps the number of rounds', () => {
    const s = tp.buildSchedule(THREE, { rounds: 4, workSeconds: 40, transitionSeconds: 10 });
    const a = T.applyAhead(s, 5, NEW);
    assert.strictEqual(a.rounds, 4);
    assert.deepStrictEqual(a.setsPerEntry, [4, 4, 4]);
    assert.deepStrictEqual(clone(a.intervals.slice(0, 6)), clone(s.intervals.slice(0, 6)));
  });

  await check('reachedIndex is the furthest interval the session has been on, so Previous never lets Apply rewrite played ones', () => {
    assert.strictEqual(T.reachedIndex({ index: 3 }), 3);
    assert.strictEqual(T.reachedIndex({ index: 2, completed: { 0: true, 1: true, 4: true } }), 4);
    assert.strictEqual(T.reachedIndex({ index: 2, given: { 5: { used: 1, left: 2 } } }), 5);
    assert.strictEqual(T.reachedIndex({ index: 2, maxIndex: 7 }), 7);
    assert.strictEqual(T.reachedIndex({}), 0);
  });

  await check('trimToSchedule drops only pristine trailing sets, never a handled one', () => {
    const mk = n => Array.from({ length: n }, () => ({ reps: '10', done: false, touched: false }));
    const draft = { entries: [{ exercise: 'A', sets: mk(6) }, { exercise: 'B', sets: mk(6) }, { exercise: 'C', distance: true, sets: mk(3) }] };
    draft.entries[0].sets[1].done = true;
    draft.entries[0].sets[4].touched = true;
    draft.entries[1].sets[5].skipped = true;
    draft.entries[1].sets[3].parked = { x: 1 };
    T.trimToSchedule(draft, [2, 2, 1]);
    assert.strictEqual(draft.entries[0].sets.length, 5, 'set 5 of A was touched: everything up to it stays');
    assert.strictEqual(draft.entries[1].sets.length, 6, 'B ends with a skipped set');
    assert.strictEqual(draft.entries[2].sets.length, 3, 'a run keeps its one row');
    T.trimToSchedule(draft, [9, 9, 9]);
    assert.deepStrictEqual(draft.entries.map(e => e.sets.length), [5, 6, 3], 'it never adds sets');
    const d2 = { entries: [{ exercise: 'A', sets: mk(6) }] };
    T.trimToSchedule(d2, [3]);
    assert.strictEqual(d2.entries[0].sets.length, 3);
  });

  /* ---------- the real player ---------- */
  const SETTINGS = { soundMode: 'silent', guideMode: 'timed', guideWarmup: false, guideCooldown: false, guideTransitions: true, guideMinutes: 10, skin: 'apex' };
  const PLAN = '## D (any)\n\n- Push-ups | 3 x 10\n- Squats | 3 x 12\n- Lunges | 3 x 12\n';
  const EXS = [H.ex('Push-ups'), H.ex('Squats'), H.ex('Lunges')];
  async function player(extra) {
    const saves = [];
    const b = await H.boot({ planBody: PLAN, exercises: EXS, settings: Object.assign({}, SETTINGS, extra || {}), plugin: { saveSettings: async () => { saves.push(clone(b.plugin.settings)); } } });
    const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
    const card = H.page(b.ctx).querySelectorAll('[role=radio]').find(c => c.getAttribute('aria-label') === 'Timed circuit');
    if (card && card.getAttribute('aria-checked') !== 'true') H.click(card);
    H.click(H.page(b.ctx).querySelectorAll('button').find(x => /^Start/.test(x.textContent.trim())));
    await H.flush();
    saves.length = 0; // Start remembers the setup (rememberSetup); only what happens AFTER it is under test
    b.saves = saves;
    return b;
  }
  const text = (b, sel) => { const n = H.page(b.ctx).querySelector(sel); return n ? n.textContent : null; };
  const draftOf = b => b.ctx.state.logDraft;
  const toWork = b => { for (let g = 0; g < 5000 && !/^Interval/.test(text(b, '.gv-timed-pos') || ''); g++) H.advance(200); };
  const sheetOf = () => H.modals[H.modals.length - 1];
  const inSheet = (sel) => sheetOf().contentEl.querySelectorAll(sel);
  const press = (sel, label) => { const n = inSheet(sel).find(x => x.getAttribute('aria-label') === label); assert.ok(n, `no ${label}`); H.click(n); };
  const opener = b => H.byLabel(H.page(b.ctx), 'Timing');
  const elapsed = b => text(b, '.gv-timed-clock');

  await check('the player has a Timing button in its header; the sheet is titled Timing and pauses the clock', async () => {
    const b = await player();
    toWork(b);
    H.advance(12000);
    const btn = opener(b);
    assert.ok(btn, 'a sliders button labelled Timing');
    assert.ok(H.page(b.ctx).querySelector('.gv-session-top-row').contains(btn), 'in the header row');
    const clockBefore = elapsed(b);
    H.click(btn);
    assert.strictEqual(sheetOf().opts.title, 'Timing');
    assert.strictEqual(b.ctx.state.session.timed.paused, true, 'opening the sheet pauses the clock');
    assert.match(sheetOf().contentEl.textContent, /paused while this is open/i);
    H.advance(60000);
    assert.strictEqual(elapsed(b), clockBefore, 'the clock stood still for a minute');
  });

  await check('closing without Apply: the schedule is the same object, the clock resumes exactly where it was', async () => {
    const b = await player();
    toWork(b);
    H.advance(12000);
    const sch = draftOf(b).timed;
    const cur = b.ctx.state.session.timed.index;
    const clockBefore = elapsed(b);
    H.click(opener(b));
    press('button', 'More work'); press('button', 'More work');
    H.advance(45000);
    sheetOf().close();
    assert.strictEqual(draftOf(b).timed, sch, 'nothing was applied');
    assert.strictEqual(b.ctx.state.session.timed.index, cur);
    assert.strictEqual(b.ctx.state.session.timed.paused, false, 'running again');
    assert.strictEqual(elapsed(b), clockBefore, 'it carries on from the same second');
    H.advance(5000);
    assert.notStrictEqual(elapsed(b), clockBefore);
    assert.deepStrictEqual(b.saves, [], 'nothing was saved');
  });

  await check('a clock that was already paused stays paused after the sheet is closed', async () => {
    const b = await player();
    toWork(b);
    H.advance(8000);
    H.click(H.byLabel(H.page(b.ctx), 'Pause') || H.page(b.ctx).querySelectorAll('button').find(x => /pause/i.test(x.getAttribute('aria-label') || '')));
    assert.strictEqual(b.ctx.state.session.timed.paused, true);
    const clockBefore = elapsed(b);
    H.click(opener(b));
    sheetOf().close();
    assert.strictEqual(b.ctx.state.session.timed.paused, true);
    H.advance(20000);
    assert.strictEqual(elapsed(b), clockBefore);
  });

  await check('Apply: the past, the current interval, the elapsed clock and the log are untouched; the rest follows the new values', async () => {
    const b = await player();
    toWork(b);
    H.advance(10000);
    const d = draftOf(b);
    const sess = b.ctx.state.session;
    const cur = sess.timed.index;
    const scheduleBefore = d.timed;
    const pastBefore = clone(d.timed.intervals.slice(0, cur + 1));
    const entriesBefore = clone(d.entries);
    const clockBefore = elapsed(b);
    H.click(opener(b));
    H.advance(30000);
    press('button', 'Less work'); press('button', 'Less work');
    press('button', 'Less between exercises');
    const apply = inSheet('button').find(x => x.textContent.trim() === 'Apply');
    assert.ok(apply, 'the primary reads Apply');
    H.click(apply);
    const a = draftOf(b).timed;
    assert.notStrictEqual(a, scheduleBefore);
    assert.deepStrictEqual(clone(a.intervals.slice(0, cur + 1)), pastBefore, 'the current interval and everything before it');
    assert.strictEqual(sess.timed.index, cur);
    assert.deepStrictEqual(clone(draftOf(b).entries.map(e => e.sets.filter(s => s.done || s.touched))), clone(entriesBefore.map(e => e.sets.filter(s => s.done || s.touched))), 'nothing logged changed');
    assert.strictEqual(a.intervals[cur + 1].kind, 'transition');
    assert.strictEqual(a.intervals[cur + 1].seconds, 5, 'the next gap is the new between (10 -> 5)');
    assert.strictEqual(a.intervals[cur].seconds, scheduleBefore.intervals[cur].seconds, 'the interval in play keeps its length');
    assert.strictEqual(sess.timed.paused, false, 'running again');
    assert.strictEqual(elapsed(b).split(' of ')[0], clockBefore.split(' of ')[0], 'the elapsed clock is where it was');
    assert.ok(new RegExp(` of ${L.clockLabel(a.totalSeconds)}$`).test(elapsed(b)), 'the "of mm:ss" follows the new schedule');
    const works = tp.workIntervals(a).length;
    const done = a.intervals.slice(0, cur + 1).filter(i => i.kind === 'work').length;
    assert.strictEqual(text(b, '.gv-timed-pos'), L.positionLine(done, works, a.intervals[cur].round, a.rounds), 'Interval n of N follows the new schedule');
    assert.ok(works > tp.workIntervals(scheduleBefore).length);
    assert.deepStrictEqual(b.saves, [], 'Keep for next time is off: no settings were written');
    assert.strictEqual(b.plugin.settings.guideWorkSeconds, 45);
  });

  await check('Keep for next time ON: Apply also saves the five values as the defaults', async () => {
    const b = await player();
    toWork(b);
    H.advance(4000);
    H.click(opener(b));
    press('button', 'More work');
    const keep = inSheet('[role=switch]').find(x => /keep for next time/i.test(x.textContent));
    assert.ok(keep, 'a Keep for next time switch');
    assert.strictEqual(keep.getAttribute('aria-checked'), 'false', 'off by default');
    H.click(keep);
    assert.strictEqual(keep.getAttribute('aria-checked'), 'true');
    H.click(inSheet('button').find(x => x.textContent.trim() === 'Apply'));
    await H.flush();
    assert.strictEqual(b.plugin.settings.guideWorkSeconds, 50);
    assert.strictEqual(b.plugin.settings.guideBetweenSeconds, 10);
    assert.strictEqual(b.saves.length, 1);
    assert.strictEqual(T.timingFromConfig(draftOf(b).timed.source.config).work, 50);
  });

  await check('Keep for next time OFF: the workout changes and the settings do not', async () => {
    const b = await player();
    toWork(b);
    H.click(opener(b));
    press('button', 'More work');
    H.click(inSheet('button').find(x => x.textContent.trim() === 'Apply'));
    await H.flush();
    assert.strictEqual(b.plugin.settings.guideWorkSeconds, 45);
    assert.deepStrictEqual(b.saves, []);
    assert.strictEqual(T.timingFromConfig(draftOf(b).timed.source.config).work, 50, 'this workout has it');
  });

  await check('the sheet opens on what THIS workout uses, not on the saved defaults', async () => {
    const b = await player({ guideWorkSeconds: 30, guideBetweenSeconds: 15 });
    toWork(b);
    H.click(opener(b));
    const val = f => sheetOf().contentEl.querySelector(`[data-field=${f}]`).querySelector('.gv-tm-val').textContent;
    assert.strictEqual(val('work'), '30s');
    sheetOf().close();
    b.plugin.settings.guideWorkSeconds = 90;
    H.click(opener(b));
    assert.strictEqual(val('work'), '30s', 'the running workout is what it was started with');
  });

  await check('a rest interval on the player: named Rest, counts down, shows the next exercise, and logs nothing', async () => {
    const b = await player({ guideBreaks: true, guideBreakEvery: 2, guideBreakSeconds: 20, guideWorkSeconds: 20, guideBetweenSeconds: 5 });
    const sch = draftOf(b).timed;
    const restIdx = sch.intervals.findIndex(i => i.kind === 'rest');
    assert.ok(restIdx > 0, 'fixture: the schedule has a rest');
    const before = clone(draftOf(b).entries);
    for (let g = 0; g < 20000 && b.ctx.state.session.timed.index < restIdx; g++) H.advance(200);
    assert.strictEqual(b.ctx.state.session.timed.index, restIdx);
    assert.strictEqual(text(b, '.gv-session-exname'), 'Rest', 'the heading says Rest');
    assert.strictEqual(text(b, '.gv-timed-pos'), `Up next: ${sch.intervals[restIdx + 1].exercise}`, 'and the line under it names the next exercise');
    assert.strictEqual(text(b, '.gv-timed-count'), '20');
    assert.ok(H.page(b.ctx).querySelector('.gv-timed-rest'), 'the body carries gv-timed-rest');
    assert.strictEqual(H.page(b.ctx).querySelector('.gv-timed-figures'), null, 'no figure boxes on a rest');
    H.advance(21000);
    const logged = draftOf(b).entries.map(e => e.sets.filter(s => s.done || s.touched).length);
    const expected = sch.intervals.slice(0, restIdx + 1).filter(i => i.kind === 'work').length;
    assert.strictEqual(logged.reduce((a, c) => a + c, 0), expected, 'only exercises were logged; the rest was not');
    assert.deepStrictEqual(before.map(e => e.sets.length), draftOf(b).entries.map(e => e.sets.length));
  });

  const failed = results.filter(([, e]) => e);
  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n  ${e.stack ? e.stack.split('\n').slice(0, 3).join('\n  ') : e.message}` : ''}`);
  if (failed.length) process.exit(1);
  console.log(`timing apply midway OK (${results.length} checks)`);
  process.exit(0);
})();
