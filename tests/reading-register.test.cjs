'use strict';
/* THE TWO REGISTERS, on the two pages that were wearing the wrong one
   (issues #11 and #12).

   Editorial Floor divides every screen in two. READING surfaces are paper,
   1px hairlines, and the accent used only as a highlight. ACTING surfaces
   get exactly ONE lime flood, under the thumb. The 0.10.2 audit found two
   reading pages dressed as acting ones:

     Plan detail — coaching prose, day lists, equipment tags — gave every
     day card a solid Start. A six-day plan was six acting blocks with
     nothing for the eye to land on, and the day cards carried a 2px ink top
     border, which is acting weight on a reading card.

   Neither page lost an action. This is register, not function: every Start
   still starts, the measurement modal and the camera still open. What
   changed is which of them shouts.

   A `gv-btn` with no `gv-btn-ghost` beside it is the solid primary — that is
   the thing being counted here. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', 'src');
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/* Every `class:` value that names gv-btn, whether a literal or a template. */
const buttonClasses = src => [...src.matchAll(/class:\s*(`[^`]*`|'[^']*')/g)]
  .map(m => m[1].slice(1, -1))
  .filter(c => /\bgv-btn\b/.test(c));

/* Solid = says gv-btn and does NOT hand out a ghost/danger/small-ghost
   variant. A template that interpolates gv-btn-ghost counts as ghost-capable
   and is judged by the page's own logic, tested separately below. */
const isSolid = c => !/gv-btn-ghost|gv-btn-danger-ghost/.test(c);

/* ---- GUARD 1: plan detail has ONE acting Start, and it is conditional ---- */
{
  const src = strip(read('page-plans.js'));

  /* 24 Nov 2026: the ONE flood is the start card at the top of the page
     (today's day, or the plan's next one, so a Friday plan can be done on a
     Tuesday). Every day card's Start is therefore ghost. */
  assert.match(src, /class: 'gv-btn gv-btn-small gv-btn-ghost',\s*type: 'button',\s*onclick: \(\) => ctx\.start\(plan, day\)/,
    "the day-card Start must be ghost — the start card at the top is the page's one flood");
  /* L4 (Dec 2026): the page's one flood is the sticky Up next bar, its day chosen by plan-week.buildWeek from the real date.
     The old start card (startDayFor) is gone from the plan page; the Plans list's In use strip keeps it. */
  assert.match(src, /const today = todayISO\(\);[\s\S]*?const week = buildWeek\(\{ plan, workouts: ctx\.data\.workouts \|\| \[\], today, weekStart: settings\.weekStart \}\)/,
    'the plan page chooses its next session from the real date, through buildWeek');
  assert.match(src, /root\.append\(el\('div', \{ class: 'gv-plan-bar' \}/,
    'the plan page ends with one sticky Up next bar');
  /* 25 Nov 2026 (audit #9): on the Plans LIST an add-on's or backup's In use card
     takes a ghost Start (opts.ghost), so the main plan's is the one flood there.
     The class is therefore a template; judged by its fixed part, it is still the
     only small button on the page that is solid by default. */
  const fixedPart = c => c.replace(/\$\{[^}]*\}/g, '');
  const solids = buttonClasses(src).map(fixedPart).filter(isSolid).filter(c => /gv-btn-small/.test(c));
  assert.deepStrictEqual(solids, ['gv-btn gv-btn-small gv-plan-go'],
    'the only solid small button on the Plans page is the start card\'s Start');

  /* Start must survive on EVERY day. This is a change of register, not of
     function: starting a specific day from the plan is a real action. */
  /* ctx.start since issue #28: Settings → Start opens decides Guided or the
     log, and ctx.startAlt (the other way) sits beside it. */
  /* L4: a day has its Start in two places, the opened row of the timeline (read view) and its edit-mode card.
     On a phone in Apex the opened day is its own panel (phoneDayPanel): the third view, with the same two ways in. */
  const starts = [...src.matchAll(/ctx\.start\(plan, day\)/g)];
  assert.strictEqual(starts.length, 3,
    'exactly three Start handlers, one per day in each view — dropping it from non-today days would remove a real action');
  assert.strictEqual([...src.matchAll(/ctx\.startAlt\(plan, day\)/g)].length, 3, 'and the other way beside it, once per day in each view');
}

/* ---- GUARD 2: plan-detail day cards are a hairline, not acting weight ---- */
{
  const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = css.match(/\.gv-day-card\s*\{[^}]*\}/);
  assert.ok(rule, '.gv-day-card rule missing');
  assert.match(rule[0], /border-top:\s*1px solid/,
    'a 2px ink rule is the acting register\'s weight; a reading card gets a hairline');
  assert.ok(!/border-top:\s*2px solid var\(--gv-ink\)/.test(rule[0]),
    'the 2px ink top border is what made six day cards read as six things to do');
}

/* ---- GUARD 3: Profile has ZERO floods ---- */
{
  const src = strip(read('page-profile.js'));
  const solid = buttonClasses(src).filter(isSolid);
  assert.deepStrictEqual(solid, [],
    `Profile is a reading dossier and must carry no solid primary — found: ${solid.join(' | ')}`);

  /* Both actions still exist. Demoting them must not have removed them. */
  assert.match(src, /openAddMeasurement\(ctx\)/, 'the measurement modal must still be reachable');
  assert.match(src, /list\.length \? 'New photo' : 'First photo'/, 'the camera must still be reachable');

  /* And no flood was invented elsewhere to "replace" them. */
  assert.ok(!/gv-btn-go/.test(src),
    'zero floods means zero — logging a weight and taking a photo are not floor CTAs');
}

/* ---- GUARD 4: the Profile avatar is paper, not a filled block ---- */
{
  const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = css.match(/\.gv-profile-avatar\s*\{[^}]*\}/);
  assert.ok(rule, '.gv-profile-avatar rule missing');
  assert.match(rule[0], /background:\s*var\(--gv-surface\)/,
    'the avatar must be paper — a filled ink cube is a flood, and it is nowhere near a thumb');
  assert.match(rule[0], /border:\s*1px solid/, 'paper needs its hairline or it disappears');

  const dark = css.match(/\.theme-dark[^{]*\.gv-profile-avatar\s*\{[^}]*\}/);
  assert.ok(dark, 'the dark-theme avatar rule must stay — it is what keeps the glyph legible');
  assert.ok(!/background:\s*var\(--gv-lime\)/.test(dark[0]),
    'dark mode must not flip the avatar back to a filled accent block');
}

console.log('reading register OK (plan detail floods only its start card; Profile floods nothing; both keep every action)');
