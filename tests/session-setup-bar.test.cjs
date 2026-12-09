'use strict';
/* THE PRE-START SCREEN: A SWITCH, A DIAL, THE SWITCHES, AND START IN A PINNED BAR (refinement L2, 8 Dec 2026).

   Before: two tall "Guide" cards, then the dial, then Start mid-page, and the four circuit switches BELOW
   it (a long way down on a 375x667 phone: Start sat under the fold with the switches still to scroll to).
   Now, in order:

     Guide        a two-way segmented switch at the top (Reps | Timed circuit)
     Timed        the minutes dial, directly under it Warm-up, Cool-down, Shuffle, Transitions
                  (and, from refinement 5a, the Timing row that opens the Timing sheet)
     Reps         the Sets dial, then a "Rest between sets" row
     the bar      pinned to the bottom of the pane: the live estimate line and a 52px Start

   The settings those controls write are the same ones, saved the same way, at Start
   (guideMode, guideMinutes, guideWarmup, guideCooldown, guideShuffle, guideTransitions; the
   rest row writes the existing guideRestSeconds).

   THE BAR COVERS NOTHING. It is taken out of the page's flow (absolute, bottom 0, in the app root, which
   `gv-has-bar` makes the containing block) and the page that scrolls UNDER it ends above it: its bottom
   padding is the bar's whole height, on a plain phone, on a phone with Obsidian's floating navbar (the
   host's own clearance, applied only under the host's own classes, never inside calc() bare), and
   with the home-indicator inset. The tests pin the declarations that make that so; the pictures at
   375x667 (apex dark) and 320 check it with real pixels.

   Real controller (tests/live-session-harness.js) and the stylesheet (tests/css-cascade.js). */
const assert = require('node:assert');
const fs = require('node:fs');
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
const EXS = [H.ex('Push-ups'), H.ex('Squats'), H.ex('Cat-Cow', { type: 'mobility' }), H.ex('Calf Stretch', { type: 'mobility' }), H.ex('Child Pose', { type: 'mobility' })];
const SKINS = ['apex', 'lockin', 'calm', 'floor', 'editorial'];

async function atSetup(skin, mode) {
  const b = await H.boot({ planBody: PLAN, exercises: EXS, settings: { skin, soundMode: 'silent', guideMode: mode, guideMinutes: 20, guideWarmup: false, guideCooldown: false, guideShuffle: false, guideTransitions: true, guideRestSeconds: 60 } });
  const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
  return b;
}
const wrapOf = b => H.page(b.ctx).querySelector('.gv-guidesetup');
const kids = b => wrapOf(b).childNodes.filter(c => c.nodeType === 1);
const cls = n => [...n.classList].join('.');
/* the index of the first child (or descendant row name) matching, to compare order */
const idx = (b, pred) => kids(b).findIndex(pred);
const rowNames = b => kids(b).flatMap(k => k.classList.contains('gv-card-list') ? k.querySelectorAll('.gv-optrow-name').map(n => n.textContent.trim()) : []);
const click = (b, label) => { const r = H.page(b.ctx).querySelectorAll('[role=switch]').find(x => x.getAttribute('aria-label') === label); assert.ok(r, `no switch "${label}"`); H.click(r); };
const startBtn = b => H.page(b.ctx).querySelectorAll('button').find(x => /^Start/.test(x.textContent.trim()));

(async () => {
  for (const skin of SKINS) {
    await check(`${skin}: Guide is a two-way segmented switch at the top`, async () => {
      const b = await atSetup(skin, 'timed');
      const seg = wrapOf(b).querySelector('.gv-guide-seg');
      assert.ok(seg, 'there is a Guide switch');
      assert.strictEqual(seg.getAttribute('role'), 'radiogroup');
      const radios = seg.querySelectorAll('button');
      assert.deepStrictEqual(radios.map(x => x.textContent.trim()), ['Reps', 'Timed circuit']);
      assert.deepStrictEqual(radios.map(x => x.getAttribute('aria-checked')), ['false', 'true'], 'the remembered mode is the checked one');
      /* nothing above it but the back row and the plan's name */
      const before = kids(b).slice(0, idx(b, k => k.classList.contains('gv-guide-seg'))).map(cls);
      assert.deepStrictEqual(before, ['gv-toolbar', 'gv-hero-sub.gv-setup-lede'], `above the switch: ${before}`);
      H.click(radios[0]);
      assert.strictEqual(wrapOf(b).querySelector('.gv-guide-seg').querySelectorAll('button').map(x => x.getAttribute('aria-checked')).join(), 'true,false', 'tapping Reps switches to Reps');
      assert.ok(wrapOf(b).querySelector('.gv-dial-row'), 'and the dial is still there');
    });

    /* refinement 5a: a fifth row, Timing (the rhythm button that opens the Timing sheet), closes the list. */
    await check(`${skin}: timed - the minutes dial, then Warm-up, Cool-down, Shuffle, Transitions, Timing directly under it`, async () => {
      const b = await atSetup(skin, 'timed');
      const seg = idx(b, k => k.classList.contains('gv-guide-seg'));
      const dial = idx(b, k => k.classList.contains('gv-setup-dial'));
      const list = idx(b, k => k.classList.contains('gv-card-list'));
      assert.ok(seg >= 0 && dial > seg, 'the dial is below the switch');
      assert.strictEqual(list, dial + 1, `the switches are the very next block after the dial (dial ${dial}, list ${list})`);
      assert.deepStrictEqual(rowNames(b), ['Warm-up', 'Cool-down', 'Shuffle', 'Transitions', 'Timing'], 'the five, in that order');
      assert.ok(kids(b).slice(0, dial + 2).every(k => !k.classList.contains('gv-setup-kit')), 'the kit list is not between the dial and the switches');
    });

    await check(`${skin}: reps - the Sets dial, then "Rest between sets"`, async () => {
      const b = await atSetup(skin, 'reps');
      const dial = idx(b, k => k.classList.contains('gv-setup-dial') || !!k.querySelector('.gv-setup-dial'));
      const list = idx(b, k => k.classList.contains('gv-card-list'));
      assert.ok(dial > 0 && list === dial + 1, `a dial, then the row list straight under it (dial ${dial}, list ${list})`);
      const names = kids(b)[list].querySelectorAll('.gv-optrow-name').map(n => n.textContent.trim());
      assert.deepStrictEqual(names, ['Rest between sets']);
      assert.ok(!rowNames(b).includes('Warm-up'), 'the circuit switches are not drawn in reps mode');
      assert.strictEqual(kids(b)[list].querySelector('.gv-rest-value').textContent.trim(), '1:00', 'the row shows guideRestSeconds');
    });

    await check(`${skin}: the bar is last, pinned by the root's gv-has-bar, with the estimate and a Start`, async () => {
      for (const mode of ['timed', 'reps']) {
        H.killProcess();
        const b = await atSetup(skin, mode);
        const last = kids(b)[kids(b).length - 1];
        assert.ok(last.classList.contains('gv-setup-bar'), `${mode}: the bar is the last block (got ${cls(last)})`);
        assert.ok(b.contentEl.classList.contains('gv-has-bar'), 'the root says a bar is pinned');
        const est = last.querySelector('.gv-setup-preview');
        assert.ok(est && est.textContent.trim().length > 3, 'the live estimate is in the bar');
        assert.strictEqual(est.getAttribute('aria-live'), 'polite');
        const start = last.querySelector('button');
        assert.match(start.textContent.trim(), /^Start/);
        assert.strictEqual(startBtn(b), start, 'and it is the one Start on the screen');
        /* the estimate follows the dial; the bar is not rebuilt */
        const before = est.textContent;
        if (mode === 'timed') {
          H.click(wrapOf(b).querySelector('.gv-dial-step'));
          assert.notStrictEqual(last.querySelector('.gv-setup-preview').textContent, before, 'the estimate moved with the dial');
        }
      }
    });
  }

  await check('the controls save the same settings they always did, at Start', async () => {
    const b = await atSetup('calm', 'timed');
    click(b, 'Warm-up'); click(b, 'Cool-down'); click(b, 'Shuffle'); click(b, 'Transitions');
    H.click(startBtn(b));
    const s = b.plugin.settings;
    assert.strictEqual(s.guideMode, 'timed');
    assert.strictEqual(s.guideMinutes, 20);
    assert.strictEqual(s.guideWarmup, true);
    assert.strictEqual(s.guideCooldown, true);
    assert.strictEqual(s.guideShuffle, true);
    assert.strictEqual(s.guideTransitions, false, 'Transitions was on and was switched off');
    assert.strictEqual(s.guideRestSeconds, 60, 'a timed Start does not touch the rest between sets');
  });

  await check('reps: the rest row steps, stops at its ends, and Start saves it and uses it from set one', async () => {
    const b = await atSetup('floor', 'reps');
    const stepper = () => H.page(b.ctx).querySelector('.gv-rest-stepper');
    const value = () => stepper().querySelector('.gv-rest-value').textContent.trim();
    const [less, more] = stepper().querySelectorAll('button');
    assert.strictEqual(less.getAttribute('aria-label'), 'Shorter rest between sets');
    assert.strictEqual(more.getAttribute('aria-label'), 'Longer rest between sets');
    H.click(more);
    assert.strictEqual(value(), '1:15', 'a step is 15 seconds');
    for (let i = 0; i < 40; i++) H.click(stepper().querySelectorAll('button')[0]);
    assert.strictEqual(value(), 'No rest', 'the floor is no rest, a real answer');
    assert.ok(stepper().querySelectorAll('button')[0].disabled, 'and the minus button is disabled there');
    H.click(stepper().querySelectorAll('button')[1]);
    H.click(stepper().querySelectorAll('button')[1]);
    assert.strictEqual(value(), '30 s');
    assert.strictEqual(b.plugin.settings.guideRestSeconds, 60, 'nothing is written before Start');
    H.click(startBtn(b));
    assert.strictEqual(b.plugin.settings.guideRestSeconds, 30, 'Start saves it');
    assert.strictEqual(b.ctx.settings.guideRestSeconds, 30, 'and the session reads it from its first set');
  });

  /* ---------- the stylesheet ---------- */
  const rules = cx.load();
  const css = fs.readFileSync(cx.SRC_CSS, 'utf8');
  const setupChain = async (skin, theme, phone, host) => {
    const b = await atSetup(skin, 'timed');
    const page = H.page(b.ctx);
    const o = { skin, theme, phone };
    const bar = wrapOf(b).querySelector('.gv-setup-bar');
    const withRoot = chain => { chain[2].classes.add('gv-has-bar'); chain[2].classes.add('gv-focus'); return chain; };
    const hostClasses = (phone ? ['is-phone', 'is-mobile'] : []).concat(host || []);
    const mk = node => {
      const chain = cx.appChain({ theme, skin, narrow: phone, host: hostClasses }, ...C.chainBelow(page, node));
      return withRoot(chain);
    };
    return { b, page, bar, mk, o,
      preview: bar.querySelector('.gv-setup-preview'), start: bar.querySelector('button'),
      pageChain: withRoot(cx.appChain({ theme, skin, narrow: phone, host: hostClasses })) };
  };
  const val = (chain, prop) => { const f = cx.computed(chain, prop, rules); return f ? f.value : null; };
  const len = (chain, prop, vw) => { const f = cx.computed(chain, prop, rules); return f ? cx.pxOf(f.value, vw || 375, { chain: f.chain, rules }) : null; };

  for (const skin of SKINS) {
    for (const theme of ['dark', 'light']) {
      for (const phone of [false, true]) {
        await check(`${skin}/${theme}${phone ? '/phone' : ''}: the bar is out of flow at the bottom, opaque, with a 52px Start and a 15px estimate`, async () => {
          const s = await setupChain(skin, theme, phone);
          const bar = s.mk(s.bar);
          assert.strictEqual(val(bar, 'position'), 'absolute', 'the bar is absolute');
          assert.strictEqual(val(bar, 'bottom'), '0', 'at the bottom of the app root');
          assert.strictEqual(val(bar, 'left'), '0'); assert.strictEqual(val(bar, 'right'), '0');
          const root = s.mk(s.bar).slice(0, 3);
          assert.strictEqual(val(root, 'position'), 'relative', 'the root is the containing block (gv-has-bar)');
          assert.ok(/gv-bg/.test(val(bar, 'background-color') || ''), `the bar paints its own background so content never shows through (got ${val(bar, 'background-color')})`);
          assert.ok(Number(val(bar, 'z-index')) >= 1, 'above the page it covers');
          assert.ok(/env\(safe-area-inset-bottom/.test(val(bar, 'padding') || val(bar, 'padding-bottom') || ''), `the home indicator inset is in the bar's padding (got ${val(bar, 'padding')})`);
          assert.ok(len(s.mk(s.start), 'min-height') >= 52, `Start is at least 52px (got ${len(s.mk(s.start), 'min-height')})`);
          assert.ok(len(s.mk(s.preview), 'font-size') >= 15, 'the estimate is at least 15px');
          assert.ok(!['sticky', 'fixed'].includes(val(s.mk(s.start.parentNode), 'position')), 'Start itself is not separately sticky');
        });

        await check(`${skin}/${theme}${phone ? '/phone' : ''}: the page ends above the bar: its bottom padding is at least the bar's whole height`, async () => {
          const s = await setupChain(skin, theme, phone);
          const page = s.pageChain;
          const pad = val(page, 'padding-bottom') || '';
          assert.ok(/var\(--gv-setbar-h\)/.test(pad), `the page's bottom padding is built from the bar's height (got ${pad})`);
          assert.ok(/env\(safe-area-inset-bottom/.test(pad), 'and the home indicator inset');
          assert.ok(!/view-bottom-spacing/.test(pad), 'and, on a plain phone, never the host navbar variable (a unitless 0 there makes calc() invalid)');
          assert.strictEqual(val(page, 'margin-bottom'), '0', 'and the host\'s 12px bottom margin is not added to it');
          /* the budget: the bar at its TALLEST is paddings + the estimate on two lines + its gap + Start */
          const barC = s.mk(s.bar);
          const padM = /^(\d+)px\s+\S+\s+calc\((\d+)px\s*\+\s*env\(safe-area-inset-bottom/.exec(String(val(barC, 'padding')));
          assert.ok(padM, `the bar's padding is "<top>px <side> calc(<bottom>px + env(inset))" (got ${val(barC, 'padding')})`);
          const padTop = Number(padM[1]), padBottomBase = Number(padM[2]);
          const pv = s.mk(s.preview);
          const gapM = /^0\s+0\s+(\d+)px$/.exec(String(val(pv, 'margin')));
          assert.ok(gapM, `the estimate's margin is "0 0 <gap>px" (got ${val(pv, 'margin')})`);
          const est = len(pv, 'max-height') + Number(gapM[1]);
          const total = padTop + est + len(s.mk(s.start), 'min-height') + padBottomBase;
          const budget = len(barC, '--gv-setbar-h');
          assert.ok(budget >= total, `--gv-setbar-h is ${budget}px but the bar can be ${total}px tall`);
        });

        await check(`${skin}/${theme}${phone ? '/phone' : ''}: under Obsidian's floating navbar the bar is lifted by the host's clearance and the page ends above it`, async () => {
          if (!phone) return;
          for (const hostCls of ['is-floating-nav', 'auto-full-screen']) {
            const s = await setupChain(skin, theme, true, [hostCls]);
            const bar = s.mk(s.bar);
            assert.ok(/var\(--view-bottom-spacing/.test(val(bar, 'bottom') || ''), `${hostCls}: the bar sits above the navbar (bottom ${val(bar, 'bottom')})`);
            const pad = val(s.pageChain, 'padding-bottom') || '';
            assert.ok(/var\(--gv-setbar-h\)/.test(pad) && !/view-bottom-spacing/.test(pad), `${hostCls}: the page's padding is the bar's height, with no host variable in the arithmetic (${pad})`);
            assert.ok(/^var\(--view-bottom-spacing/.test(val(s.pageChain, 'margin-bottom') || ''), `${hostCls}: the page's own box ends above the navbar (margin-bottom ${val(s.pageChain, 'margin-bottom')})`);
          }
        });
      }
    }
  }

  await check('the old sticky Start is gone: nothing makes .gv-setup-start sticky', () => {
    const bad = rules.filter(r => /gv-setup-start/.test(r.selector || '') && r.decls.some(d => d.prop === 'position' && d.value === 'sticky'));
    assert.deepStrictEqual(bad.map(r => r.selector), []);
    assert.ok(!/position:\s*sticky;[^}]*\n[^}]*gv-setup-start/.test(css));
  });

  await check('no hand-written colour in the L2 block (tokens only, and nothing glows)', () => {
    const at = css.indexOf('/* ===== REFINE 2026-12 · L2 SESSION');
    assert.ok(at > 0, 'the L2 block banner is there');
    const block = css.slice(at);
    assert.deepStrictEqual(block.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g) || [], [], 'a colour literal in the L2 block');
    assert.ok(!/box-shadow:\s*[^;]*(?:0 0 \d+px|rgba|var\(--gv-(?:lime|accent)[^)]*\))/.test(block), 'a glow in the L2 block');
  });

  for (const [name, e] of results) console.log(`${e ? 'FAIL' : 'ok  '} ${name}${e ? `\n  ${e.message}` : ''}`);
  const failed = results.filter(([, e]) => e);
  if (failed.length) { console.error(`${failed.length} of ${results.length} setup bar cases failed`); process.exit(1); }
  console.log(`session setup bar OK (${results.length} cases)`);
  process.exit(0);
})();
