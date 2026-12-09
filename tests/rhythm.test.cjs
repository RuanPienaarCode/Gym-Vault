'use strict';
/* THE VERTICAL RHYTHM, AND THE ROWS THAT SIT ON IT (refinement step 1b, Dec 2026).

   Seven pages drew their top-level blocks with 10, 14, 18, 22, 25, 26 and 40px between them: every block carried the
   margin it was first written with. Now the gap between two consecutive top-level blocks on Today, Profile, History,
   Running, Goals, Records and Log is one of THREE steps, the spacing ramp's --gv-sp-12 / --gv-sp-16 / --gv-sp-24
   (12: a header and what it heads; 16: a block and the next block of the same section; 24: a new section).

   Two things are pinned here:
     R1  `block gaps are 12/16/24 on the seven pages`: for each page, in every skin that draws it, in both pane widths,
         the gap between each pair of consecutive blocks, computed through tests/css-cascade.js (specificity + source
         order over the real stylesheet), is on the ramp. A gap is the bottom margin of the first block plus the top
         margin of the second when they are laid out by a flex column (poster Today on a narrow pane) and the larger of
         the two when block margins collapse; BOTH readings must land on the ramp, so the number does not depend on the
         parent's layout. No margin may be negative (a -1px list-row trick would sit between two blocks as a gap of -1).
     R3  `cards are padded 16 on a narrow pane`: a card, the Apex stat tile and the profile level card pad 16 on every side.
     R2  `history row is on the scale`: a session row is at least 64px tall, its name 20px (17px in Calm, the one sans skin), its one grey line 15px, its date 13px; the flame mark is kept and a closed row holds no button.

   The block lists below are the pages' top-level children in document order, with every optional block present (the
   widest page there is). A page that gains or loses a block is a new line here; a class that no src/ file draws any more
   fails the "still drawn" check, so a rename cannot leave this list guarding nothing. The browser harness
   (_preview/review-1b.mjs) is the oracle for what is actually laid out; GV_STYLES_CSS points this file at a broken copy
   of the stylesheet (mutation testing). */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');
const cx = require('./css-cascade.js');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

const rules = cx.load().filter(r => !/[+~]/.test(r.selector.replace(/\[[^\]]*\]/g, '')));
const RAMP = [12, 16, 24];

/* split on whitespace outside parentheses: `0 calc(-1 * 16px)` is two values */
const splitTop = v => { const out = []; let d = 0, cur = ''; for (const ch of v.trim()) { if (ch === '(') d++; if (ch === ')') d--; if (/\s/.test(ch) && !d) { if (cur) out.push(cur); cur = ''; } else cur += ch; } if (cur) out.push(cur); return out; };
/* a margin edge through the cascade: the winning rule may write the shorthand or the longhand */
const edge = (chain, side) => {
  const i = { top: 0, right: 1, bottom: 2, left: 3 }[side];
  const hit = cx.declarationsFor(chain, ['margin', 'margin-' + side], rules)[0];
  if (!hit) {
    /* a heading or paragraph with no margin rule of its own draws the browser's (0.83em on an h2, 1em on a p) */
    const tag = chain[chain.length - 1].tag;
    if (/^(h[1-6]|p)$/.test(tag)) throw new Error(tag + '.' + [...chain[chain.length - 1].classes].join('.') + ' has no margin rule, so it draws the browser default margin-' + side);
    return 0;
  }
  let v = cx.resolveVars(chain, hit.decl.value, rules);
  if (hit.decl.prop === 'margin') {
    const p = splitTop(v);
    const full = p.length === 1 ? [p[0], p[0], p[0], p[0]] : p.length === 2 ? [p[0], p[1], p[0], p[1]] : p.length === 3 ? [p[0], p[1], p[2], p[1]] : p;
    v = full[i];
  }
  if (v === '0' || v === 'auto') return 0;
  if (!/^-?\d+(\.\d+)?px$/.test(v)) throw new Error('margin-' + side + ' "' + v + '" is not a plain px value (' + hit.rule.selector + ')');
  return parseFloat(v);
};
const display = chain => { const c = cx.computed(chain, 'display', rules); return c ? c.value : 'inline'; };

/* ---------- the pages ---------- */

const D = 'div', H = (cls) => D + '.' + cls;
const PAGES = {
  today: {
    parent: ['div.gv-today'],
    blocks: [
      H('gv-slot-level'), 'div.gv-card.gv-rem-nudge',
      { spec: 'div.gv-hero.gv-hero-today', kids: [H('gv-hero-head'), 'button.gv-btn-go.gv-go-next', H('gv-hero-pair'), 'button.gv-btn-hero-ghost.gv-hero-freestyle'] },
      H('gv-week-head'), H('gv-week'), H('gv-slot-quest'), H('gv-week-progress'), H('gv-tiles'),
      H('gv-section-title'), H('gv-goal-mini-list'), 'p.gv-microcopy',
    ],
  },
  profile: {
    parent: [],
    blocks: ['h2.gv-toolbar-title', 'section.gv-card.gv-pg-card.gv-pg-week', 'section.gv-card.gv-pg-card.gv-pg-month', 'section.gv-card.gv-pg-card.gv-pg-cal',
      'div.gv-card.gv-profile-card.gv-pg-sectioned', H('gv-rw-profile-slot'), 'div.gv-card.gv-optrow.gv-pg-records', 'div.gv-card.gv-optrow.gv-rem-link', H('gv-tiles'), 'div.gv-card.gv-trend-card',
      'div.gv-toolbar.gv-toolbar-section', H('gv-card-list'), H('gv-session-foot'), 'div.gv-toolbar.gv-toolbar-section', H('gv-photos-section'),
      H('gv-section-title'), 'div.gv-card.gv-optrow.gv-voice-link', H('gv-section-title'), 'div.gv-card.gv-profile-notes'],
  },
  history: {
    parent: [],
    blocks: ['div.gv-toolbar.gv-toolbar-history', H('gv-heat-wrap'), H('gv-streak'), 'div.gv-section-title.gv-session-month', 'div.gv-card-list.gv-session-list', 'div.gv-section-title.gv-session-month', 'div.gv-card-list.gv-session-list'],
  },
  running: {
    parent: [],
    blocks: [H('gv-toolbar'), H('gv-hero'), 'p.gv-dim.gv-page-note', H('gv-section-title'), H('gv-card-list'), H('gv-tiles'), H('gv-section-title'), H('gv-ladder'), 'p.gv-dim.gv-ladder-note', H('gv-section-title'), H('gv-card-list')],
  },
  goals: { parent: [], blocks: [H('gv-toolbar'), H('gv-goal-grid')] },
  records: {
    parent: [],
    blocks: ['div.gv-toolbar.gv-toolbar-records', H('gv-chips'), H('gv-card-list'), 'section.gv-rw-medals', H('gv-session-foot'), 'p.gv-microcopy'],
  },
  log: {
    parent: [],
    blocks: [H('gv-logtop'), 'div.gv-card.gv-log-card', 'div.gv-card.gv-log-card', 'button.gv-add-line.clickable-icon', H('gv-log-tally'), H('gv-log-foot')],
  },
  /* an eighth page, added by refinement L2 (8 Dec 2026): the pre-start screen, timed mode, from the plan's name down to the music row.
     Its back row + title are one header unit above this list; the pinned bar is out of flow and has no gap. */
  /* a ninth page, added by refinement 5c (8 Dec 2026): Reminders (the nudge card above is Today's, shown only when the nudge is on) */
  reminders: {
    parent: [],
    blocks: ['div.gv-toolbar.gv-rem-toolbar', 'div.gv-card.gv-rem-note', 'div.gv-card.gv-rem-card', 'div.gv-card.gv-rem-card'],
  },
  setup: {
    parent: ['div.gv-guidesetup'],
    blocks: ['p.gv-hero-sub.gv-setup-lede', 'div.gv-segmented.gv-guide-seg', H('gv-setup-dial'), H('gv-card-list'), H('gv-setup-kit'), H('gv-section-title'), 'button.gv-card.gv-optrow.gv-setup-music'],
  },
};
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];

/* a class that no src/ file draws any more guards nothing */
const SRC = fs.readdirSync(path.join(__dirname, '..', 'src')).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')).join('\n');
check('block gaps: every class in the page lists is still drawn by src/', () => {
  const seen = new Set();
  const eachSpec = b => (typeof b === 'string' ? [b] : [b.spec].concat(b.kids));
  for (const pg of Object.values(PAGES)) for (const b of pg.blocks) for (const s of eachSpec(b)) for (const c of cx.el(s).classes) seen.add(c);
  for (const c of seen) assert.ok(SRC.includes(c), `no file under src/ mentions "${c}": a renamed block would leave its gaps unguarded`);
});

/* the blocks of a page, in order, with a display:contents block replaced by its children */
const flatten = (o, page) => {
  const out = [];
  for (const b of page.blocks) {
    const spec = typeof b === 'string' ? b : b.spec;
    const chain = cx.appChain(o, ...page.parent, spec);
    if (display(chain) === 'none') continue;       // a block this skin does not draw takes no space and has no gap
    if (typeof b !== 'string' && display(chain) === 'contents') for (const k of b.kids) out.push({ spec: k, chain: cx.appChain(o, ...page.parent, spec, k), via: spec });
    else out.push({ spec, chain });
  }
  return out;
};
/* inside a dissolved hero the kids are the page's blocks, but the cascade must see them under the hero */
const kidChain = (o, page, b) => (b.via ? cx.appChain(o, ...page.parent, b.via, b.spec) : b.chain);

check('block gaps are 12/16/24 on the seven pages', () => {
  const bad = [];
  let pairs = 0;
  for (const [name, page] of Object.entries(PAGES)) {
    for (const skin of SKINS) for (const narrow of [true, false]) for (const theme of ['dark', 'light']) {
      const o = { theme, skin, narrow };
      const blocks = flatten(o, page);
      for (let i = 1; i < blocks.length; i++) {
        const a = blocks[i - 1], b = blocks[i];
        const mb = edge(kidChain(o, page, a), 'bottom'), mt = edge(kidChain(o, page, b), 'top');
        pairs++;
        const sum = mb + mt, collapsed = (mb < 0 || mt < 0) ? NaN : Math.max(mb, mt);
        if (!RAMP.includes(sum) || !RAMP.includes(collapsed)) {
          bad.push(`${name}/${skin}/${narrow ? 'narrow' : 'wide'}/${theme}: ${a.spec} -> ${b.spec}: bottom ${mb} + top ${mt} (sum ${sum}, collapsed ${collapsed})`);
        }
      }
    }
  }
  assert.ok(pairs > 400, 'the check ran over ' + pairs + ' pairs, far fewer than the lists give');
  /* one line per distinct pair, the first skin/width that shows it */
  const seen = new Set(), lines = [];
  for (const l of bad) { const k = l.slice(l.indexOf(': ') + 2); if (!seen.has(k)) { seen.add(k); lines.push(l); } }
  assert.strictEqual(lines.length, 0, lines.length + ' gap(s) off the ramp (12/16/24):\n' + lines.join('\n'));
});

/* ---------- R2: a History row ---------- */

const T = require('./f3-stub');
const history = require('../src/page-history');
const px = (chain, prop) => {
  const c = cx.computed(chain, prop, rules);
  assert.ok(c, prop + ' has no value');
  const v = cx.resolveVars(c.chain, c.value, rules);
  return /^-?\d+(\.\d+)?px$/.test(v) ? parseFloat(v) : cx.pxOf(c.value, 414, { chain: c.chain, rules });
};

check('history row is on the scale', () => {
  /* markup: one chevron, the flame mark is still on the page, the date/name/line the rows are made of */
  const w = (name, date) => ({ name, fm: { date, plan: 'Main' }, rows: [{ exercise: 'Push-ups', set: 1, reps: '10', weight_kg: '', seconds: '', distance_km: '' }], file: { path: `Gym/Workouts/${name}.md` } });
  const ctx = {
    app: {}, data: { workouts: [w('Upper 1', '2026-11-01'), w('Upper 2', '2026-11-10'), w('Lower 1', '2026-12-02')], exercises: [], plans: [], goals: [], body: [] },
    state: {}, settings: { rewards: false, skin: 'apex', weekStart: 'mon' }, backTo: f => f, back() {}, rerender() {}, nav() {}, reload() {}, notice() {},
  };
  const root = T.render(history, ctx);
  const rows = T.findAll(root, 'gv-session-card');
  assert.strictEqual(rows.length, 3, 'three sample sessions, three rows');
  for (const r of rows) {
    for (const cls of ['gv-session-date', 'gv-session-date-mon', 'gv-session-day', 'gv-session-meta']) assert.ok(T.findAll(r, cls).length === 1, 'a row has one ' + cls);
    const buttons = []; const walk = n => { for (const c of n.children || []) { if (c.nodeType !== 1) continue; if (c.tag === 'button') buttons.push(c); walk(c); } };
    walk(r);
    assert.strictEqual(buttons.length, 0, 'a closed row holds no button: the row is the one target, the chevron is a mark (delete lives in the opened row)');
    assert.strictEqual(T.findAll(r, 'gv-card-actions').length, 1, 'the chevron mark is kept');
  }
  assert.ok(T.findAll(root, 'gv-streak').length === 1, 'the flame mark is kept');
  /* the sizes */
  for (const skin of SKINS) for (const theme of ['dark', 'light']) {
    const sans = skin === 'calm';                 // the only skin whose display face is its body face (Floor draws Anton)
    const at = (...inner) => cx.appChain({ theme, skin, narrow: true }, 'div.gv-card-list.gv-session-list', 'div.gv-card.gv-session-card', 'div.gv-session-head', ...inner);
    const head = at();
    assert.ok(px(head, 'min-height') >= 64, `${skin}/${theme}: row min-height ${px(head, 'min-height')} (need 64)`);
    assert.strictEqual(px(at('div.gv-session-when', 'div.gv-session-day'), 'font-size'), sans ? 17 : 20, `${skin}/${theme}: the name`);
    assert.strictEqual(px(at('div.gv-session-when', 'div.gv-session-meta'), 'font-size'), 15, `${skin}/${theme}: the grey line`);
    assert.strictEqual(px(at('div.gv-session-date', 'div.gv-session-date-mon'), 'font-size'), 13, `${skin}/${theme}: the date's month`);
  }
});

/* ---------- R3: card padding ---------- */

check('cards are padded 16 on a narrow pane', () => {
  const pad = chain => { const h = cx.declarationsFor(chain, ['padding'], rules)[0]; assert.ok(h, 'no padding rule'); return splitTop(cx.resolveVars(chain, h.decl.value, rules)); };
  for (const skin of SKINS) for (const theme of ['dark', 'light']) {
    const o = { theme, skin, narrow: true };
    assert.deepStrictEqual(pad(cx.appChain(o, 'div.gv-card')), ['16px'], `${skin}/${theme}: .gv-card`);
  }
  for (const skin of ['apex', 'lockin']) {
    assert.deepStrictEqual(pad(cx.appChain({ theme: 'dark', skin, narrow: true }, 'div.gv-tiles', 'div.gv-tile')), ['16px'], `${skin}: a stat tile`);
    assert.deepStrictEqual(pad(cx.appChain({ theme: 'dark', skin, narrow: true }, 'div.gv-rw-profile')), ['16px'], `${skin}: the profile level card`);
  }
});

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('rhythm: all checks passed');
