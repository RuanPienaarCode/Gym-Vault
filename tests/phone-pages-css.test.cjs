'use strict';
/* THE ROOMY PHONE SCREENS' STYLES (the PHONE PAGES block of src/styles.css; src/phone-ui.js; design/12-roomy-screens.html).
   Read through the real cascade (tests/css-cascade.js), in both themes and every accent:
     P1  every line of text passes WCAG AA (4.5), every icon and switch 3
     P2  every control is 44px or taller
     P3  sentences are 17px, small lines 15px or more, and neither is in capitals
     P4  the block only touches these screens, and paints with tokens */
const assert = require('node:assert');
const fs = require('node:fs');
const cx = require('./css-cascade');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};
const rules = cx.load();
const ACCENTS = ['lime', 'volt', 'blaze', 'electric', 'punch', 'olive'];
const chain = (o, room, ...inner) => cx.appChain({ theme: 'dark', skin: 'apex', narrow: true, ...o }, 'div.gv-home.gv-room' + room, ...inner);
const px = (c, prop) => { const f = cx.computed(c, prop, rules); return f ? cx.pxOf(f.value, 390, { chain: f.chain, rules }) : null; };
const val = (c, prop) => { const f = cx.computed(c, prop, rules); return f ? cx.resolveVars(f.chain, f.value, rules) : null; };

const SETUP = '.gv-guidesetup.gv-room-setup', ROW = 'div.gv-room-row', GOAL = 'div.gv-room-goal', BRIGHT = 'section.gv-home-poster.is-bright.gv-room-card';
const CARD = 'div.gv-card.gv-plan-card', BAR = 'div.gv-setup-bar', TOGGLE = 'div.gv-room-row.gv-room-toggle';
/* one plan's page: a day, its panel, an exercise in it */
const PLAN = '.gv-plan-page.gv-room-plan', HEAD = ['ol.gv-plan-timeline', 'li.gv-plan-row.open', 'button.gv-plan-rowhead', 'span.gv-plan-rowmain'];
const DAY = ['ol.gv-plan-timeline', 'li.gv-plan-row.open', 'div.gv-plan-daypanel', 'div.gv-plan-daybody'], EXM = [...DAY, 'div.gv-day-items', 'button.gv-day-item.gv-day-item-link.gv-plan-ex', 'span.gv-plan-ex-main'];
const EDIT = ['div.gv-card.gv-day-card'], EDITROW = [...EDIT, 'div.gv-day-items', 'div.gv-day-item.gv-edititem'];
const SENTENCES = [
  [PLAN, ...HEAD, 'span.gv-plan-rowsub'], [PLAN, ...DAY, 'div.gv-prose.gv-day-note'], [PLAN, ...DAY, 'button.gv-home-text'], [PLAN, ...DAY, 'div.gv-room-adds', 'button.gv-home-text'],
  [PLAN, ...EXM, 'span.gv-day-item-name'], [PLAN, ...EXM, 'span.gv-room-dose-note'], [PLAN, ...EDIT, 'div.gv-day-sub'], [PLAN, ...EDITROW, 'div.gv-edititem-name'],
  ['', 'p.gv-room-lead'], ['', ROW, 'div.gv-room-row-text', 'p.gv-room-row-sub'], ['', 'div.gv-empty-line'],
  ['', BRIGHT, 'button.gv-home-text'], ['', BRIGHT, 'button.gv-home-text.gv-room-planlink'],
  ['', GOAL, 'p.gv-room-goal-line'], ['', GOAL, 'p.gv-room-goal-nums'], ['', GOAL, 'div.gv-room-goal-acts', 'button.gv-home-text'],
  ['', 'details.gv-plan-help', 'summary'], ['', 'details.gv-plan-help', 'p'], ['', 'details.gv-plan-filters', 'summary'], ['', CARD, 'div.gv-plan-meta'],
  ['', 'div.gv-set-row'], [SETUP, TOGGLE, 'p.gv-room-opt-name'], [SETUP, 'button.gv-room-row.gv-room-timing', 'span.gv-room-row-sub'],
  [SETUP, 'div.gv-setup-dial', 'div.gv-dial-note'], [SETUP, 'div.gv-setup-dial', 'div.gv-dial-unit'], [SETUP, BAR, 'p.gv-setup-preview'],
  [SETUP, 'div.gv-card.gv-optrow', 'div.gv-optrow-name'], [SETUP, 'div.gv-setup-kit-none'],
];
const SMALL = [
  [PLAN, ...EXM, 'span.gv-plan-ex-sub'], [PLAN, ...EXM, 'span.gv-day-item-nonote'],
  ['', 'h3.gv-room-label'], ['', 'div.gv-room-date'], ['', CARD, 'span.gv-plan-paused'], ['', 'span.gv-facet-label'],
  [SETUP, 'p.gv-home-line'], [SETUP, TOGGLE, 'span.gv-room-onoff'], [SETUP, TOGGLE + '.is-on', 'span.gv-room-onoff'], [SETUP, 'div.gv-setup-kit', 'div.gv-kicker'],
];
const ICONS = [['', ROW, 'button.gv-icon-btn.gv-room-slab'], [SETUP, 'button.gv-icon-btn.gv-room-slab'], [SETUP, 'div.gv-setup-dial', 'button.gv-dial-step'], ['', ROW, 'span.gv-ico.gv-room-chev']];
const TEXT = [...SENTENCES, ...SMALL,
  [PLAN, ...HEAD, 'span.gv-plan-rowname'], [PLAN, ...HEAD, 'span.gv-plan-rowsub', 'span.gv-room-next'], [PLAN, ...EXM, 'span.gv-day-item-rx.gv-plan-dose'], [PLAN, ...DAY, 'button.gv-btn-go.gv-home-go'],
  [PLAN + '.has-open', 'div.gv-plan-bar', 'button.gv-btn.gv-plan-barstart'],
  ['', 'h2.gv-display.gv-room-title'], ['', ROW, 'div.gv-display.gv-room-row-name'],
  ['', BRIGHT, 'button.gv-btn-go.gv-home-go'], ['', 'div.gv-room-pair', 'button.gv-btn-go.gv-home-go'], ['', 'div.gv-room-pair', 'button.gv-btn-hero-ghost.gv-home-ghost'],
  ['', 'div.gv-room-streak', 'b.gv-room-streak-num'], ['', GOAL, 'div.gv-display.gv-room-goal-name'], ['', GOAL, 'p.gv-room-goal-nums', 'b'], ['', GOAL, 'p.gv-room-goal-line.is-over'],
  ['', CARD, 'span.gv-badge.gv-plan-tag'], ['', CARD, 'span.gv-plan-cell.on'], ['', CARD, 'span.gv-plan-cell'],
  [SETUP, 'div.gv-segmented.gv-guide-seg', 'button.gv-segmented-btn.on'], [SETUP, 'div.gv-segmented.gv-guide-seg', 'button.gv-segmented-btn'],
  [SETUP, 'div.gv-segmented.gv-tm-by', 'button.gv-segmented-btn.gv-tm-by-btn.on'], [SETUP, 'div.gv-setup-dial', 'div.gv-dial-value'],
  [SETUP, 'div.gv-setup-dial', 'div.gv-dial-value.word'], [SETUP, BAR, 'button.gv-btn-go'],
];

check('P1 contrast, both themes, every accent', () => {
  const bad = [];
  let n = 0;
  for (const theme of ['dark', 'light']) for (const accent of ACCENTS) {
    for (const [list, min] of [[TEXT, 4.5], [ICONS, 3]]) for (const [room, ...inner] of list) {
      const t = cx.textColor(chain({ theme, accent }, room, ...inner), rules), r = cx.ratio(t.fg, t.bg);
      n++;
      if (!(r >= min)) bad.push(`${theme} ${accent} ${room} ${inner.join(' ')}: ${r.toFixed(2)} (needs ${min})`);
    }
    /* the switch: its edge against the page, its knob against its track */
    const page = chain({ theme, accent }, SETUP), color = v => cx.parseColor(val(page, v));
    for (const [a, b, what] of [['--gv-ink-dim', '--gv-bg', 'an off switch'], ['--gv-accent-line', '--gv-bg', 'an on switch\'s edge'], ['--gv-ink-fixed', '--gv-lime', 'an on switch\'s knob']]) {
      const r = cx.ratio(color(a), color(b));
      n++;
      if (!(r >= 3)) bad.push(`${theme} ${accent} ${what}: ${r.toFixed(2)} (needs 3)`);
    }
  }
  assert.ok(n > 400, 'measured only ' + n);
  assert.deepStrictEqual(bad, []);
});

check('P2 controls are 44px or taller', () => {
  for (const [room, ...inner] of [['', 'div.gv-room-pair', 'button.gv-btn-go.gv-home-go'], ['', 'div.gv-room-pair', 'button.gv-btn-hero-ghost.gv-home-ghost'], ['', GOAL, 'button.gv-home-text'],
    ['', BRIGHT, 'button.gv-home-text'], ['', 'div.gv-room-find', 'input.gv-search'], ['', ROW, 'button.gv-icon-btn.gv-room-slab'], ['', 'details.gv-plan-help', 'summary'], ['', 'details.gv-plan-filters', 'summary'],
    ['', 'div.gv-chips.gv-facet', 'button.gv-chip'], [SETUP, 'button.gv-icon-btn.gv-room-slab'], [SETUP, 'div.gv-segmented.gv-guide-seg', 'button.gv-segmented-btn'],
    [SETUP, 'div.gv-segmented.gv-tm-by', 'button.gv-segmented-btn.gv-tm-by-btn'], [SETUP, 'button.gv-btn.gv-btn-ghost.gv-btn-small.gv-setsall-reset'], [SETUP, BAR, 'button.gv-btn-go']]) {
    const h = px(chain({}, room, ...inner), 'min-height');
    assert.ok(h >= 44, inner.join(' ') + ': ' + h);
  }
  for (const inner of [HEAD.slice(0, 3), [...DAY, 'button.gv-home-text'], [...DAY, 'div.gv-room-adds', 'button.gv-home-text'], [...EDITROW, 'div.gv-edititem-actions', 'button.gv-icon-btn.gv-icon-btn-small']]) {
    const h = px(chain({}, PLAN, ...inner), 'min-height');
    assert.ok(h >= 44, inner.join(' ') + ': ' + h);
  }
  assert.strictEqual(px(chain({}, SETUP, 'div.gv-setup-dial', 'button.gv-dial-step'), 'height'), 76);
  assert.strictEqual(px(chain({}, SETUP, 'div.gv-setup-dial', 'input.gv-dial-range'), 'height'), 44);
});

check('P3 sentences 17px, small lines 15px or more, no capitals', () => {
  const upper = c => { const f = cx.computed(c, 'text-transform', rules); return !!f && f.value === 'uppercase'; };
  for (const [list, ok] of [[SENTENCES, v => v === 17], [SMALL, v => v >= 15]]) for (const [room, ...inner] of list) {
    const c = chain({}, room, ...inner), own = cx.computed(c, 'font-size', rules);
    assert.ok(ok(cx.pxOf(own.value, 390, { chain: own.chain, rules })), inner.join(' ') + ': ' + own.value);
    assert.ok(!upper(c), 'capitals: ' + inner.join(' '));
  }
});

check('P4 its own block: only these screens, tokens only', () => {
  const css = fs.readFileSync(process.env.GV_STYLES_CSS || cx.SRC_CSS, 'utf8');
  const at = css.indexOf('/* ===== PHONE PAGES');
  assert.ok(at > 0, 'the banner is missing');
  const rest = css.slice(at + 10), stop = rest.search(/\/\* ===== /);
  const block = rest.slice(0, stop < 0 ? undefined : stop).replace(/^[\s\S]*?\*\//, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const bad = [];
  for (const m of block.matchAll(/([^{}]+)\{/g)) { const s = m[1].trim(); if (!s.startsWith('@')) for (const one of s.split(',')) if (!/\.gv-(room|pick)/.test(one)) bad.push(one.trim()); }
  assert.deepStrictEqual(bad, []);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|\b(rgb|hsl)a?\(|!important|clip-path/.test(block));
});

check('P5 a long dose wraps and never squeezes the name, in every look', () => {
  for (const skin of ['apex', 'floor', 'lockin', 'editorial', 'calm']) {
    const at = (...inner) => { const c = cx.appChain({ theme: 'dark', skin, narrow: true }, ...inner); return p => (cx.computed(c, p, rules) || {}).value; };
    const LONG = 'div.gv-day-item.gv-plan-ex.is-long';
    assert.strictEqual(at(LONG)('flex-wrap'), 'wrap', skin);
    assert.strictEqual(at(LONG, 'div.gv-plan-ex-main')('min-width'), 'auto', skin);
    const dose = at(LONG, 'span.gv-day-item-rx.gv-plan-dose');
    assert.deepStrictEqual([dose('white-space'), dose('max-width')], ['normal', '100%'], skin);
    assert.strictEqual(at('ul.gv-rx', 'li')('flex-wrap'), 'wrap', skin);
    assert.notStrictEqual(at('ul.gv-rx', 'li', 'b')('white-space'), 'nowrap', skin);
  }
});

if (failed) { console.error(`phone-pages-css: ${failed} check(s) failed`); process.exit(1); }
console.log('phone-pages-css: all checks passed');
