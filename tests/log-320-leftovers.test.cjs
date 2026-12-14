'use strict';
/* THREE 320PX LEFTOVERS (fix/log-320-leftovers), after 0.22.2.

   Measured in Chromium with Obsidian's app.css (the screenshot harness; this
   suite cannot run a browser), all five styles, light and dark:

   N  The tab bar. At 320px "Exercises" ended "Exerci..." in Floor, Editorial
      and Calm. Six equal tabs share 320px less the bar's 4px side padding and
      five 2px gaps: 50.3px a tab. The label at the 12px floor is 50.2px in
      Anton (Floor, Editorial), inside a tab that keeps 2px padding a side
      (46px of room), and 56.3px in Calm's sans face (50px of room). Apex and
      Lock In draw their own bar (no gaps, no tab padding) and fit. At 375px
      every label fits.

   G  The guided screen's top line, "Exercise 1/1 · Set 10/12", is the only
      place the plain chrome (Floor, Editorial, Calm, and a run in any style)
      shows the set count. At 320px it is 145-165px in a 144px slot and ended
      in an ellipsis. Its own comment (styles.css, the narrow block: "When both
      do not fit, the buttons move to a second row ... and the line is whole")
      meant it to be whole, but refinement L2 moved the skip buttons out of the
      row, so that wrap no longer had anything to move. Now the line may break
      in two, between "Exercise 1/1 ·" and "Set 10/12", and two lines fit the
      44px the row's buttons already take, so the row keeps its height.

   D  The log screen's distance boxes. Editorial's own `.gv-set-input` size,
      24px, out-ranks the 17px narrow-box size (0,3,0 over 0,2,0), so its km
      box holds 24px type in the 66px narrow box: "100.25" is 60.9px of type
      in 58px of room, cut at every width. In the other styles the km box
      holds "100.25" whole (17-20px type). Editorial's km box now keeps room
      for six characters.

   Named cases:
     N1  at 320px "Exercises" has room for its label in Floor, Editorial and Calm
     N2  at 320px no tab is narrower than it was (50.3px)
     N3  at 375px the bar is as it was
     G1  the top line is built as two halves; its text is unchanged
     G2  the top line may wrap between its halves, never inside one
     G3  two lines of the top line fit the row's 44px buttons
     D1  the log page gives the km box its own class, and only the km box
     D2  Editorial's km box keeps room for six characters at every width
     D3  outside Editorial the km box is as it was */
const assert = require('node:assert');
const cx = require('./css-cascade.js');
const H = require('./live-session-harness.js');

const results = [];
const check = async (name, fn) => { H.killProcess(); try { await fn(); results.push([name, null]); } catch (e) { results.push([name, e]); } };

const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const PLAIN = ['floor', 'editorial', 'calm'];
const THEMES = ['light', 'dark'];
const PHONE = ['is-mobile', 'is-phone'];
const all = cx.load();

/* As tests/log-320-fit.test.cjs: the rules a pane of `width` px meets. */
const WIDTH_MEDIA = /^@media\s*\(\s*(max|min)-width\s*:\s*(\d+)px\s*\)$/;
const atWidth = width => all.map(r => {
  const m = r.media && WIDTH_MEDIA.exec(r.media);
  if (!m) return r;
  const meets = m[1] === 'max' ? width <= Number(m[2]) : width >= Number(m[2]);
  return meets ? Object.assign({}, r, { media: null }) : r;
});
const W320 = atWidth(320), W375 = atWidth(375), W1280 = atWidth(1280);
const every = (skins, fn) => { const bad = []; for (const skin of skins) for (const theme of THEMES) { const m = fn(skin, theme); if (m) bad.push(`${skin}/${theme}: ${m}`); } return bad; };
const px = v => (v === undefined || v === null ? 0 : parseFloat(v) || 0);
/* One side of a padding (or gap) from its shorthand or its longhand, whichever wins. */
const side = (chain, prop, which, rules) => {
  const h = cx.declarationsFor(chain, [prop, `${prop}-${which}`], rules)[0];
  if (!h) return 0;
  if (h.decl.prop !== prop) return px(h.decl.value);
  const p = h.decl.value.split(/\s+/);
  const i = { top: 0, right: 1, bottom: 2, left: 3 }[which];
  return px(p[i] !== undefined ? p[i] : p[i === 3 ? 1 : i === 2 ? 0 : 0]);
};
const gapOf = (chain, rules) => { const h = cx.declarationsFor(chain, ['gap', 'column-gap'], rules)[0]; return h ? px(h.decl.value.split(/\s+/).pop()) : 0; };

/* ---------- the tab bar ---------- */
const appRoot = skin => ['view-content', 'gv-app', 'gv-skin-' + skin, 'gv-accent-lime', 'gv-narrow'];
const navChain = (skin, theme, ...inner) => cx.chainOf([`body.theme-${theme}.is-mobile.is-phone`, 'div.workspace-leaf-content', 'div.' + appRoot(skin).join('.'), 'nav.gv-nav', ...inner]);
const TAB = 'button.gv-nav-btn.clickable-icon';
/* The six labels at the 12px floor (the size at 360px and under), measured in Chromium:
   Anton (Floor, Editorial), Calm's sans face. */
const LABEL_PX = {
  floor: { Today: 29.81, Exercises: 50.16, Plans: 30.19, Goals: 30.19, Running: 41.23, History: 39.27 },
  calm: { Today: 35.36, Exercises: 56.28, Plans: 32.2, Goals: 33.31, Running: 48.47, History: 43.17 },
};
LABEL_PX.editorial = LABEL_PX.floor;
/* Where each tab ends up: flex 1 1 0 shares the bar evenly; a tab whose min-width is `auto` will not
   go under its label (plus its padding), and the others share what is left. */
const bar = (skin, theme, width, rules) => {
  const nav = navChain(skin, theme), tab = navChain(skin, theme, TAB);
  const room = width - side(nav, 'padding', 'left', rules) - side(nav, 'padding', 'right', rules) - 5 * gapOf(nav, rules);
  const pad = side(tab, 'padding', 'left', rules) + side(tab, 'padding', 'right', rules);
  const min = cx.computed(tab, 'min-width', rules);
  const autoMin = !min || min.value === 'auto';
  const labels = LABEL_PX[skin];
  const widths = {};
  let free = Object.keys(labels), left = room;
  for (let changed = true; changed;) {
    changed = false;
    const share = left / free.length;
    for (const k of free.slice()) if (autoMin && labels[k] + pad > share) { widths[k] = labels[k] + pad; left -= widths[k]; free = free.filter(x => x !== k); changed = true; }
  }
  for (const k of free) widths[k] = left / free.length;
  return { widths, pad, labels, gap: gapOf(nav, rules), navPad: side(nav, 'padding', 'left', rules), min: min ? min.value : 'auto' };
};
/* 320 less 4px a side and five 2px gaps, over six. */
const TAB_WAS_320 = (320 - 8 - 10) / 6;

/* ---------- the guided top line ---------- */
const ordChain = (skin, theme, ...inner) => cx.appChain({ theme, skin, narrow: true, host: PHONE }, 'div.gv-session-page', 'div.gv-session-top', 'div.gv-session-top-row', 'div.gv-session-top-extra', 'div.gv-session-ord', ...inner);

/* ---------- the km box ---------- */
const kmChain = (skin, theme) => cx.appChain({ theme, skin, narrow: true, host: PHONE }, 'div.gv-card.gv-log-card', 'div.gv-log-sets', 'div.gv-log-set', 'input.gv-set-input.gv-set-input-narrow.gv-set-input-distance');
/* "100.25" is 5.13ch in Anton at 24px (60.86px over a 11.86px "0"), measured in Chromium; Editorial's
   box adds 4px padding a side and no side border. */
const SIX_CHARS_CH = 5.2, EDITORIAL_PAD_PX = 8;

(async () => {
  await check('N1 at 320px "Exercises" has room for its label in Floor, Editorial and Calm', async () => {
    const bad = every(PLAIN, (skin, theme) => {
      const b = bar(skin, theme, 320, W320);
      const room = b.widths.Exercises - b.pad;
      return room + 0.01 >= b.labels.Exercises ? null : `the tab gives the label ${room.toFixed(1)}px, it needs ${b.labels.Exercises}px (gap ${b.gap}, bar padding ${b.navPad}, tab padding ${b.pad}, min-width ${b.min})`;
    });
    assert.deepStrictEqual(bad, []);
  });

  await check('N2 at 320px no tab is narrower than it was (50.3px)', async () => {
    const bad = every(PLAIN, (skin, theme) => {
      const b = bar(skin, theme, 320, W320);
      const thin = Object.entries(b.widths).filter(([, w]) => w + 0.01 < TAB_WAS_320).map(([k, w]) => `${k} ${w.toFixed(1)}px`);
      return thin.length ? thin.join(', ') : null;
    });
    assert.deepStrictEqual(bad, []);
  });

  await check('N3 at 375px the bar is as it was', async () => {
    const bad = every(PLAIN, (skin, theme) => {
      const b = bar(skin, theme, 375, W375);
      const want = { gap: 2, navPad: 4, pad: skin === 'calm' ? 0 : 4, min: '0' };
      const got = { gap: b.gap, navPad: b.navPad, pad: b.pad, min: String(b.min).replace(/px$/, '') };
      return JSON.stringify(got) === JSON.stringify(want) ? null : `${JSON.stringify(got)}, was ${JSON.stringify(want)}`;
    });
    assert.deepStrictEqual(bad, []);
  });

  await check('G1 the top line is built as two halves; its text is unchanged', async () => {
    for (const [sets, at] of [[1, 1], [12, 10]]) {
      const b = await H.boot({ planBody: `## D (any)\n\n- Push-ups | ${sets} x 10\n`, exercises: [H.ex('Push-ups')], workouts: [], settings: { soundMode: 'silent', guideRestSeconds: 0, skin: 'floor' } });
      const plan = b.ctx.activePlan(); b.ctx.startGuided(plan, plan.model.days[0]);
      H.click(H.page(b.ctx).querySelectorAll('button').find(x => /Start/.test(x.textContent)));
      H.advance(6000);
      for (let k = 1; k < at; k++) { H.click(H.byLabel(H.page(b.ctx), 'Skip this set') || H.byText(H.page(b.ctx), 'Skip set')); H.advance(50); }
      const ord = H.page(b.ctx).querySelector('.gv-session-ord');
      assert.ok(ord, 'no top line');
      assert.strictEqual(ord.textContent, `Exercise 1/1 · Set ${at}/${sets}`, 'the words are unchanged');
      const halves = ord.querySelectorAll('span');
      assert.strictEqual(halves.length, 2, `the line is ${halves.length} spans, wants two halves`);
      assert.deepStrictEqual(halves.map(s => s.textContent), ['Exercise 1/1 ·', `Set ${at}/${sets}`]);
      H.killProcess();
    }
  });

  await check('G2 the top line may wrap between its halves, never inside one', async () => {
    const bad = [];
    for (const [w, rules] of [[320, W320], [375, W375]]) bad.push(...every(SKINS, (skin, theme) => {
      const line = cx.computed(ordChain(skin, theme), 'white-space', rules);
      const half = cx.computed(ordChain(skin, theme, 'span'), 'white-space', rules);
      const out = [];
      if (line && line.value === 'nowrap') out.push(`${w}px: the line is nowrap (${line.rule.selector})`);
      if (!half || half.value !== 'nowrap') out.push(`${w}px: a half may break inside (${half ? half.value : 'no rule'})`);
      return out.length ? out.join('; ') : null;
    }));
    assert.deepStrictEqual(bad, []);
  });

  await check('G3 two lines of the top line fit the row\'s 44px buttons', async () => {
    const bad = every(SKINS, (skin, theme) => {
      const chain = ordChain(skin, theme);
      const fs = cx.computed(chain, 'font-size', W320);
      const fpx = cx.pxOf(fs.value, 320, { chain: fs.chain, rules: W320 });
      /* line-height inherits; the engine does not walk it, so the chain is walked here (as B1 in log-320-fit). */
      let lh = null;
      for (let end = chain.length; end >= 1 && !lh; end--) { const h = cx.declarationsFor(chain.slice(0, end), ['line-height'], W320)[0]; if (h) lh = h; }
      /* None in the plugin: Obsidian's body line height, 1.3. */
      const lv = lh ? lh.decl.value : '1.3';
      const line = /^\d+(\.\d+)?$/.test(lv) ? Number(lv) * fpx : /px$/.test(lv) ? parseFloat(lv) : 1.3 * fpx;
      return 2 * line <= 44 ? null : `two lines are ${(2 * line).toFixed(1)}px (${fpx}px, line-height ${lv})`;
    });
    assert.deepStrictEqual(bad, []);
  });

  await check('D1 the log page gives the km box its own class, and only the km box', async () => {
    const b = await H.boot({ planBody: '## D (any)\n\n- Easy Run | 2 x 5 km\n', exercises: [H.ex('Easy Run', { unit: 'km' })], workouts: [], settings: { soundMode: 'silent' } });
    const plan = b.ctx.activePlan(); b.ctx.startLog(plan, plan.model.days[0]);
    const row = H.page(b.ctx).querySelector('.gv-log-set');
    assert.ok(row, 'no set row');
    const boxes = row.querySelectorAll('input');
    assert.strictEqual(boxes.length, 2, 'a distance row holds a km box and a minutes box');
    const [km, min] = boxes;
    assert.ok(/^Distance in kilometres/.test(km.getAttribute('aria-label')) && /^Minutes/.test(min.getAttribute('aria-label')), 'km first, minutes second');
    assert.ok(km.classList.contains('gv-set-input-distance'), `the km box is ${km.className}`);
    assert.ok(!min.classList.contains('gv-set-input-distance'), 'the minutes box must not carry the km class');
    assert.ok(km.classList.contains('gv-set-input') && km.classList.contains('gv-set-input-narrow'), 'the km box keeps its old classes');
    assert.strictEqual(km.getAttribute('placeholder'), 'km', 'placeholder unchanged');
  });

  await check('D2 Editorial\'s km box keeps room for six characters at every width', async () => {
    const bad = [];
    for (const [w, rules] of [[320, W320], [375, W375], [1280, W1280]]) bad.push(...every(['editorial'], (skin, theme) => {
      const hit = cx.computed(kmChain(skin, theme), 'min-width', rules);
      const m = hit && /^calc\(\s*(\d+(?:\.\d+)?)ch\s*\+\s*(\d+(?:\.\d+)?)px\s*\)$/.exec(hit.value);
      if (!m) return `${w}px: min-width ${hit ? hit.value + ' (from ' + hit.rule.selector + ')' : 'no rule'}, wants calc(<n>ch + <n>px)`;
      return Number(m[1]) >= SIX_CHARS_CH && Number(m[2]) >= EDITORIAL_PAD_PX ? null : `${w}px: min-width ${hit.value} is under ${SIX_CHARS_CH}ch + ${EDITORIAL_PAD_PX}px`;
    }));
    assert.deepStrictEqual(bad, []);
  });

  await check('D3 outside Editorial the km box is as it was', async () => {
    const bad = [];
    for (const [w, rules] of [[320, W320], [375, W375], [1280, W1280]]) bad.push(...every(['apex', 'lockin', 'floor', 'calm'], (skin, theme) => {
      const hit = cx.computed(kmChain(skin, theme), 'min-width', rules);
      return !hit || /^0(px)?$/.test(hit.value) ? null : `${w}px: min-width ${hit.value} (from ${hit.rule.selector})`;
    }));
    assert.deepStrictEqual(bad, []);
  });

  let failed = 0;
  for (const [name, e] of results) {
    if (e) { failed++; console.log(`  FAIL ${name}\n       ${String(e && e.message || e).split('\n').join('\n       ')}`); }
    else console.log(`  ok   ${name}`);
  }
  if (failed) { console.log(`log 320 leftovers: ${failed} of ${results.length} FAILED`); process.exitCode = 1; }
  else console.log(`log 320 leftovers OK (${results.length} checks)`);
})();
