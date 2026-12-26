'use strict';
/* FLOOR AND EDITORIAL PART WAYS ("A, Flood against hairline", Ruan's pick, 24 Dec 2026), plus four faults
   fixed in the same build. Asked of the cascade (tests/css-cascade.js): what an element actually gets.

   FAULTS
     F1  History grid: a trained day is the accent in every style, in dark too
     F2  a plan's page: a long day name wraps inside its column and never runs under "Up next"
     F3  Editorial's Today title does not overlap itself when it wraps
     F4  no speed stripes behind the small text on Floor's Today panel
   LOOK
     L1  Floor: the header and the tab bar are one solid accent band, with a clear active tab
     L2  Floor: the Today panel is dark, so the band is the only flood
     L3  Floor: rows are separate blocks with an accent edge
     L4  Editorial: no boxes, a heavy rule above each list, plain numbers, an underlined tab
     L5  the focus outline holds 3:1 on the band and is not cut off by the scrolling tab bar
     L6  Apex, Lock In and Calm get none of it
     L7  a control's edge holds 3:1 on the page and on a block
     L8  text on the band under the pointer, and today's row in Running, hold 4.5:1
     L9  the focus outline holds 3:1 inside Floor's dark blocks, and on setup's pinned bar, which is pale
     L10 the log date's picker icon suits the bar it sits on
     L11 the newest record and a finished run day stay tinted, and read
     L12 Editorial's bigger title leaves Goals and Running their buttons on the title's row, down to 375px */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const cx = require('./css-cascade.js');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0]); }
};
const rules = cx.load().filter(r => !/[+~]/.test(r.selector.replace(/\[[^\]]*\]/g, '')));
const SKINS = ['floor', 'editorial', 'apex', 'lockin', 'calm'];
const OTHERS = ['apex', 'lockin', 'calm'];
const THEMES = ['dark', 'light'];
const ACCENTS = ['lime', 'volt', 'blaze', 'electric', 'punch', 'olive'];
const ctx = (skin, theme, accent) => ({ skin, theme, accent: accent || 'lime' });
/* The header and the tab bar are siblings of the page, not inside it. */
const rootChain = (o, ...inner) => { const c = cx.appChain(o); return c.slice(0, c.length - 1).concat(cx.chainOf(inner)); };
const get = (chain, ...props) => {
  const hit = cx.declarationsFor(chain, props, rules)[0];
  return hit ? cx.resolveVars(chain, hit.decl.value, rules).trim() : undefined;
};
const token = (chain, name) => cx.parseColor(cx.resolveVars(chain, `var(${name})`, rules));
const bg = chain => cx.paintedBackground(chain, rules).colour;
const same = (a, b, msg) => assert.strictEqual(cx.hex(a), cx.hex(b), msg);
const each = fn => { for (const t of THEMES) for (const a of ACCENTS) fn(t, a, `${t}/${a}`); };

/* ---------- the four faults ---------- */
for (const skin of SKINS) check(`F1 ${skin}: a trained day is the accent, a future day is clear, in both themes`, () => {
  for (const t of THEMES) {
    const at = cls => rootChain(ctx(skin, t), 'main.gv-page', 'div.gv-heat-wrap', 'div.gv-heat', 'div.gv-heat-col', 'div.gv-heat-cell' + cls);
    same(bg(at('.on')), token(at('.on'), '--gv-lime'), `${t}: a trained day is ${cx.hex(bg(at('.on')))}, not the accent`);
    assert.notStrictEqual(cx.hex(bg(at(''))), cx.hex(bg(at('.on'))), `${t}: a rest day looks trained`);
    if (OTHERS.slice(0, 2).includes(skin)) continue; /* the poster styles draw their own future cell */
    assert.strictEqual(get(at('.future'), 'background', 'background-color'), 'transparent', `${t}: a future day is filled`);
  }
});
for (const skin of SKINS) check(`F2 ${skin}: a day name on a plan's page may wrap (a host button is one unbroken line)`, () => {
  const c = cx.appChain(ctx(skin, 'dark'), 'div.gv-plan-page', 'div.gv-plan-timeline', 'div.gv-plan-row.next', 'button.gv-plan-rowhead', 'span.gv-plan-rowmain', 'span.gv-plan-rowname');
  assert.strictEqual(get(c, 'white-space'), 'normal', 'the name inherits the button\'s nowrap and runs under the badge');
  assert.ok(/^(break-word|anywhere)$/.test(get(c, 'overflow-wrap') || ''), 'one very long word still runs out');
  assert.strictEqual(get(c, 'text-align'), 'left');
});
check('F3 editorial: the Today title\'s lines are at least as tall as its letters', () => {
  const c = cx.appChain(ctx('editorial', 'dark'), 'div.gv-hero.gv-hero-today', 'h2.gv-display.gv-hero-title');
  const lh = Number(get(c, 'line-height'));
  assert.ok(lh >= 1, `line-height ${lh}: Anton's capitals and its highlighter band overlap the line above`);
});
check('F4 floor: no stripes run behind the small text on the Today panel', () => {
  for (const t of THEMES) assert.strictEqual(get(cx.appChain(ctx('floor', t), 'div.gv-hero-action', 'div.gv-speed'), 'display'), 'none', t);
});

/* ---------- the look ---------- */
check('L1 floor: header and tab bar are the solid accent, and everything on them reads', () => each((t, a, id) => {
  const o = ctx('floor', t, a);
  const probe = (label, need, ...inner) => {
    const c = rootChain(o, ...inner), b = bg(c), f = cx.parseColor(cx.resolveVars(c, cx.computed(c, 'color', rules).value, rules));
    const r = cx.ratio(f, b); assert.ok(r >= need, `${id} ${label}: ${cx.hex(f)} on ${cx.hex(b)} is ${r.toFixed(2)}:1`);
  };
  for (const bar of ['div.gv-head', 'nav.gv-nav']) { const c = rootChain(o, bar); same(bg(c), token(c, '--gv-lime'), `${id} ${bar} is ${cx.hex(bg(c))}`); }
  probe('wordmark', 4.5, 'div.gv-head', 'div.gv-logo', 'span.gv-logo-text');
  probe('logo', 3, 'div.gv-head', 'div.gv-logo', 'span.gv-ico');
  for (const st of ['', ':hover', '.on', '.on:hover']) {
    probe(`head button${st}`, 4.5, 'div.gv-head', 'div.gv-head-actions', 'button.gv-head-btn' + st);
    probe(`tab${st}`, 4.5, 'nav.gv-nav', 'button.gv-nav-btn' + st, 'span.gv-nav-label');
  }
  const on = bg(rootChain(o, 'nav.gv-nav', 'button.gv-nav-btn.on')), r = cx.ratio(on, bg(rootChain(o, 'nav.gv-nav')));
  assert.ok(r >= 3, `${id} the active tab is ${r.toFixed(2)}:1 against the band`);
}));
check('L2 floor: the Today panel is dark in both themes and its button is the accent', () => each((t, a, id) => {
  const panel = ['div.gv-hero.gv-hero-today', 'div.gv-hero-action'], o = ctx('floor', t, a);
  const c = cx.appChain(o, ...panel);
  same(bg(c), token(c, '--gv-ink-fixed'), `${id}: panel ${cx.hex(bg(c))}`);
  const go = cx.appChain(o, ...panel, 'button.gv-btn-go');
  same(bg(go), token(go, '--gv-lime'), `${id}: button ${cx.hex(bg(go))}`);
}));
check('L3 floor: history rows, card lists and plan days are blocks: a gap, a surface, a 6px left edge', () => {
  for (const t of THEMES) for (const inner of [
    ['div.gv-card-list.gv-session-list', 'div.gv-card.gv-session-card'], ['div.gv-card-list', 'div.gv-card'],
    ['div.gv-plan-timeline', 'div.gv-plan-row'], ['div.gv-plan-timeline', 'div.gv-plan-row.next'],
  ]) {
    const c = cx.appChain(ctx('floor', t), ...inner), at = inner.join(' > ');
    same(bg(c), token(c, '--gv-surface'), `${at}: not a surface block`);
    assert.ok(/^6px solid /.test(get(c, 'border-left') || ''), `${at}: left edge ${get(c, 'border-left')}`);
    assert.strictEqual(get(c, 'margin', 'margin-bottom'), '8px', `${at}: no gap to the next block`);
  }
});
check('L4 editorial: cards, tiles and rows paint no box', () => {
  for (const t of THEMES) for (const inner of [
    ['div.gv-card'], ['div.gv-hero.gv-hero-today'], ['div.gv-tiles', 'div.gv-tile'], ['div.gv-week', 'div.gv-day'],
    ['div.gv-card-list.gv-session-list', 'div.gv-card.gv-session-card'], ['div.gv-card-list', 'div.gv-card'],
    ['div.gv-plan-page', 'button.gv-plan-runrow'], ['div.gv-setup'],
  ]) {
    const c = cx.appChain(ctx('editorial', t), ...inner), at = inner.join(' > ');
    same(bg(c), token(c, '--gv-bg'), `${t} ${at}: a ${cx.hex(bg(c))} box on the page`);
  }
});
check('L4 editorial: a 3px ink rule opens each list, and the numbers are plain', () => {
  for (const t of THEMES) {
    for (const list of ['div.gv-session-list', 'div.gv-plan-timeline', 'div.gv-card-list']) {
      const c = cx.appChain(ctx('editorial', t), list), v = get(c, 'border-top') || '';
      assert.ok(/^3px solid /.test(v), `${list}: border-top ${v}`);
      same(cx.parseColor(v.split(' ').pop()), token(c, '--gv-ink'), `${list} rule colour`);
    }
    const num = cx.appChain(ctx('editorial', t), 'div.gv-plan-timeline', 'div.gv-plan-row.next', 'button.gv-plan-rowhead', 'span.gv-plan-num');
    assert.strictEqual(get(num, 'border'), '0', 'the day number still has a circle');
    assert.strictEqual(get(num, 'font-size'), '32px');
  }
});
check('L4 editorial: the active tab is underlined, not a block', () => each((t, a, id) => {
  const c = rootChain(ctx('editorial', t, a), 'nav.gv-nav', 'button.gv-nav-btn.on');
  same(bg(c), token(c, '--gv-bg'), `${id}: the tab is filled`);
  const line = /^inset 0 -4px 0 (\S+)$/.exec(get(c, 'box-shadow') || '');
  assert.ok(line, `${id}: box-shadow ${get(c, 'box-shadow')}`);
  const r = cx.ratio(cx.parseColor(line[1]), bg(c)); assert.ok(r >= 3, `${id}: the underline is ${r.toFixed(2)}:1`);
}));
check('L5 the focus outline on the band holds 3:1 and sits inside the control', () => each((t, a, id) => {
  for (const skin of ['floor', 'editorial']) for (const [bar, btn] of [['div.gv-head', 'button.gv-head-btn'], ['nav.gv-nav', 'button.gv-nav-btn']]) for (const on of ['', '.on']) {
    const c = rootChain(ctx(skin, t, a), bar, btn + on), name = on ? '--gv-tab-on-focus' : '--gv-band-focus';
    assert.ok(cx.computed(c, name, rules), `${id} ${skin} ${btn}${on}: no focus colour of its own`);
    const r = cx.ratio(token(c, name), bg(c)); assert.ok(r >= 3, `${id} ${skin} ${btn}${on}: ${r.toFixed(2)}:1`);
    assert.ok(parseInt(cx.computed(c, '--gv-band-focus-gap', rules).value, 10) < 0, `${id} ${skin} ${btn}${on}: the outline is outside, where the bar clips it`);
  }
}));
check('L6 apex, lock in and calm: no band, no edge, no list rule', () => {
  for (const skin of OTHERS) for (const t of THEMES) {
    const o = ctx(skin, t);
    for (const name of ['--gv-band-bg', '--gv-band-ink', '--gv-band-focus', '--gv-tab-on-bg']) assert.strictEqual(cx.computed(rootChain(o, 'nav.gv-nav', 'button.gv-nav-btn'), name, rules), null, `${skin} sets ${name}`);
    assert.notStrictEqual(cx.hex(bg(rootChain(o, 'div.gv-head'))), cx.hex(token(rootChain(o), '--gv-lime')), `${skin}/${t}: a band`);
  }
});
check('L7 floor and editorial: a control\'s edge holds 3:1', () => {
  const bad = [];
  for (const skin of ['floor', 'editorial']) for (const t of THEMES) for (const inner of [
    ['button.gv-btn.gv-btn-ghost'], ['button.gv-btn.gv-btn-danger-ghost'], ['button.gv-icon-btn'], ['input.gv-search'], ['button.gv-segmented-btn'],
    ['button.gv-dial-step'], ['button.gv-add-line'], ['div.gv-optrow', 'span.gv-switch'], ['div.gv-optrow.gv-plan-roleopt', 'span.gv-radio'],
    ['div.gv-card.gv-log-card', 'div.gv-log-set', 'input.gv-set-input'], ['div.gv-card.gv-log-card', 'div.gv-log-set', 'button.gv-set-done'],
    ['div.gv-exl-row.gv-wb-pick', 'span.gv-wb-mark'],
  ]) {
    const c = cx.appChain(ctx(skin, t), ...inner), v = get(c, 'border', 'border-color', 'border-bottom', 'border-bottom-color');
    const r = cx.ratio(cx.parseColor(v.replace(/^\S+ (solid|dashed) /, '')), bg(c.slice(0, -1)));
    if (r < 3) bad.push(`${skin}/${t} ${inner[inner.length - 1]} ${r.toFixed(2)}`);
  }
  assert.strictEqual(bad.join(', '), '');
});
check('L8 floor band under the pointer, and editorial\'s today row, hold 4.5:1', () => each((t, a, id) => {
  for (const [bar, btn] of [['div.gv-head', 'button.gv-head-btn:hover'], ['nav.gv-nav', 'button.gv-nav-btn:hover']]) for (const skin of ['floor', 'editorial']) {
    const x = cx.textColor(rootChain(ctx(skin, t, a), bar, btn), rules), r = cx.ratio(x.fg, x.bg);
    assert.ok(r >= 4.5, `${id} ${skin} ${btn}: ${r.toFixed(2)}:1`);
  }
  const d = cx.textColor(cx.appChain(ctx('editorial', t, a), 'div.gv-card-list', 'div.gv-card.gv-runday.today', 'div.gv-runday-when', 'div.gv-runday-day'), rules);
  assert.ok(cx.ratio(d.fg, d.bg) >= 4.5, `${id} today: ${cx.ratio(d.fg, d.bg).toFixed(2)}:1`);
}));

check('L9 floor: the focus outline inside a dark block holds 3:1', () => {
  each((t, a, id) => {
    for (const inner of [['div.gv-hero.gv-hero-today', 'div.gv-hero-action'], ['div.gv-logtop'], ['div.gv-card.gv-log-card', 'div.gv-log-ex-head']]) {
      const c = cx.appChain(ctx('floor', t, a), ...inner), r = cx.ratio(token(c, '--gv-lime'), bg(c));
      assert.ok(r >= 3, `${id} ${inner[inner.length - 1]}: ${r.toFixed(2)}:1`);
    }
  });
  each((t, a, id) => {
    const c = cx.appChain(ctx('floor', t, a), 'div.gv-setup-bar', 'div.gv-hero-action.gv-setup-start');
    const r = cx.ratio(token(c, t === 'dark' ? '--gv-lime' : '--gv-lime-deep'), bg(c));
    assert.ok(r >= 3, `${id} setup's Start: ${r.toFixed(2)}:1`);
  });
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles.css'), 'utf8');
  for (const on of [':focus-visible', ':focus']) for (const block of ['gv-hero-action:not(.gv-setup-start)', 'gv-logtop', 'gv-log-ex-head']) {
    const at = css.indexOf(`.gv-app.gv-skin-floor .${block} button${on}${block === 'gv-log-ex-head' ? ' {' : ','}`);
    assert.ok(at > 0 && /\{ outline-color: var\(--gv-lime\); \}$/.test(css.slice(at, css.indexOf('}', at) + 1)), `${block} button${on} keeps the deep accent, 2.59:1 there on volt`);
  }
});
check('L10 the date picker\'s icon suits the log bar it sits on', () => {
  for (const skin of ['floor', 'editorial', ...OTHERS]) for (const t of THEMES) {
    const c = cx.appChain(ctx(skin, t), 'div.gv-logtop', 'input.gv-log-date'), b = bg(c.slice(0, -1));
    const want = cx.ratio({ r: 255, g: 255, b: 255, a: 1 }, b) > cx.ratio({ r: 0, g: 0, b: 0, a: 1 }, b) ? 'dark' : 'light';
    assert.strictEqual(get(c, 'color-scheme'), want, `${skin}/${t} on ${cx.hex(b)}`);
  }
});
check('L11 the newest record and a finished run day keep their tint', () => {
  for (const skin of ['floor', 'editorial']) for (const t of THEMES) for (const row of ['div.gv-card.gv-recrow', 'div.gv-card.gv-runday']) {
    const at = x => bg(cx.appChain(ctx(skin, t), 'div.gv-card-list', x)), state = row + (row.endsWith('recrow') ? '.gv-rec-new' : '.done');
    assert.notStrictEqual(cx.hex(at(state)), cx.hex(at(row)), `${skin}/${t} ${state} looks like any other row`);
  }
  each((t, a, id) => {
    for (const skin of ['floor', 'editorial']) for (const [row, ink] of [['div.gv-card.gv-recrow.gv-rec-new', t === 'dark' ? '--gv-lime' : '--gv-lime-deep'], ['div.gv-card.gv-recrow.gv-rec-new', '--gv-ink-dim'], ['div.gv-card.gv-runday.done', '--gv-ink-dim']]) {
      const c = cx.appChain(ctx(skin, t, a), 'div.gv-card-list', row), r = cx.ratio(token(c, ink), bg(c));
      assert.ok(r >= 4.5, `${id} ${skin} ${ink} on ${row}: ${r.toFixed(2)}:1`);
    }
  });
  assert.notStrictEqual(get(cx.appChain(ctx('editorial', 'light'), 'div.gv-card-list', 'div.gv-card.gv-recrow.gv-rec-new'), 'padding', 'padding-left'), '0', 'the bar touches the name');
});
check('L12 editorial: the title and its two buttons share a row on a phone', () => {
  /* Measured in WebKit at 44px: Goals 99 + gap 10 + buttons 251, Running 135 + 10 + 210; a 375px phone has 343. */
  const c = cx.appChain(ctx('editorial', 'light'), 'div.gv-toolbar', 'div.gv-toolbar-actions', 'button.gv-btn.gv-btn-ghost');
  const app = c.find(n => n.classes && (n.classes.has ? n.classes.has('gv-app') : n.classes.includes('gv-app')));
  if (app.classes.add) app.classes.add('gv-narrow'); else app.classes.push('gv-narrow');
  const side = parseInt(get(c, 'padding-left'), 10), track = parseFloat(get(c, 'letter-spacing'));
  /* name, width at the base padding and 0.12em tracking, that padding, letters in the two 12px labels */
  for (const [name, w, pad, letters] of [['Goals', 99 + 10 + 251, 16, 13], ['Running', 135 + 10 + 210, 11, 11]]) {
    const need = Math.ceil(w - 4 * (pad - side) - letters * 12 * (0.12 - track));
    assert.ok(need <= 343, `${name} needs ${need}px of 343`);
  }
});

if (failed) { console.error(`\n${failed} check(s) failed`); process.exit(1); }
console.log('flood-hairline OK');
