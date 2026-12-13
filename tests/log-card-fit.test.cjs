'use strict';
/* THE LOG CARD'S REMOVE BUTTON STAYS ON THE CARD (fix/log-card-long-target).

   On the log screen at phone width a plan target such as "8-12 @ 102.5kg"
   ran the card's status line ("target 8-12 @ 102.5kg · not logged yet") to
   the card edge and pushed the remove button out past it. In 0.21.0 and
   0.22.0. The cause is layout: the name and target column is a flex item, a
   flex item does not shrink below its content by default (min-width: auto),
   and the target line was held on one line (white-space: nowrap), so the
   column's content was the whole line and the button had nowhere to go.

   The fix is CSS: the column may shrink, the target wraps when it has to, and
   the button keeps its size. This file pins those three outcomes through the
   cascade (tests/css-cascade.js) in every style, light and dark, on a phone.
   The geometry itself (the button's box inside the card's box at 320 and
   375px, kg and lb, short, long and converted targets) is measured in
   Chromium by the screenshot harness, which this suite cannot run.

   Named cases:
     F1  the log page gives the name and target column its own class, the
         remove button beside it
     F2  that column can shrink: min-width 0 in every style and theme
     F3  the target line can wrap: no nowrap wins in any style or theme
     F4  the remove button does not shrink: flex none in every style and theme */
const assert = require('node:assert');
const cx = require('./css-cascade.js');
const H = require('./live-session-harness.js');

const results = [];
const check = async (name, fn) => { H.killProcess(); try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };

const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const POSTER = ['apex', 'lockin'];
const PHONE = ['is-mobile', 'is-phone'];
const rules = cx.load();
/* The app root carries gv-skin-poster beside gv-skin-apex / gv-skin-lockin
   (constants.skinClasses); appChain names one skin class, so it is added. */
const chain = (skin, theme, ...inner) => {
  const c = cx.appChain({ theme, skin, narrow: true, host: PHONE }, 'div.gv-card.gv-log-card.unlogged', 'div.gv-log-ex-head', ...inner);
  if (POSTER.includes(skin)) c[2].classes.add('gv-skin-poster');
  return c;
};
const every = fn => { const bad = []; for (const skin of SKINS) for (const theme of ['light', 'dark']) { const m = fn(skin, theme); if (m) bad.push(`${skin}/${theme}: ${m}`); } return bad; };
const shown = hit => (hit ? `${hit.value} (from ${hit.rule.selector})` : 'no rule');

(async () => {
  await check('F1 the log page gives the name and target column its own class, the remove button beside it', async () => {
    const b = await H.boot({ planBody: '## D (any)\n\n- Bench Press | 3 x 8-12 @ 102.5kg\n', settings: { weightUnit: 'kg', soundMode: 'silent' } });
    const plan = b.ctx.activePlan(); b.ctx.startLog(plan, plan.model.days[0]);
    const head = H.page(b.ctx).querySelector('.gv-log-ex-head');
    assert.ok(head, 'no log card head');
    const kids = head.children;
    assert.strictEqual(kids.length, 2, 'the head holds the column and the button');
    assert.ok(kids[0].classList.contains('gv-log-ex-text'), `first child is ${kids[0].className || 'unclassed'}`);
    assert.ok(kids[0].querySelector('.gv-log-ex-name') && kids[0].querySelector('.gv-log-ex-target'), 'name and target live in the column');
    assert.ok(/^Remove exercise/.test(kids[1].getAttribute('aria-label') || ''), 'the remove button is beside it');
    assert.strictEqual(kids[0].querySelector('.gv-log-ex-target').textContent, 'target 8-12 @ 102.5kg · not logged yet', 'text unchanged');
  });

  await check('F2 the name and target column can shrink: min-width 0 in every style and theme', async () => {
    const bad = every((skin, theme) => { const hit = cx.computed(chain(skin, theme, 'div.gv-log-ex-text'), 'min-width', rules); return hit && /^0(px)?$/.test(hit.value) ? null : shown(hit); });
    assert.deepStrictEqual(bad, []);
  });

  await check('F3 the target line can wrap: no nowrap wins in any style or theme', async () => {
    const bad = every((skin, theme) => { const hit = cx.computed(chain(skin, theme, 'div.gv-log-ex-text', 'div.gv-log-ex-target'), 'white-space', rules); return hit && /nowrap/.test(hit.value) ? shown(hit) : null; });
    assert.deepStrictEqual(bad, []);
  });

  await check('F4 the remove button does not shrink: flex none in every style and theme', async () => {
    const bad = every((skin, theme) => {
      const c = chain(skin, theme, 'button.gv-icon-btn.gv-icon-btn-small');
      const flex = cx.computed(c, 'flex', rules), shrink = cx.computed(c, 'flex-shrink', rules);
      const ok = (flex && /^none$|^0 0\b/.test(flex.value)) || (shrink && shrink.value === '0');
      return ok ? null : `flex ${shown(flex)}, flex-shrink ${shown(shrink)}`;
    });
    assert.deepStrictEqual(bad, []);
  });

  let failed = 0;
  for (const [name, e] of results) {
    if (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message || e).split('\n').join('\n       ')}`); }
    else console.log(`  ok   ${name}`);
  }
  if (failed) { console.log(`log card fit: ${failed} of ${results.length} FAILED`); process.exitCode = 1; }
  else console.log(`log card fit OK (${results.length} checks)`);
})();
