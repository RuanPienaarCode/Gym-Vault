'use strict';
/* THE TODAY HERO IS ONE LINE (refinement L1c, Dec 2026).

   In Apex and Lock In the hero word was a two-line split title about 105px a line ("REST" over "DAY"), and the hero head was
   about 312px tall on a 414x896 phone. Now the word is ONE line at the 72 token (REST solid, DAY outlined, side by side);
   on a workout day a small "Workout B" line (12 token) sits over the workout's name, which steps 72 -> 44 -> 32 by its length so
   it never wraps and never clips beside the streak badge; the badge is a smaller hexagon at the right of the same row; one
   figures line (15 token) sits under the word.

   Named cases:
     H1  the hero word is declared at the 72 token in the poster skins (both themes), rest day and short names
     H2  the rest-day title is one line: the two halves are inline, never stacked blocks; the old two-line size hack is gone
     H3  the fit step is chosen from the length of the hero word, with named thresholds: the starter plan's real day names
         and a long invented one; the step's size is the 72 / 44 / 32 token
     H4  the width model: every step fits the title column at 360..414 (and a pane under 360 takes one step down)
     H5  the streak hexagon's declared size, and the real streak figure still in it
     H6  the figures line: 15 token, the day's own sets and minutes; a rest day keeps its sub line at 15
     H7  the label: "Workout B" over a workout day only; the name stays whole in the heading; Floor, Editorial and Calm draw none of it
     H8  the head is short: no tall minimum height or big bottom padding left on the stage
   The markup is the real page-dashboard.js in a fake DOM; sizes come from tests/css-cascade.js over the real stylesheet. The
   browser harness is the oracle for what is laid out (design/refine-2026-12/after-l1c). GV_DASHBOARD_JS / GV_STYLES_CSS point at
   broken copies (mutation testing). */
const assert = require('node:assert');
const H = require('./audit-1125-today-harness');
const cx = require('./css-cascade.js');
const { WEEKDAYS } = require('../src/constants');
const { todayISO, weekdayKey, startOfWeek } = H.dates;

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

const KEY = weekdayKey(todayISO());
const wk = n => WEEKDAYS[(WEEKDAYS.indexOf(KEY) + n) % 7];
const POSTER = ['apex', 'lockin'];
const THEMES = ['dark', 'light'];
const rules = cx.load();
const clsOf = H.clsOf, first = H.first, txt = H.txt;

/* ---------- helpers ---------- */
const trainingRoot = (name, o) => H.renderToday(Object.assign({
  plans: [H.mkPlan('Main', [H.mkDay(KEY, name)], { active: 'true' })], settings: { skin: 'apex' },
}, o || {})).root;
const restRoot = o => H.renderToday(Object.assign({
  plans: [H.mkPlan('Main', [H.mkDay(wk(2), 'Legs')], { active: 'true' })], settings: { skin: 'apex' },
}, o || {})).root;           /* nothing scheduled today: the "Rest day" hero */
const plannedRestRoot = (name, o) => H.renderToday(Object.assign({
  plans: [H.mkPlan('Main', [{ weekday: KEY, name, items: [], notes: [] }], { active: 'true' })], settings: { skin: 'apex' },
}, o || {})).root;
const streakWorkouts = len => Array.from({ length: len }, (_, i) => {
  const d = new Date(startOfWeek(todayISO(), 'mon') + 'T12:00:00'); d.setDate(d.getDate() - 7 * i);
  const date = d.toISOString().slice(0, 10);
  return { name: date, fm: { date }, rows: [{ exercise: 'Push-ups', reps: '9' }] };
});

const specOf = n => n.tag + (clsOf(n).length ? '.' + clsOf(n).join('.') : '');
function chainTo(node, o) {
  const path = [];
  for (let n = node; n && n.parent; n = n.parent) path.unshift(specOf(n));
  return cx.appChain(o, ...path);
}
const valueOf = (node, o, prop) => { const f = cx.computed(chainTo(node, o), prop, rules); return f ? f.value.trim() : null; };
const pxAt = (node, o, prop, vw) => { const f = cx.computed(chainTo(node, o), prop, rules); assert.ok(f, `no ${prop} for ${specOf(node)}`); return cx.pxOf(f.value, vw || 390, { chain: f.chain, rules }); };
const TOKEN = { 12: 'var(--gv-fs-12)', 15: 'var(--gv-fs-15)', 32: 'var(--gv-fs-32)', 44: 'var(--gv-fs-44)', 72: 'var(--gv-fs-72)' };

/* The starter plan's own day names (src/seed.js), plus the harness fixtures' and a long invented one. */
const REAL = [
  ['A · Pull Priority', 'Pull Priority', 'is-fit-44'],
  ['B · Push + Volume', 'Push + Volume', 'is-fit-44'],
  ['C · Legs, Hinge & Core', 'Legs, Hinge & Core', 'is-fit-32'],
  ['Easy Run', 'Easy Run', 'is-fit-72'],
  ['Long Trail Run', 'Long Trail Run', 'is-fit-32'],
  ['Rest & Recovery', 'Rest & Recovery', 'is-fit-32'],
  ['S · Saturday Skills', 'Saturday Skills', 'is-fit-32'],
  ['Rest day', 'Rest day', 'is-fit-72'],
];
const LONG_INVENTED = 'Upper Body Hypertrophy And Mobility Flow';   /* 40 characters */

const dash = H.dashboard;      /* the harness loads GV_DASHBOARD_JS when it is set */

/* ---------- H1: the 72 token ---------- */
check('H1 the hero word is declared at the 72 token in Apex and Lock In, dark and light', () => {
  for (const skin of POSTER) for (const theme of THEMES) {
    const o = { theme, skin };
    for (const [label, root] of [['no schedule today', restRoot({ settings: { skin } })], ['planned rest day "Rest day"', plannedRestRoot('Rest day', { settings: { skin } })], ['a short name "Easy Run"', trainingRoot('Easy Run', { settings: { skin } })]]) {
      const h = first(root, 'gv-hero-title');
      assert.ok(h, `${skin}/${theme} ${label}: a hero title`);
      assert.strictEqual(valueOf(h, o, 'font-size'), TOKEN[72], `${skin}/${theme} ${label}: the hero word is the 72 token`);
    }
  }
});

/* ---------- H2: one line ---------- */
check('H2 the rest-day title is one line: REST solid and DAY outlined, inline, never stacked blocks', () => {
  for (const skin of POSTER) for (const theme of THEMES) {
    const root = restRoot({ settings: { skin } });
    const h = first(root, 'gv-hero-title');
    const a = first(h, 'gv-title-first'), b = first(h, 'gv-title-rest');
    assert.ok(a && b, `${skin}/${theme}: the title has its two halves`);
    assert.strictEqual(txt(a), 'Rest'); assert.strictEqual(txt(b), 'day');
    for (const [name, n] of [['first half', a], ['outlined half', b], ['mark', first(h, 'gv-mark')]]) {
      const d = valueOf(n, { theme, skin }, 'display');
      assert.ok(d === null || d === 'inline', `${skin}/${theme}: the ${name} must be inline on the one line (it is ${d}): a block or flex half stacks REST over DAY`);
    }
    assert.notStrictEqual(valueOf(h, { theme, skin }, 'font-size'), '1px', `${skin}/${theme}: the 1px size hack of the two-size title is gone: the heading itself is the word's size`);
    /* the outlined half is the accent outline, the solid half is not */
    assert.ok(/text-stroke/.test(JSON.stringify(rules.filter(r => /gv-title-rest/.test(r.selector) && !r.media).flatMap(r => r.decls.map(d => d.prop)))), 'the outlined half keeps its stroke');
  }
});

/* ---------- H3: the fit step ---------- */
check('H3 the fit step is chosen by the hero word\'s length, with named thresholds', () => {
  assert.deepStrictEqual(Object.keys(dash.HERO_FIT), ['s72', 's44', 's32'], 'the thresholds are named');
  assert.deepStrictEqual(dash.HERO_FIT, { s72: 8, s44: 13, s32: 18 });
  for (const [name, word, step] of REAL) {
    const lab = dash.dayLabel(name);
    assert.strictEqual(lab ? lab.word : name, word, `${name}: the word after its label`);
    assert.strictEqual(dash.heroFitClass(word, name), step, `${name}: ${word.length} characters`);
    /* and the rendered heading carries it */
    const root = /^Rest/.test(name) && name === 'Rest day' ? restRoot() : trainingRoot(name);
    assert.ok(clsOf(first(root, 'gv-hero-title')).includes(step), `${name}: the h2 wears ${step} (${clsOf(first(root, 'gv-hero-title')).join(' ')})`);
  }
  /* the edges of each step */
  const n = k => 'M'.repeat(k);
  assert.strictEqual(dash.heroFitClass(n(8), n(8)), 'is-fit-72'); assert.strictEqual(dash.heroFitClass(n(9), n(9)), 'is-fit-44');
  assert.strictEqual(dash.heroFitClass(n(13), n(13)), 'is-fit-44'); assert.strictEqual(dash.heroFitClass(n(14), n(14)), 'is-fit-32');
  assert.strictEqual(dash.heroFitClass(n(18), n(18)), 'is-fit-32'); assert.strictEqual(dash.heroFitClass(n(19), n(19)), 'is-fit-wrap');
  /* a long invented name: still sized 32, and allowed to wrap instead of clipping */
  assert.strictEqual(dash.heroFitClass(LONG_INVENTED, LONG_INVENTED), 'is-fit-wrap');
  /* a name past the old HERO_LONG keeps the older is-long / is-xlong steps and gets no fit class */
  const huge = 'Wednesday Evening Extra-Long Descriptive Session With Many Words';
  assert.strictEqual(dash.heroFitClass(huge, huge), '');
  assert.ok(clsOf(first(trainingRoot(huge), 'gv-hero-title')).includes('is-long'), 'a 64-character name is is-long');
  /* the label is not counted: the same word, with and without it, takes the same step */
  assert.strictEqual(dash.heroFitClass('Push + Volume', 'B · Push + Volume'), dash.heroFitClass('Push + Volume', 'Push + Volume'));
  /* the step's size is the 72 / 44 / 32 token in the poster skins, dark and light */
  const size = { 'is-fit-72': 72, 'is-fit-44': 44, 'is-fit-32': 32, 'is-fit-wrap': 32 };
  for (const skin of POSTER) for (const theme of THEMES) for (const name of ['Easy Run', 'B · Push + Volume', 'C · Legs, Hinge & Core', LONG_INVENTED]) {
    const h = first(trainingRoot(name, { settings: { skin } }), 'gv-hero-title');
    const step = clsOf(h).find(c => /^is-fit-/.test(c));
    assert.strictEqual(valueOf(h, { theme, skin }, 'font-size'), TOKEN[size[step]], `${skin}/${theme} ${name}: ${step} is the ${size[step]} token`);
  }
});

/* ---------- H4: the width model ---------- */
check('H4 every step fits the title column from 360 to 414, and a pane under 360 takes one step down', () => {
  const GUTTER = 16, BADGE = 68, GAP = 8, EM = 0.43;           /* Barlow Condensed capitals, measured: 0.40-0.447em a character */
  const avail = pane => pane - 2 * GUTTER - BADGE - GAP;
  const maxChars = { 'is-fit-72': dash.HERO_FIT.s72, 'is-fit-44': dash.HERO_FIT.s44, 'is-fit-32': dash.HERO_FIT.s32 };
  const wide = { 'is-fit-72': 72, 'is-fit-44': 44, 'is-fit-32': 32 };
  for (const pane of [360, 375, 390, 414]) for (const step of Object.keys(wide)) {
    assert.ok(maxChars[step] * EM * wide[step] <= avail(pane) + 0.5, `${pane}px: ${maxChars[step]} characters at ${wide[step]}px is ~${(maxChars[step] * EM * wide[step]).toFixed(0)}px in ${avail(pane)}px`);
  }
  /* the real names, MEASURED in Chromium at 44px (the harness), scaled to the step they take */
  const MEASURED_44 = { 'Rest day': 149, 'Push + Volume': 239, 'Pull Priority': 231, 'Legs, Hinge & Core': 311, 'Saturday Skills': 279, 'Long Trail Run': 255, 'Easy Run': 152, 'Rest & Recovery': 285 };
  for (const [name, word, step] of REAL) {
    if (step === 'is-fit-wrap') continue;
    const w44 = MEASURED_44[word];
    assert.ok(w44, `${word}: measured width missing`);
    const w = w44 * wide[step] / 44;
    assert.ok(w <= avail(360) + 0.5, `${word} at ${wide[step]}px is ${w.toFixed(0)}px: it does not fit a 360px phone's ${avail(360)}px`);
  }
  /* under 360 (a 320px phone): the CSS takes every step one down the scale */
  const tight = rules.filter(r => r.media && /max-width:\s*359px/.test(r.media) && /\.gv-hero-title\.is-fit-/.test(r.selector));
  const sizeIn = step => { const r = tight.find(x => new RegExp('\\.' + step + '($|[\\s.:])').test(x.selector) && x.decls.some(d => d.prop === 'font-size')); return r && r.decls.find(d => d.prop === 'font-size').value; };
  assert.strictEqual(sizeIn('is-fit-72'), TOKEN[44], 'under 360px the 72 step is the 44 token');
  assert.strictEqual(sizeIn('is-fit-44'), TOKEN[32], 'under 360px the 44 step is the 32 token');
  assert.strictEqual(sizeIn('is-fit-32'), 'var(--gv-fs-24)', 'under 360px the 32 step is the 24 token');
  assert.strictEqual(sizeIn('is-fit-wrap'), 'var(--gv-fs-24)', 'under 360px the wrapping step is the 24 token');
  const tightAvail = avail(320), tightPx = { 'is-fit-72': 44, 'is-fit-44': 32, 'is-fit-32': 24 };
  for (const step of Object.keys(tightPx)) assert.ok(maxChars[step] * EM * tightPx[step] <= tightAvail + 0.5, `320px: ${maxChars[step]} characters at ${tightPx[step]}px is ~${(maxChars[step] * EM * tightPx[step]).toFixed(0)}px in ${tightAvail}px`);
  for (const [name, word, step] of REAL) {
    if (step === 'is-fit-wrap') continue;
    const w = MEASURED_44[word] * tightPx[step] / 44;
    assert.ok(w <= tightAvail + 0.5, `${word} at ${tightPx[step]}px is ${w.toFixed(0)}px: it does not fit a 320px phone's ${tightAvail}px`);
  }
});

/* ---------- H5: the hexagon ---------- */
check('H5 the streak badge is a smaller hexagon at the right of the hero row, and shows the real streak', () => {
  for (const skin of POSTER) {
    const root = restRoot({ settings: { skin }, workouts: streakWorkouts(3) });
    const badge = first(root, 'gv-hero-badge');
    assert.ok(badge, `${skin}: a live streak draws the badge`);
    assert.strictEqual(txt(first(badge, 'gv-badge-num')), '3', `${skin}: the real streak figure`);
    assert.strictEqual(txt(first(badge, 'gv-badge-label')), 'wk streak');
    const stage = first(root, 'gv-hero-stage');
    assert.ok(stage.children.includes(badge), `${skin}: the badge is a child of the title row (the stage), so it sits beside the word`);
    for (const theme of THEMES) {
      const o = { theme, skin };
      const w = pxAt(badge, o, 'width'), h = pxAt(badge, o, 'height');
      assert.ok(w <= 76, `${skin}/${theme}: the badge was 76-98 wide; now ${w}`);
      assert.ok(h <= 84, `${skin}/${theme}: the badge was 108 tall; now ${h}`);
      assert.strictEqual(valueOf(first(badge, 'gv-badge-num'), o, 'font-size'), TOKEN[32], `${skin}/${theme}: the figure is the 32 token (it was 44)`);
      assert.strictEqual(valueOf(first(badge, 'gv-badge-label'), o, 'font-size'), TOKEN[12], `${skin}/${theme}: the label is the 12 token`);
    }
  }
  /* apex: the hexagon itself (the drawn figure) is the mockup's 56 wide */
  const root = restRoot({ settings: { skin: 'apex' }, workouts: streakWorkouts(3) });
  assert.strictEqual(pxAt(first(root, 'gv-badge-fig'), { theme: 'dark', skin: 'apex' }, 'width'), 56, 'the Apex hexagon is 56 wide (it was 76)');
  /* no streak, no badge */
  assert.ok(!first(restRoot(), 'gv-hero-badge'));
});

/* ---------- H6: the figures line ---------- */
check('H6 one figures line under the word at the 15 token: the day\'s sets and minutes; a rest day keeps its sub', () => {
  const sets = 3;                                          /* H.mkDay's one item: 3 sets */
  for (const skin of POSTER) for (const theme of THEMES) {
    const o = { theme, skin };
    const root = trainingRoot('B · Push + Volume', { settings: { skin } });
    const meta = first(root, 'gv-hero-meta');
    assert.ok(meta, `${skin}: a workout day has the figures line`);
    assert.strictEqual(txt(first(meta, 'gv-meta-figures')), `${sets} sets · ~${dash.estMinutes(sets)} min`, 'the same two figures, from the one minutes rule');
    assert.ok(first(first(root, 'gv-hero-head'), 'gv-hero-meta'), 'it is in the head, under the word');
    assert.ok(first(meta, 'gv-slot-xp-chip'), 'the XP slot is in the line: rewards-ui fills it, and it is empty (no figure) until it does');
    assert.strictEqual(valueOf(meta, o, 'font-size'), TOKEN[15], `${skin}/${theme}: the figures line is the 15 token`);
    assert.strictEqual(valueOf(meta, o, 'display'), 'block', `${skin}/${theme}: and shown`);
    const sub = first(root, 'gv-hero-sub');
    assert.ok(clsOf(sub).includes('gv-hero-prose'), 'the prose sub is marked for the poster skins to hide');
    assert.strictEqual(valueOf(sub, o, 'display'), 'none', `${skin}/${theme}: the prose sub is not drawn under the figures`);
    /* a rest day: the sub line is the line, at 15 */
    const rest = restRoot({ settings: { skin } });
    const rsub = first(rest, 'gv-hero-sub');
    assert.ok(!first(rest, 'gv-hero-meta'), 'a rest day has no figures line (it has no sets)');
    assert.notStrictEqual(valueOf(rsub, o, 'display'), 'none', `${skin}/${theme}: the rest day's sub is shown`);
    assert.strictEqual(valueOf(rsub, o, 'font-size'), TOKEN[15], `${skin}/${theme}: the rest day's line is the 15 token`);
  }
  /* done today: it says so in the same line */
  const done = trainingRoot('Easy Run', { workouts: [{ name: todayISO(), fm: { date: todayISO(), day: 'Easy Run' }, rows: [{ exercise: 'Push-ups', reps: '9' }] }] });
  assert.ok(/^Logged for today · 3 sets · ~\d+ min$/.test(txt(first(done, 'gv-meta-figures'))), txt(first(done, 'gv-meta-figures')));
  /* the prose the plan's author wrote is not lost: under the list, on the poster skins */
  const withNotes = H.renderToday({ plans: [H.mkPlan('Main', [{ weekday: KEY, name: 'B · Push + Volume', items: [{ exercise: 'Push-ups', sets: 3, target: '10' }], notes: ['Dips lead today.', 'Leave 2 in the tank.'] }], { active: 'true' })], settings: { skin: 'apex' } }).root;
  assert.strictEqual(txt(first(withNotes, 'gv-hero-notes')), 'Dips lead today. Leave 2 in the tank.');
  assert.strictEqual(txt(first(withNotes, 'gv-hero-sub')), 'Dips lead today. Leave 2 in the tank.', 'and the sub still carries it for the other skins');
  for (const skin of POSTER) assert.strictEqual(valueOf(first(withNotes, 'gv-hero-notes'), { theme: 'dark', skin }, 'display'), 'block');
  for (const skin of ['floor', 'editorial', 'calm']) assert.strictEqual(valueOf(first(withNotes, 'gv-hero-notes'), { theme: 'light', skin }, 'display'), 'none', `${skin}: the extra copy is not drawn`);
  /* the notes sit after the list and the kit, before the Start slab */
  const hero = first(withNotes, 'gv-hero');
  const at = cls => hero.children.findIndex(c => clsOf(c).includes(cls));
  assert.ok(at('gv-rx') < at('gv-hero-notes') && at('gv-hero-notes') < at('gv-hero-action'), 'order: list, notes, Start');
});

/* ---------- H7: the label ---------- */
check('H7 "Workout B" over a workout day only; the heading keeps the whole name; the other skins draw none of it', () => {
  const b = trainingRoot('B · Push + Volume');
  const over = first(b, 'gv-hero-over');
  assert.strictEqual(txt(over), 'Workout B');
  const stage = first(b, 'gv-hero-stage');
  assert.ok(stage.children.indexOf(over) < stage.children.indexOf(first(b, 'gv-hero-title')), 'the label is above the word');
  assert.strictEqual(txt(first(b, 'gv-hero-title')), 'B · Push + Volume', 'the heading still reads as the whole day name');
  assert.strictEqual(txt(first(trainingRoot('Easy Run'), 'gv-hero-over')), 'Workout', 'a name with no label token says just "Workout"');
  assert.ok(!first(restRoot(), 'gv-hero-over'), 'a rest day has no label');
  assert.ok(!first(plannedRestRoot('Rest & Recovery'), 'gv-hero-over') && txt(first(plannedRestRoot('Rest & Recovery'), 'gv-hero-title')) === 'Rest & Recovery', 'a planned rest day has no label line and keeps its whole name in the heading');
  assert.strictEqual(dash.dayLabel('B · Push + Volume').token, 'B');
  assert.strictEqual(dash.dayLabel('Push + Volume'), null);
  assert.strictEqual(dash.dayLabel('· Push'), null, 'a bare dot is not a label');
  assert.strictEqual(dash.dayLabel('B ·'), null, 'a label and nothing after it is not split');
  for (const theme of THEMES) {
    for (const skin of POSTER) {
      const o = { theme, skin };
      assert.strictEqual(valueOf(over, o, 'display'), 'block', `${skin}/${theme}: the label is shown`);
      assert.strictEqual(valueOf(over, o, 'font-size'), TOKEN[12], `${skin}/${theme}: at the 12 token`);
      assert.strictEqual(valueOf(first(b, 'gv-title-tag'), o, 'display'), 'none', `${skin}/${theme}: the label token leaves the heading (the line above says it)`);
    }
    for (const skin of ['floor', 'editorial', 'calm']) {
      const o = { theme, skin };
      assert.strictEqual(valueOf(over, o, 'display'), 'none', `${skin}/${theme}: Floor, Editorial and Calm draw no label line`);
      assert.strictEqual(valueOf(first(b, 'gv-hero-meta'), o, 'display'), 'none', `${skin}/${theme}: nor the figures line`);
      const tag = valueOf(first(b, 'gv-title-tag'), o, 'display');
      assert.ok(tag === null || tag === 'inline', `${skin}/${theme}: and the heading keeps its "B ·" where it always was`);
    }
  }
});

/* ---------- H8: the head is short ---------- */
check('H8 no tall minimum height or big bottom padding is left on the title row', () => {
  for (const skin of POSTER) for (const theme of THEMES) {
    const o = { theme, skin };
    for (const root of [restRoot({ settings: { skin }, workouts: streakWorkouts(2) }), trainingRoot('B · Push + Volume', { settings: { skin }, workouts: streakWorkouts(2) })]) {
      const stage = first(root, 'gv-hero-stage');
      assert.ok(stage.classList.contains('has-badge'), 'fixture: the stage carries the badge');
      const mh = valueOf(stage, o, 'min-height'), pb = valueOf(stage, o, 'padding-bottom');
      assert.ok(mh === null || parseFloat(mh) <= 80, `${skin}/${theme}: the stage's min-height was 104-192px; now ${mh}`);
      assert.ok(pb === null || parseFloat(pb) <= 16, `${skin}/${theme}: the stage's bottom padding was 76-114px; now ${pb}`);
      assert.strictEqual(valueOf(stage, o, 'display'), 'grid', `${skin}/${theme}: the stage is a two-column row: the word, then the badge`);
    }
  }
});

if (failed) { console.error(`\n${failed} check(s) failed`); process.exit(1); }
console.log('today hero one line OK');
