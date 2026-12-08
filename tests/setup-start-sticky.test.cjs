'use strict';
/* START IS ALWAYS WHOLE AND ONE TAP AWAY ON THE SETUP SCREEN.

   25 Nov 2026 (Ruan, iPhone 11: "start button still bit off screen"): on a narrow pane with the bottom tab bar the setup
   screen's Start slab stuck to the bottom of the scroll area (position: sticky, bottom: -24px, the page ground behind it), so it
   was never half under the tab bar.

   REFINEMENT L2 (8 Dec 2026) replaced the sticky slab with a PINNED BAR on every skin and width (tests/session-setup-bar.test.cjs
   pins its declarations; tests/session-setup-chrome.test.cjs the hidden tab bar). The point of this guard is unchanged (Start is
   whole, has the page ground behind it and cannot be trapped by an ancestor), so it now pins the new mechanism:

     old  .gv-app.gv-skin-poster.gv-narrow .gv-guidesetup .gv-setup-start { position: sticky; bottom: -24px; background-image: ... var(--gv-bg) }
     new  .gv-app.gv-has-bar .gv-setup-bar { position: absolute; bottom: 0; background-color: var(--gv-bg) }

   An absolutely positioned bar is placed against the nearest ancestor that is a containing block. It must be the app root (which
   `.gv-has-bar` makes relative) and no element between the bar and the root may become one, or the bar would scroll with the page
   or be clipped by it: no ancestor may scroll or clip (kept from the sticky guard), and none may declare position, transform, filter,
   contain, will-change or perspective. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const css = fs.readFileSync(process.env.GV_STYLES_CSS || path.join(__dirname, '..', 'src', 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sels: m[1].split(',').map(s => s.trim()), body: m[2] }));

const SEL = '.gv-app.gv-has-bar .gv-setup-bar';
const bar = rules.find(r => r.sels.includes(SEL));
assert.ok(bar, 'the setup bar needs its pinned rule');
assert.match(bar.body, /position:\s*absolute/, 'it is pinned (taken out of the page)');
assert.match(bar.body, /bottom:\s*0\s*;/, 'to the bottom of the app root');
assert.match(bar.body, /background-color:\s*var\(--gv-bg\)/, 'it needs the page ground behind it so scrolled content does not show through');
const root = rules.find(r => r.sels.includes('.gv-app.gv-has-bar'));
assert.ok(root && /position:\s*relative/.test(root.body), 'the app root is the containing block while the bar is up');

/* nothing between the bar and the root becomes a containing block or a clip */
const BETWEEN = /(^|[\s>])(\.gv-page|main\.gv-page|\.gv-guidesetup)$/;
const TRAP = /(^|;|\s)(position|transform|filter|contain|will-change|perspective|backdrop-filter)\s*:\s*(?!none\b|static\b|auto\b)/;
for (const r of rules) {
  for (const s of r.sels) {
    if (!BETWEEN.test(s.replace(/::?[a-z-]+(\([^)]*\))?$/, ''))) continue;
    assert.ok(!TRAP.test(r.body), `\`${s}\` makes a containing block between the bar and the app root: ${r.body.trim()}`);
    if (/\.gv-guidesetup\s*$/.test(s)) assert.ok(!/overflow(-y)?:\s*(auto|scroll|hidden)/.test(r.body), '.gv-guidesetup must not clip or scroll, or the bar is clipped with it');
  }
}
console.log('setup start sticky OK (the pinned bar: absolute against the app root, no containing block between)');
