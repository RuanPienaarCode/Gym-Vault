'use strict';
/* THE GYM'S PAPER MUST REACH THE TOP EDGE ON A PHONE WITH OBSIDIAN'S FLOATING NAVIGATION.

   Obsidian's mobile defaults are floatingNavigation: true and autoFullScreen: true (app.js, Obsidian 1.15.0). In
   either mode the view header is `position: fixed` and transparent, and app.css makes room for it by pushing every
   view down with a MARGIN:

       .is-phone .mod-root .workspace-leaf-content .view-content { margin-top: var(--view-top-spacing) }   (0,4,0)

   --view-top-spacing is the safe-area inset + the header + 8px: 100px on an iPhone 11 (48 + 44 + 8). A margin is
   outside the view, so the strip it leaves shows what is BEHIND the view, which is `.mod-root`'s own background,
   `--system-status-background` (the Obsidian theme's paper: white in light mode, black in dark). The gym paints its
   own paper on `.gv-app` (which IS `.view-content`), so every skin but Apex-light showed a 100px band of Obsidian's
   white (or black) above it, and the gym did not reach the top edge of the screen. Measured at 414 x 896 with the
   real app.css: the gym started at y=100 in all 7 skins, in both themes.

   The fix is the one app.css's own markdown view uses: no margin, the same distance as PADDING inside the view, so
   the paper runs under the header to y=0 and the content starts exactly where it did.

   app.css is proprietary and absent in CI, so the host rule is encoded below as DATA with the version it was read
   from (the same device tests/host-input-width.test.cjs uses). Pinned:
     1. the cascade OUTCOME on the view root in a floating-nav phone, an auto-full-screen phone, every skin, both
        themes: margin-top resolves to 0 and padding-top to the host's own spacing variable;
     2. the plugin rule strictly out-ranks the host rule (a tie is load order, which is not something to lean on);
     3. a view that is NOT in the main area (a phone drawer) is untouched: the host adds no margin there, so the
        plugin adds no padding;
     4. a phone with neither class keeps padding 0 (the host's --view-top-spacing is 0 there anyway);
     5. no !important, and the rule never does arithmetic on the host variable. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const cx = require('./css-cascade.js');
const { SKINS, POSTER_SKINS } = require('../src/constants');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

/* ---- the host rules, as data ---- */
const HOST = {
  from: 'Obsidian 1.15.0 app.css (.is-phone .mod-root .workspace-leaf-content .view-content)',
  rules: [
    { selector: '.is-phone .mod-root .workspace-leaf-content .view-content', decls: [{ prop: 'margin-top', value: 'var(--view-top-spacing)' }], line: 0, media: null },
    { selector: '.workspace-leaf-content .view-content', decls: [{ prop: 'padding', value: 'var(--size-4-3) var(--size-4-3) var(--size-4-8)' }, { prop: 'overflow', value: 'auto' }], line: 0, media: null },
  ],
};
assert.deepStrictEqual(cx.specificity(HOST.rules[0].selector), [0, 4, 0], 'the host selector must read (0,4,0): ' + HOST.from);

/* Sibling combinators (the week header's) are refused by the cascade engine and cannot reach the view root. */
const rules = cx.load().filter(r => !/[+~]/.test(r.selector.replace(/\[[^\]]*\]/g, '')));
const SPACING = '--view-top-spacing';

/* The chain from <body> to the view root. `inMain` puts it under .mod-root (a tab in the main area), otherwise it is
   a phone drawer's leaf. */
const chain = (bodyCls, skin, theme, inMain) => cx.chainOf([
  `body.${bodyCls}${theme === 'dark' ? '.theme-dark' : '.theme-light'}`,
  ...(inMain ? ['div.mod-root'] : ['div.workspace-drawer']),
  'div.workspace-leaf-content',
  `div.view-content.gv-app.gv-skin-${skin}${POSTER_SKINS.indexOf(skin) >= 0 ? '.gv-skin-poster' : ''}.gv-narrow`,
]);

/* The declaration that wins a side: the longhand and the shorthand compete by specificity and source order. */
const winner = (c, side) => {
  const hits = cx.declarationsFor(c, [`${side}-top`, side], rules, HOST.rules);
  return hits[0] || {};
};
const zero = v => /^0(px)?$/.test(String(v).trim());
/* What padding-top / margin-top the winning declaration gives. A shorthand of one value gives it to all four sides. */
const topOf = (hit, side) => {
  if (!hit.decl) return null;
  if (hit.decl.prop === `${side}-top`) return hit.decl.value.trim();
  return hit.decl.value.trim().split(/\s+/)[0];
};

const SKIN_KEYS = SKINS.map(s => s[0]);
const FLOATING = ['is-mobile.is-phone.is-floating-nav', 'is-mobile.is-phone.auto-full-screen', 'is-mobile.is-phone.is-floating-nav.auto-full-screen'];

check('the stylesheet has a rule for the view root that takes the host top spacing as padding', () => {
  const mine = rules.filter(r => r.decls.some(d => d.prop === 'padding-top' && d.value.includes(SPACING)));
  assert.ok(mine.length >= 1, `no rule in src/styles.css sets padding-top from ${SPACING}: the gym starts ${'100px'} down on a floating-nav phone with Obsidian's own paper above it`);
});

check('floating-nav / auto-full-screen phone: the margin is gone and the host distance is padding, in every skin and theme', () => {
  const bad = [];
  for (const body of FLOATING) for (const skin of SKIN_KEYS) for (const theme of ['light', 'dark']) {
    const c = chain(body, skin, theme, true);
    const mt = topOf(winner(c, 'margin'), 'margin');
    const pt = topOf(winner(c, 'padding'), 'padding');
    if (!zero(mt)) bad.push(`${body} ${skin}/${theme}: margin-top resolves to ${mt} (the host's ${SPACING} margin leaves a strip of Obsidian's paper above the gym)`);
    else if (!pt || !pt.includes(SPACING)) bad.push(`${body} ${skin}/${theme}: padding-top resolves to ${pt} (the header would sit on the gym's first row)`);
  }
  assert.ok(bad.length === 0, `${bad.length} of ${FLOATING.length * SKIN_KEYS.length * 2} combinations fail, e.g.\n` + bad.slice(0, 3).join('\n'));
});

check('the plugin rule strictly out-ranks the host margin rule (a tie is won by load order)', () => {
  const HOST_SPEC = cx.specificity(HOST.rules[0].selector);
  const mine = rules.filter(r => r.decls.some(d => d.prop === 'margin-top') && /\.gv-app/.test(r.selector) && /\.mod-root/.test(r.selector) && /\.is-phone/.test(r.selector));
  assert.ok(mine.length >= 1, 'no plugin rule resets margin-top under .is-phone .mod-root on the view root');
  for (const r of mine) {
    const spec = cx.specificity(r.selector);
    assert.ok(cx.compareSpec(spec, HOST_SPEC) > 0, `src/styles.css:${r.line} \`${r.selector}\` ${cx.fmtSpec(spec)} does not out-rank the host ${cx.fmtSpec(HOST_SPEC)}`);
  }
});

check('a gym view in a phone drawer is untouched: the host adds no margin there, so the plugin adds no padding', () => {
  for (const skin of SKIN_KEYS) {
    const c = chain('is-mobile.is-phone.is-floating-nav', skin, 'light', false);
    assert.ok(zero(topOf(winner(c, 'padding'), 'padding')), `${skin}: a drawer leaf got padding-top ${topOf(winner(c, 'padding'), 'padding')}`);
    assert.ok(zero(topOf(winner(c, 'margin'), 'margin') || '0'), `${skin}: a drawer leaf got a margin-top`);
  }
});

check('a phone with neither class and a desktop pane keep padding 0', () => {
  for (const body of ['is-mobile.is-phone', 'is-tablet', 'is-mobile.is-tablet.is-floating-nav']) {
    const c = chain(body, 'calm', 'light', true);
    const pt = topOf(winner(c, 'padding'), 'padding');
    /* var(--view-top-spacing, 0px) is 0 there (the host sets 0 on .is-phone, nothing elsewhere): either spelling is fine, a length is not. */
    assert.ok(zero(pt) || /^var\(--view-top-spacing,\s*0(px)?\)$/.test(pt), `${body}: padding-top ${pt}`);
  }
});

check('no !important, and the host variable is not an operand of calc()', () => {
  const claims = rules.filter(r => r.decls.some(d => d.value.includes(SPACING)));
  assert.ok(claims.length >= 1, 'no rule uses the host top spacing');
  /* css-cascade strips !important from values, so read the raw text of the rule block. */
  const raw = fs.readFileSync(process.env.GV_STYLES_CSS || path.join(__dirname, '..', 'src', 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const r of claims) {
    const block = new RegExp(r.selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}').exec(raw);
    assert.ok(block, `src/styles.css:${r.line} \`${r.selector}\` not found in the raw stylesheet`);
    assert.ok(!/!important/.test(block[1]), `src/styles.css:${r.line} \`${r.selector}\` uses !important`);
    for (const d of r.decls) assert.ok(!/calc\([^)]*--view-top-spacing/.test(d.value), `src/styles.css:${r.line} ${d.prop}: ${SPACING} is an operand of calc(): ${d.value}`);
  }
});

if (failed) { console.error(`${failed} check(s) failed`); process.exit(1); }
console.log('floating-nav-top-edge OK');
