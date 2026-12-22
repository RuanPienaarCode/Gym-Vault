'use strict';
/* Audit 22 Dec 2026, item 2: THE X ON A LOG CARD CANNOT LOSE LOGGED SETS IN ONE TAP.
   It asks, with the question the Discard buttons use, whenever the exercise holds a
   set that would be saved. With nothing logged it stays one tap. On a phone the
   button itself is 44 x 44, not a smaller one with a margin round it. */
const assert = require('node:assert');
const cx = require('./css-cascade.js');
const H = require('./live-session-harness.js');

const results = [];
const check = async (name, fn) => { H.killProcess(); try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };
const boot = async () => {
  const b = await H.boot({ planBody: '## D (any)\n\n- Push-ups | 2 x 10\n- Plank | 2 x 30s\n' });
  const plan = b.ctx.activePlan();
  b.ctx.startLog(plan, plan.model.days[0]);
  H.modals.length = 0;
  return b;
};
const xs = b => H.page(b.ctx).querySelectorAll('button').filter(n => /^Remove exercise/.test(n.getAttribute('aria-label') || ''));
const names = b => b.ctx.state.logDraft.entries.map(e => e.exercise);

(async () => {
  await check('nothing logged: one tap removes it, nothing asks', async () => {
    const b = await boot();
    H.click(xs(b)[0]);
    assert.deepStrictEqual(names(b), ['Plank']);
    assert.strictEqual(H.modals.length, 0);
  });

  await check('a ticked set: the tap asks and removes nothing; Remove takes it out', async () => {
    const b = await boot();
    b.ctx.state.logDraft.entries[0].sets[0].done = true;
    H.click(xs(b)[0]);
    assert.deepStrictEqual(names(b), ['Push-ups', 'Plank'], 'one tap lost a logged set');
    assert.strictEqual(H.modals.length, 1);
    const m = H.modals[0];
    assert.strictEqual(m.kind, 'confirm');
    assert.match(m.opts.title, /Remove Push-ups\?/);
    assert.match(m.opts.message, /1 logged set\b/);
    m.opts.onConfirm();
    assert.deepStrictEqual(names(b), ['Plank']);
  });

  await check('a typed figure that was never ticked asks too, and so does a count put aside', async () => {
    const b = await boot();
    const [a, c] = b.ctx.state.logDraft.entries;
    a.sets[1].touched = true;
    H.click(xs(b)[0]);
    c.sets[0].parked = { kind: 'seconds', value: 20 };
    H.click(xs(b)[1]);
    assert.strictEqual(H.modals.length, 2);
    assert.deepStrictEqual(names(b), ['Push-ups', 'Plank']);
  });

  await check('the exercise asked about is the one removed, even if the list moved meanwhile', async () => {
    const b = await boot();
    const d = b.ctx.state.logDraft;
    d.entries[1].sets[0].done = true;
    H.click(xs(b)[1]);
    d.entries.splice(0, 1);
    H.modals[0].opts.onConfirm();
    H.modals[0].opts.onConfirm();
    assert.deepStrictEqual(names(b), []);
  });

  await check('on a phone the button is 44 x 44 in every style and theme', async () => {
    const b = await boot();
    const cls = xs(b)[0].className.split(' ').join('.');
    const rules = cx.load().filter(r => !/::?(before|after)\s*$/.test(r.selector));
    const bad = [];
    for (const skin of ['apex', 'lockin', 'floor', 'editorial', 'calm']) for (const theme of ['light', 'dark']) {
      const chain = cx.appChain({ theme, skin, narrow: true, host: ['is-mobile', 'is-phone'] }, 'div.gv-card.gv-log-card', 'div.gv-log-ex-head', `button.${cls}`);
      for (const p of ['width', 'height']) {
        const hit = cx.computed(chain, p, rules);
        if (!hit || !(parseFloat(hit.value) >= 44)) bad.push(`${skin}/${theme} ${p} ${hit && hit.value}`);
      }
    }
    assert.deepStrictEqual(bad, []);
  });

  let failed = 0;
  for (const [name, e] of results) { if (e) { failed++; console.log(`  FAIL ${name}\n       ${e.message}`); } else console.log(`  ok   ${name}`); }
  if (failed) { console.log(`audit-1222 log remove: ${failed} FAILED`); process.exitCode = 1; } else console.log(`audit-1222 log remove OK (${results.length})`);
})();
