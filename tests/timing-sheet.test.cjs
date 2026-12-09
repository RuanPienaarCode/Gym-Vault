'use strict';
/* THE TIMING SHEET AND ITS BUTTON ON THE PRE-START SCREEN (refinement 5a, contract 3 and 4), through the real controller
   (tests/live-session-harness.js) and the real PlanRunModal.

     - the timed setup has ONE button showing the current rhythm ("45s · 10s", plus "· rest 30s every 6" when on); it opens a sheet
       titled Timing whose primary reads Done;
     - quick set-ups fill Work and Between and nothing else, and one shows selected while the values match;
     - Between is disabled, with its reason, while the Transitions switch is off; the two rest rows are there only when Rest breaks
       is on; Reset puts 45 / 10 / off on screen;
     - NOTHING is saved until the primary button: stepping, presets, Reset and closing the sheet write nothing and change nothing;
     - Done saves the five values as the new defaults and the estimate line and the Start label follow at once;
     - reps mode keeps its Rest-between-sets row and has no sheet. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const H = require('./live-session-harness.js');
{
  const prev = Module._load;
  Module._load = function (req, ...rest) {
    const m = prev.call(this, req, ...rest);
    return req === './modals' && !m.wearApp ? Object.assign({}, m, { wearApp: () => {} }) : m;
  };
}
const T = require('../src/timing');

const results = [];
const check = async (name, fn) => {
  H.killProcess();
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};
const clone = v => JSON.parse(JSON.stringify(v));
const SETTINGS = { soundMode: 'silent', guideMode: 'timed', guideWarmup: false, guideCooldown: false, guideTransitions: true, guideMinutes: 10, skin: 'apex' };
const PLAN = '## D (any)\n\n- Push-ups | 3 x 10\n- Squats | 3 x 12\n- Lunges | 3 x 12\n';
const EXS = [H.ex('Push-ups'), H.ex('Squats'), H.ex('Lunges')];

async function setup(extra, o) {
  const saves = [];
  const b = await H.boot(Object.assign({ planBody: PLAN, exercises: EXS, settings: Object.assign({}, SETTINGS, extra || {}), plugin: { saveSettings: async () => { saves.push(clone(b.plugin.settings)); } } }, o || {}));
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  b.saves = saves;
  return b;
}
const page = b => H.page(b.ctx);
const rhythm = b => page(b).querySelector('.gv-tm-rhythm');
const estimate = b => page(b).querySelector('.gv-setup-preview').textContent;
const startText = b => page(b).querySelector('.gv-btn-go').textContent;
const sheet = () => H.modals[H.modals.length - 1];
const inSheet = sel => sheet().contentEl.querySelectorAll(sel);
const row = f => sheet().contentEl.querySelector(`[data-field=${f}]`);
const val = f => row(f).querySelector('.gv-tm-val').textContent;
const press = label => { const n = inSheet('button').find(x => x.getAttribute('aria-label') === label); assert.ok(n, `no button "${label}"`); H.click(n); return n; };
const pressText = label => { const n = inSheet('button').find(x => x.textContent.trim() === label); assert.ok(n, `no button "${label}"`); H.click(n); return n; };
const primary = () => inSheet('button').find(x => x.classList.contains('gv-tm-primary'));
const open = b => { H.click(rhythm(b)); return sheet(); };

(async () => {
  await check('the timed setup has one rhythm button; it names the work and between lengths', async () => {
    const b = await setup();
    assert.ok(rhythm(b), 'a rhythm button');
    assert.strictEqual(page(b).querySelectorAll('.gv-tm-rhythm').length, 1);
    assert.match(rhythm(b).textContent, /45s · 10s/);
    assert.match(rhythm(b).getAttribute('aria-label'), /^Timing, 45 seconds work, 10 seconds between/);
    assert.strictEqual(rhythm(b).tag, 'button');
  });

  await check('with rest breaks on in the saved settings the button says so', async () => {
    const b = await setup({ guideBreaks: true, guideBreakEvery: 6, guideBreakSeconds: 30 });
    assert.match(rhythm(b).textContent, /45s · 10s · rest 30s every 6/);
  });

  await check('with Transitions off the button says there is no between', async () => {
    const b = await setup({ guideTransitions: false });
    assert.match(rhythm(b).textContent, /45s · off/);
  });

  await check('reps mode keeps its Rest between sets row and has no timing button or sheet', async () => {
    const b = await setup({ guideMode: 'reps' });
    assert.strictEqual(rhythm(b), null);
    assert.ok(page(b).querySelector('.gv-rest-row'), 'the Rest between sets stepper is still there');
    assert.match(page(b).querySelector('.gv-rest-row').textContent, /Rest between sets/);
  });

  await check('a run-only day (nothing but one-set runs) has no timing button: work and rests do not apply to a run', async () => {
    const b = await setup({}, { planBody: '## D (any)\n\n- Easy Run | 1 x 30 min\n', exercises: [H.ex('Easy Run', { unit: 'km' })] });
    assert.strictEqual(rhythm(b), null);
  });

  await check('the button opens a sheet titled Timing whose primary reads Done', async () => {
    const b = await setup();
    open(b);
    assert.strictEqual(sheet().opts.title, 'Timing');
    assert.ok(sheet().modalEl.classList.contains('gv-sheet'), 'the app\'s own bottom sheet (PlanRunModal)');
    assert.strictEqual(primary().textContent.trim(), 'Done');
    assert.ok(inSheet('button').find(x => x.textContent.trim() === 'Reset'), 'a Reset');
    assert.strictEqual(inSheet('.gv-tm-note').length, 0, 'no "paused" line before a workout');
    assert.strictEqual(inSheet('[role=switch]').filter(x => /keep for next time/i.test(x.textContent)).length, 0, 'Keep for next time belongs to the player');
  });

  await check('the sheet lists, in order: quick set-ups, Work, Between exercises, Rest breaks (rest rows only when on)', async () => {
    const b = await setup();
    open(b);
    const root = sheet().contentEl.querySelector('.gv-tm-sheet');
    assert.ok(root, 'the body wears its own class');
    const text = root.textContent;
    const at = s => text.indexOf(s);
    assert.ok(at('Quick set-ups') >= 0 && at('Quick set-ups') < at('Work') && at('Work') < at('Between exercises') && at('Between exercises') < at('Rest breaks'));
    assert.strictEqual(val('work'), '45s');
    assert.strictEqual(val('between'), '10s');
    assert.ok(row('every').hidden && row('rest').hidden, 'Rest after every / Rest length are hidden while Rest breaks is off');
    const sw = inSheet('[role=switch]').find(x => /Rest breaks/.test(x.textContent));
    assert.strictEqual(sw.getAttribute('aria-checked'), 'false');
    H.click(sw);
    assert.strictEqual(sw.getAttribute('aria-checked'), 'true');
    assert.ok(!row('every').hidden && !row('rest').hidden);
    assert.strictEqual(val('every'), '6');
    assert.strictEqual(val('rest'), '30s');
    H.click(sw);
    assert.ok(row('every').hidden && row('rest').hidden, 'off again hides them');
  });

  await check('the steppers move by the step, stop at the ends and say so (disabled)', async () => {
    const b = await setup();
    open(b);
    press('More work'); assert.strictEqual(val('work'), '50s');
    press('Less work'); press('Less work'); assert.strictEqual(val('work'), '40s');
    for (let i = 0; i < 10; i++) { const n = inSheet('button').find(x => x.getAttribute('aria-label') === 'Less work'); if (!n.disabled) H.click(n); }
    assert.strictEqual(val('work'), '10s');
    assert.strictEqual(inSheet('button').find(x => x.getAttribute('aria-label') === 'Less work').disabled, true);
    press('Less between exercises'); press('Less between exercises'); assert.strictEqual(val('between'), '0s');
    assert.strictEqual(inSheet('button').find(x => x.getAttribute('aria-label') === 'Less between exercises').disabled, true);
    const toggle = inSheet('[role=switch]').find(x => /Rest breaks/.test(x.textContent)); H.click(toggle);
    press('More rest after every'); assert.strictEqual(val('every'), '7');
    press('More rest length'); assert.strictEqual(val('rest'), '35s');
  });

  await check('quick set-ups fill only Work and Between, one shows selected while the values match', async () => {
    const b = await setup({ guideBreaks: true, guideBreakEvery: 9, guideBreakSeconds: 75 });
    open(b);
    const presets = () => inSheet('.gv-tm-preset');
    assert.deepStrictEqual(presets().map(p => p.textContent.trim()), ['30s on · 15s off', '20s on · 10s off']);
    assert.ok(presets().every(p => p.getAttribute('aria-checked') === 'false'));
    H.click(presets()[0]);
    assert.strictEqual(val('work'), '30s'); assert.strictEqual(val('between'), '15s');
    assert.strictEqual(val('every'), '9'); assert.strictEqual(val('rest'), '75s');
    assert.deepStrictEqual(presets().map(p => p.getAttribute('aria-checked')), ['true', 'false']);
    press('More work');
    assert.ok(presets().every(p => p.getAttribute('aria-checked') === 'false'), 'stepping off the values deselects it');
    press('Less work');
    assert.deepStrictEqual(presets().map(p => p.getAttribute('aria-checked')), ['true', 'false'], 'and back on them selects it again');
    H.click(presets()[1]);
    assert.strictEqual(val('work'), '20s'); assert.strictEqual(val('between'), '10s');
    assert.deepStrictEqual(presets().map(p => p.getAttribute('aria-checked')), ['false', 'true']);
  });

  await check('Between is disabled while the Transitions switch is off, and says why', async () => {
    const b = await setup({ guideTransitions: false });
    open(b);
    const less = inSheet('button').find(x => x.getAttribute('aria-label') === 'Less between exercises');
    const more = inSheet('button').find(x => x.getAttribute('aria-label') === 'More between exercises');
    assert.strictEqual(less.disabled, true); assert.strictEqual(more.disabled, true);
    assert.match(row('between').textContent, /Transitions are off/);
    H.click(more);
    assert.strictEqual(val('between'), '10s', 'a disabled stepper changes nothing');
  });

  await check('nothing is saved or changed while the sheet is used; closing without Done changes nothing', async () => {
    const b = await setup();
    const est = estimate(b), start = startText(b), was = clone(b.plugin.settings), label = rhythm(b).textContent;
    open(b);
    press('More work'); press('More work'); press('Less between exercises');
    H.click(inSheet('.gv-tm-preset')[0]);
    H.click(inSheet('[role=switch]').find(x => /Rest breaks/.test(x.textContent)));
    pressText('Reset');
    H.click(inSheet('.gv-tm-preset')[1]);
    await H.flush();
    assert.deepStrictEqual(b.saves, [], 'no settings write before Done');
    assert.deepStrictEqual(clone(b.plugin.settings), was);
    assert.strictEqual(estimate(b), est, 'the estimate behind the sheet is unchanged');
    sheet().close();
    await H.flush();
    assert.deepStrictEqual(b.saves, [], 'and none on close');
    assert.deepStrictEqual(clone(b.plugin.settings), was);
    assert.strictEqual(estimate(b), est);
    assert.strictEqual(startText(b), start);
    assert.strictEqual(rhythm(b).textContent, label);
    open(b);
    assert.strictEqual(val('work'), '45s', 'reopened on the saved values, not the abandoned ones');
  });

  await check('Done saves the five values as the new defaults, and the estimate, the Start label and the button follow at once', async () => {
    const b = await setup();
    const est = estimate(b), start = startText(b);
    open(b);
    H.click(inSheet('.gv-tm-preset')[0]);
    H.click(inSheet('[role=switch]').find(x => /Rest breaks/.test(x.textContent)));
    press('More rest after every');
    press('More rest length');
    H.click(primary());
    await H.flush();
    assert.strictEqual(b.saves.length, 1, 'one write, on the tap');
    const s = b.plugin.settings;
    assert.deepStrictEqual([s.guideWorkSeconds, s.guideBetweenSeconds, s.guideBreaks, s.guideBreakEvery, s.guideBreakSeconds], [30, 15, true, 7, 35]);
    assert.strictEqual(sheet().closed, true, 'the sheet closes');
    assert.notStrictEqual(estimate(b), est, 'the estimate line moved');
    assert.match(rhythm(b).textContent, /30s · 15s · rest 35s every 7/);
    const ui = b.ctx.state.setupUi;
    const items = [['Push-ups', '10'], ['Squats', '12'], ['Lunges', '12']].map(([exercise, target]) => ({ exercise, target, unit: 'reps' }));
    const want = require('../src/timed-plan').buildSchedule(items, { minutes: ui.minutes, workSeconds: 30, transitionSeconds: 15, restBreaks: true, restEvery: 7, restSeconds: 35, seed: ui.seed });
    const mins = Math.max(1, Math.round(want.totalSeconds / 60));
    assert.strictEqual(startText(b), `Start ${mins} minute${mins === 1 ? '' : 's'}`);
  });

  await check('Reset puts 45 / 10 / rest breaks off on screen only; Done afterwards saves those', async () => {
    const b = await setup({ guideWorkSeconds: 90, guideBetweenSeconds: 20, guideBreaks: true, guideBreakEvery: 3, guideBreakSeconds: 60 });
    open(b);
    assert.strictEqual(val('work'), '90s');
    pressText('Reset');
    assert.strictEqual(val('work'), '45s'); assert.strictEqual(val('between'), '10s');
    assert.strictEqual(inSheet('[role=switch]').find(x => /Rest breaks/.test(x.textContent)).getAttribute('aria-checked'), 'false');
    await H.flush();
    assert.deepStrictEqual(b.saves, [], 'Reset alone saves nothing');
    assert.strictEqual(b.plugin.settings.guideWorkSeconds, 90);
    H.click(primary());
    await H.flush();
    assert.strictEqual(b.plugin.settings.guideWorkSeconds, 45);
    assert.strictEqual(b.plugin.settings.guideBreaks, false);
  });

  await check('Start uses what the sheet saved: the schedule carries the work, between and rest values, and Start writes them again', async () => {
    const b = await setup();
    open(b);
    H.click(inSheet('.gv-tm-preset')[1]);
    H.click(inSheet('[role=switch]').find(x => /Rest breaks/.test(x.textContent)));
    H.click(primary());
    H.click(page(b).querySelector('.gv-btn-go'));
    const cfg = b.ctx.state.logDraft.timed.source.config;
    assert.deepStrictEqual([cfg.workSeconds, cfg.transitionSeconds, cfg.restBreaks, cfg.restEvery, cfg.restSeconds], [20, 10, true, 6, 30]);
    assert.ok(b.ctx.state.logDraft.timed.intervals.some(i => i.kind === 'rest'));
  });

  /* ---------- Minutes | Rounds ---------- */
  const by = b => page(b).querySelectorAll('.gv-tm-by-btn');
  const dialValue = b => page(b).querySelector('.gv-dial-value').textContent;
  await check('the timed dial has a Minutes | Rounds choice, Minutes selected', async () => {
    const b = await setup();
    assert.deepStrictEqual(by(b).map(x => x.textContent.trim()), ['Minutes', 'Rounds']);
    assert.deepStrictEqual(by(b).map(x => x.getAttribute('aria-checked')), ['true', 'false']);
    assert.strictEqual(dialValue(b), '10');
  });

  await check('Rounds: the dial counts whole rounds 1-20, the estimate shows the resulting time, nothing is saved yet', async () => {
    const b = await setup();
    const est = estimate(b);
    H.click(by(b)[1]);
    assert.deepStrictEqual(by(b).map(x => x.getAttribute('aria-checked')), ['false', 'true']);
    assert.strictEqual(dialValue(b), '3', 'the saved rounds count (3 to begin with)');
    assert.match(estimate(b), /^3 rounds · 9 intervals · \d+ min scheduled$/);
    assert.notStrictEqual(estimate(b), est);
    const range = page(b).querySelector('.gv-dial-range');
    assert.strictEqual(range.getAttribute('min'), '1'); assert.strictEqual(range.getAttribute('max'), '20'); assert.strictEqual(range.getAttribute('step'), '1');
    const plus = page(b).querySelectorAll('.gv-dial-step').find(x => /more/i.test(x.getAttribute('aria-label')));
    H.click(plus);
    assert.strictEqual(dialValue(b), '4');
    assert.match(estimate(b), /^4 rounds · 12 intervals · /);
    const secs = 4 * (3 * 45 + 3 * 10) + 5 - 10;
    const mins = Math.max(1, Math.round(secs / 60));
    assert.ok(estimate(b).endsWith(`${mins} min scheduled`), estimate(b));
    assert.strictEqual(startText(b), `Start ${mins} minute${mins === 1 ? '' : 's'}`);
    await H.flush();
    assert.deepStrictEqual(b.saves, []);
    assert.strictEqual(b.plugin.settings.guideBy, 'minutes');
    for (let i = 0; i < 30; i++) { const n = page(b).querySelectorAll('.gv-dial-step').find(x => /more/i.test(x.getAttribute('aria-label'))); if (n.disabled) break; H.click(n); }
    assert.strictEqual(dialValue(b), '20');
    assert.strictEqual(page(b).querySelectorAll('.gv-dial-step').find(x => /more/i.test(x.getAttribute('aria-label'))).disabled, true);
  });

  await check('Rounds is saved like guideMinutes: at Start; the session plays exactly that many rounds', async () => {
    const b = await setup();
    H.click(by(b)[1]);
    H.click(page(b).querySelectorAll('.gv-dial-step').find(x => /more/i.test(x.getAttribute('aria-label'))));
    H.click(page(b).querySelector('.gv-btn-go'));
    await H.flush();
    const sch = b.ctx.state.logDraft.timed;
    assert.strictEqual(sch.rounds, 4);
    assert.deepStrictEqual(sch.setsPerEntry, [4, 4, 4]);
    assert.strictEqual(b.plugin.settings.guideBy, 'rounds');
    assert.strictEqual(b.plugin.settings.guideRounds, 4);
    assert.strictEqual(b.plugin.settings.guideMinutes, 10, 'the minutes dial keeps its own value');
  });

  await check('a remembered Rounds choice opens on Rounds', async () => {
    const b = await setup({ guideBy: 'rounds', guideRounds: 5 });
    assert.deepStrictEqual(by(b).map(x => x.getAttribute('aria-checked')), ['false', 'true']);
    assert.strictEqual(dialValue(b), '5');
  });

  await check('a run-only day offers no Minutes | Rounds choice and ignores a saved Rounds', async () => {
    const b = await setup({ guideBy: 'rounds' }, { planBody: '## D (any)\n\n- Easy Run | 1 x 30 min\n', exercises: [H.ex('Easy Run', { unit: 'km' })] });
    assert.strictEqual(by(b).length, 0);
  });

  await check('switching to Rounds and back to Minutes brings the minutes dial back as it was', async () => {
    const b = await setup();
    H.click(by(b)[1]); H.click(by(b)[0]);
    assert.strictEqual(dialValue(b), '10');
    assert.deepStrictEqual(by(b).map(x => x.getAttribute('aria-checked')), ['true', 'false']);
  });

  /* ---------- source hygiene ---------- */
  await check('the new modules are free of innerHTML, Node APIs and regex lookbehind', async () => {
    for (const f of ['timing.js', 'timing-sheet.js']) {
      const src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
      assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML/.test(src), f);
      assert.ok(!/require\(['"](fs|path|child_process|electron|os)['"]\)|\bprocess\./.test(src), f);
      assert.ok(!/\(\?<[=!]/.test(src), `${f}: no lookbehind`);
      assert.ok(!/\.at\(|structuredClone|Object\.hasOwn|findLast/.test(src), `${f}: nothing newer than iOS 15`);
    }
  });

  const failed = results.filter(([, e]) => e);
  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n  ${e.stack ? e.stack.split('\n').slice(0, 3).join('\n  ') : e.message}` : ''}`);
  if (failed.length) process.exit(1);
  console.log(`timing sheet OK (${results.length} checks)`);
  process.exit(0);
})();
