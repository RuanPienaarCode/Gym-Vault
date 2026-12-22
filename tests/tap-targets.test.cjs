'use strict';
/* THE NAMED CONTROLS HAVE A 44 x 44 HIT AREA (refinement step 1b, Dec 2026).

   A control that LOOKS small is fine; a control that is small to a thumb is not. Each control below is drawn at the size
   its design wants and gets its 44 x 44 hit area one of two ways, both read here through the real stylesheet
   (tests/css-cascade.js: specificity + source order, a skin's override included):

     own box    a min-height / min-width (or height / width) of 44px or more on the control itself;
     hit box    a transparent ::before / ::after, absolutely positioned on a positioned control, either 44px (or as big
                as the control when that is bigger) or reaching past the control by an inset on each side.

   The drawn size beside each control is its visible box where CSS cannot give it (a content-sized link, chip or row; measured
   in the harness), so what is proved is that the stylesheet ADDS the rest. The list is the one the brief named: Today's active-plan link and goal rows, Plans' "Log manually", Records' date links,
   Log's icon buttons and its date input, the exercise page's "Show larger", the timed screen's count-back (mute) button;
   and Calm's filter chips, Browse / Plan / + Exercise buttons and search inputs (a quiet skin that drew them at 27-40px).
   tests/w4-touch-boxes.test.cjs and f4-chip-hit.test.cjs pin the technique for the Floor/Editorial/Apex families; this file
   pins the outcome per control, in every skin and both themes.

   The browser harness (_preview/review-1b.mjs) hit-tests the real pages with elementFromPoint and is the oracle; the
   numbers are in the commit message. GV_STYLES_CSS points this file at a broken copy of the stylesheet (mutation testing). */
const assert = require('node:assert');
const cx = require('./css-cascade.js');

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').join('\n       ')); }
};

const all = cx.load();
const rules = all.filter(r => !/::?(before|after)\s*$/.test(r.selector));
const strip = pe => all.filter(r => new RegExp('::?' + pe + '\\s*$').test(r.selector)).map(r => Object.assign({}, r, { selector: r.selector.replace(new RegExp('::?' + pe + '\\s*$'), '') }));
const PSEUDO = { before: strip('before'), after: strip('after') };

const px = (chain, prop, rs) => {
  const hit = cx.declarationsFor(chain, [prop], rs)[0];
  if (!hit) return null;
  const v = cx.resolveVars(chain, hit.decl.value, rs).trim();
  if (/^-?\d+(\.\d+)?px$/.test(v)) return parseFloat(v);
  if (v === '0') return 0;
  return v;
};
const val = (chain, prop, rs) => { const c = cx.computed(chain, prop, rs || rules); return c ? cx.resolveVars(c.chain, c.value, rs || rules).trim() : null; };

/* One axis of a pseudo box: a declared size (`44px`, `max(100%, 44px)`) or the control's own size plus what the two insets add. */
function boxAxis(chain, pseudoRules, axis, ownSize) {
  const size = axis === 'h' ? 'height' : 'width';
  const [a, b] = axis === 'h' ? ['top', 'bottom'] : ['left', 'right'];
  const d = px(chain, size, pseudoRules);
  if (typeof d === 'number') return d;
  if (typeof d === 'string') {
    const m = /^max\(\s*100%\s*,\s*(\d+(?:\.\d+)?)px\s*\)$/.exec(d);
    if (m) return Math.max(ownSize, Number(m[1]));
    throw new Error(size + ' "' + d + '" is not a plain px or max(100%, Npx) size');
  }
  const ia = px(chain, a, pseudoRules), ib = px(chain, b, pseudoRules);
  const reach = (typeof ia === 'number' && ia < 0 ? -ia : 0) + (typeof ib === 'number' && ib < 0 ? -ib : 0);
  return ownSize + reach;
}

/* The hit area of a control: its own box, or a pseudo box, whichever is bigger on each axis. `drawn` is the control's
   visible size where CSS cannot give it (a content-sized chip): measured in the harness, named in the control's entry. */
function hit(chain, drawn) {
  const num = v => (typeof v === 'number' ? v : 0);
  const d = drawn || { h: 0, w: 0 };
  const out = {
    h: Math.max(num(px(chain, 'min-height', rules)), num(px(chain, 'height', rules)), d.h),
    w: Math.max(num(px(chain, 'min-width', rules)), num(px(chain, 'width', rules)), d.w),
    how: 'own box',
  };
  const pos = val(chain, 'position');
  const positioned = pos && pos !== 'static';
  for (const which of ['before', 'after']) {
    const rs = PSEUDO[which];
    if (!cx.declarationsFor(chain, ['content'], rs)[0]) continue;
    if (px(chain, 'position', rs) !== 'absolute') continue;
    if (!positioned) continue;                         // an absolute box with no positioned host is placed against something else
    const h = boxAxis(chain, rs, 'h', out.h), w = boxAxis(chain, rs, 'w', out.w);
    if (h > out.h || w > out.w) out.how = '::' + which;
    out.h = Math.max(out.h, h); out.w = Math.max(out.w, w);
  }
  return out;
}

/* ---------- the controls ---------- */

const GV = (...s) => s;
const CONTROLS = {
  'Running: Repeat this week / Set my week': { chain: GV('div.gv-run-actions', 'button.gv-btn.gv-btn-ghost'), drawn: { h: 0, w: 120 } },
  'Today: active plan link': { chain: GV('div.gv-today', 'div.gv-hero.gv-hero-today', 'div.gv-hero-head', 'button.gv-planswap'), drawn: { h: 16, w: 100 } },
  'Today: goal row': { chain: GV('div.gv-today', 'div.gv-goal-mini-list', 'div.gv-goal-mini'), drawn: { h: 35, w: 300 } },
  'Plans: Log manually (link)': { chain: GV('div.gv-plan-inuse', 'div.gv-card.gv-alsotoday.gv-plan-start', 'div.gv-alsotoday-main', 'button.gv-start-alt.gv-start-link'), drawn: { h: 16, w: 80 } },
  'Plans: Log manually (button)': { chain: GV('div.gv-plan-inuse', 'div.gv-card.gv-alsotoday.gv-plan-start', 'div.gv-start-pair', 'button.gv-btn.gv-btn-small.gv-btn-ghost.gv-start-alt'), drawn: { h: 28, w: 80 } },
  /* refinement L4: the Plans card's star, and the plan page's own controls (its title block, compact row, a day, a day's actions, the notes line) */
  'Plans: card star': { chain: GV('div.gv-card-list', 'div.gv-card.gv-plan-card', 'div.gv-card-actions', 'button.gv-icon-btn.gv-plan-fav'), drawn: { h: 36, w: 36 } },
  'Plan page: star / pencil / dots': { chain: GV('div.gv-plan-page', 'div.gv-toolbar.gv-toolbar-plan', 'div.gv-toolbar-actions', 'button.gv-icon-btn.gv-plan-more'), drawn: { h: 36, w: 36 } },
  'Plan page: How this plan runs': { chain: GV('div.gv-plan-page', 'button.gv-plan-runrow'), drawn: { h: 0, w: 200 } },
  'Plan page: a day (opens in place)': { chain: GV('div.gv-plan-page', 'ol.gv-plan-timeline', 'li.gv-plan-row', 'button.gv-plan-rowhead'), drawn: { h: 0, w: 300 } },
  'Plan page: a day\'s Start / Log manually': { chain: GV('div.gv-plan-page', 'ol.gv-plan-timeline', 'li.gv-plan-row', 'div.gv-plan-daypanel', 'div.gv-plan-daybody', 'div.gv-plan-dayactions', 'button.gv-btn.gv-btn-small.gv-btn-ghost'), drawn: { h: 28, w: 80 } },
  'Plan page: Notes line': { chain: GV('div.gv-plan-page', 'details.gv-plan-notes', 'summary'), drawn: { h: 0, w: 300 } },
  'Plan page: Up next bar Start': { chain: GV('div.gv-plan-page', 'div.gv-plan-bar', 'button.gv-btn.gv-plan-barstart'), drawn: { h: 40, w: 100 } },
  'Records: date link': { chain: GV('div.gv-card-list', 'div.gv-recrow', 'button.gv-recrow-session'), drawn: { h: 16, w: 50 } },
  'Log: icon button': { chain: GV('div.gv-card.gv-log-card', 'div.gv-log-set', 'button.gv-icon-btn'), drawn: { h: 40, w: 40 } },
  'Log: Remove exercise': { chain: GV('div.gv-card.gv-log-card', 'div.gv-log-ex-head', 'button.gv-icon-btn.gv-icon-btn-small.gv-log-remove'), drawn: { h: 28, w: 28 } },
  'Log: date input': { chain: GV('div.gv-logtop', 'div.gv-logtop-lead', 'div', 'div.gv-logtop-sub', 'input.gv-log-date'), drawn: { h: 0, w: 100 } },
  'Exercise: Show larger': { chain: GV('div.gv-mm-card', 'button.gv-icon-btn.gv-icon-btn-small.gv-mm-enlarge'), drawn: { h: 40, w: 40 } },
  'Timed screen: count-back (mute)': { chain: GV('div.gv-session-top', 'button.gv-icon-btn'), drawn: { h: 40, w: 40 } },
  /* refinement L2 (8 Dec 2026): the live set's header tools, the three actions and the pre-start screen's controls (lines added, none changed) */
  'Live set: sound in the header row': { chain: GV('div.gv-session-page', 'div.gv-session-top', 'div.gv-session-top-row', 'div.gv-session-tools', 'button.gv-icon-btn'), drawn: { h: 40, w: 40 } },
  'Live set: Skip exercise': { chain: GV('div.gv-session-page', 'div.gv-session-body.gv-session-body-plain', 'div.gv-session-rcbar', 'div.gv-session-actions', 'button.gv-btn.gv-btn-ghost.gv-btn-small.gv-session-skip.gv-session-act'), drawn: { h: 34, w: 90 } },
  'Live set: Skip exercise (poster sheet)': { chain: GV('div.gv-session-page', 'div.gv-session-body.gv-live', 'div.gv-live-sheet', 'div.gv-session-actions', 'button.gv-btn.gv-btn-ghost.gv-btn-small.gv-session-skip.gv-session-act'), drawn: { h: 34, w: 90 } },
  'Setup: Back': { chain: GV('div.gv-guidesetup', 'div.gv-toolbar', 'button.gv-icon-btn'), drawn: { h: 40, w: 40 } },
  'Setup: Guide switch': { chain: GV('div.gv-guidesetup', 'div.gv-segmented.gv-guide-seg', 'button.gv-segmented-btn'), drawn: { h: 34, w: 150 } },
  'Setup: rest between sets (minus / plus)': { chain: GV('div.gv-guidesetup', 'div.gv-card-list', 'div.gv-card.gv-optrow.gv-rest-row', 'div.gv-rest-stepper', 'button.gv-icon-btn.gv-rest-btn'), drawn: { h: 40, w: 40 } },
  /* refine 2026-12 lane 5b (8 Dec 2026): Profile's progress blocks (lines added, none changed). The calendar day is as wide as its
     column: 44.1px at 375, 49px at 414, 36.6px at 320 (the harness measures it; 320 is the one width a 7-column grid cannot reach 44 on). */
  'Profile: Goals link': { chain: GV('section.gv-card.gv-pg-card.gv-pg-week', 'div.gv-pg-head', 'button.gv-pg-link.gv-pg-goals'), drawn: { h: 0, w: 60 } },
  'Profile: Set a goal link': { chain: GV('section.gv-card.gv-pg-card.gv-pg-week', 'div.gv-pg-cols', 'div.gv-pg-col.gv-pg-col-workouts', 'button.gv-pg-link.gv-pg-set'), drawn: { h: 0, w: 90 } },
  'Profile: calendar month arrow': { chain: GV('section.gv-card.gv-pg-card.gv-pg-cal', 'div.gv-pg-calhead', 'button.gv-pg-nav.gv-pg-prev'), drawn: { h: 0, w: 0 } },
  'Profile: calendar day': { chain: GV('section.gv-card.gv-pg-card.gv-pg-cal', 'div.gv-pg-grid', 'button.gv-pg-day'), drawn: { h: 0, w: 44 } },
  'Profile: Log a past session': { chain: GV('section.gv-card.gv-pg-card.gv-pg-cal', 'button.gv-btn.gv-btn-ghost.gv-pg-log'), drawn: { h: 0, w: 150 } },
  'Profile: Records row': { chain: GV('div.gv-card.gv-optrow.gv-pg-records'), drawn: { h: 0, w: 300 } },
  /* refinement 5c (8 Dec 2026): the Reminders page, the Profile row and the nudge card (lines added, none changed) */
  'Reminders: time field': { chain: GV('div.gv-card.gv-rem-card', 'label.gv-rem-timerow', 'input.gv-rem-time'), drawn: { h: 0, w: 112 } },
  'Reminders: a weekday button': { chain: GV('div.gv-card.gv-rem-card', 'div.gv-rem-days', 'button.gv-chip.gv-rem-day'), drawn: { h: 0, w: 0 } },
  'Reminders: Use my plan\'s days': { chain: GV('div.gv-card.gv-rem-card', 'div.gv-rem-head', 'button.gv-rem-plan'), drawn: { h: 0, w: 120 } },
  'Reminders: Add to calendar': { chain: GV('div.gv-card.gv-rem-card', 'button.gv-btn.gv-rem-add'), drawn: { h: 0, w: 300 } },
  'Reminders: nudge switch row': { chain: GV('div.gv-card.gv-rem-card', 'div.gv-rem-switchrow'), drawn: { h: 0, w: 300 } },
  'Reminders: nudge stepper (minus / plus)': { chain: GV('div.gv-card.gv-rem-card', 'div.gv-rem-steprow', 'div.gv-rem-stepper', 'button.gv-icon-btn.gv-rem-step'), drawn: { h: 0, w: 0 } },
  'Today: nudge Start': { chain: GV('div.gv-today', 'div.gv-card.gv-rem-nudge', 'div.gv-rem-nudge-actions', 'button.gv-btn.gv-btn-small.gv-rem-nudge-start'), drawn: { h: 0, w: 80 } },
  'Today: nudge cross': { chain: GV('div.gv-today', 'div.gv-card.gv-rem-nudge', 'div.gv-rem-nudge-actions', 'button.gv-icon-btn.gv-rem-nudge-x'), drawn: { h: 0, w: 0 } },
  'Profile: Reminders row': { chain: GV('div.gv-card.gv-optrow.gv-rem-link'), drawn: { h: 0, w: 300 } },
  /* refinement 5d (Dec 2026): the workout builder's two ways in (its own controls are pinned in builder-layout.test.cjs) */
  'Plans: Build a workout': { chain: GV('div.gv-wb-entryrow', 'button.gv-btn.gv-btn-ghost.gv-wb-entry'), drawn: { h: 40, w: 160 } },
  'Plan page: a day\'s Add from library': { chain: GV('div.gv-plan-page', 'ol.gv-plan-timeline', 'li.gv-plan-row', 'div.gv-plan-daypanel', 'div.gv-plan-daybody', 'div.gv-plan-dayactions', 'div.gv-wb-addrow', 'button.gv-add-line.gv-wb-fromlib'), drawn: { h: 40, w: 140 } },
};
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];

check('the named controls are at least 44px', () => {
  const bad = [];
  let n = 0;
  for (const [name, c] of Object.entries(CONTROLS)) {
    for (const skin of SKINS) for (const theme of ['dark', 'light']) {
      /* a phone's pane is narrow; the host classes a phone adds are what a hit area is bought with in several rules */
      for (const o of [{ narrow: true }, { narrow: true, host: ['is-mobile', 'is-phone'] }]) {
        n++;
        const h = hit(cx.appChain(Object.assign({ theme, skin }, o), ...c.chain), c.drawn);
        if (h.h < 44 || h.w < 44) bad.push(`${name} / ${skin} / ${theme} / ${o.host ? 'phone' : 'narrow pane'}: ${h.w} x ${h.h} (${h.how})`);
      }
    }
  }
  assert.ok(n >= 9 * 5 * 2 * 2, 'ran ' + n + ' probes');
  assert.ok(n >= Object.keys(CONTROLS).length * 5 * 2 * 2, 'every named control (the L2 ones included) ran in every skin: ' + n + ' probes');
  const seen = new Set(), lines = [];
  for (const l of bad) { const k = l.split(' / ')[0] + ' / ' + l.split(' / ')[1]; if (!seen.has(k)) { seen.add(k); lines.push(l); } }
  assert.strictEqual(lines.length, 0, lines.length + ' control(s) under 44 x 44 (the first skin/theme that shows each):\n' + lines.join('\n'));
});

/* ---------- Calm ---------- */

const CALM = {
  'filter chip': { chain: GV('div.gv-chips', 'button.gv-chip'), drawn: { h: 27, w: 0 } },
  'Browse button': { chain: GV('div.gv-toolbar', 'button.gv-btn.gv-btn-ghost'), drawn: { h: 37, w: 80 } },
  'Plan button': { chain: GV('div.gv-toolbar', 'div.gv-toolbar-actions', 'button.gv-btn.gv-btn-ghost.gv-btn-small'), drawn: { h: 28, w: 70 } },
  '+ Exercise button': { chain: GV('div.gv-toolbar', 'button.gv-btn'), drawn: { h: 37, w: 100 } },
  'search input': { chain: GV('div.gv-toolbar', 'input.gv-search'), drawn: { h: 0, w: 200 } },
};
check('calm controls are at least 44px', () => {
  const bad = [];
  for (const [name, c] of Object.entries(CALM)) {
    for (const theme of ['dark', 'light']) for (const o of [{ narrow: true }, { narrow: true, host: ['is-mobile', 'is-phone'] }]) {
      const h = hit(cx.appChain(Object.assign({ theme, skin: 'calm' }, o), ...c.chain), c.drawn);
      if (h.h < 44 || h.w < 44) bad.push(`${name} / ${theme} / ${o.host ? 'phone' : 'narrow pane'}: ${h.w} x ${h.h} (${h.how})`);
    }
  }
  const seen = new Set(), lines = [];
  for (const l of bad) { const k = l.split(' / ')[0]; if (!seen.has(k)) { seen.add(k); lines.push(l); } }
  assert.strictEqual(lines.length, 0, lines.length + ' Calm control(s) under 44 x 44:\n' + lines.join('\n'));
});

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('tap-targets: all checks passed');
