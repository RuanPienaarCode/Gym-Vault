'use strict';
/* THE TYPE SCALE AND THE PAGE CHROME (refinement step 1a, Dec 2026).

   Before this, src/styles.css carried 97 distinct font-size values (37 px sizes, half-pixel steps down to 7.6px,
   about 26 clamp() forms) and a 255px chrome before the first control. The size system is now NINE text steps and
   SIX spacing steps, declared once on `.gv-app` as custom properties, and every font-size goes through them:

       --gv-fs-12 .. --gv-fs-72   (px equal to their names)      --gv-sp-4 .. --gv-sp-32

   What this file pins (pxOf()'s own resolving of the tokens is in css-cascade-var.test.cjs, which this file relies on):
     - every font-size declaration is a ramp token, or sits on the NAMED allow-list below with the reason it is not
       (a typing field is 16px so iOS does not zoom; a figure sized to its box is a figure, not a type size).
     - nothing resolves under 12px.
     - the page gutter is 16px on a narrow pane.
     - the chrome: an app header 56px tall, a page-title block 112px tall (title at 44px on one line), so 168px
       sits above the first control where 255px did; the tab labels are 13px and six of them fit 375px wide.

   The numbers are computed through tests/css-cascade.js (specificity + source order over the real stylesheet), not
   read off one rule. The browser harness (_preview/review-run.mjs) is the oracle for what is actually laid out. */
const assert = require('node:assert');
const cx = require('./css-cascade.js');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

/* Sibling combinators (the week header's, the Back arrow's) are refused by the cascade engine and cannot reach any probed node here. */
const rules = cx.load().filter(r => !/[+~]/.test(r.selector.replace(/\[[^\]]*\]/g, '')));
const FS_STEPS = [12, 13, 15, 17, 20, 24, 32, 44, 72];
const SP_STEPS = [4, 8, 12, 16, 24, 32];

/* ---------- the tokens ---------- */

check('the size tokens exist with the stated values', () => {
  const chain = cx.appChain({ theme: 'dark', skin: 'apex' });
  for (const n of FS_STEPS) {
    const v = cx.computed(chain, '--gv-fs-' + n, rules);
    assert.ok(v, `--gv-fs-${n} is not declared on .gv-app`);
    assert.strictEqual(v.value, n + 'px', `--gv-fs-${n}`);
  }
  for (const n of SP_STEPS) {
    const v = cx.computed(chain, '--gv-sp-' + n, rules);
    assert.ok(v, `--gv-sp-${n} is not declared on .gv-app`);
    assert.strictEqual(v.value, n + 'px', `--gv-sp-${n}`);
  }
  /* declared ONCE: a second declaration anywhere is a second place to change a size. A rule with a selector list
     (`.gv-modal, .gv-app`) is one declaration, so count by source line. */
  const at = {};
  for (const r of rules) for (const d of r.decls) if (/^--gv-(fs|sp)-\d+$/.test(d.prop)) (at[d.prop] = at[d.prop] || new Set()).add(r.line);
  for (const k of Object.keys(at)) assert.strictEqual(at[k].size, 1, `${k} is declared on lines ${[...at[k]].join(', ')}: once only`);
});

/* ---------- the sweep ---------- */

/* NAMED EXCEPTIONS: the only font-size declarations allowed to be something other than a ramp token. Each entry is a
   selector (matched whole, so a new selector is never silently covered) and the value it may hold. A figure sized to
   its box is sized by the box: forcing it onto a step would clip it on a small phone or leave it small in a big zone. */
const TYPING = 'typing field: 16px is the iOS zoom threshold, an input under it makes WebKit zoom the page on focus';
const FIT = 'fit-to-box: the numeral is sized by its zone (vw/vh/px), and the live-set fit guards pin it (f4-live-fit, live-poster-css, int-live-unit-size, w4-countin-fit)';
const EXCEPTIONS = [
  /* typing fields */
  { sel: '.gv-app .gv-search', value: '16px', why: TYPING },
  { sel: '.gv-body-date', value: '16px', why: TYPING },
  { sel: '.gv-log-ex-name', value: '16px', why: TYPING },
  { sel: '.gv-app .gv-rc-typein', value: 'inherit', why: 'the type-in field wears the counter numeral size it replaces' },
  { sel: '.gv-app .gv-logtop input.gv-log-date', value: 'inherit', why: 'a field that wears its label\'s size, and the label is on the ramp' },
  { sel: '.gv-app .gv-recrow-session', value: 'inherit', why: 'a link that wears its row\'s size' },
  /* em: a small unit written inside a big figure, always a fraction of a ramp size */
  { sel: '.gv-rw-xp-big small', value: '0.42em', why: 'the unit beside the XP figure: a fraction of the figure, which is 44 or 72' },
  { sel: '.gv-rw-levelup small', value: '0.7em', why: 'the unit beside the level-up figure, a fraction of a 20 or 24 line' },
  { sel: '.gv-rw-stats b small', value: '0.5em', why: 'the unit beside a stat numeral, a fraction of a 32 or 44 figure' },
  { sel: '.gv-app.gv-skin-poster .gv-hero-title.is-split', value: '1px', why: 'a layout hack: the split title zeroes the parent size so each of its two words sizes itself' },
  /* the split Today title: the word's length is divided into the width, so the size is not one number */
  { sel: '.gv-app.gv-skin-apex .gv-title-first', value: /^clamp\(48px, calc\(132vw \/ var\(--gv-t1-n\)\), 112px\)$/, why: 'split title: sized by the word length (--gv-t1-n) and the pane width' },
  { sel: '.gv-app.gv-skin-apex.gv-narrow .gv-title-first', value: /^clamp\(48px, min\(calc\(132vw \/ var\(--gv-t1-n\)\), calc\(420px \/ var\(--gv-t1-n\)\)\), 112px\)$/, why: 'split title in a narrow pane under a wide window' },
  { sel: '.gv-app.gv-skin-apex .gv-title-rest', value: /^clamp\(26px, calc\(\(100vw - 280px\) \* 2 \/ var\(--gv-t2-n\)\), 56px\)$/, why: 'split title: the second word, sized by its own length' },
  { sel: '.gv-app.gv-skin-lockin .gv-title-first', value: /^clamp\(52px, calc\(174vw \/ var\(--gv-t1-n\)\), 148px\)$/, why: 'split title (Lock In)' },
  { sel: '.gv-app.gv-skin-lockin.gv-narrow .gv-title-first', value: /^clamp\(52px, min\(calc\(174vw \/ var\(--gv-t1-n\)\), calc\(556px \/ var\(--gv-t1-n\)\)\), 148px\)$/, why: 'split title in a narrow pane under a wide window (Lock In)' },
  { sel: '.gv-app.gv-skin-lockin .gv-title-rest', value: /^clamp\(26px, calc\(\(100vw - 260px\) \* 2 \/ var\(--gv-t2-n\)\), 70px\)$/, why: 'split title: the second word (Lock In)' },
  /* the rep counter, the ring countdown, the dial and the rest clock */
  { sel: '.gv-rc-count', value: /^clamp\(64px, 34vw, 320px\)$/, why: FIT },
  { sel: '.modal.gv-repcounter-modal .gv-rc-count', value: /^clamp\(64px, min\(34vw, calc\(100vh - 200px\)\), 320px\)$/, why: FIT },
  { sel: '.gv-app .gv-session-count', value: /^clamp\(64px, 22vw, 140px\)$/, why: FIT },
  { sel: '.gv-app.gv-skin-apex .gv-session-count', value: /^clamp\(88px, 30vw, 190px\)$/, why: FIT },
  { sel: '.gv-session-rest-clock-wrap', value: /^clamp\(40px, 14vw, 72px\)$/, why: FIT },
  { sel: '.gv-dial-value', value: /^clamp\(54px, 17vw, 80px\)$/, why: FIT + ' (the minutes dial numeral)' },
  { sel: '.gv-timed-count', value: /^clamp\(54px, 19vw, 92px\)$/, why: FIT + ' (the timed screen\'s ring countdown)' },
  { sel: '.gv-app.gv-skin-apex .gv-live-zone .gv-session-count', value: /^min\(46vw, 19vh, 208px\)$/, why: FIT },
  { sel: '.gv-app.gv-skin-apex .gv-live-zone .gv-session-count.gv-rc-countin', value: /^min\(36vw, 15vh, 150px\)$/, why: FIT },
  { sel: '.gv-app.gv-skin-apex .gv-live-zone.gv-live-hold .gv-session-count', value: /^min\(32vw, 17vh, 150px\)$/, why: FIT },
  { sel: '.gv-app.gv-skin-apex.gv-short .gv-live-zone .gv-session-count', value: /^min\(34vw, 12vh, 130px\)$/, why: FIT },
  { sel: '.gv-app.gv-skin-apex.gv-short .gv-live-zone.gv-live-hold .gv-session-count', value: /^min\(26vw, 10vh, 110px\)$/, why: FIT },
  { sel: '.gv-app.gv-skin-apex.gv-short .gv-live-zone .gv-session-count.gv-rc-countin', value: /^min\(30vw, 72px, calc\(80vh - 585px\)\)$/, why: FIT },
  { sel: '.gv-app.gv-skin-apex.gv-shorter .gv-live-zone .gv-session-count', value: /^min\(24vw, 9vh, 76px\)$/, why: FIT },
  { sel: '.gv-app.gv-skin-apex.gv-shorter .gv-live-zone.gv-live-hold .gv-session-count', value: /^min\(20vw, 8vh, 64px\)$/, why: FIT },
  { sel: '.gv-app.gv-skin-apex.gv-shorter .gv-live-zone .gv-session-count.gv-rc-countin', value: /^min\(20vw, 6vh, 48px\)$/, why: FIT },
  /* the Muscle Map's SVG labels: user units of the figure's viewBox, scaled with the drawing */
  { sel: '.gv-mm-lbl', value: '9.2px', why: 'Muscle Map SVG label: user units of the figure\'s viewBox, scaled with the drawing (muscle-map.js), not CSS px' },
  { sel: '.gv-mm-latin', value: '7.6px', why: 'Muscle Map SVG label (the Latin name line): user units of the viewBox' },
];
const ALLOWED_UNDER_12 = new Set(['.gv-mm-lbl', '.gv-mm-latin', '.gv-app.gv-skin-poster .gv-hero-title.is-split']);

const RAMP = /^var\(--gv-fs-(12|13|15|17|20|24|32|44|72)\)$/;
const declared = [];
for (const r of rules) {
  if (r.shared && r.selector.indexOf('gv-skin-apex') === -1) continue; /* a shared poster rule is one declaration, read once as Apex */
  for (const d of r.decls) if (d.prop === 'font-size') declared.push({ raw: r.selector, value: d.value, line: r.line, media: r.media });
}
const poster = s => s.replace(/gv-skin-apex\b/, 'gv-skin-poster');
const exceptionFor = d => EXCEPTIONS.find(e => (e.sel === d.raw || e.sel === poster(d.raw)) && (typeof e.value === 'string' ? e.value === d.value : e.value.test(d.value)));

check('every font-size is a ramp token or a named exception', () => {
  assert.ok(declared.length > 300, 'the scan found ' + declared.length + ' font-size declarations, expected hundreds');
  const bad = declared.filter(d => !RAMP.test(d.value) && !exceptionFor(d));
  assert.deepStrictEqual(bad.map(d => `:${d.line} ${d.raw} { font-size: ${d.value} }`), [], 'a font-size that is neither var(--gv-fs-<step>) nor a named exception:\n' + bad.map(d => `:${d.line} ${d.raw} { font-size: ${d.value} }`).join('\n'));
  /* the allow-list may not rot: an entry that matches nothing is a deleted exception still being excused */
  const unused = EXCEPTIONS.filter(e => !declared.some(d => (e.sel === d.raw || e.sel === poster(d.raw)) && (typeof e.value === 'string' ? e.value === d.value : e.value.test(d.value))));
  assert.deepStrictEqual(unused.map(e => e.sel), [], 'named exceptions that no longer match a declaration (remove them):\n' + unused.map(e => e.sel).join('\n'));
  /* every ramp reference names a declared step */
  for (const d of declared) { const m = /var\(--gv-fs-(\d+)\)/.exec(d.value); if (m) assert.ok(FS_STEPS.includes(Number(m[1])), `:${d.line} uses --gv-fs-${m[1]}, which is not a step`); }
});

check('nothing under 12px', () => {
  const small = [];
  for (const d of declared) {
    if (ALLOWED_UNDER_12.has(d.raw) || ALLOWED_UNDER_12.has(poster(d.raw))) continue;
    let px;
    try { px = cx.pxOf(d.value, 390); } catch (e) { if (/^(inherit|[\d.]+em)$/.test(d.value)) continue; if (/min\(|calc\(/.test(d.value)) { const m = /(\d+(?:\.\d+)?)px/g; let low = Infinity, x; while ((x = m.exec(d.value))) low = Math.min(low, Number(x[1])); px = low; } else throw e; }
    if (px < 12) small.push(`:${d.line} ${d.raw} { font-size: ${d.value} } is ${px}px`);
  }
  assert.deepStrictEqual(small, [], 'font sizes under 12px (the floor):\n' + small.join('\n'));
});

/* ---------- the gutter ---------- */

check('narrow gutter is 16', () => {
  for (const narrow of [true, false]) {
    const chain = cx.appChain({ theme: 'dark', skin: 'apex', narrow });
    const g = cx.computed(chain, '--gv-page-gutter', rules);
    assert.ok(g, 'no --gv-page-gutter');
    assert.strictEqual(cx.pxOf(g.value), 16, `${narrow ? 'narrow' : 'wide'} pane gutter (rule :${g.rule.line} ${g.rule.selector})`);
  }
});

/* ---------- the chrome ---------- */

/* What a declaration resolves to for one element, through the cascade, with the size tokens substituted. */
const px = (chain, prop) => {
  const f = cx.computed(chain, prop, rules);
  assert.ok(f, `no ${prop} reaches ${chain.map(e => e.tag).join(' > ')}`);
  if (f.value.trim() === '0') return 0;
  return cx.pxOf(f.value, 390, { chain: f.chain, rules });
};

check('title block is 112px on a narrow pane', () => {
  for (const skin of ['apex', 'lockin']) {
    const o = { theme: 'dark', skin, accent: 'lime', narrow: true };
    /* the app header: 56px, one row */
    const head = cx.chainOf(['body.theme-dark', 'div.workspace-leaf-content', 'div.view-content.gv-app.gv-skin-' + skin + '.gv-accent-lime.gv-narrow', 'div.gv-head']);
    assert.strictEqual(px(head, 'height'), 56, skin + ': the app header is 56px tall');
    /* the title block, on a page that has a control row under the title: padding + the title line + the gap + one 44px
       control row + padding = 112. A toolbar that is only a title (the setup and voice screens) is the 56px of
       its first row: the block is a stack, not a fixed box, so nothing is padded out with air. */
    const bar = cx.appChain(o, 'div.gv-toolbar');
    const title = cx.appChain(o, 'div.gv-toolbar', 'h2.gv-toolbar-title');
    assert.strictEqual(px(title, 'font-size'), 44, skin + ': the page title is 44px');
    const line = px(title, 'line-height');
    assert.strictEqual(line, 44, skin + ': the title line is 44px, so one line is 44px tall');
    const top = px(bar, 'padding-top'), bottom = px(bar, 'padding-bottom'), gap = px(bar, 'row-gap');
    const control = px(cx.appChain(o, 'div.gv-toolbar', 'button.gv-btn'), 'min-height');
    assert.strictEqual(control, 44, skin + ': the control row is a 44px tap target');
    assert.strictEqual(top + line + gap + control + bottom, 112, `${skin}: ${top} + ${line} + ${gap} + ${control} + ${bottom} must be 112`);
    assert.strictEqual(px(bar, 'margin-top'), 0, skin + ': no margin above the block (the header is the only thing over it)');
    assert.strictEqual(px(bar, 'margin-bottom'), 12, skin + ': the 12px gap to the next block sits outside the 112');
    /* nothing between the block and the content */
    assert.strictEqual(px(cx.appChain(o), 'padding-top'), 0, skin + ': the page has no top padding under the block (4px before)');
    /* the title is one line: it ellipsises instead of wrapping */
    const wrap = cx.computed(title, 'white-space', rules), ell = cx.computed(title, 'text-overflow', rules);
    assert.ok(wrap && wrap.value === 'nowrap' && ell && ell.value === 'ellipsis', skin + ': the title is nowrap + ellipsis, one line');
    assert.strictEqual(px(head, 'height') + top + line + gap + control + bottom, 168, skin + ': the header plus the block is 168px above the first control (it was 255)');
  }
});

check('tab label is 13px and six tabs fit 375', () => {
  for (const skin of ['apex', 'lockin', 'floor', 'editorial', 'calm']) {
    const chain = cx.appChain({ theme: 'dark', skin, accent: 'lime', narrow: true }, 'nav.gv-nav', 'button.gv-nav-btn', 'span.gv-nav-label');
    /* Calm's label is a sans face, ~0.5em a character: "Exercises" at 13px is 63px in a 61px tab at 375 and ellipsised
       ("Exerci..."), so Calm's tab label is the 12px floor. Every condensed skin is 13. */
    assert.strictEqual(px(chain, 'font-size'), skin === 'calm' ? 12 : 13, skin + ': the tab label in a narrow pane');
  }
  /* six tabs share the bar: 375 wide, 4px of padding each side, tabs of equal width and no wrapping. The widest word is
     EXERCISES (9 characters). The condensed display face measures 0.42em a glyph (58.7px for 9 at 13px with 0.08em
     tracking, measured in Chromium with the embedded Barlow Condensed, see design/refine-2026-12/01-foundations.html),
     so the model is characters * (0.42 + tracking) * size. The harness checks the real thing; this stops a bigger
     label or a wider tracking from going in unnoticed. */
  const o = { theme: 'dark', skin: 'apex', accent: 'lime', narrow: true };
  const label = cx.appChain(o, 'nav.gv-nav', 'button.gv-nav-btn', 'span.gv-nav-label');
  const size = px(label, 'font-size');
  const trackEm = parseFloat(cx.computed(label, 'letter-spacing', rules).value);
  assert.ok(trackEm <= 0.08, 'tab tracking is at most 0.08em (it was ' + trackEm + ')');
  const word = 9 * (0.42 + trackEm) * size;
  const tab = (375 - 8) / 6;
  assert.ok(word <= tab - 2, `EXERCISES is ~${word.toFixed(1)}px in a ${tab.toFixed(1)}px tab: it must leave 2px`);
  assert.strictEqual(cx.computed(cx.appChain(o, 'nav.gv-nav', 'button.gv-nav-btn'), 'min-width', rules).value, '0', 'a tab may shrink below its label width (equal tabs), it never widens the bar');
  /* at 360 and below the label drops to 12px: a media rule, which the cascade engine skips, so read it from the raw rules */
  const small = rules.filter(r => r.media && /max-width:\s*360px/.test(r.media) && /gv-nav-label|gv-nav-btn/.test(r.selector) && r.decls.some(d => d.prop === 'font-size'));
  assert.ok(small.length > 0, 'a @media (max-width: 360px) rule drops the tab label to 12px');
  for (const r of small) assert.strictEqual(r.decls.find(d => d.prop === 'font-size').value, 'var(--gv-fs-12)', r.selector);
  assert.ok(9 * (0.42 + trackEm) * 12 <= (320 - 8) / 6 - 2, 'at 12px EXERCISES fits a 320px phone too');
});

/* ---------- the workout screens (refinement L2, 8 Dec 2026; lines added, none changed) ---------- */

check('workout screens: the lines read mid-set are the 15 token or larger, the clock and the position line the 17', () => {
  const phone = { theme: 'dark', skin: 'calm', narrow: true, host: ['is-phone', 'is-mobile'] };
  const SES = ['div.gv-session-page'];
  const at = (inner, want) => {
    for (const skin of ['calm', 'floor', 'editorial']) {
      const chain = cx.appChain(Object.assign({}, phone, { skin }), ...SES, ...inner);
      assert.ok(px(chain, 'font-size') >= want, `${skin}: ${inner[inner.length - 1]} is ${px(chain, 'font-size')}px, wanted ${want}+`);
    }
  };
  at(['div.gv-session-top', 'div.gv-session-top-row', 'div.gv-session-top-extra', 'div.gv-session-ord'], 15);
  at(['div.gv-session-exblock', 'div.gv-session-exhead', 'div.gv-session-target'], 15);
  at(['div.gv-session-exblock', 'dl.gv-recap.gv-session-recap', 'div.gv-recap-line', 'dt'], 15);
  at(['div.gv-session-exblock', 'dl.gv-recap.gv-session-recap', 'div.gv-recap-line', 'dd'], 15);
  at(['div.gv-session-body', 'div.gv-session-rcbar', 'div.gv-session-actions', 'button.gv-btn.gv-btn-ghost.gv-btn-small.gv-session-skip.gv-session-act'], 15);
  at(['div.gv-session-top', 'div.gv-session-top-row', 'div.gv-timed-clock'], 17);
  at(['div.gv-session-exblock.gv-timed-exblock', 'div.gv-session-exhead', 'p.gv-timed-pos'], 17);
  const setup = cx.appChain(Object.assign({}, phone), 'div.gv-guidesetup', 'div.gv-setup-bar', 'p.gv-setup-preview');
  assert.ok(px(setup, 'font-size') >= 15, 'the setup estimate is at least 15px');
  const rest = cx.appChain(Object.assign({}, phone), 'div.gv-guidesetup', 'div.gv-card-list', 'div.gv-card.gv-optrow.gv-rest-row', 'div.gv-rest-stepper', 'div.gv-rest-value');
  assert.strictEqual(px(rest, 'font-size'), 17, 'the rest figure is the 17 token');
});

if (failed) { console.error(`\n${failed} check(s) failed`); process.exit(1); }
console.log('type scale OK');
