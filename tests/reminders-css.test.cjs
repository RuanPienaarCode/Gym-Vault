'use strict';
/* THE REMINDERS BLOCK OF THE STYLESHEET (refinement 5c, Dec 2026).

   Four lanes add a block each to the end of src/styles.css at the same time, so this lane's block has to be
   self-contained and use only its own class prefix (a rule on a shared class alone, `.gv-card …`, restyles other lanes' work).

     C1  the block starts with the banner, ends the file, has every `{` closed, and a blank line before it.
     C2  every selector in it names a gv-rem- class (none is only a shared class).
     C3  no colour literal, no glow (no blur shadow), no :focus-visible, no color-mix, no !important.
     C4  the time field types at 16px and is 44px tall; the weekday buttons, the stepper and the nudge buttons have a 44px box
         (tap-targets.test.cjs pins the outcome per skin; this pins the declaration).
     C5  Calm is sentence case: its label, "On" and buttons turn uppercase and letter-spacing off.
     C6  the nudge card does not reorder Today: it sets no `order`, no position, no float.
     C7  "Use my plan's days" reads at 4.5:1 on its card in every style and colour, light and dark (Floor and
         Editorial kept the light green in the dark: 2.5:1, 23 Dec 2026). */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const cx = require('./css-cascade');
const { SKINS, ACCENTS, CALM_PALETTES } = require('../src/constants');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

const css = fs.readFileSync(process.env.GV_STYLES_CSS || path.join(__dirname, '..', 'src', 'styles.css'), 'utf8');
const BANNER = '/* ===== REFINE 2026-12 · 5c REMINDERS =====';
const at = css.indexOf(BANNER);
/* the block runs to the next banner, or to the end of the file */
const rest = at < 0 ? '' : css.slice(at + BANNER.length);
const next = rest.search(/\/\* ===== /);
const block = at < 0 ? '' : css.slice(at, next < 0 ? css.length : at + BANNER.length + next);
const noComments = block.replace(/\/\*[\s\S]*?\*\//g, '');

/* rules as [selector text, body text] (the block has one @media; its inner rule is read too) */
const rules = [];
{
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(noComments))) rules.push([m[1].trim(), m[2]]);
}

check('C1 banner, own block, braces balanced, blank line before', () => {
  assert.ok(at > 0, 'the banner is missing');
  assert.strictEqual(css.slice(at - 2, at), '\n\n', 'a blank line before the banner');
  const open = (noComments.match(/\{/g) || []).length, close = (noComments.match(/\}/g) || []).length;
  assert.strictEqual(open, close, `braces: ${open} open, ${close} closed`);
  assert.ok(rules.length > 40, 'rules read: ' + rules.length);
});

check('C2 every selector names a gv-rem- class', () => {
  const bad = [];
  for (const [sel] of rules) {
    if (/^@media/.test(sel)) continue;
    for (const one of sel.split(',').map(x => x.trim()).filter(Boolean)) if (!/\.gv-rem-/.test(one)) bad.push(one);
  }
  assert.deepStrictEqual(bad, []);
});

check('C3 no colour literal, glow, :focus-visible, color-mix or !important', () => {
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(noComments), 'a hex colour');
  assert.ok(!/\b(rgb|rgba|hsl|hsla|oklch)\(/.test(noComments), 'a colour function');
  assert.ok(!/:focus-visible|color-mix\(|!important/.test(noComments));
  for (const [, body] of rules) {
    for (const sh of body.match(/box-shadow:[^;]*/g) || []) {
      /* a hard inset bar (no blur) is the only shadow this block draws */
      assert.ok(/^box-shadow:\s*(none|inset \d+px 0 0 var\([^)]*(\([^)]*\))?[^)]*\))$/.test(sh.trim()), 'a shadow that is not a flat bar: ' + sh);
    }
  }
});

const body = sel => {
  const hit = rules.filter(([s]) => s.split(',').map(x => x.trim()).includes(sel));
  assert.ok(hit.length, 'no rule for ' + sel);
  return hit.map(h => h[1]).join(';');
};

check('C4 sizes: 16px time field at 44px, 44px buttons', () => {
  const t = body('.gv-app .gv-rem-card input.gv-rem-time');
  assert.match(t, /font-size:\s*16px/);
  assert.match(t, /min-height:\s*44px/);
  assert.match(body('.gv-app .gv-chip.gv-rem-day'), /min-width:\s*44px/);
  assert.match(body('.gv-app .gv-chip.gv-rem-day'), /min-height:\s*44px/);
  assert.match(body('.gv-app .gv-icon-btn.gv-rem-step'), /width:\s*44px/);
  assert.match(body('.gv-app .gv-icon-btn.gv-rem-step'), /height:\s*44px/);
  assert.match(body('.gv-app .gv-icon-btn.gv-rem-nudge-x'), /width:\s*44px/);
  assert.match(body('.gv-app .gv-btn.gv-rem-nudge-start'), /min-height:\s*44px/);
  assert.match(body('.gv-app .gv-btn.gv-rem-add'), /min-height:\s*52px/);
  assert.match(body('.gv-app .gv-rem-plan'), /min-height:\s*44px/);
  /* every other font-size in the block is a ramp token */
  for (const [sel, b] of rules) for (const fs of b.match(/font-size:[^;]*/g) || []) {
    if (/input\.gv-rem-time$/.test(sel)) continue;
    assert.ok(/var\(--gv-fs-(12|13|15|17|20|24|32|44|72)\)/.test(fs), `${sel}: ${fs}`);
  }
});

check('C5 Calm: sentence case', () => {
  const label = body('.gv-app.gv-skin-calm .gv-rem-label');
  assert.match(label, /text-transform:\s*none/);
  assert.match(label, /letter-spacing:\s*0/);
  assert.match(body('.gv-app.gv-skin-calm .gv-btn.gv-rem-add'), /text-transform:\s*none/);
  assert.match(body('.gv-app.gv-skin-calm .gv-btn.gv-rem-add'), /letter-spacing:\s*0/);
  assert.match(body('.gv-app.gv-skin-calm .gv-btn.gv-rem-nudge-start'), /text-transform:\s*none/);
});

check('C6 the nudge card does not reorder Today', () => {
  for (const [sel, b] of rules) if (/gv-rem-nudge/.test(sel)) {
    assert.ok(!/\border:|position:\s*(absolute|fixed|sticky)|float:/.test(b), `${sel} reorders or removes the card from flow`);
  }
});

check('C7 the plan link reads in every style and colour, light and dark', () => {
  const sheet = cx.load(), bad = [];
  let n = 0;
  for (const [skin] of SKINS) {
    const accents = [...ACCENTS, ...(skin === 'calm' ? CALM_PALETTES.filter(p => p[0] !== 'accent') : [])];
    for (const [accent] of accents) for (const theme of ['dark', 'light']) {
      const chain = cx.appChain({ skin, accent, theme }, 'div.gv-card.gv-rem-card', 'button.gv-rem-plan.clickable-icon');
      const t = cx.textColor(chain, sheet), r = cx.ratio(t.fg, t.bg);
      n++;
      if (!(r >= 4.5)) bad.push(`${skin}/${accent} ${theme}: ${r.toFixed(2)}`);
    }
  }
  assert.strictEqual(n, 82, 'looks read');
  assert.deepStrictEqual(bad, []);
});

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('reminders-css: all checks passed');
