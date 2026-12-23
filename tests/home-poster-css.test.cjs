'use strict';
/* THE PHONE HOME'S STYLES (src/page-home.js; the PHONE HOME block of src/styles.css; design/11-home-poster-days.html).
   Read through the real cascade (tests/css-cascade.js), in both themes and every accent:
     C1  text on the bright poster, on the dark poster, on both buttons and below them passes WCAG AA
     C2  every control is 44px or taller, and the two big buttons fill the width
     C3  sentences are 17px, labels 15px or more, and neither is in capitals
     C4  the page has 20px of side room and the poster runs to both edges
     C5  the block only touches the phone home, and paints with tokens
     C6  the exercise list's "PB in reach" row does not get its old flood back */
const assert = require('node:assert');
const fs = require('node:fs');
const cx = require('./css-cascade');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};
const rules = cx.load();
const ACCENTS = ['lime', 'volt', 'blaze', 'electric', 'punch', 'olive'];
const chain = (o, ...inner) => cx.appChain({ theme: 'dark', skin: 'apex', narrow: true, ...o }, 'div.gv-home', ...inner);
const px = (c, prop) => { const f = cx.computed(c, prop, rules); return f ? cx.pxOf(f.value, 390, { chain: f.chain, rules }) : null; };
const val = (c, prop) => { const f = cx.computed(c, prop, rules); return f ? cx.resolveVars(f.chain, f.value, rules) : null; };

const BRIGHT = 'section.gv-home-poster.is-bright', DARK = 'section.gv-home-poster.is-dark.gv-hero-head';
const GO = 'button.gv-btn-go.gv-home-go', GHOST = 'button.gv-btn-hero-ghost.gv-home-ghost';
const ROW = ['details.gv-home-list', 'ul.gv-rx', 'li'];
const TEXT = [
  [BRIGHT, 'p.gv-home-date'], [BRIGHT, 'p.gv-home-lead'], [BRIGHT, 'p.gv-home-status'], [BRIGHT, 'h2.gv-display.gv-home-title.is-44'], [BRIGHT, GO],
  [DARK, GO],
  ['section.gv-home-block', 'p.gv-home-line'], ['section.gv-home-block', 'h3.gv-display.gv-home-name'], ['section.gv-home-block', GHOST],
  ['details.gv-home-list', 'summary.gv-home-list-label'], ROW, [...ROW, 'b'], ['details.gv-home-list', 'p.gv-home-notes'],
  ['div.gv-home-ways', 'button.gv-home-text'],
  ['div.gv-slot-level', 'div.gv-rw-level', 'div.gv-home-streak', 'b.gv-home-streak-num'], ['div.gv-slot-level', 'div.gv-rw-level', 'div.gv-home-streak', 'span.gv-home-streak-label'],
  ['section.gv-home-week', 'button.gv-home-plan'],
  ...['', '.today', '.done', '.today.done', '.rest'].flatMap(s => ['name', 'dot'].map(n => ['section.gv-home-week', 'div.gv-week', 'div.gv-day' + s, 'div.gv-day-' + n])),
];
const DARK_TEXT = [[DARK, 'p.gv-home-date'], [DARK, 'p.gv-home-lead'], [DARK, 'p.gv-home-status'], [DARK, 'h2.gv-display.gv-home-title.is-72'], [DARK, GHOST]];

check('C1 contrast, both themes, every accent', () => {
  const bad = [];
  let n = 0;
  const note = (r, min, o, inner) => { n++; if (r < min) bad.push(`${o.theme} ${o.accent} ${inner.join(' ')}: ${r.toFixed(2)} (needs ${min})`); };
  for (const theme of ['dark', 'light']) for (const accent of ACCENTS) {
    const o = { theme, accent };
    for (const inner of TEXT) { const t = cx.textColor(chain(o, ...inner), rules); note(cx.ratio(t.fg, t.bg), 4.5, o, inner); }
    /* the dark poster is a gradient: measured at both of its ends */
    const poster = chain(o, DARK);
    for (const end of ['--gv-apex-hero-hi', '--gv-apex-hero-lo']) {
      const bg = cx.parseColor(val(poster, end));
      assert.ok(bg && bg.a === 1, end + ' is not a flat colour');
      for (const inner of DARK_TEXT) note(cx.ratio(cx.parseColor(val(chain(o, ...inner), 'color')), bg), 4.5, o, inner);
      note(cx.ratio(cx.parseColor(val(chain(o, DARK, 'h2.gv-home-title', 'span.gv-home-out'), 'color')), bg), 3, o, ['outlined word']);
    }
  }
  assert.ok(n > 300, 'measured only ' + n);
  assert.deepStrictEqual(bad, []);
});

check('C2 controls are 44px or taller; the big buttons are full width', () => {
  for (const [inner, min] of [[[BRIGHT, GO], 60], [[DARK, GO], 60], [[DARK, GHOST], 48], [['section.gv-home-block', GHOST], 48], [['div.gv-home-ways', 'button.gv-home-text'], 44],
    [['section.gv-home-week', 'button.gv-home-plan'], 44], [['details.gv-home-list', 'summary.gv-home-list-label'], 44]]) {
    assert.ok(px(chain({}, ...inner), 'min-height') >= min, inner.join(' ') + ': ' + px(chain({}, ...inner), 'min-height'));
  }
  for (const inner of [[BRIGHT, GO], [DARK, GO], [DARK, GHOST], ['section.gv-home-block', GHOST]]) {
    const c = chain({}, ...inner);
    /* 6px each side is the slab's lean, so its painted corners land on the 20px margin */
    assert.strictEqual(val(c, 'width'), 'calc(100% - 12px)', inner.join(' '));
    assert.match(val(c, 'margin'), / 6px 0$/, inner.join(' '));
  }
});

check('C3 sentences 17px, labels 15px or more, no capitals', () => {
  const upper = c => { const f = cx.declarationsFor(c, ['text-transform'], rules)[0]; return !!f && f.decl.value === 'uppercase'; };
  for (const inner of [[BRIGHT, 'p.gv-home-lead'], [BRIGHT, 'p.gv-home-status'], [DARK, 'p.gv-home-status'], ROW, [...ROW, 'b'], ['details.gv-home-list', 'summary.gv-home-list-label'], ['details.gv-home-list', 'p.gv-home-notes'],
    ['div.gv-home-ways', 'button.gv-home-text'], ['section.gv-home-week', 'button.gv-home-plan'], ['p.gv-streak-risk'], ['span.gv-goal-mini-name']]) {
    assert.strictEqual(px(chain({}, ...inner), 'font-size'), 17, inner.join(' '));
    assert.ok(!upper(chain({}, ...inner)), 'capitals: ' + inner.join(' '));
  }
  for (const inner of [[BRIGHT, 'p.gv-home-date'], ['section.gv-home-block', 'p.gv-home-line'], ['span.gv-home-streak-label'], ['div.gv-rw-level', 'span.gv-rw-level-rank'], ['div.gv-rw-level', 'span.gv-rw-level-to'],
    ['div.gv-tile', 'div.gv-tile-label'], ['div.gv-week-progress-label'], ['div.gv-streak', 'div.gv-streak-label'], ['div.gv-rw-quest-kicker'], ['div.gv-microcopy']]) {
    assert.ok(px(chain({}, ...inner), 'font-size') >= 15, inner.join(' '));
    assert.ok(!upper(chain({}, ...inner)), 'capitals: ' + inner.join(' '));
  }
});

check('C4 20px of side room, the poster to both edges', () => {
  const page = cx.computed(cx.appChain({ theme: 'dark', skin: 'apex', narrow: true }), '--gv-page-gutter', rules);
  assert.strictEqual(cx.pxOf(page.value, 390) + px(chain({}), '--gv-sp-4'), 20);
  assert.strictEqual(cx.computed(chain({}), 'margin', rules).value, '0 var(--gv-sp-4)');
  assert.strictEqual(cx.computed(chain({}, BRIGHT), 'margin', rules).value, '0 calc(-1 * var(--gv-home-side))');
});

check('C5 its own block: only .gv-home, tokens only', () => {
  const css = fs.readFileSync(process.env.GV_STYLES_CSS || cx.SRC_CSS, 'utf8');
  const at = css.indexOf('/* ===== PHONE HOME');
  assert.ok(at > 0, 'the banner is missing');
  const rest = css.slice(at + 10), stop = rest.search(/\/\* ===== /);
  const block = rest.slice(0, stop < 0 ? undefined : stop).replace(/^[\s\S]*?\*\//, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const bad = [];
  for (const m of block.matchAll(/([^{}]+)\{/g)) { const s = m[1].trim(); if (!s.startsWith('@')) for (const one of s.split(',')) if (!/\.gv-home/.test(one)) bad.push(one.trim()); }
  assert.deepStrictEqual(bad, []);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|\b(rgb|hsl)a?\(|!important|clip-path/.test(block));
});

check('C6 a row with a PB in reach is a plain row', () => {
  const c = chain({}, 'details.gv-home-list', 'ul.gv-rx', 'li.gv-rx-reach');
  assert.strictEqual(val(c, 'background'), 'transparent');
  assert.strictEqual(px(c, 'font-size'), 17);
});

if (failed) { console.error(`home-poster-css: ${failed} check(s) failed`); process.exit(1); }
console.log('home-poster-css: all checks passed');
