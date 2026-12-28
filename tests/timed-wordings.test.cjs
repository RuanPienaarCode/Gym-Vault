/* timed-wordings.test.cjs - how the guided timer reads the ways a target is
   written: which count as two sides, and a list of reps per set with a hold.
   Invented plans only. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const P = require('../src/plan-parse');
const T = require('../src/timed-plan');

const results = [];
const check = (name, fn) => {
  try { fn(); results.push([name, null]); }
  catch (e) { results.push([name, e]); }
};
const item = line => ({ exercise: 'X', unit: 'reps', ...P.parsePrescription(line) });
/* "sided:seconds" of one set's slot */
const read = line => `${T.isTwoSided(item(line)) ? 'two' : 'one'}:${T.workSecondsFor(item(line), { workSeconds: 45 })}`;

for (const line of ['3 x 8/arm', '3 x 8 per side', '3 x 8 per leg', '3 x 8 per arm', '3 x 8 each side', '3 x 8 each leg', '3 x 8 each arm', '3 x 8 Per Arm']) {
  check(`"${line}" is two sides`, () => assert.strictEqual(read(line), 'two:45'));
}
for (const line of ['3 x 10 each way', '1 x 30s each position', '10 x 1 alternating sides', '1 x 120s (8 left, 8 right)', '1 x 40s from the knees, 20s a side', '3 x 8 per armful']) {
  check(`"${line}" is not two sides`, () => assert.strictEqual(T.isTwoSided(item(line)), false));
}

/* Right before this change, and staying so. */
for (const [line, expected] of [
  ['2 x 15-20s/side from the knees', 'two:15'], ['3 x 6/side (10s holds)', 'two:72'], ['5 x ladder 1-2-3/side', 'two:45'],
  ['3 x 30m/side', 'two:45'], ['4 x 80s (10 reps, hold for 5 counts)', 'one:80'], ['3 x 8-10 (high bar, easy angle)', 'one:45'],
  ['3 x 8/leg', 'two:45'], ['10 x 1 alternating sides', 'one:45'], ['1 x 10 long holds', 'one:45'],
]) {
  check(`"${line}" stays ${expected}`, () => assert.strictEqual(read(line), expected));
}

for (const [line, expected] of [['3 x 5-3-1 (10s holds)', 'one:60'], ['3 x 1-3-5 (10s holds)', 'one:60'], ['3 x 12-8 (5s holds)', 'one:84']]) {
  check(`"${line}" uses the highest number`, () => assert.strictEqual(read(line), expected));
}

/* A time with its split in brackets is a total, played once. */
for (const line of ['1 x 60s (30s per side)', '1 x 120s (60s each leg)', '1 x 30s w/arm raise']) {
  check(`"${line}" is not two sides`, () => assert.strictEqual(T.isTwoSided(item(line)), false));
}
for (const line of ['3 x 30s (each side)', '3 x 10 (5s hold each side)', '3 x 30s per side']) {
  check(`"${line}" is two sides`, () => assert.strictEqual(T.isTwoSided(item(line)), true));
}

/* What a finished circuit slot writes on a hold per rep: the planned reps and
   weight when the whole slot ran, neither when it was cut short. */
const hold = { target: '10 @ 20kg (5s holds)', duration: false };
check('a whole slot keeps the planned reps and weight and records no time', () => {
  assert.deepStrictEqual(T.timedSetValues(hold, { reps: '10', weight_kg: '20' }, 70), {});
});
check('a cut slot records neither reps, weight nor time', () => {
  assert.deepStrictEqual(T.timedSetValues(hold, { reps: '10', weight_kg: '20' }, 15), { reps: '', weight_kg: '' });
});
check('typed figures are left alone, cut or not', () => {
  assert.deepStrictEqual(T.timedSetValues(hold, { reps: '6', touched: true }, 15), {});
});

(async () => {
  try {
    const b = await H.boot({
      planBody: '## D (any)\n\n- Bird Dog | 3 x 5-3-1 (10s holds)\n', exercises: [H.ex('Bird Dog', { unit: 'seconds' })],
      settings: { soundMode: 'silent', guideMode: 'timed', guideMinutes: 5, guideWarmup: false, guideCooldown: false, guideTransitions: true },
    });
    const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
    { const card = H.page(b.ctx).querySelectorAll('[role=radio]').find(c => c.getAttribute('aria-label') === 'Timed circuit'); if (card && card.getAttribute('aria-checked') !== 'true') H.click(card); }
    H.click(H.page(b.ctx).querySelectorAll('button').find(x => /^Start/.test(x.textContent.trim())));
    const entry = b.ctx.state.logDraft.entries[0];
    assert.strictEqual(entry.duration, false, 'logged as reps');
    assert.deepStrictEqual(entry.sets.slice(0, 3).map(s => String(s.reps)), ['5', '5', '5'], 'the reps a plain 5-3-1 gets');
    results.push(['a list with a hold is logged as reps', null]);
  } catch (e) { results.push(['a list with a hold is logged as reps', e]); }

  const failed = results.filter(([, e]) => e);
  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n  ${e.message}` : ''}`);
  if (failed.length) process.exit(1);
  console.log(`timed wordings OK (${results.length} checks)`);
  process.exit(0);
})();
