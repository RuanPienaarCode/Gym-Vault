'use strict';
/* THE TIMED PLAYER SAYS HOW FAR THROUGH YOU ARE (refinement L2, 8 Dec 2026).

   Read at arm's length, mid-interval, the circuit gave no elapsed time at all and
   its only position text ("Interval 1/34 · Round 1") was 10.5px. It now carries two
   lines at the 17 token:

     the clock     "12:34 of 30:00" - time spent of the circuit's own planned total
     the position  "Interval 3 of 34 · Round 1 of 6"

   Both are the running schedule's own figures (timed-plan's intervals, rounds and
   totalSeconds; timer-state's clock). A schedule that is one continuous run has no
   laps, so it prints the interval half only. Nothing is invented to fill the layout.

   Pure formatting is checked first (src/session-lines.js), then the REAL controller
   and timed screen (tests/live-session-harness.js: fake clock) and the stylesheet. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./live-session-harness.js');
const L = require('../src/session-lines');
const cx = require('./css-cascade.js');

const results = [];
const check = async (name, fn) => {
  H.killProcess();
  H.speech.length = 0;
  try { await fn(); results.push([name, null]); }
  catch (e) { results.push([name, e]); }
};

/* ---------- pure formatting ---------- */

const pure = [
  ['clockLabel: 0 s', () => assert.strictEqual(L.clockLabel(0), '0:00')],
  ['clockLabel: 5 s keeps the leading zero', () => assert.strictEqual(L.clockLabel(5), '0:05')],
  ['clockLabel: 12:34', () => assert.strictEqual(L.clockLabel(754), '12:34')],
  ['clockLabel: a whole hour', () => assert.strictEqual(L.clockLabel(3600), '1:00:00')],
  ['clockLabel: over an hour', () => assert.strictEqual(L.clockLabel(3723), '1:02:03')],
  ['clockLabel: fractions round, they do not show', () => assert.strictEqual(L.clockLabel(59.6), '1:00')],
  ['clockLabel: garbage is 0:00, never NaN', () => assert.strictEqual(L.clockLabel(NaN), '0:00')],
  ['elapsedLine: the start', () => assert.strictEqual(L.elapsedLine(5, 1800), '0:05 of 30:00')],
  ['elapsedLine: mid-session', () => assert.strictEqual(L.elapsedLine(754, 1800), '12:34 of 30:00')],
  ['elapsedLine: over an hour, both sides in h:mm:ss', () => assert.strictEqual(L.elapsedLine(3723, 5400), '1:02:03 of 1:30:00')],
  ['elapsedLine: never reads past the total', () => assert.strictEqual(L.elapsedLine(1900, 1800), '30:00 of 30:00')],
  ['positionLine: with rounds', () => assert.strictEqual(L.positionLine(3, 34, 0, 6), 'Interval 3 of 34 · Round 1 of 6')],
  ['positionLine: a later round', () => assert.strictEqual(L.positionLine(20, 34, 3, 6), 'Interval 20 of 34 · Round 4 of 6')],
  ['positionLine: no rounds (continuous run) drops the round half', () => assert.strictEqual(L.positionLine(2, 5, 0, 0), 'Interval 2 of 5')],
  ['positionLine: an interval with no round of its own drops it too', () => assert.strictEqual(L.positionLine(2, 5, null, 6), 'Interval 2 of 5')],
  ['positionLine: the round never passes the total', () => assert.strictEqual(L.positionLine(9, 9, 7, 6), 'Interval 9 of 9 · Round 6 of 6')],
];
for (const [name, fn] of pure) results.push([name, (() => { try { fn(); return null; } catch (e) { return e; } })()]);

/* ---------- the real timed screen ---------- */

const SETTINGS = { soundMode: 'silent', guideMode: 'timed', guideWarmup: false, guideCooldown: false, guideTransitions: true };
async function circuit(planBody, exercises, minutes, skin) {
  const b = await H.boot({ planBody, exercises, settings: Object.assign({}, SETTINGS, { guideMinutes: minutes, skin: skin || 'apex' }) });
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  { const card = H.page(b.ctx).querySelectorAll('[role=radio]').find(c => c.getAttribute('aria-label') === 'Timed circuit'); if (card && card.getAttribute('aria-checked') !== 'true') H.click(card); }
  H.click(H.page(b.ctx).querySelectorAll('button').find(x => /^Start/.test(x.textContent.trim())));
  return b;
}
const text = (b, sel) => { const n = H.page(b.ctx).querySelector(sel); return n ? n.textContent : null; };
const draftOf = b => b.ctx.state.logDraft;
const TWO = '## D (any)\n\n- Push-ups | 3 x 10\n- Squats | 3 x 12\n';
const EXS = [H.ex('Push-ups'), H.ex('Squats')];

(async () => {
  for (const skin of ['apex', 'calm']) {
    await check(`${skin}: the clock line opens at 0:00 of the schedule's own total`, async () => {
      const b = await circuit(TWO, EXS, 10, skin);
      const total = draftOf(b).timed.totalSeconds;
      assert.ok(total > 0, 'fixture: a schedule with a total');
      assert.strictEqual(text(b, '.gv-timed-clock'), `0:00 of ${L.clockLabel(total)}`);
    });

    await check(`${skin}: the clock moves with the wall clock and stays in step with the progress bar's own sum`, async () => {
      const b = await circuit(TWO, EXS, 10, skin);
      const total = draftOf(b).timed.totalSeconds;
      H.advance(30000);
      assert.strictEqual(text(b, '.gv-timed-clock'), `0:30 of ${L.clockLabel(total)}`);
      H.advance(95000);
      assert.strictEqual(text(b, '.gv-timed-clock'), `2:05 of ${L.clockLabel(total)}`);
    });

    await check(`${skin}: the position line names the interval and the round, from the schedule`, async () => {
      const b = await circuit(TWO, EXS, 10, skin);
      const sch = draftOf(b).timed;
      const works = sch.intervals.filter(i => i.kind === 'work').length;
      assert.ok(sch.rounds >= 2, `fixture: ${sch.rounds} rounds`);
      /* the lead-in transition first, then the first work interval */
      for (let g = 0; g < 5000 && !/^Interval/.test(text(b, '.gv-timed-pos') || ''); g++) H.advance(200);
      assert.strictEqual(text(b, '.gv-timed-pos'), `Interval 1 of ${works} · Round 1 of ${sch.rounds}`);
    });
  }

  await check('a continuous run (one run, no laps) shows the interval half only', async () => {
    const b = await circuit('## D (any)\n\n- Easy Run | 1 x 5 min easy\n', [H.ex('Easy Run', { unit: 'km' })], 30);
    assert.ok(draftOf(b).timed.continuous, 'fixture: a continuous schedule');
    for (let g = 0; g < 5000 && !/^Interval/.test(text(b, '.gv-timed-pos') || ''); g++) H.advance(200);
    assert.match(text(b, '.gv-timed-pos'), /^Interval \d+ of \d+$/, `got "${text(b, '.gv-timed-pos')}"`);
  });

  await check('a warm-up interval keeps its own words, not "Interval n of m"', async () => {
    const b = await H.boot({
      planBody: TWO, exercises: [...EXS, H.ex('Cat-Cow', { type: 'mobility' }), H.ex('Calf Stretch', { type: 'mobility' })],
      settings: Object.assign({}, SETTINGS, { guideMinutes: 10, guideWarmup: true }),
    });
    const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
    H.click(H.page(b.ctx).querySelectorAll('button').find(x => /^Start/.test(x.textContent.trim())));
    const first = draftOf(b).timed.intervals[0];
    assert.strictEqual(first.kind, 'warmup', 'fixture: the circuit opens on the warm-up');
    assert.strictEqual(text(b, '.gv-timed-pos'), 'Warm-up');
  });

  /* ---------- the stylesheet: both lines are at the 17 token, in every skin ---------- */
  const rules = cx.load();
  const CHAINS = [
    ['the clock', ['div.gv-session-page', 'div.gv-session-top', 'div.gv-session-top-row', 'div.gv-timed-clock']],
    ['the position line', ['div.gv-session-page', 'div.gv-session-exblock.gv-timed-exblock', 'div.gv-session-exhead', 'p.gv-timed-pos']],
  ];
  for (const skin of ['apex', 'lockin', 'calm', 'floor', 'editorial']) {
    for (const theme of ['dark', 'light']) {
      for (const phone of [false, true]) {
        await check(`${skin}/${theme}${phone ? '/phone' : ''}: the clock and the position line are at least 17px`, () => {
          for (const [what, inner] of CHAINS) {
            const chain = cx.appChain({ theme, skin, narrow: phone, host: phone ? ['is-phone', 'is-mobile'] : [] }, ...inner);
            const f = cx.computed(chain, 'font-size', rules);
            assert.ok(f, `${what} has no font-size at all`);
            const size = cx.pxOf(f.value, 414, { chain: f.chain, rules });
            assert.ok(size >= 17, `${what} resolves to ${size}px (from ${f.rule.selector})`);
          }
        });
      }
    }
  }

  const failed = results.filter(([, e]) => e);
  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n  ${e.message}` : ''}`);
  if (failed.length) process.exit(1);
  console.log(`timed player position OK (${results.length} checks)`);
  process.exit(0);
})();
