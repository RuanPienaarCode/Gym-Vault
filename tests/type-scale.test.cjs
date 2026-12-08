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

   The numbers are computed through tests/css-cascade.js (specificity + source order over the real stylesheet), not
   read off one rule. The browser harness (_preview/review-run.mjs) is the oracle for what is actually laid out. */
const assert = require('node:assert');
const cx = require('./css-cascade.js');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

const rules = cx.load();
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

if (failed) { console.error(`\n${failed} check(s) failed`); process.exit(1); }
console.log('type scale OK');
