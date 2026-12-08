'use strict';
/* THE PRE-START SCREEN HAS NO APP CHROME, AND EVERY WAY OFF IT GIVES IT BACK (refinement L2, 8 Dec 2026).

   The brand bar and the tab strip are ~116px that nothing on the screen before Start uses, and on a
   375x667 phone they are what pushed the switches off the screen. The screen now hides both (the
   `gv-focus` rule the counting screens already use) and carries its own Back, 44px.

   THE RISK in hiding the app's navigation is the page you land on afterwards with none. It is closed
   structurally, not by remembering every exit: the screen only ever ADDS `gv-focus` and `gv-has-bar`
   to the app root while it draws, and ctx.rerender (the one function every route passes through)
   removes both at the top of every draw. The cases below leave the screen by each route there is and
   read the root's classes afterwards, then break the clearing line (the control, run by hand and
   reported) to prove they would notice.

   Real controller (tests/live-session-harness.js) and the stylesheet resolved per skin and theme. */
const assert = require('node:assert');
const H = require('./live-session-harness.js');
const cx = require('./css-cascade.js');
const C = require('./session-chain.js');

const results = [];
const check = async (name, fn) => {
  H.killProcess();
  H.speech.length = 0;
  try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); }
};

const PLAN = '## D (any)\n\n- Push-ups | 3 x 10\n- Squats | 3 x 12\n';
const root = b => b.contentEl.classList;
const hasChromeOff = b => root(b).contains('gv-focus') && root(b).contains('gv-has-bar');
const noChromeFlags = b => !root(b).contains('gv-focus') && !root(b).contains('gv-has-bar');
const pageOf = b => H.page(b.ctx);

async function atSetup(skin, from) {
  const b = await H.boot({ planBody: PLAN, settings: { skin, soundMode: 'silent', guideMode: 'reps' } });
  if (from) b.ctx.nav(from);
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  assert.strictEqual(b.ctx.state.page, 'setup', 'fixture: on the setup screen');
  return b;
}
const backButton = b => pageOf(b).querySelector('.gv-guidesetup').querySelector('.gv-toolbar').querySelector('button');

(async () => {
  for (const skin of ['apex', 'calm', 'floor']) {
    await check(`${skin}: the screen turns the app header and tab bar off, and says it pins a bar`, async () => {
      const b = await atSetup(skin);
      assert.ok(hasChromeOff(b), `the root has gv-focus and gv-has-bar (${[...root(b)].join(' ')})`);
    });

    await check(`${skin}: Back is the screen's own 44px control and returns to where the user came from`, async () => {
      const b = await atSetup(skin, 'plans');
      const back = backButton(b);
      assert.match(back.getAttribute('aria-label'), /^Back to /, 'it names where it goes');
      assert.strictEqual(back.getAttribute('aria-label'), 'Back to Plans', 'and that is where the user came from');
      H.click(back);
      assert.strictEqual(b.ctx.state.page, 'plans', 'Back returned to Plans, not to Today');
      assert.ok(noChromeFlags(b), `the header and tab bar are back (${[...root(b)].join(' ')})`);
    });

    await check(`${skin}: Back with no caller falls back to Today and restores the chrome`, async () => {
      const b = await atSetup(skin);
      b.ctx._backStack.length = 0;
      H.click(backButton(b));
      assert.strictEqual(b.ctx.state.page, 'dashboard');
      assert.ok(noChromeFlags(b));
    });

    await check(`${skin}: a tab tap restores the chrome`, async () => {
      const b = await atSetup(skin);
      b.ctx.nav('history', null, { reset: true });
      assert.strictEqual(b.ctx.state.page, 'history');
      assert.ok(noChromeFlags(b), `[${[...root(b)].join(' ')}]`);
    });

    await check(`${skin}: Start (into the session) leaves no pinned bar behind`, async () => {
      const b = await atSetup(skin);
      H.click(pageOf(b).querySelectorAll('button').find(x => /^Start/.test(x.textContent.trim())));
      assert.notStrictEqual(b.ctx.state.page, 'setup');
      assert.ok(!root(b).contains('gv-has-bar'), 'the session page has no setup bar');
    });

    await check(`${skin}: a vault edit that removes the plan (setup resolves to nothing) lands on Today with the chrome back`, async () => {
      const b = await atSetup(skin);
      b.ctx.state.setup = { plan: 'No such plan', day: 'No such day', dayIndex: -1 };
      b.ctx.rerender();
      assert.strictEqual(b.ctx.state.page, 'dashboard');
      assert.ok(noChromeFlags(b), `[${[...root(b)].join(' ')}]`);
    });

    await check(`${skin}: any later redraw of another page cannot bring the flags back`, async () => {
      const b = await atSetup(skin);
      b.ctx.nav('dashboard', null, { reset: true });
      for (let i = 0; i < 3; i++) b.ctx.rerender();
      assert.ok(noChromeFlags(b));
    });
  }

  /* ---------- the stylesheet ---------- */
  const rules = cx.load();
  for (const skin of ['apex', 'lockin', 'calm', 'floor', 'editorial']) {
    for (const theme of ['dark', 'light']) {
      for (const phone of [false, true]) {
        await check(`${skin}/${theme}${phone ? '/phone' : ''}: gv-focus hides the header and the tab bar; the screen's Back is 44px`, async () => {
          const b = await atSetup(skin);
          const page = pageOf(b);
          const o = { skin, theme, phone };
          /* the app root with the classes the screen adds; .gv-head and .gv-nav are its children, above the page */
          const rootChain = cx.appChain(o.phone ? { theme, skin, narrow: true, host: ['is-phone', 'is-mobile'] } : { theme, skin }).slice(0, 3);
          rootChain[2].classes.add('gv-focus'); rootChain[2].classes.add('gv-has-bar');
          for (const cls of ['gv-head', 'gv-nav']) {
            const d = cx.computed(cx.chainOf([...rootChain, { tag: 'div', classes: new Set([cls]), attrs: {}, state: {} }]), 'display', rules);
            assert.ok(d && d.value === 'none', `.${cls} is display:none under gv-focus (got ${d && d.value})`);
          }
          const back = backButton(b);
          const chain = C.fullChain(page, back, o);
          chain[2].classes.add('gv-focus'); chain[2].classes.add('gv-has-bar');
          for (const prop of ['width', 'height']) {
            const f = cx.computed(chain, prop, rules);
            assert.ok(f && cx.pxOf(f.value, 375, { chain: f.chain, rules }) >= 44, `Back ${prop} is ${f && f.value}`);
          }
        });
      }
    }
  }

  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n  ${e.message}` : ''}`);
  const failed = results.filter(([, e]) => e);
  if (failed.length) { console.error(`${failed.length} of ${results.length} setup chrome cases failed`); process.exit(1); }
  console.log(`session setup chrome OK (${results.length} cases)`);
  process.exit(0);
})();
