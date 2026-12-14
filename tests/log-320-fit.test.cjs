'use strict';
/* THE LOG SCREEN FITS A 320PX PHONE (fix/log-320).

   Two faults on the log screen at 320px, in 0.21.0, 0.22.0 and 0.22.1:

   1. A five-character weight was cut short: "102.5" showed as "102." or
      "10:" in the set rows, in every style. The set row holds the set number,
      the reps box, "x", the weight box, the unit, the 40px tap-count button
      and the 48px tick, with six 10px gaps. At 320px that leaves about 30px a
      box, and the two boxes gave up space equally (same 66px basis, same
      shrink), so the weight box, which needs five characters, got the same
      share as the reps box, which needs two. At 375px each box has 58px and
      the weight fits.

   2. In Apex (and Lock In, which shares the poster header) the "GYM VAULT"
      brand ran into the day name ("UPPER") at 320px. The brand has no room
      for one line beside the three 44px header buttons, so it wraps to two;
      at the app's line height of 1.3 two lines of 24px type are 62px, the
      poster header is a fixed 56px box, and the brand spilled out under it,
      over the top of the page, where the day name scrolls.

   The fixes are CSS. This file pins them through the cascade
   (tests/css-cascade.js) in every style, light and dark, on a phone. The
   cascade engine skips @media rules, so the probes below read the sheet AT A
   WIDTH: a max-width/min-width rule applies when the width meets it. The
   geometry itself (each weight box's scrollWidth within its clientWidth for
   102.5, 100, 20 and 225 in kg and lb; the brand's box clear of the day
   name's box at every scroll position, short and long day names; 320 and
   375px) is measured in Chromium by the screenshot harness, which this suite
   cannot run.

   Named cases:
     W1  the log page gives the weight box its own class, and only the weight box
     W2  at 320px the weight box keeps room for a five-character weight
     W3  at 320px the set row's gaps close to 4px, so that room exists and the reps box keeps its size
     W4  at 375px the set row is as it was: 10px gaps, the weight box free to shrink
     B1  two lines of the brand fit the header in every style and theme */
const assert = require('node:assert');
const cx = require('./css-cascade.js');
const H = require('./live-session-harness.js');

const results = [];
const check = async (name, fn) => { H.killProcess(); try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };

const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const PHONE = ['is-mobile', 'is-phone'];
const all = cx.load();

/* The rules a pane of `width` px meets: resting rules, (hover: hover) as the
   engine already reads it, and every max-width / min-width query the width
   satisfies, unwrapped so the engine applies them. */
const WIDTH_MEDIA = /^@media\s*\(\s*(max|min)-width\s*:\s*(\d+)px\s*\)$/;
const atWidth = width => all.map(r => {
  const m = r.media && WIDTH_MEDIA.exec(r.media);
  if (!m) return r;
  const meets = m[1] === 'max' ? width <= Number(m[2]) : width >= Number(m[2]);
  return meets ? Object.assign({}, r, { media: null }) : r;
});
const W320 = atWidth(320), W375 = atWidth(375);

const rowChain = (skin, theme, ...inner) =>
  cx.appChain({ theme, skin, narrow: true, host: PHONE }, 'div.gv-card.gv-log-card', 'div.gv-log-sets', 'div.gv-log-set', ...inner);
const WEIGHT = 'input.gv-set-input.gv-set-input-narrow.gv-set-input-weight';
const every = fn => { const bad = []; for (const skin of SKINS) for (const theme of ['light', 'dark']) { const m = fn(skin, theme); if (m) bad.push(`${skin}/${theme}: ${m}`); } return bad; };
const shown = hit => (hit ? `${hit.value} (from ${hit.rule.selector}${hit.rule.media ? ' in ' + hit.rule.media : ''})` : 'no rule');

/* "102.5" is 4.2ch and "225.5" 4.56ch in the widest of the five faces (Apex's
   Barlow Condensed, measured in Chromium); the box adds its padding (4px a
   side) and border (2px a side at most) to that. */
const FIVE_CHARS_CH = 4.6, PAD_AND_BORDER_PX = 12;

(async () => {
  await check('W1 the log page gives the weight box its own class, and only the weight box', async () => {
    const b = await H.boot({ planBody: '## D (any)\n\n- Bench Press | 3 x 5 @ 102.5kg\n', settings: { weightUnit: 'kg', soundMode: 'silent' } });
    const plan = b.ctx.activePlan(); b.ctx.startLog(plan, plan.model.days[0]);
    const row = H.page(b.ctx).querySelector('.gv-log-set');
    assert.ok(row, 'no set row');
    const boxes = [...row.querySelectorAll('input')];
    assert.strictEqual(boxes.length, 2, 'a weighted row holds a reps box and a weight box');
    const [reps, weight] = boxes;
    assert.ok(/^Reps/.test(reps.getAttribute('aria-label')) && /^Weight in kilograms/.test(weight.getAttribute('aria-label')), 'reps first, weight second');
    assert.ok(weight.classList.contains('gv-set-input-weight'), `the weight box is ${weight.className}`);
    assert.ok(!reps.classList.contains('gv-set-input-weight'), 'the reps box must not carry the weight class');
    assert.ok(weight.classList.contains('gv-set-input') && weight.classList.contains('gv-set-input-narrow'), 'the weight box keeps its old classes');
    assert.strictEqual(weight.value, '102.5', 'value unchanged');
    assert.strictEqual(weight.getAttribute('placeholder'), 'kg', 'placeholder unchanged');
  });

  await check('W2 at 320px the weight box keeps room for a five-character weight', async () => {
    const bad = every((skin, theme) => {
      const hit = cx.computed(rowChain(skin, theme, WEIGHT), 'min-width', W320);
      const m = hit && /^calc\(\s*(\d+(?:\.\d+)?)ch\s*\+\s*(\d+(?:\.\d+)?)px\s*\)$/.exec(hit.value);
      if (!m) return `min-width ${shown(hit)}, wants calc(<n>ch + <n>px)`;
      return Number(m[1]) >= FIVE_CHARS_CH && Number(m[2]) >= PAD_AND_BORDER_PX ? null : `min-width ${shown(hit)} is under ${FIVE_CHARS_CH}ch + ${PAD_AND_BORDER_PX}px`;
    });
    assert.deepStrictEqual(bad, []);
  });

  await check('W3 at 320px the set row\'s gaps close to 4px, so that room exists and the reps box keeps its size', async () => {
    const bad = every((skin, theme) => {
      const hit = cx.declarationsFor(rowChain(skin, theme), ['gap', 'column-gap'], W320)[0];
      return hit && /^\d+(\.\d+)?px$/.test(hit.decl.value) && parseFloat(hit.decl.value) <= 4 ? null
        : `gap ${hit ? hit.decl.value + ' (from ' + hit.rule.selector + ')' : 'no rule'}`;
    });
    assert.deepStrictEqual(bad, []);
  });

  await check('W4 at 375px the set row is as it was: 10px gaps, the weight box free to shrink', async () => {
    const bad = every((skin, theme) => {
      const gap = cx.declarationsFor(rowChain(skin, theme), ['gap', 'column-gap'], W375)[0];
      const min = cx.computed(rowChain(skin, theme, WEIGHT), 'min-width', W375);
      const out = [];
      if (!gap || gap.decl.value !== '10px') out.push(`gap ${gap ? gap.decl.value : 'no rule'}`);
      if (!min || !/^0(px)?$/.test(min.value)) out.push(`min-width ${shown(min)}`);
      return out.length ? out.join(', ') : null;
    });
    assert.deepStrictEqual(bad, []);
  });

  await check('B1 two lines of the brand fit the header in every style and theme', async () => {
    const bad = every((skin, theme) => {
      const root = ['view-content', 'gv-app', 'gv-skin-' + skin, 'gv-accent-lime', 'gv-narrow'];
      const head = cx.chainOf([`body.theme-${theme}.is-mobile.is-phone`, 'div.workspace-leaf-content', 'div.' + root.join('.'), 'div.gv-head']);
      const text = cx.chainOf([`body.theme-${theme}.is-mobile.is-phone`, 'div.workspace-leaf-content', 'div.' + root.join('.'), 'div.gv-head', 'div.gv-logo', 'span.gv-logo-text']);
      const height = cx.computed(head, 'height', W320);
      /* A header with no fixed height grows with a wrapped brand: nothing to spill. */
      if (!height) return null;
      const box = cx.pxOf(height.value, 320);
      const padOf = side => { const h = cx.declarationsFor(head, ['padding', 'padding-' + side], W320)[0]; if (!h) return 0; if (h.decl.prop !== 'padding') return parseFloat(h.decl.value) || 0; const p = h.decl.value.split(/\s+/); return parseFloat(side === 'top' ? p[0] : (p[2] || p[0])) || 0; };
      const room = box - padOf('top') - padOf('bottom');
      const fs = cx.computed(text, 'font-size', W320);
      const fpx = cx.pxOf(fs.value, 320, { chain: fs.chain, rules: W320 });
      /* line-height inherits; the engine does not walk it, so the chain is walked here. */
      let lh = null;
      for (let end = text.length; end >= 1 && !lh; end--) { const h = cx.declarationsFor(text.slice(0, end), ['line-height'], W320)[0]; if (h) lh = h; }
      /* None in the plugin: the brand inherits Obsidian's body line height, 1.3 (62.4px for two 24px lines in Chromium). */
      const lv = lh ? lh.decl.value : 'not set, the host\'s 1.3';
      const line = /^\d+(\.\d+)?$/.test(lv) ? Number(lv) * fpx : /px$/.test(lv) ? parseFloat(lv) : 1.3 * fpx;
      return 2 * line <= room ? null : `two lines of the brand are ${(2 * line).toFixed(1)}px (${fpx}px type, line-height ${lv}${lh ? ' from ' + lh.rule.selector : ''}), the header holds ${room}px`;
    });
    assert.deepStrictEqual(bad, []);
  });

  let failed = 0;
  for (const [name, e] of results) {
    if (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message || e).split('\n').join('\n       ')}`); }
    else console.log(`  ok   ${name}`);
  }
  if (failed) { console.log(`log 320 fit: ${failed} of ${results.length} FAILED`); process.exitCode = 1; }
  else console.log(`log 320 fit OK (${results.length} checks)`);
})();
