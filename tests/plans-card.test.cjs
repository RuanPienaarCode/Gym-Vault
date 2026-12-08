'use strict';
/* THE PLANS LIST CARD (refinement L4, Dec 2026: contract B).

   A card was 283 to 308px at 414 (a name, two tags, three day pills, a line of kit, a role dropdown, an Active switch and a sentence
   under it). Now it is one tap target of about 104px:

     B10  a 56px picture slot; the name at the 20 token on ONE line (17 in Calm); a 7-cell week strip (M T W T F S S, lit from the
          day headings) with the any-day count and the role tag; ONE kit line; the star. No switch, no select. A paused plan says
          "Paused" quietly, beside its name.
     B11  the whole card opens the plan; the star is the only other control and never opens it. The list keeps its title, search,
          Browse and "+ Plan" (the positional toolbar CSS pinned by audit-1125-styles-design), "In use", Filters and "How plans work".
     B12  the "In use" kicker is one line and ends in an ellipsis rather than wrapping.

   The markup comes from the real page-plans.js in a fake DOM; the sizes from tests/css-cascade.js through tests/plan-css-probe.js
   (specificity + source order over the real stylesheet), so the card's height is the sum of the boxes the stylesheet gives it.
   The browser harness is the oracle for what is laid out (104px at 414 and at 375). GV_STYLES_CSS points at a broken copy (mutation). */
const assert = require('node:assert');
const Module = require('node:module');
const { makeDocument, fire, flat, byTag, hasClass, obsidianStub } = require('./plans-dom-stub');
const probe = require('./plan-css-probe');

global.document = makeDocument();
const origLoad = Module._load;
Module._load = (req, ...rest) => (req === 'obsidian' ? obsidianStub : origLoad(req, ...rest));
const plansPage = require('../src/page-plans');
require('../src/page-exercise-detail'); /* the card loads it only for an exercise with a picture: put it in the require cache under the stub */
Module._load = origLoad;
const { todayISO, weekdayKey } = require('../src/dates');
const { WEEKDAYS } = require('../src/constants');

let n = 0;
const check = (name, fn) => { fn(); n++; console.log(`  ok   ${name}`); };
const SKINS = ['apex', 'lockin', 'floor', 'editorial', 'calm'];
const THEMES = ['light', 'dark'];

const mkDay = (name, weekday, exercises) => {
  const items = (exercises || []).map(e => ({ exercise: e, sets: 3, target: '10' }));
  return { name, weekday, notes: [], items, parts: items.map(item => ({ kind: 'item', item })) };
};
const mkPlan = (name, fm, days) => ({ name, file: { path: `Gym/Plans/${name}.md` }, fm: { active: false, ...fm }, model: { intro: [], days } });
const ex = (name, fm) => ({ name, fm: { type: 'strength', ...fm }, file: { path: `Gym/Exercises/${name}.md` } });
const EXERCISES = [ex('Pull-ups', { equipment: 'bar' }), ex('Step-ups', { equipment: 'box' }), ex('Dips', { equipment: 'dumbbells' }), ex('Squat', { equipment: 'bodyweight' })];

const GOTB = mkPlan('Get Over The Bar', { active: true }, [mkDay('A', 'mon', ['Pull-ups']), mkDay('B', 'wed', ['Step-ups']), mkDay('C', 'thu', ['Dips'])]);
const REST = mkPlan('Rest & Recovery', { parallel: true, fallback: true, paused: true }, [mkDay('Rest', 'any', ['Squat'])]);
const MIXED = mkPlan('Trail Base', { parallel: true }, [mkDay('Swim', 'tue', ['Squat']), mkDay('Long Run', 'sat', ['Squat']), mkDay('Easy', 'any', ['Squat']), mkDay('Easy 2', 'any', ['Squat'])]);
const PLANS = [GOTB, REST, MIXED];

function render(plans, extra) {
  const calls = { nav: [], fav: [] };
  const ctx = {
    data: { plans, exercises: EXERCISES, workouts: [] }, app: {}, state: { params: {} },
    io: { setFavourite: async (p, on) => { calls.fav.push([p.name, on]); return true; } },
    nav: (...a) => calls.nav.push(a), rerender: () => {}, reload: () => {}, notice: () => {},
    activePlan: () => GOTB, mainPlans: () => plans.filter(p => !p.fm.parallel && !p.fm.fallback),
    backTo: f => f, back: () => {}, ...(extra || {}),
  };
  const root = global.document.createElement('div');
  plansPage.render(ctx, root);
  return { root, calls, ctx };
}
const cardOf = (root, name) => flat(root).find(x => hasClass(x, 'gv-plan-card') && new RegExp(`^Open ${name},`).test(x.attrs['aria-label']));
const inCard = (card, cls) => flat(card).filter(x => x.nodeType === 1 && hasClass(x, cls));
const stopEvt = () => ({ target: { closest: () => null }, stopPropagation() { this.stopped = true; } });

/* ---------- B10: what the card holds ---------- */

check('B10 a card has no switch and no select, and exactly one control inside it: the star', () => {
  const { root } = render(PLANS);
  for (const p of PLANS) {
    const card = cardOf(root, p.name);
    assert.ok(card, p.name);
    assert.strictEqual(flat(card).filter(x => x.attrs && x.attrs.role === 'switch').length, 0, `${p.name}: no switch`);
    assert.strictEqual(byTag(card, 'select').length, 0, `${p.name}: no select`);
    assert.strictEqual(inCard(card, 'gv-plan-switch').length + inCard(card, 'gv-plan-role-select').length, 0, `${p.name}: none of the old control classes`);
    const buttons = byTag(card, 'button');
    assert.deepStrictEqual(buttons.map(b => b.attrs['aria-label']), [`Favourite ${p.name}`], `${p.name}: the star is the only button`);
  }
});

check('B10 the week strip lights the days of the day headings, in M T W T F S S order; any-day sessions are a count, not a lit cell', () => {
  const { root } = render(PLANS);
  const cells = card => inCard(card, 'gv-plan-cell');
  const letters = c => cells(c).map(x => x.textContent).join('');
  const lit = c => cells(c).map((x, i) => (hasClass(x, 'on') ? WEEKDAYS[i] : null)).filter(Boolean);
  const g = cardOf(root, 'Get Over The Bar'), t = cardOf(root, 'Trail Base'), r = cardOf(root, 'Rest & Recovery');
  assert.strictEqual(letters(g), 'MTWTFSS');
  assert.deepStrictEqual(lit(g), ['mon', 'wed', 'thu']);
  assert.deepStrictEqual(lit(t), ['tue', 'sat'], 'two real days lit; the two any-day sessions light nothing');
  assert.deepStrictEqual(lit(r), [], 'an any-day-only plan lights no cell');
  assert.deepStrictEqual(inCard(g, 'gv-plan-anycount').length, 0, 'no any-day sessions: no count');
  assert.deepStrictEqual(inCard(t, 'gv-plan-anycount').map(x => x.textContent), ['+2']);
  assert.deepStrictEqual(inCard(r, 'gv-plan-anycount').map(x => x.textContent), ['+1']);
});

check('B10 the strip says the same in words (a picture is not read aloud): the days, and the any-day sessions', () => {
  const { root } = render(PLANS);
  const label = name => inCard(cardOf(root, name), 'gv-plan-strip')[0].attrs['aria-label'];
  assert.strictEqual(label('Get Over The Bar'), 'Trains Monday, Wednesday and Thursday');
  assert.strictEqual(label('Trail Base'), 'Trains Tuesday and Saturday, plus 2 any-day sessions');
  assert.strictEqual(label('Rest & Recovery'), 'Trains on 1 any-day session');
});

check('B10 the role is one tag (Main / Add-on / Backup); "Paused" appears only on a paused plan, beside the name, and the card says so', () => {
  const { root } = render(PLANS);
  const tag = name => inCard(cardOf(root, name), 'gv-plan-tag').map(x => x.textContent);
  assert.deepStrictEqual(tag('Get Over The Bar'), ['Main']);
  assert.deepStrictEqual(tag('Trail Base'), ['Add-on']);
  assert.deepStrictEqual(tag('Rest & Recovery'), ['Backup']);
  const paused = name => inCard(cardOf(root, name), 'gv-plan-paused');
  assert.strictEqual(paused('Get Over The Bar').length, 0);
  assert.strictEqual(paused('Trail Base').length, 0);
  assert.deepStrictEqual(paused('Rest & Recovery').map(x => x.textContent), ['Paused']);
  assert.ok(hasClass(cardOf(root, 'Rest & Recovery'), 'is-paused') && !hasClass(cardOf(root, 'Trail Base'), 'is-paused'));
  assert.ok(/, paused$/.test(cardOf(root, 'Rest & Recovery').attrs['aria-label']), 'and a screen reader hears it');
  const nameRow = inCard(cardOf(root, 'Rest & Recovery'), 'gv-plan-name')[0];
  assert.ok(inCard(nameRow, 'gv-plan-paused').length === 1, 'Paused sits in the name row (the strip row has no room for it)');
});

check('B10 ONE kit line: "<days> · <the kit, two names and +n>"; "No equipment" when nothing is carried', () => {
  const { root } = render(PLANS);
  const meta = name => inCard(cardOf(root, name), 'gv-plan-meta').map(x => x.textContent);
  assert.deepStrictEqual(meta('Get Over The Bar'), ['3 days / week · Pull-up bar, Box or step +1']);
  assert.deepStrictEqual(meta('Rest & Recovery'), ['1 session, any day · No equipment']);
  assert.strictEqual(meta('Trail Base').length, 1);
});

check('B10 the picture slot is 56px: the neutral slot (type icon) when no exercise has a picture, the first picture when one does', () => {
  const { root } = render(PLANS);
  const slot = inCard(cardOf(root, 'Get Over The Bar'), 'gv-plan-slot');
  assert.strictEqual(slot.length, 1);
  assert.ok(hasClass(slot[0], 'gv-plan-slot-neutral'), 'no `image` on any exercise: the neutral slot');
  assert.strictEqual(slot[0].attrs['aria-hidden'], 'true', 'decorative: the name is beside it');
  const withPic = [ex('Pull-ups', { equipment: 'bar', image: 'https://example.invalid/pullup.jpg' }), ...EXERCISES.slice(1)];
  const r2 = render(PLANS, { data: { plans: PLANS, exercises: withPic, workouts: [] } });
  const s2 = inCard(cardOf(r2.root, 'Get Over The Bar'), 'gv-plan-slot')[0];
  assert.ok(!hasClass(s2, 'gv-plan-slot-neutral'));
  const img = flat(s2).find(x => x.tag === 'img');
  assert.ok(img && img.attrs.src === 'https://example.invalid/pullup.jpg', 'the exercise\'s first picture');
  assert.strictEqual(img.attrs.alt, '', 'decorative');
});

/* ---------- B11: one tap target; the list keeps its other controls ---------- */

check('B11 the whole card is one tap target that opens the plan; the star is the one thing inside that does not', () => {
  const { root, calls } = render(PLANS);
  const card = cardOf(root, 'Get Over The Bar');
  assert.strictEqual(card.attrs.role, 'button');
  assert.strictEqual(card.attrs.tabindex, '0');
  fire(card, 'click', { target: { closest: () => null } });
  assert.deepStrictEqual(calls.nav, [['plans', { plan: 'Get Over The Bar' }]]);
  calls.nav.length = 0;
  fire(card, 'click', { target: { closest: sel => (sel === 'button' ? {} : null) } });
  assert.strictEqual(calls.nav.length, 0, 'a click that lands on a button inside the card is that button\'s, not the card\'s');
  const star = byTag(card, 'button')[0];
  const e = stopEvt();
  fire(star, 'click', e);
  assert.strictEqual(e.stopped, true, 'the star stops the click');
});

check('B11 the list keeps title, search, Browse and + Plan in that order (the positional toolbar CSS), then In use, Filters, How plans work', () => {
  const { root } = render(PLANS);
  const bar = flat(root).find(x => hasClass(x, 'gv-toolbar'));
  assert.deepStrictEqual(bar.children.map(c => c.tag), ['h2', 'input', 'button', 'button']);
  assert.ok(hasClass(bar.children[0], 'gv-toolbar-title') && hasClass(bar.children[1], 'gv-search') && hasClass(bar.children[3], 'gv-plan-add'));
  assert.strictEqual(bar.children[0].textContent, 'Training plans');
  assert.strictEqual(bar.children[2].textContent, 'Browse');
  assert.ok(inCard(root, 'gv-plan-inuse').length === 1, 'In use strip');
  assert.ok(inCard(root, 'gv-plan-help').length === 1, 'How plans work');
  assert.ok(inCard(root, 'gv-plan-filters').length === 1, 'Filters');
});

check('B12 the In use kicker names the next day by its short weekday ("Next · Wed"), never the long one that wrapped', () => {
  const key = weekdayKey(todayISO());
  const other = WEEKDAYS[(WEEKDAYS.indexOf(key) + 2) % 7];
  const plan = mkPlan('Only Plan', { active: true }, [mkDay('Solo', other, ['Pull-ups'])]);
  const { root } = render([plan], { activePlan: () => plan, mainPlans: () => [plan] });
  const kicker = flat(root).find(x => hasClass(x, 'gv-plan-start') ).children[0].children[0].textContent;
  const short = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' }[other];
  assert.strictEqual(kicker, `Main plan · Next · ${short}`);
});

/* ---------- the stylesheet: the sizes the card is held to ---------- */

const card = (skin, theme, ...inner) => probe.chain({ skin, theme, phone: true, narrow: true }, 'div.gv-card-list', 'div.gv-card.gv-plan-card', ...inner);

check('B10 the card is 104px: border + padding + the name\'s 24px line + the 22px strip row + one 16px kit line, in every skin and both themes', () => {
  for (const skin of SKINS) for (const theme of THEMES) {
    const c = card(skin, theme);
    const main = card(skin, theme, 'div.gv-plan-main');
    const name = card(skin, theme, 'div.gv-plan-main', 'div.gv-plan-name');
    const week = card(skin, theme, 'div.gv-plan-main', 'div.gv-plan-weekrow');
    const cell = card(skin, theme, 'div.gv-plan-main', 'div.gv-plan-weekrow', 'span.gv-plan-strip', 'span.gv-plan-cell');
    const meta = card(skin, theme, 'div.gv-plan-main', 'div.gv-plan-meta');
    const pad = probe.box(c, 'padding');
    const height = 2 * probe.border(c) + pad[0] + pad[2]
      + probe.len(name, 'line-height')
      + probe.len(week, 'margin-top') + probe.len(cell, 'height')
      + probe.box(meta, 'margin')[0] + probe.len(meta, 'line-height');
    assert.strictEqual(height, 104, `${skin}/${theme}: card height`);
    assert.ok(height <= 120, `${skin}/${theme}: under the 120px ceiling`);
    assert.ok(height > 56 + pad[0] + pad[2], `${skin}/${theme}: taller than the 56px slot, so the slot never sets the height`);
    assert.strictEqual(probe.len(main, 'flex-shrink', 1), 1);
  }
});

check('B10 the picture slot is a 56px square that cannot shrink', () => {
  for (const skin of SKINS) {
    const slot = card(skin, 'dark', 'span.gv-plan-slot');
    assert.strictEqual(probe.len(slot, 'width'), 56, skin);
    assert.strictEqual(probe.len(slot, 'height'), 56, skin);
    assert.strictEqual(probe.value(slot, 'flex'), '0 0 56px', skin);
  }
});

check('B10 the name is on the 20 token (17 in Calm) and one line that ends in an ellipsis, in every skin', () => {
  for (const skin of SKINS) for (const theme of THEMES) {
    const name = card(skin, theme, 'div.gv-plan-main', 'div.gv-plan-name');
    assert.strictEqual(probe.len(name, 'font-size'), skin === 'calm' ? 17 : 20, `${skin}/${theme}: name size`);
    const text = card(skin, theme, 'div.gv-plan-main', 'div.gv-plan-name', 'span.gv-plan-name-text');
    assert.strictEqual(probe.value(text, 'white-space'), 'nowrap', `${skin}: nowrap`);
    assert.strictEqual(probe.value(text, 'text-overflow'), 'ellipsis', `${skin}: ellipsis`);
    assert.strictEqual(probe.value(text, 'overflow'), 'hidden', `${skin}: overflow`);
    assert.strictEqual(probe.len(text, 'min-width'), 0, `${skin}: can shrink below its text`);
    assert.strictEqual(probe.len(name, 'padding-right'), 44, `${skin}: clear of the 44px star`);
  }
  const calm = card('calm', 'light', 'div.gv-plan-main', 'div.gv-plan-name');
  assert.strictEqual(probe.value(calm, 'text-transform'), 'none', 'Calm: sentence case');
});

check('B10 the star is out of flow in the card\'s top right corner (the strip row runs under it)', () => {
  for (const skin of SKINS) {
    const c = card(skin, 'dark');
    assert.strictEqual(probe.value(c, 'position'), 'relative', skin);
    const actions = card(skin, 'dark', 'div.gv-card-actions');
    assert.strictEqual(probe.value(actions, 'position'), 'absolute', skin);
    assert.strictEqual(probe.value(actions, 'top'), '0', skin);
    assert.strictEqual(probe.value(actions, 'right'), '0', skin);
  }
});

check('B12 the In use kicker is one line, ends in an ellipsis, and its box can shrink, in every skin', () => {
  for (const skin of SKINS) for (const theme of THEMES) {
    const k = probe.chain({ skin, theme, phone: true, narrow: true }, 'div.gv-plan-inuse', 'div.gv-card.gv-alsotoday.gv-plan-start', 'div.gv-alsotoday-main', 'div.gv-kicker');
    assert.strictEqual(probe.value(k, 'white-space'), 'nowrap', `${skin}/${theme}`);
    assert.strictEqual(probe.value(k, 'text-overflow'), 'ellipsis', `${skin}/${theme}`);
    assert.strictEqual(probe.value(k, 'overflow'), 'hidden', `${skin}/${theme}`);
    const main = probe.chain({ skin, theme, phone: true, narrow: true }, 'div.gv-plan-inuse', 'div.gv-card.gv-alsotoday.gv-plan-start', 'div.gv-alsotoday-main');
    assert.strictEqual(probe.len(main, 'min-width'), 0, `${skin}/${theme}: min-width 0`);
  }
});

console.log(`plans card OK (${n} checks)`);
