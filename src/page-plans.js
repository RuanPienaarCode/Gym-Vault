'use strict';
/* Plans — list, detail, and structural edits (add day / add exercise line).
   The plan note stays the source of truth: heavier editing is one tap away
   via "Open note", and everything written here round-trips through
   plan-parse so hand-written coaching cues survive. */

const { el, ico, prose, clickableCard, backButton, toggleRow, emptyLine, clear } = require('./dom');
const { WEEKDAYS, WEEKDAY_LABELS, startModes } = require('./constants');
const { addItem, removeItemAt, moveItem, updateItem, isRestDay, parsePrescription, isPaused, isFavourite, planRole, rxLabel, splitDose, roleOf, startDayFor, ROLE_RANK } = require('./plan-parse');
const { equipmentFor, equipmentKeys, equipmentTokens, planExerciseNames, labelFor } = require('./equipment');
const { MUSCLE_GROUPS } = require('./constants');
const { weightUnit } = require('./units');
const { FormModal, ConfirmModal } = require('./modals');
const { todayISO, weekdayKey, fmtShort } = require('./dates');
const { sameName, num } = require('./stats');
const { findMissingExercises } = require('./data');
const { buildWeek, weeksTrained, stripCells, kitLine } = require('./plan-week');
const { names } = require('./overlap-ui');
const { PlanRunModal } = require('./plan-run-sheet');
const { exerciseRecap } = require('./recap');
const { weekProgress } = require('./progress');
const { parseFrontmatter } = require('./markdown');
const { copyName, duplicateFm } = require('./workout-builder-logic');
const { openBuilder } = require('./workout-builder');
const { usesPhoneHome, goButton, ghostButton, textButton, titleWords, titleFit } = require('./page-home');
const thumb = require('./exercise-thumb');
const { hasClip, goesAhead } = require('./exercise-still');
const { room, roomTitle, roomLabel, iconSlab, rowText, searchField, brightCard, pair } = require('./phone-ui');

/* SAVES OF ONE PLAN ARE SERIAL, AND THE REFRESH WAITS FOR THEM (L2-01).

   Edit mode saves on every `change`, and the row's `focusout` reloads the
   page. Both used to fire in the same task: the reload read the note while the
   save was still landing (Obsidian's cachedRead serves the OLD text until the
   write resolves), rebuilt the model from that stale text, and the NEXT edit
   then saved the stale model over the first one — the user typed 5 sets and
   the note kept 3. So: one queue per plan record (a new save waits for the
   previous; every save writes the whole model, so a later one carries every
   earlier edit), and anything that reloads first waits for the queue to drain. */
const saveTail = new WeakMap();   // plan record -> tail of its save queue (never rejects)

function saveSerial(ctx, plan) {
  const run = (saveTail.get(plan) || Promise.resolve()).then(() => ctx.io.savePlan(plan));
  const tail = run.catch(() => {});
  saveTail.set(plan, tail);
  tail.then(() => { if (saveTail.get(plan) === tail) saveTail.delete(plan); });
  return run;
}

async function savesSettled(plan) {
  for (;;) {
    const tail = saveTail.get(plan);
    if (!tail) return;
    await tail;
    if (saveTail.get(plan) === tail) return;   // nothing newer was queued while we waited
  }
}

/* NEVER RE-RENDER UNDER A PRESS (the swallowed first click on Done).

   Pressing a button moves focus out of the field being edited on MOUSEDOWN, so
   the row's `focusout` reload re-rendered the page before the press ended; the
   button the finger was on no longer existed on release, the browser dropped the
   click, and Done (or any control outside the row) needed a second tap. A reload
   that is due while a pointer is down therefore waits until the press is over.
   The watcher is installed when an edit row is built (before any press), once per
   document, and a lost pointerup cannot hold the reload for more than PRESS_CAP_MS.
   The document listeners go through the plugin's registerDomEvent so disabling
   the plugin removes them; a bare addEventListener is only the fallback when no
   plugin is reachable. */
const PRESS_CAP_MS = 1500;
const pressOfDoc = new WeakMap();   // document -> { down, waiters }

function pressWatch(doc, ctx) {
  if (!doc || typeof doc.addEventListener !== 'function') return null;
  let s = pressOfDoc.get(doc);
  if (s) return s;
  s = { down: false, waiters: [] };
  const plugin = ctx && ctx.plugin;
  const on = (ev, fn) => (plugin && typeof plugin.registerDomEvent === 'function'
    ? plugin.registerDomEvent(doc, ev, fn, true)
    : doc.addEventListener(ev, fn, true));
  const flush = () => { s.down = false; for (const fn of s.waiters.splice(0)) fn(); };
  on('pointerdown', () => { s.down = true; });
  /* After the click that follows pointerup has been delivered. */
  const end = () => setTimeout(flush, 50);
  on('pointerup', end);
  on('pointercancel', end);
  pressOfDoc.set(doc, s);
  return s;
}

function afterPress(ctx, fn) {
  const s = pressWatch(typeof document !== 'undefined' ? document : null, ctx);
  if (!s || !s.down) { fn(); return; }
  let done = false;
  const once = () => { if (!done) { done = true; fn(); } };
  s.waiters.push(once);
  setTimeout(once, PRESS_CAP_MS);
}

/* A structural edit (add/remove/move): save, wait out any other save in
   flight, then show the note as it now is. A refused save (the note changed
   outside the app — savePlan has already said so) lands on the same reload. */
async function saveThenReload(ctx, plan) {
  try { await saveSerial(ctx, plan); }
  /* The reload is AWAITED: structuralEdit below holds the row controls until the
     page has been re-drawn, and ctx.reload resolves after it has re-rendered. */
  finally { await savesSettled(plan); await ctx.reload(); }
}

/* ONE STRUCTURAL EDIT AT A TIME (finding #7: a double tap on Remove deleted two
   exercises).

   Remove and Move change the model by position, then save and reload
   asynchronously. Until that reload lands the old row (and its Remove button) is
   still on screen, and the model has already shifted: a second tap removed
   whatever had slid into the index the first one used. There is no confirm and no
   undo, so the second tap is simply not taken. The hold is per plan record and
   released only after the save AND the re-draw (saveThenReload awaits both), in a
   finally, so a refused save or a failed refresh cannot leave the controls dead.
   `mutate` returns false when it changed nothing (a Move at the end of the list),
   and then nothing is written. */
const structuralBusy = new WeakSet();   // plan record -> a structural edit is saving
/* ...and for a moment after the tap, whatever the save did. On a fast vault the
   save and the re-draw can finish inside a double tap: the hold above is already
   released, the page holds NEW plan records, and the second tap lands on the row
   that slid under the finger. So a second structural tap on the same plan within
   DOUBLE_TAP_MS of the last one taken is not taken either. Keyed by plan name,
   because the reload replaces the records. */
const DOUBLE_TAP_MS = 300;
const structuralTapAt = new Map();      // plan name -> when its last structural tap was taken
async function structuralEdit(ctx, plan, mutate) {
  const tapAt = Date.now();
  const last = structuralTapAt.get(plan.name);
  if (structuralBusy.has(plan) || (last !== undefined && tapAt - last < DOUBLE_TAP_MS)) return;
  structuralTapAt.set(plan.name, tapAt);
  structuralBusy.add(plan);
  try {
    if (mutate() === false) return;
    await saveThenReload(ctx, plan);
  } catch (e) {
    /* saveThenReload has already re-read the note (its finally), so the screen
       is true again; say why the edit did not stick. */
    console.error('gym-vault plan save', e);
    ctx.notice(`could not save the plan (${e.message || e})`);
  } finally {
    structuralBusy.delete(plan);
  }
}

/* WHAT A PLAN IS DOING FOR YOU RIGHT NOW. The same split controller.js uses to
   build Today (ctx.parallelPlans / ctx.fallbackPlans: fallback wins over
   parallel), plus "active" meaning the plan Today actually runs —
   ctx.activePlan(), which falls back to the first main plan when nothing is
   flagged — so the list never badges a different plan than Today follows.

   A PAUSED plan (plan-parse.js isPaused) is in use by nothing, so its role is
   '' — it sorts with the ordinary plans, not in the "in use" group. The list
   still says "paused" on it (pausedBadge below): the role decides the ORDER,
   the badge tells the truth about why it is not leading.

   THE RULE ITSELF (planRole) LIVES IN plan-parse.js, pure, so the export labels
   plans by the very same function (finding #40); it is imported above and
   re-exported at the bottom for this page's callers and tests. */
const FAVOURITE_RANK = 3;
const ROLE_BADGE = { active: 'active', alongside: 'add-on', 'fills-gaps': 'backup' };
/* The badge words for a plan: its role, or "paused". */
function badgeWord(p, activePlan) {
  const role = planRole(p, activePlan);
  return role ? ROLE_BADGE[role] : isPaused(p) ? 'inactive' : '';
}

/* Plans in use lead the list (active, then the ones running alongside it,
   then the gap-filler), then your favourites; everything else keeps the order
   it had. */
function orderPlans(plans, activePlan) {
  return plans
    .map((p, i) => {
      const role = planRole(p, activePlan);
      return { p, i, r: !role && isFavourite(p) ? FAVOURITE_RANK : ROLE_RANK[role] };
    })
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map(x => x.p);
}

/* Search matches the plan name or any of its day names ("swim" finds the
   plan with a Swim day), case-insensitively. */
function planMatches(p, q) {
  const needle = String(q || '').trim().toLowerCase();
  if (!needle) return true;
  if (String(p.name).toLowerCase().includes(needle)) return true;
  return ((p.model && p.model.days) || []).some(d => String(d.name || '').toLowerCase().includes(needle));
}

function render(ctx, root) {
  const { data } = ctx;
  /* The page's stills are built near the screen; a redraw or leaving the page retires them. */
  if (ctx.state.planPictures) ctx.state.planPictures.disconnect();
  const lazy = ctx.state.planPictures = thumb.lazyBuilder();
  ctx.state.pageCleanup = () => lazy.disconnect();
  const openName = ctx.state.params && ctx.state.params.plan;
  const open = data.plans.find(p => p.name === openName);
  if (open) return renderDetail(ctx, root, open);

  const ui = ctx.state.plansListUi || (ctx.state.plansListUi = { kit: '', focus: '', q: '' });
  if (ui.q === undefined) ui.q = '';

  /* The search box redraws only the card list, never the page, so the
     input keeps focus between keystrokes — the exercise library's pattern. */
  let renderList = () => {};
  const phone = usesPhoneHome(ctx);
  const onType = e => { ui.q = e.target.value; renderList(); };
  const search = !data.plans.length ? null : phone ? searchField(ui.q, onType) : el('input', {
    class: 'gv-search', type: 'search', placeholder: 'Search plans…', value: ui.q, 'aria-label': 'Search plans',
    oninput: onType,
  });

  const bar = el('div', { class: 'gv-toolbar' },
    el('h2', { class: 'gv-toolbar-title' }, 'Training plans'),
    search || '',
    el('button', { class: 'gv-btn gv-btn-ghost', type: 'button', onclick: () => ctx.nav('browse') },
      ico('search'), el('span', {}, 'Browse')),
    /* Quiet, so the lime on this page is left for Start (finding 9). */
    el('button', { class: 'gv-btn gv-btn-ghost gv-plan-add', type: 'button', onclick: () => openAddPlan(ctx) }, ico('plus'), el('span', {}, 'Plan')));
  const activeNow = typeof ctx.activePlan === 'function' ? ctx.activePlan() : null;
  /* On a phone the parts below land in the room, after the front (phoneFront), which steps aside while a search is typed. */
  let front = null;
  if (phone) {
    front = phoneFront(ctx, orderPlans(data.plans, activeNow), activeNow);
    const page = room('gv-room-plans', roomTitle('Training plans'), search, front);
    root.append(page);
    if (!data.plans.length) return;
    root = page;
  } else {
    root.append(bar);
    /* The builder's way in sits in its own block under the toolbar (the toolbar's pinned row is not touched). */
    root.append(builderEntry(ctx));
  }

  if (!data.plans.length) {
    root.append(emptyLine('No plans yet — create one, or run setup from Settings.'));
    return;
  }

  const inUse = inUseStrip(ctx, phone ? [] : orderPlans(data.plans, activeNow).filter(p => planRole(p, activeNow)), activeNow);
  if (inUse) root.append(inUse);

  /* Two filters: what you need to own, and what it works.

     Both are DERIVED from the plan's exercises rather than stored on the
     plan — an exercise note is the only place equipment and muscles live,
     and a copy on the plan would be a second answer that goes stale the
     moment a note is edited. Same chip pattern, and the same "only offer
     values actually in use" rule, as the exercise library: a vault with
     three plans must not render fourteen dead chips. */
  const facets = new Map();
  for (const p of data.plans) {
    const names = planExerciseNames(p);
    facets.set(p.name, {
      kit: new Set(equipmentKeys(data.exercises, names)),
      focus: new Set(musclesOfPlan(data.exercises, names)),
    });
  }
  const matches = p => {
    const f = facets.get(p.name);
    return (!ui.kit || (f && f.kit.has(ui.kit))) && (!ui.focus || (f && f.focus.has(ui.focus)));
  };

  const usedKit = new Set(), usedFocus = new Set();
  for (const f of facets.values()) {
    for (const k of f.kit) usedKit.add(k);
    for (const m of f.focus) usedFocus.add(m);
  }
  /* A filter whose chip row is not drawn, or whose value is no longer offered,
     cannot be cleared by the user, so it must not keep filtering: with one kit
     left (the plans you had were deleted or edited) the row hides while `ui.kit`
     went on hiding every plan under "No plan matches both filters". */
  if (ui.kit && (usedKit.size < 2 || !usedKit.has(ui.kit))) ui.kit = '';
  if (ui.focus && (usedFocus.size < 2 || !usedFocus.has(ui.focus))) ui.focus = '';
  /* The two chip rows fold into one "Filters" line (24 Nov 2026: on a phone
     they filled two screens and pushed the plans, and every Start, out of
     sight). Open while a filter is set, so a filter is never hidden. */
  let fold = null;
  if (usedKit.size > 1 || usedFocus.size > 1) {
    const set = (ui.kit ? 1 : 0) + (ui.focus ? 1 : 0);
    const open = ui.filtersOpen || set > 0;
    fold = el('details', open ? { class: 'gv-plan-filters', open: '' } : { class: 'gv-plan-filters' },
      el('summary', {}, ico('sliders-horizontal'), el('span', {}, set ? `Filters · ${set} on` : 'Filters')));
    fold.addEventListener('toggle', () => { ui.filtersOpen = fold.open; });
    if (usedKit.size > 1) fold.append(facetChips(ctx, 'Equipment', [...usedKit], k => labelFor(k), () => ui.kit, v => { ui.kit = v; }));
    if (usedFocus.size > 1) {
      fold.append(facetChips(ctx, 'Focus', MUSCLE_GROUPS.filter(m => usedFocus.has(m)), m => m, () => ui.focus, v => { ui.focus = v; }));
    }
    root.append(fold);
  }

  const ordered = orderPlans(data.plans, activeNow);
  const help = plansHelp(ui);
  root.append(help);
  const listWrap = el('div', {});
  root.append(listWrap);

  renderList = () => {
    if (phone) {
      const typed = !!String(ui.q || '').trim();
      front.hidden = help.hidden = typed;
      /* A filter that is on hides plans, so its line stays. */
      if (fold) fold.hidden = typed && !ui.kit && !ui.focus;
    }
    while (listWrap.firstChild) listWrap.removeChild(listWrap.firstChild);
    const shown = ordered.filter(p => matches(p) && planMatches(p, ui.q));
    if (!shown.length) {
      const q = String(ui.q || '').trim();
      listWrap.append(emptyLine(q
        ? `No plan matches “${q}”${ui.kit || ui.focus ? ' with these filters' : ''}.`
        : phone ? 'No plan matches both filters. Clear one to widen the search.'
          : 'No plan matches both filters — clear one to widen the search.'));
      return;
    }
    listWrap.append(planCards(ctx, shown, activeNow));
  };
  renderList();
}

/* THE WORDS FOR WHEN A START CARD'S DAY IS. "Today" only where Today really
   shows the day:
     - a plan that is switched OFF is not on Today at all ("Not on Today"; its
       Start still works from here);
     - an Add-on or Backup `(any)` day is never put on a weekday by the planner
       (controller.resolveDaysOn schedules an add-on only on its own weekdays), so
       it is "Any day", something to start from here;
     - a MAIN plan's `(any)` day fills Today, so it stays "Today".
   `kind` is plan-parse.roleOf: main | parallel | fallback. */
function startWhen(pick, kind, off) {
  /* The weekday is the SHORT name ("Wed"): "Main plan · Next · Wednesday" was two lines at 414 and 375 (refinement L4). */
  if (!pick.today) return `Next · ${shortDay(pick.weekday)}`;
  if (off) return 'Not on Today';
  if (pick.weekday === 'any' && kind !== 'main') return 'Any day';
  return 'Today';
}

/* WHAT START OPENS, as one card: "Today" or "Next · Friday", the day's name,
   the plan, and the two ways in (Settings → Start opens decides which is
   Start). Shared by the Plans list's "In use" strip and the top of a plan's
   own page, so both start the same day. Any day can be started on any day:
   a Friday lunch circuit on a Tuesday is the plan's next day, started now.

   opts.ghost      the Start is quiet (only the main plan's card is lime)
   opts.linkAlt    the other way in is a text link under the plan name, not a
                   second slab button (a phone has no room for two)
   opts.recovery   a rest plan: the one action is "Log recovery" (what Today's
                   rest hero does), there is nothing to start */
function startCard(ctx, plan, pick, opts = {}) {
  const when = startWhen(pick, roleOf(plan.fm), !!opts.off);
  const stop = e => e.stopPropagation();
  const mode = startModes(ctx.settings);
  let alt = null;
  if (!opts.recovery) {
    alt = el('button', {
      class: opts.linkAlt ? 'gv-start-alt gv-start-link' : 'gv-btn gv-btn-small gv-btn-ghost gv-start-alt', type: 'button',
      'aria-label': `${mode.altLabel}: ${pick.day.name}`,
    }, el('span', {}, mode.altLabel));
    alt.addEventListener('click', e => { stop(e); ctx.startAlt(plan, pick.day); });
  }
  let go;
  if (opts.recovery) {
    go = el('button', { class: 'gv-btn gv-btn-small gv-btn-ghost gv-plan-go', type: 'button', 'aria-label': `Log recovery: ${pick.day.name}` },
      ico('circle-check'), el('span', {}, 'Log recovery'));
    go.addEventListener('click', e => { stop(e); ctx.startLog(plan, pick.day); });
  } else {
    go = el('button', { class: `gv-btn gv-btn-small gv-plan-go${opts.ghost ? ' gv-btn-ghost' : ''}`, type: 'button', 'aria-label': `Start ${pick.day.name}` },
      ico('play'), el('span', {}, 'Start'));
    go.addEventListener('click', e => { stop(e); ctx.start(plan, pick.day); });
  }
  const main = el('div', { class: 'gv-alsotoday-main' },
    el('div', { class: 'gv-kicker' }, opts.kicker ? `${opts.kicker} · ${when}` : when),
    el('div', { class: 'gv-alsotoday-name' }, pick.day.name),
    opts.showPlan ? el('div', { class: 'gv-alsotoday-plan' }, plan.name) : '',
    alt && opts.linkAlt ? alt : '');
  const pair = el('div', { class: 'gv-start-pair' }, alt && !opts.linkAlt ? alt : '', go);
  if (!opts.onOpen) return el('div', { class: 'gv-card gv-alsotoday gv-plan-start' }, main, pair);
  return clickableCard({ class: 'gv-card gv-alsotoday gv-plan-start', 'aria-label': `Open ${plan.name}` }, opts.onOpen, main, pair);
}

/* THE PLANS YOU ARE ON, FIRST. Every plan Today uses (main, add-ons, backup)
   as a start card at the top of the list, above search and filters, so the
   plan you follow is never two screens of chips away from its Start.

   One lime Start on this strip: the main plan's. Add-on and backup cards have a
   quiet Start, and every card's other way in is a text link under the plan name
   (finding 9: on a 375 px phone three lime buttons competed and the text was
   squeezed into a third of the card). A plan made only of rest days (a Backup
   that is on) has nothing to start, so its card logs recovery instead. */
const ROLE_KICKER = { active: 'Main plan', alongside: 'Add-on', 'fills-gaps': 'Backup' };
function inUseStrip(ctx, plans, activeNow) {
  const todayKey = weekdayKey(todayISO());
  const cards = [];
  for (const p of plans) {
    const role = planRole(p, activeNow);
    const base = { kicker: ROLE_KICKER[role], showPlan: true, onOpen: () => ctx.nav('plans', { plan: p.name }) };
    const pick = startDayFor(p, todayKey);
    if (pick) { cards.push(startCard(ctx, p, pick, { ...base, ghost: role !== 'active', linkAlt: true })); continue; }
    /* A plan of nothing but rest days: its card logs one of them. */
    const rest = startDayFor(p, todayKey, { includeRest: true });
    if (rest) cards.push(startCard(ctx, p, rest, { ...base, recovery: true }));
  }
  if (!cards.length) return null;
  return el('div', { class: 'gv-plan-inuse' }, el('div', { class: 'gv-plan-roles-label' }, 'In use'), ...cards);
}

/* THE FRONT OF THE PHONE PAGE (design/12-roomy-screens.html, screen 5): the same plans and the same days as the strip
   above. The main plan is the one bright card, add-ons and the backup are rows, then the three ways to add a plan. */
function phoneFront(ctx, plans, activeNow) {
  const todayKey = weekdayKey(todayISO());
  const { altLabel } = startModes(ctx.settings);
  const openPlan = p => () => ctx.nav('plans', { plan: p.name });
  const used = plans.map(p => {
    const role = planRole(p, activeNow), go = role && startDayFor(p, todayKey);
    const pick = go || (role && startDayFor(p, todayKey, { includeRest: true }));
    if (!pick) return null;
    const when = pick.weekday === 'any' && role !== 'active' ? 'any day' : pick.today ? 'today'
      : pick.weekday === 'any' ? 'any day' : `next on ${WEEKDAY_LABELS[pick.weekday] || pick.weekday}`;
    return { p, role, day: pick.day, rest: !go, when };
  }).filter(Boolean);
  const logRest = u => () => ctx.startLog(u.p, u.day);
  const logAlt = u => textButton(altLabel, () => ctx.startAlt(u.p, u.day), `${altLabel}: ${u.day.name}`);
  const front = el('div', { class: 'gv-room-front' });

  const main = used.find(u => u.role === 'active');
  if (main) {
    const link = textButton(main.p.name, openPlan(main.p), `Open ${main.p.name}`);
    link.classList.add('gv-room-planlink');
    link.append(ico('chevron-right'));
    front.append(brightCard({ line: `Main plan, ${main.when}`, name: main.day.name, sub: link,
      ...(main.rest ? { label: 'Log recovery', start: logRest(main), say: `Log recovery: ${main.day.name}` }
        : { start: () => ctx.start(main.p, main.day), say: `Start ${main.day.name}`, after: logAlt(main) }) }));
  } else {
    front.append(emptyLine(!plans.length ? 'No plans yet. Create one, or run setup from Settings.'
      : activeNow ? `${activeNow.name} has no days yet. Open it below to add one.` : 'No main plan is on. Open a plan below to make it your main plan.'));
  }

  const rows = (role, word) => {
    const list = used.filter(u => u.role === role);
    if (!list.length) return;
    const same = list.every(u => u.when === list[0].when);
    front.append(roomLabel(`${word}${same ? `, ${list[0].when}` : ''}`));
    for (const u of list) {
      front.append(clickableCard({ class: 'gv-room-row gv-room-inuse', 'aria-label': `Open ${u.p.name}` }, openPlan(u.p),
        rowText(u.p.name, same ? u.day.name : `${u.day.name}, ${u.when}`,
          u.rest ? textButton('Log recovery', logRest(u), `Log recovery: ${u.day.name}`) : logAlt(u)),
        u.rest ? '' : iconSlab('play', `Start ${u.day.name}`, () => ctx.start(u.p, u.day))));
    }
  };
  rows('alongside', 'Add-ons');
  rows('fills-gaps', 'Backup');

  front.append(roomLabel('Add more'),
    clickableCard({ class: 'gv-room-row', 'aria-label': 'Build a workout' }, e => openBuilder(ctx, { returnFocus: e.currentTarget }),
      rowText('Build a workout', 'Pick exercises, set each dose, then save it as a day or run it once.'), ico('chevron-right', 'gv-room-chev')),
    pair(ghostButton('Browse', () => ctx.nav('browse')), ghostButton('New plan', () => openAddPlan(ctx))));
  if (plans.length) front.append(roomLabel('All plans'));
  return front;
}

/* "N days / week" counts DISTINCT real weekdays: a plan of six alternative
   `(any)` sessions is not a six-day plan (finding 41). Only `(any)` days is
   "N sessions, any day"; a mix is "N days / week + M any-day". */
function daysLabel(days) {
  const real = new Set(days.filter(d => d.weekday !== 'any').map(d => d.weekday)).size;
  const any = days.filter(d => d.weekday === 'any').length;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (!real) return `${plural(any, 'session')}, any day`;
  return any ? `${plural(real, 'day')} / week + ${any} any-day` : `${plural(real, 'day')} / week`;
}

/* A plan's picture and its short names, shared by the list card and the plan page.

   shortDay: the three-letter weekday ("Wed"), or "Any day" for an `any` heading.
   exerciseOf: the exercise note a plan line names (the same fold stats.sameName uses everywhere).
   frameOf: the first picture an exercise's NOTE has (its own `image` frames, resolved by page-exercise-detail's
            resolveExerciseImages: vault path, wikilink or https, the one rule), or null. page-exercise-detail is
            loaded only when a note really has an `image`, so a vault with no pictures never pays for it. With none, the
            slot shows the clip's still, when its sheet is on the device (exercise-thumb.js addStill). */
const shortDay = wk => (wk === 'any' ? 'Any day' : (WEEKDAY_LABELS[wk] || String(wk)).slice(0, 3));
const exerciseOf = (ctx, name) => ((ctx.data && ctx.data.exercises) || []).find(e => sameName(e.name, name)) || null;
function frameOf(ctx, ex) {
  if (!ex || !ex.fm || !ex.fm.image || (Array.isArray(ex.fm.image) && !ex.fm.image.length)) return null;
  try {
    const { resolveExerciseImages } = require('./page-exercise-detail');
    const frames = resolveExerciseImages(ctx, ex);
    return frames.length ? frames[0].src : null;
  } catch (e) { return null; }
}
/* The icon of a neutral picture slot: the exercise's type, or a dumbbell. Names already used elsewhere in src/. */
const TYPE_ICON = { strength: 'dumbbell', cardio: 'footprints', mobility: 'activity', skill: 'target' };
const slotIcon = ex => TYPE_ICON[String((ex && ex.fm && ex.fm.type) || '').trim().toLowerCase()] || 'dumbbell';

/* The 56px picture slot: the picture when there is one (a frame that fails to load, offline say, falls back to the
   neutral slot rather than a broken image), else the neutral slot with the type icon, under the clip's still
   of the first of `exs` that has one here. Decorative: the name is beside it. */
function pictureSlot(ctx, src, ex, exs) {
  const slot = el('span', { class: 'gv-plan-slot', 'aria-hidden': 'true' });
  const neutral = () => { slot.className = 'gv-plan-slot gv-plan-slot-neutral'; clear(slot); slot.append(ico(slotIcon(ex))); };
  const still = from => {
    const lazy = ctx.state.planPictures;
    if (lazy && from.some(x => x && hasClip(ctx, x))) lazy.watch(slot, () => thumb.addStill(slot, ctx, from, lazy));
  };
  if (!src) {
    neutral();
    still(exs);
    return slot;
  }
  const over = !!ex && goesAhead(ctx, ex);
  const img = el('img', { class: 'gv-plan-slot-img', src, alt: '', loading: 'lazy', decoding: 'async' });
  img.addEventListener('error', () => {
    if (!slot.querySelector('.gv-still')) { neutral(); return; }
    img.remove();
    slot.append(ico(slotIcon(ex)));   // under the still, for when it goes
  });
  slot.append(img);
  if (over) still([ex]);   // the clip's still goes over this photo
  return slot;
}

/* The role tag's words and the state, for the list card and the plan page row. */
const TAG_WORD = { main: 'Main', parallel: 'Add-on', fallback: 'Backup' };
const CELL_LETTER = { mon: 'M', tue: 'T', wed: 'W', thu: 'T', fri: 'F', sat: 'S', sun: 'S' };

function planCards(ctx, shown, activeNow) {
  const { data } = ctx;
  const list = el('div', { class: 'gv-card-list' });
  for (const p of shown) {
    const role = planRole(p, activeNow);
    const kind = roleOf(p.fm);
    const tagWord = TAG_WORD[kind];
    const paused = !isPlanOn(ctx, p);
    const active = role === 'active';
    const days = p.model.days;
    const names = planExerciseNames(p);
    /* The first exercise of the plan whose note has a picture; else the first with a still from its clip; else the neutral
       slot (typed by the first exercise). */
    let src = null, shownEx = null;
    for (const n of names) {
      const ex = exerciseOf(ctx, n);
      if (!shownEx && ex) shownEx = ex;
      src = frameOf(ctx, ex);
      if (src) { shownEx = ex; break; }
    }
    const strip = stripCells(p);
    const week = el('div', { class: 'gv-plan-weekrow' },
      el('span', { class: 'gv-plan-strip', 'aria-label': stripLabel(strip), role: 'img' },
        ...strip.cells.map(c => el('span', { class: `gv-plan-cell${c.on ? ' on' : ''}`, 'aria-hidden': 'true' }, CELL_LETTER[c.key]))),
      strip.any ? el('span', { class: 'gv-plan-anycount', 'aria-hidden': 'true', title: `${strip.any} any-day session${strip.any === 1 ? '' : 's'}` }, `+${strip.any}`) : '',
      el('span', { class: 'gv-badge gv-plan-tag' }, tagWord));
    const kit = kitLine(equipmentFor(data.exercises, names).map(i => i.label));
    const c = clickableCard(
      { class: `gv-card gv-plan-card${active ? ' active' : ''}${paused ? ' is-paused' : ''}`,
        'aria-label': `Open ${p.name}, ${tagWord.toLowerCase()}${paused ? ', paused' : ''}` },
      () => ctx.nav('plans', { plan: p.name }),
      pictureSlot(ctx, src, shownEx, src ? [] : names.map(n => exerciseOf(ctx, n))),
      el('div', { class: 'gv-plan-main' },
        el('div', { class: 'gv-plan-name' }, el('span', { class: 'gv-plan-name-text' }, p.name), paused ? el('span', { class: 'gv-plan-paused' }, 'Paused') : ''),
        week,
        el('div', { class: 'gv-plan-meta' }, `${daysLabel(days)} · ${kit}`)),
      el('div', { class: 'gv-card-actions' }, favouriteButton(ctx, p)));
    list.append(c);
  }
  return list;
}

/* The strip's spoken form: "Trains Monday, Wednesday and Thursday, plus 2 any-day sessions". */
function stripLabel(strip) {
  const on = strip.cells.filter(c => c.on).map(c => WEEKDAY_LABELS[c.key]);
  const any = strip.any ? `${strip.any} any-day session${strip.any === 1 ? '' : 's'}` : '';
  if (!on.length) return any ? `Trains on ${any}` : 'No days set';
  const days = on.length > 1 ? `${on.slice(0, -1).join(', ')} and ${on[on.length - 1]}` : on[0];
  return `Trains ${days}${any ? `, plus ${any}` : ''}`;
}

/* The star, on a list card and on the plan's own page. */
function favouriteButton(ctx, plan) {
  const on = isFavourite(plan);
  const b = el('button', {
    class: `gv-icon-btn gv-plan-fav${on ? ' on' : ''}`, type: 'button',
    'aria-label': `Favourite ${plan.name}`, 'aria-pressed': on ? 'true' : 'false',
  }, ico('star'));
  b.addEventListener('click', async e => {
    e.stopPropagation();
    await ctx.io.setFavourite(plan, !on);
    ctx.rerender();
  });
  return b;
}

/* Every muscle group a plan's exercises name, from the exercise notes —
   the only place that fact is recorded. */
function musclesOfPlan(exercises, names) {
  const out = new Set();
  for (const n of names) {
    const ex = exercises.find(e => e.name === n || (e.name || '').toLowerCase() === String(n).toLowerCase());
    if (!ex || !ex.fm) continue;
    const m = ex.fm.muscles;
    for (const g of Array.isArray(m) ? m : m ? [m] : []) out.add(g);
  }
  return out;
}

/* One labelled chip row. `get`/`set` rather than a bound value so the two
   rows share one implementation without either owning the other's state. */
function facetChips(ctx, label, values, labelOf, get, set) {
  const row = el('div', { class: 'gv-chips gv-facet' });
  row.append(el('span', { class: 'gv-facet-label' }, label));
  const all = el('button', { class: `gv-chip${get() === '' ? ' on' : ''}`, type: 'button' }, 'all');
  all.addEventListener('click', () => { set(''); ctx.rerender(); });
  row.append(all);
  for (const v of values) {
    const c = el('button', { class: `gv-chip${get() === v ? ' on' : ''}`, type: 'button' }, labelOf(v));
    /* Tapping the active chip clears it — the same toggle the exercise
       library uses, so a filter is never a trap you have to hunt for the
       way out of. */
    c.addEventListener('click', () => { set(get() === v ? '' : v); ctx.rerender(); });
    row.append(c);
  }
  return row;
}

/* Plain words for the three roles, each with the one line that says what it
   does. Ruan, 18 Nov 2026: "Runs alongside" and "Fills gaps" meant nothing to
   a user. So each role has a short everyday name, and wherever you pick one
   the line under it says what will happen on Today. The frontmatter keys
   (parallel, fallback) are unchanged. */
const ROLES = {
  main: { label: 'Main plan', desc: 'The plan Today follows. Only one can be active.' },
  parallel: { label: 'Add-on', desc: 'Adds its days on top of your main plan.' },
  fallback: { label: 'Backup', desc: 'Only shows on days your other plans have no workout' },
};
const ROLE_OPTIONS = ['main', 'parallel', 'fallback'].map(v => [v, ROLES[v].label]);

/* The two writes, shared by the plan page and the Plans list so both say and
   do exactly the same thing. */
function isPlanOn(ctx, plan) {
  if (roleOf(plan.fm) === 'main') return typeof ctx.activePlan === 'function' && ctx.activePlan() === plan;
  return !isPaused(plan);
}
/* A write that fails says so (a phone has no console) and the page is redrawn
   from the note either way, so a switch never shows a state that was not saved. */
const SAVE_FAILED = 'Could not save that change. Try again.';
async function setPlanOn(ctx, plan, on) {
  try {
    if (roleOf(plan.fm) === 'main') await ctx.io.setActivePlan(ctx.mainPlans(), on ? plan : null);
    else await ctx.io.setPaused(plan, !on);
  } catch (e) {
    console.error('gym-vault plan switch', e);
    ctx.notice(SAVE_FAILED);
  } finally {
    await ctx.reload();
  }
}
async function changeRole(ctx, plan, next) {
  try {
    /* The plan Today is following is IN USE; changing its role must not leave
       it switched off (finding 46), so the write is told to keep it on. */
    const following = typeof ctx.activePlan === 'function' && ctx.activePlan() === plan;
    const ok = following ? await ctx.io.setPlanRole(plan, next, { on: true }) : await ctx.io.setPlanRole(plan, next);
    if (ok && next === 'main') ctx.notice(`${plan.name} is now a main plan. Switch it to Active to make Today follow it.`);
  } catch (e) {
    console.error('gym-vault plan role', e);
    ctx.notice(SAVE_FAILED);
  } finally {
    await ctx.reload();
  }
}

/* True when every training day of the plan is `(any)`: no weekday of its own. */
const onlyAnyDays = plan => {
  const days = plan.model.days.filter(d => !isRestDay(d));
  return days.length > 0 && days.every(d => d.weekday === 'any');
};

/* What the Active switch will do, in one line, for each role. */
function switchLine(ctx, plan, role, on) {
  if (role === 'main') {
    if (on) return 'Today follows this plan.';
    const cur = typeof ctx.activePlan === 'function' ? ctx.activePlan() : null;
    return cur ? `Switch on to make Today follow it instead of ${cur.name}.` : 'Switch on to make Today follow it.';
  }
  if (!on) return 'Not on Today. Nothing is deleted.';
  /* An add-on's `(any)` days are never put on a weekday, so a plan made only of
     them is not on Today at all (finding 34). */
  if (role === 'parallel' && onlyAnyDays(plan)) return 'Start it from here on any day. It does not appear on Today.';
  return role === 'fallback' ? 'Fills the days your main plan leaves empty.' : 'Its days are added to Today.';
}

/* "How plans work": one closed line above the Plans list that opens to say,
   once, what the three roles and the switch mean. Whether it is open lives in
   the list's view state, so flipping a switch (which redraws) keeps it open. */
function plansHelp(ui) {
  const d = el('details', ui.help ? { class: 'gv-plan-help', open: '' } : { class: 'gv-plan-help' },
    el('summary', {}, ico('info'), el('span', {}, 'How plans work')));
  d.addEventListener('toggle', () => { ui.help = d.open; });
  const list = el('dl', {});
  for (const v of ['main', 'parallel', 'fallback']) {
    list.append(el('dt', {}, ROLES[v].label), el('dd', {}, ROLES[v].desc));
  }
  d.append(list, el('p', {}, 'Set a plan to Inactive to take it off Today. Nothing is deleted. If two add-ons land on the same day, a starred plan leads. Tap a plan to change it on its own page.'));
  return d;
}

/* WHAT THIS PLAN DOES, AND WHETHER IT IS ON — the body of the "How this plan runs"
   sheet (plan-run-sheet.js), for every plan. It used to sit above the day list of
   the plan's page; the writes below are unchanged, only where they are reached moved.

   First the Active switch (the thing you came to change), then the role as
   three rows, each saying in one line what it does, so the choice explains
   itself without a help page.

   The switch is Active / Inactive in every role. For a main plan it is the
   `active` flag: on makes it THE plan Today runs (the one that was active is
   switched off — exactly one, so Today is never ambiguous), off leaves Today
   with no main plan until you turn one on. setActivePlan is only ever handed
   ctx.mainPlans(): stamping `active` onto an alongside plan means nothing.
   For an add-on or backup it is `paused` (plan-parse.isPaused). Nothing is
   deleted either way; the plan stays in the library. */
function planControls(ctx, plan, after) {
  /* `after` runs once a write has been saved and the page behind has reloaded: the sheet draws itself again from the new record. */
  const then = p => (typeof after === 'function' ? p.then(after) : p);
  const wrap = el('div', { class: 'gv-plan-controls' });
  const role = roleOf(plan.fm);
  const on = isPlanOn(ctx, plan);
  wrap.append(toggleRow(on ? 'Active' : 'Inactive', switchLine(ctx, plan, role, on), on,
    want => then(setPlanOn(ctx, plan, want)),
    { label: role === 'main' ? 'Active plan' : 'Show on Today' }));

  const group = el('div', { class: 'gv-plan-roles', role: 'radiogroup', 'aria-label': `Role of ${plan.name}` },
    el('div', { class: 'gv-plan-roles-label' }, 'How Today uses it'));
  for (const [value, label] of ROLE_OPTIONS) {
    const picked = value === role;
    const row = el('button', {
      class: `gv-card gv-optrow gv-plan-roleopt${picked ? ' on' : ''}`, type: 'button',
      role: 'radio', 'aria-checked': picked ? 'true' : 'false',
    },
    el('span', { class: 'gv-radio', 'aria-hidden': 'true' }),
    el('span', { class: 'gv-optrow-main' },
      el('span', { class: 'gv-optrow-name' }, label),
      el('span', { class: 'gv-optrow-desc' }, ROLES[value].desc)));
    row.addEventListener('click', () => { if (!picked) then(changeRole(ctx, plan, value)); });
    group.append(row);
  }
  wrap.append(group);
  return wrap;
}

/* THE PLAN PAGE (refinement L4, Dec 2026): what to do next this week, and how far along you are.

   Top to bottom: the title block with its three icon actions (star, edit, "⋯"); one compact row (role, Active or
   Paused, "How this plan runs", which opens the sheet that holds the switch and the role picker); the weekly goal's
   circles when a `workouts-per-week` goal exists; this week's sessions as a numbered timeline that opens a day in place;
   two plain facts; the plan's notes, closed; Add day / Delete plan; and a sticky "Up next" bar with Start.

   The week and what is done come from plan-week.js (real workout notes of this week that name this plan and this day).
   Edit mode shows the days as the editable cards it always had, in place of the timeline.

   ON A PHONE IN APEX (usesPhoneHome) it is the same page in the roomy screens' style (phone-ui.js): the title in full, days
   at the full width with no rail, and an opened day that starts before its exercises (phoneDayPanel). */
function renderDetail(ctx, host, plan) {
  const phone = usesPhoneHome(ctx);
  /* One wrapper for the whole page: a flex column that is at least as tall as the pane (styles.css, .gv-plan-page), so the
     sticky bar below sits on the bottom of the pane even when the week is short enough not to scroll. */
  const root = phone ? room('gv-plan-page gv-room-plan') : el('div', { class: 'gv-plan-page' });
  /* EDIT MODE is a view state, not a draft. Every change writes to the note the moment it is made — there is no Save
     button and nothing accumulates unsaved, because a half-finished plan edit lost to a vault sync would be worse than an
     extra write. The toggle only changes what controls are on screen.

     Keyed to THIS plan's name, not a bare bool: without the key, edit mode outlived the plan it was switched on for — open
     plan A, tap Edit, Back, open plan B, and B opened already in edit mode (it even survived a tab switch, since nothing
     ever reset it). A plan whose name no longer matches means we navigated somewhere else since, so it reads as off.
     `open` is the day open in the timeline (its index in the plan), kept here so a reload keeps it open. */
  const st = ctx.state.plansUi && ctx.state.plansUi.plan === plan.name ? ctx.state.plansUi : null;
  const editing = !!(st && st.editing);
  const ui = st || (ctx.state.plansUi = { plan: plan.name, editing: false, open: null });

  const today = todayISO();
  const settings = ctx.settings || {};
  const week = buildWeek({ plan, workouts: ctx.data.workouts || [], today, weekStart: settings.weekStart });
  const on = isPlanOn(ctx, plan);

  /* ---- the title block: Back and the actions on row 1, the title on its own row (fitToolbarTitles sizes it) ---- */
  const bar = el('div', { class: 'gv-toolbar gv-toolbar-plan' });
  /* Back to the CALLER. This was hardcoded to the plan LIST, which is right when you opened the plan from the list — and
     wrong from anywhere else. Running's "Plan" button navigates straight here, so Back dropped you on the Plans list
     rather than returning you to Running: the same defect #22 fixed for records and exercise detail, on a route that issue
     did not name.

     'plans' stays the fallback rather than the destination. Opening a plan from the list is a LATERAL move — same page,
     different params — so the stack deliberately does not push it, and with an empty stack the fallback is what lands you
     back on the list. */
  const actions = el('div', { class: 'gv-toolbar-actions' }, favouriteButton(ctx, plan));
  const toggleEdit = () => { ctx.state.plansUi = { plan: plan.name, editing: !editing, open: null }; ctx.rerender(); };
  actions.append(editing
    ? el('button', { class: 'gv-btn', type: 'button', 'aria-pressed': 'true', onclick: toggleEdit }, ico('check'), el('span', {}, 'Done'))
    : el('button', { class: 'gv-icon-btn gv-plan-edit', type: 'button', 'aria-pressed': 'false', 'aria-label': 'Edit plan', onclick: toggleEdit }, ico('pencil')));
  const more = el('button', { class: 'gv-icon-btn gv-plan-more', type: 'button', 'aria-label': 'More actions', 'aria-haspopup': 'menu' }, ico('ellipsis'));
  more.addEventListener('click', e => openMoreMenu(ctx, plan, week, more, e));
  actions.append(more);
  bar.append(backButton(ctx, 'plans'), actions);
  if (!phone) bar.append(el('h2', { class: 'gv-toolbar-title' }, plan.name));
  root.append(bar);
  if (phone) {
    const title = roomTitle(plan.name);
    if (titleFit(plan.name) === 'is-32') title.classList.add('is-32');
    root.append(title);
  }

  /* ---- one compact row: role, state, and the way to the sheet ---- */
  const kind = roleOf(plan.fm);
  const run = el('button', { class: `gv-plan-runrow${on ? ' on' : ''}`, type: 'button', 'aria-haspopup': 'dialog', 'aria-label': `${ROLES[kind].label}, ${on ? 'active' : 'paused'}. How this plan runs` },
    el('span', { class: 'gv-plan-runrole' }, ROLES[kind].label),
    el('span', { class: 'gv-plan-rundot', 'aria-hidden': 'true' }, '·'),
    el('span', { class: 'gv-plan-runstate' }, el('span', { class: 'gv-plan-runmark', 'aria-hidden': 'true' }), on ? 'Active' : 'Paused'),
    el('span', { class: 'gv-plan-runhow' },
      el('span', { class: 'gv-plan-runlong' }, 'How this plan runs'), el('span', { class: 'gv-plan-runshort' }, 'How it runs'),
      ico('chevron-down')));
  run.addEventListener('click', () => openRunSheet(ctx, plan));
  root.append(run);

  /* ---- the weekly goal, only when the user has one ---- */
  const goal = weeklyGoal(ctx, today);
  if (goal) root.append(goal);

  /* ---- this week ---- */
  /* Which lines name an exercise with no note: data.findMissingExercises' own rule (a name matches a note by
     stats.sameName, folded or not), asked of this one plan, so the page and the "missing exercises" list can never disagree. */
  const noNote = findMissingExercises({ exercises: ctx.data.exercises, plans: [plan], goals: [] }).map(m => m.name);
  if (editing) {
    for (const day of plan.model.days) root.append(editDayCard(ctx, plan, day, phone));
  } else if (week.rows.length) {
    /* On a phone an open day with something to train has the filled Start, so the bar's is outlined until the day is closed (styles.css). */
    root.append(timeline(ctx, plan, week, ui, noNote, phone, row => { if (phone) root.classList.toggle('has-open', !!row && filledStart(row)); }));
  }

  /* ---- two plain facts, each only when it can be said ---- */
  const facts = [];
  if (!editing && week.allDone) facts.push('All sessions done this week.');
  const trained = weeksTrained(plan, ctx.data.workouts || [], settings.weekStart);
  if (!editing && trained > 0) facts.push(`Trained ${trained} week${trained === 1 ? '' : 's'} on this plan`);
  if (facts.length) {
    root.append(el('div', { class: 'gv-plan-facts' }, ...facts.map((f, i) => el('p', { class: i === 0 && week.allDone ? 'gv-plan-weekdone' : 'gv-plan-trained' }, f))));
  }

  /* ---- the plan's own notes, closed ---- */
  if (plan.model.intro.length) {
    const d = el('details', { class: 'gv-plan-notes' }, el('summary', {}, el('span', {}, 'Notes'), ico('chevron-down')));
    d.append(prose(plan.model.intro, { class: 'gv-plan-intro' }));
    root.append(d);
  }

  const foot = el('div', { class: 'gv-toolbar gv-toolbar-foot' },
    el('button', { class: 'gv-btn gv-btn-ghost', type: 'button', onclick: () => openAddDay(ctx, plan) },
      ico('plus'), el('span', {}, 'Add day')),
    el('button', {
      class: 'gv-btn gv-btn-danger-ghost', type: 'button',
      onclick: () => new ConfirmModal(ctx.app, {
        title: 'Delete plan?',
        message: `"${plan.name}" will be deleted, following your Obsidian "Deleted files" setting. Logged workouts stay.`,
        /* Leave this page BEFORE deleting, not after. This is the detail
           view of the very plan being removed: awaiting the delete first
           meant sitting on it for the whole operation — which reads as
           nothing having happened — and staying on it permanently if the
           delete threw. The reload is in a finally so the list is accurate
           whether the delete succeeded or not; the error still reaches the
           modal's handler, which raises a Notice. */
        onConfirm: async () => {
          ctx.nav('plans');
          try {
            await ctx.io.trash(plan.file);
          } finally {
            await ctx.reload();
          }
        },
      }).open(),
    }, ico('trash-2'), el('span', {}, 'Delete plan')));
  root.append(foot);

  /* ---- the sticky bar: the one Start. Not drawn for a paused plan, while editing, or with nothing left this week. ---- */
  if (on && !editing && week.upNext) {
    const next = week.upNext;
    const start = el('button', { class: 'gv-btn gv-plan-barstart', type: 'button', 'aria-label': `Start ${next.name}` }, ico('play'), el('span', {}, 'Start'));
    start.addEventListener('click', () => ctx.start(plan, next.day));
    root.append(el('div', { class: 'gv-plan-bar' },
      el('span', { class: 'gv-plan-barico', 'aria-hidden': 'true' }, ico('calendar-check')),
      el('div', { class: 'gv-plan-bartext' },
        el('div', { class: 'gv-kicker' }, `Up next${phone ? ', ' : ' · '}${next.weekday === weekdayKey(today) ? 'Today' : phone ? longDay(next.weekday) : shortDay(next.weekday)}`),
        el('div', { class: 'gv-plan-barname' }, next.name)),
      start));
  }
  host.append(root);
}

/* The "⋯" menu: Open note, and the other way in to the next session (Log manually, or Guided when Settings -> Start opens
   says so; never the same action as Start). Obsidian's own Menu, anchored under the button, so a phone draws its sheet. */
function openMoreMenu(ctx, plan, week, anchor, evt) {
  const { Menu } = require('obsidian');
  if (typeof Menu !== 'function') return;
  const mode = startModes(ctx.settings);
  const target = week.upNext || week.rows.find(r => !r.rest) || null;
  const menu = new Menu();
  menu.addItem(i => i.setTitle('Open note').setIcon('file-text').onClick(() => ctx.openFile(plan.file)));
  if (target) menu.addItem(i => i.setTitle(mode.altLabel).setIcon('clipboard-list').onClick(() => ctx.startAlt(plan, target.day)));
  /* The tap is the only thing that writes: the menu itself reads nothing and creates nothing. */
  menu.addItem(i => i.setTitle('Duplicate this plan').setIcon('copy').onClick(() => duplicatePlan(ctx, plan)));
  const r = anchor.getBoundingClientRect();
  if (evt && typeof evt.clientX === 'number' && (evt.clientX || evt.clientY)) menu.showAtMouseEvent(evt);
  else menu.showAtPosition({ x: r.left, y: r.bottom });
}

/* DUPLICATE THIS PLAN (refinement 5d). One new note beside the original: "<name> copy", then "copy 2", "copy 3" (a name that is
   taken, in any letter case, is never overwritten: createPlan is write-if-absent and says false). The body is the original's own
   text read fresh from the note; the frontmatter is workout-builder-logic.duplicateFm (switched off, never a second main plan). It
   goes through ctx.io.createPlan, the writer a new plan and the starter plans use, so the original is not written at all.
   Then the copy's page opens in EDIT MODE (the same plansUi state the pencil sets), after a reload so the copy is in the data. */
const MAX_COPIES = 100;
async function duplicatePlan(ctx, plan) {
  try {
    const text = await ctx.app.vault.read(plan.file);
    /* An undownloaded note reads as ''. A copy of nothing is worse than no copy. */
    if (typeof text !== 'string' || !text.trim()) { ctx.notice('Could not read that plan, so nothing was copied. Try again in a moment.'); return; }
    const { fm, body } = parseFrontmatter(text);
    const nextFm = duplicateFm(fm);
    let made = null;
    for (let n = 1; n <= MAX_COPIES && !made; n++) {
      const name = copyName(plan.name, n);
      try {
        if (await ctx.io.createPlan(name, nextFm, body)) made = ctx.io.safeName(name);
      } catch (e) {
        /* The disk can hold a name the vault index does not list yet (a fresh sync): the next number. */
        if (!/already exists/i.test(String((e && e.message) || e))) throw e;
      }
    }
    if (!made) { ctx.notice('Could not find a free name for the copy.'); return; }
    await ctx.reload();
    ctx.state.plansUi = { plan: made, editing: true, open: null };
    ctx.nav('plans', { plan: made });
  } catch (e) {
    console.error('gym-vault duplicate plan', e);
    ctx.notice(`could not duplicate the plan (${(e && e.message) || e})`);
  }
}

/* The sheet: planControls (the Active switch and the three roles) in a bottom-sheet Modal. */
function openRunSheet(ctx, plan) {
  const name = plan.name;
  new PlanRunModal(ctx.app, {
    title: 'How this plan runs',
    /* The page behind the sheet is redrawn by every write, which replaces the plan record: the body is always built from
       the current one, and rebuilt (redraw) when a write has finished. */
    build: modal => planControls(ctx, (ctx.data.plans.find(p => p.name === name)) || plan, () => modal.redraw()),
  }).open();
}

/* This week's goal as circles and one line — only for a `workouts-per-week` goal the user has set (the first with a
   positive target, the rule progress.weekProgress reads), counted by weekProgress itself. With no such goal there is no
   target to show and nothing is made up. More than seven circles do not fit a phone: the line alone then. */
const MAX_CIRCLES = 7;
function weeklyGoal(ctx, today) {
  const g = ((ctx.data && ctx.data.goals) || []).find(x => {
    const fm = (x && x.fm) || {};
    return fm.metric === 'workouts-per-week' && Math.round(num(fm.target) || 0) > 0;
  });
  if (!g) return null;
  const settings = ctx.settings || {};
  const wp = weekProgress({ workouts: ctx.data.workouts || [], goals: [g], daysOn: () => [], today, weekStart: settings.weekStart });
  if (!wp || wp.source !== 'goal') return null;
  const shown = Math.min(wp.done, wp.target);
  const over = Math.max(0, wp.done - wp.target);
  const circles = wp.target <= MAX_CIRCLES
    ? el('div', { class: 'gv-plan-circles', 'aria-hidden': 'true' },
      ...Array.from({ length: wp.target }, (_, i) => el('span', { class: `gv-plan-circle${i < shown ? ' done' : ''}` }, i < shown ? ico('check') : '')))
    : '';
  return el('div', { class: 'gv-card gv-plan-goal', role: 'group', 'aria-label': `Weekly goal: ${wp.done} of ${wp.target} workouts this week` },
    circles,
    el('div', { class: 'gv-plan-goaltext' },
      el('div', { class: 'gv-plan-goalhead' }, `${shown} of ${wp.target} this week${over ? ` +${over}` : ''}`),
      el('div', { class: 'gv-plan-goalsub' }, wp.met ? 'Week done' : `${wp.toGo} to go`)));
}

/* "Mon 7 Dec": the date a session was done, weekday first. */
const doneDate = iso => `${shortDay(weekdayKey(iso))} ${fmtShort(iso)}`;

const longDay = wk => (wk === 'any' ? 'Any day' : WEEKDAY_LABELS[wk] || String(wk));

/* The line under a day's name on a phone: which is next, when, and how much, in plain words. */
function phoneDaySub(row) {
  const { done, covered, exerciseCount: count } = row;
  const bits = done ? [doneDate(done.date), 'done', done.minutes ? `${done.minutes} min` : '', done.from ? `with ${done.from}` : '']
    : [longDay(row.weekday), count ? `${count} exercise${count === 1 ? '' : 's'}` : row.rest ? 'rest' : 'no exercises yet',
      covered ? `${names(covered.map(c => c.exercise))} done` : ''];
  const text = bits.filter(Boolean).join(', ');
  return row.upNext ? [el('span', { class: 'gv-room-next' }, 'Up next'), `, ${text}`] : [text];
}

/* The numbered week. Each row is one button that opens its day in place; only one day is open at a time, and the open one
   is announced with aria-expanded. A day's exercises are built when it opens and dropped when it closes, so a plan with
   seven days does not load seven days of pictures. */
function timeline(ctx, plan, week, ui, noNote, phone, onOpen) {
  const list = el('ol', { class: 'gv-plan-timeline' });
  const rows = [];
  const setOpen = (r, open) => {
    r.head.setAttribute('aria-expanded', open ? 'true' : 'false');
    r.li.className = r.base + (open ? ' open' : '');
    r.panel.hidden = !open;
    if (open && !r.panel.firstChild) r.panel.append((phone ? phoneDayPanel : dayPanel)(ctx, plan, r.row, noNote));
    if (!open) clear(r.panel);
  };
  week.rows.forEach((row, i) => {
    const id = `gv-plan-day-${i}`;
    const sub = row.done
      ? `${doneDate(row.done.date)} · done${row.done.minutes ? ` · ${row.done.minutes} min` : ''}${row.done.from ? ` with ${row.done.from}` : ''}`
      : `${shortDay(row.weekday)} · ${row.exerciseCount} exercise${row.exerciseCount === 1 ? '' : 's'}${row.covered ? ` · ${names(row.covered.map(c => c.exercise))} done` : ''}`;
    const num = row.done ? el('span', { class: 'gv-plan-num', 'aria-hidden': 'true' }, ico('check'))
      : el('span', { class: 'gv-plan-num', 'aria-hidden': 'true' }, row.number === null ? '' : String(row.number));
    const head = el('button', { class: 'gv-plan-rowhead', type: 'button', 'aria-expanded': 'false', 'aria-controls': id },
      num,
      el('span', { class: 'gv-plan-rowmain' },
        el('span', { class: 'gv-plan-rowname' }, ...(phone ? titleWords(row.name) : [row.name])),
        el('span', { class: 'gv-plan-rowsub' }, ...(phone ? phoneDaySub(row) : [sub]))),
      el('span', { class: 'gv-plan-rowend' },
        row.upNext && !phone ? el('span', { class: 'gv-badge gv-plan-nextflag' }, 'Up next') : '',
        ico('chevron-down', 'gv-plan-chev')));
    const panel = el('div', { class: 'gv-plan-daypanel', id, role: 'region', 'aria-label': row.name });
    panel.hidden = true;
    const base = `gv-plan-row${row.done ? ' done' : ''}${row.upNext ? ' next' : ''}${row.rest ? ' rest' : ''}`;
    const li = el('li', { class: base }, head, panel);
    const r = { li, head, panel, row, base, index: row.planIndex };
    rows.push(r);
    head.addEventListener('click', () => {
      ui.open = ui.open === r.index ? null : r.index;
      for (const x of rows) setOpen(x, x.index === ui.open);
      onOpen(ui.open === null ? null : r.row);
    });
    list.append(li);
  });
  /* A reload keeps the day that was open open. */
  const keep = rows.find(r => r.index === ui.open);
  if (keep) { setOpen(keep, true); onOpen(keep.row); } else ui.open = null;
  return list;
}

/* One opened day: its notes, the kit it needs, its exercises (picture, name, dose, last done), and its three actions. */
function dayPanel(ctx, plan, row, noNote) {
  const day = row.day;
  const mode = startModes(ctx.settings);
  const wrap = el('div', { class: 'gv-plan-daybody' });
  if (day.notes.length) wrap.append(prose(day.notes, { class: 'gv-day-note', preview: 1 }));
  const kit = equipmentFor(ctx.data.exercises, day.items.map(it => it.exercise));
  if (kit.length) wrap.append(el('div', { class: 'gv-chips gv-day-kit' }, ...kit.map(item => el('span', { class: 'gv-tag' }, item.label))));
  const items = el('div', { class: 'gv-day-items' });
  for (const it of day.items) items.append(planItemRow(ctx, it, noNote));
  wrap.append(items);
  wrap.append(el('div', { class: 'gv-plan-dayactions' },
    el('button', { class: 'gv-btn gv-btn-small gv-btn-ghost', type: 'button', 'aria-label': `Start ${day.name}`, onclick: () => ctx.start(plan, day) }, ico('play'), el('span', {}, 'Start')),
    el('button', { class: 'gv-btn gv-btn-small gv-btn-ghost gv-start-alt', type: 'button', 'aria-label': `${mode.altLabel}: ${day.name}`, onclick: () => ctx.startAlt(plan, day) }, el('span', {}, mode.altLabel)),
    addRow(ctx, plan, day)));
  return wrap;
}

const filledStart = row => !row.rest && row.day.items.length > 0;

/* The same day on a phone: what it is, Start (filled, unless it is a rest day or has nothing in it) with the other way in under
   it, the kit, the exercises, then the two quiet add actions. */
function phoneDayPanel(ctx, plan, row, noNote) {
  const day = row.day, { altLabel } = startModes(ctx.settings);
  const wrap = el('div', { class: 'gv-plan-daybody' });
  if (day.notes.length) wrap.append(prose(day.notes, { class: 'gv-day-note', preview: 1 }));
  wrap.append((filledStart(row) ? goButton : ghostButton)('Start workout', () => ctx.start(plan, day), `Start workout: ${day.name}`),
    textButton(altLabel, () => ctx.startAlt(plan, day), `${altLabel}: ${day.name}`));
  const kit = equipmentFor(ctx.data.exercises, day.items.map(it => it.exercise));
  if (kit.length) wrap.append(el('div', { class: 'gv-chips gv-day-kit' }, ...kit.map(item => el('span', { class: 'gv-tag' }, item.label))));
  if (day.items.length) wrap.append(el('div', { class: 'gv-day-items' }, ...day.items.map(it => planItemRow(ctx, it, noNote, true))));
  else if (!row.rest) wrap.append(emptyLine('No exercises in this day yet.'));
  wrap.append(addRow(ctx, plan, day, true));
  return wrap;
}

/* EDIT MODE'S DAY: the card every day was before the timeline — its Start pair, notes, kit, editable lines and Add exercise. */
function editDayCard(ctx, plan, day, phone) {
  const card = el('div', { class: 'gv-card gv-day-card' });
  card.append(el('div', { class: 'gv-day-head' },
    el('div', {},
      el('div', { class: 'gv-day-title' }, day.name),
      el('div', { class: 'gv-day-sub' }, day.weekday === 'any' ? 'Any day' : WEEKDAY_LABELS[day.weekday] || day.weekday)),
    /* Start opens what Settings → Start opens says; the other way sits beside it, so the log is never reached by starting
       and leaving a guided session (issue #28). */
    el('div', { class: 'gv-start-pair' },
      el('button', {
        class: 'gv-btn gv-btn-small gv-btn-ghost gv-start-alt',
        type: 'button',
        'aria-label': `${startModes(ctx.settings).altLabel}: ${day.name}`,
        onclick: () => ctx.startAlt(plan, day),
      }, el('span', {}, startModes(ctx.settings).altLabel)),
      el('button', {
        class: 'gv-btn gv-btn-small gv-btn-ghost',
        type: 'button',
        onclick: () => ctx.start(plan, day),
      }, ico('play'), el('span', {}, 'Start')))));
  if (day.notes.length) card.append(prose(day.notes, { class: 'gv-day-note', preview: 1 }));
  const kit = equipmentFor(ctx.data.exercises, day.items.map(it => it.exercise));
  if (kit.length) {
    card.append(el('div', { class: 'gv-chips gv-day-kit' },
      ...kit.map(item => el('span', { class: 'gv-tag' }, item.label))));
  }
  const ul = el('div', { class: 'gv-day-items' });
  day.items.forEach((it, idx) => ul.append(editableItem(ctx, plan, day, it, idx, phone)));
  ul.append(addRow(ctx, plan, day, phone));
  card.append(ul);
  return card;
}

/* One exercise line in the READ view (0.11.2 journey audit, finding L11).
   Nothing here opened its exercise — back-stack.test.cjs's own router model
   already assumed a plan detail -> exercise detail leg existed, and it did
   not: page-plans.js never called ctx.nav('exercise', …). Every other place
   an exercise's name appears (the library, Records, Running records)
   already makes that jump.

   A plan can name an exercise with no note behind it — nothing stops a
   hand-typed line — and there the row stays inert: page-exercise-detail
   bounces straight back to the library when it can't resolve one, which
   would only replace "goes nowhere" with "goes to the wrong somewhere".

   The row (refinement L4): the picture slot (the exercise's first image, else its clip's still, else a neutral slot with
   its type's icon), the name, a grey line with the kit it needs and when it was last done (each only when the notes say
   so), and the dose as a pill. The dose is the plan line's own words: rxLabel, "3 × 10", never recomputed.

   `is-long` (a dose or a word of the name past LONG characters) lets the pill take a line of its own where the name would
   otherwise be squeezed until its words break. On a phone everything is stacked at the full width: name, dose, the dose's
   bracketed note as words (plan-parse.splitDose), then the grey line. */
const LONG = 8;
function planItemRow(ctx, it, noNote, phone) {
  const rx = rxLabel(it);
  const long = !phone && (rx.length > LONG || String(it.exercise).split(/\s+/).some(w => w.length > LONG));
  const cls = `gv-plan-ex${long ? ' is-long' : ''}`;
  const name = el('span', { class: 'gv-day-item-name' }, ...(phone || long ? titleWords(it.exercise) : [it.exercise]));
  const split = phone ? splitDose(it) : null;
  const under = split ? [split.dose && el('span', { class: 'gv-day-item-rx gv-plan-dose' }, split.dose), split.note && el('span', { class: 'gv-room-dose-note' }, split.note)].filter(Boolean) : [];
  const ex = exerciseOf(ctx, it.exercise);
  const slot = pictureSlot(ctx, frameOf(ctx, ex), ex, [ex]);
  const dose = rx && !phone ? el('span', { class: 'gv-day-item-rx gv-plan-dose' }, rx) : '';
  if (!ex) {
    /* Say so in place (finding 45) rather than leave a line that does nothing
       when tapped and does not say why. */
    const missing = (noNote || []).some(n => sameName(n, it.exercise));
    return el('div', { class: `gv-day-item ${cls}` },
      slot,
      el('span', { class: 'gv-plan-ex-main' },
        name, ...under,
        missing ? el('span', { class: 'gv-day-item-nonote' }, 'No exercise note') : ''),
      dose);
  }
  const bits = equipmentTokens(ex.fm && ex.fm.equipment).map(labelFor);
  const recap = exerciseRecap((ctx.data && ctx.data.workouts) || [], it.exercise);
  if (recap && recap.last) bits.push(`${phone && bits.length ? 'last' : 'Last'} ${fmtShort(recap.last.date)}`);
  return clickableCard(
    { class: `gv-day-item gv-day-item-link ${cls}`, 'aria-label': `Open ${it.exercise}` },
    () => ctx.nav('exercise', { exercise: it.exercise, path: ex.file.path }),
    slot,
    el('span', { class: 'gv-plan-ex-main' },
      name, ...under,
      bits.length ? el('span', { class: 'gv-plan-ex-sub' }, bits.join(phone ? ', ' : ' · ')) : ''),
    dose);
}

/* One exercise line, in edit mode: sets, target, move up, move down, remove.

   THE NAME IS NOT EDITABLE. Plans, goals and every logged row reference an
   exercise BY NAME, so renaming one here would orphan its whole history
   without saying so. Removing and re-adding is the deliberate, visible way
   to change which exercise a line is.

   Writes on `change`, not on every keystroke: `input` would save (and then
   reload the whole plan out from under the field) between "1" and "12".

   The reload that follows a write is DEFERRED to when focus actually leaves
   this row (see the `focusout` listener below), not fired the instant a
   field's `change` event does. `change` fires on blur, so tabbing from Sets
   straight into Target used to call ctx.reload() — a full re-render of the
   whole page — right as focus landed in Target, throwing the caret back out
   to the page mid-tab. The write itself still happens on every change, and
   that deferred reload waits for the write (saveSerial / savesSettled above). */
function editableItem(ctx, plan, day, it, idx, phone) {
  /* Resolves true when the note was saved. When it was not — the note changed
     outside the app and savePlan refused (it has told the user), or the write
     failed — the screen is showing a model the note no longer matches, so
     rebuild it from disk now and resolve false. */
  const persist = async () => {
    try {
      if ((await saveSerial(ctx, plan)) !== false) return true;
    } catch (e) {
      console.error('gym-vault plan save', e);
      ctx.notice(`could not save the plan (${e.message || e})`);
    }
    ctx.reload();
    return false;
  };
  const setsInput = el('input', {
    class: 'gv-set-input gv-edititem-sets', type: 'number', inputmode: 'numeric', min: '1', step: '1',
    value: it.sets == null ? '' : String(it.sets), placeholder: '3',
    'aria-label': `Sets of ${it.exercise}`,
  });
  setsInput.addEventListener('change', () => {
    updateItem(day, idx, { sets: setsInput.value });
    persist();
  });

  const targetInput = el('input', {
    class: 'gv-set-input gv-edititem-target', type: 'text',
    value: it.target || '', placeholder: weightUnit(ctx.settings) === 'lb' ? 'reps, 45s, 5 @ 135lb' : 'reps, 45s, 5 @ 60kg',
    'aria-label': `Prescription for ${it.exercise}`,
  });
  targetInput.addEventListener('change', () => {
    /* A typed target that STARTS WITH "N x" / "N ×" is peeled the same way
       parsePrescription (plan-parse.js) reads a saved line back off disk:
       the leading count becomes Sets, the remainder becomes Target. Without
       this, typing "3 x 10" into Target while Sets already held 3 wrote the
       line as `3 x 3 x 10` (the existing Sets count, PLUS the count typed
       into Target) — which round-tripped through the parser as sets:3,
       target:"3 x 10", and displayed as "3 × 3 x 10". Peeling before the
       write means what the box shows the moment it is typed is what comes
       back after a reload, not a second multiplier stacked on top of it. */
    const parsed = parsePrescription(targetInput.value);
    if (parsed.sets != null) {
      updateItem(day, idx, { sets: parsed.sets, target: parsed.target });
      setsInput.value = String(parsed.sets);
      targetInput.value = parsed.target;
    } else {
      updateItem(day, idx, { target: targetInput.value });
    }
    persist();
  });

  /* By the item, not the index captured at render: the position is read at the
     moment of the tap, so a model that has shifted can never move a different
     line. */
  const move = delta => () => structuralEdit(ctx, plan, () => {
    const from = day.items.indexOf(it);
    if (from < 0) return false;
    return moveItem(day, from, delta) !== from; // false at the end: nothing to write
  });
  const up = el('button', { class: 'gv-icon-btn gv-icon-btn-small', type: 'button', 'aria-label': `Move ${it.exercise} up` }, ico('chevron-up'));
  up.addEventListener('click', move(-1));
  up.disabled = idx === 0;
  const down = el('button', { class: 'gv-icon-btn gv-icon-btn-small', type: 'button', 'aria-label': `Move ${it.exercise} down` }, ico('chevron-down'));
  down.addEventListener('click', move(1));
  down.disabled = idx === day.items.length - 1;

  /* On a phone the buttons sit beside the name, so a long target has a line of its own. */
  const rx = el('div', { class: 'gv-edititem-rx' }, setsInput, el('span', { class: 'gv-set-unit' }, '×'), targetInput);
  const actions = el('div', { class: 'gv-edititem-actions' }, up, down, removeItemBtn(ctx, plan, day, it));
  const row = el('div', { class: 'gv-day-item gv-edititem' },
    el('div', { class: 'gv-edititem-name' }, it.exercise), ...(phone ? [actions, rx] : [rx, actions]));

  /* `focusout` bubbles (unlike `blur`), so one listener on the row catches
     focus leaving ANY of its fields. `relatedTarget` is where focus is
     GOING — if that is still inside this row (Sets -> Target, or into one
     of the row's own buttons) nothing has actually been left yet, so the
     rebuild waits. */
  row.addEventListener('focusout', e => {
    if (e.relatedTarget && row.contains(e.relatedTarget)) return;
    savesSettled(plan).then(() => afterPress(ctx, () => ctx.reload()));
  });
  pressWatch(typeof document !== 'undefined' ? document : null, ctx);
  return row;
}

function removeItemBtn(ctx, plan, day, it) {
  const b = el('button', { class: 'gv-icon-btn gv-icon-btn-small', type: 'button', 'aria-label': 'Remove' }, ico('x'));
  b.addEventListener('click', () => structuralEdit(ctx, plan, () => {
    const at = day.items.indexOf(it);   // this line, wherever it is now
    if (at < 0) return false;
    removeItemAt(day, at);
  }));
  return b;
}

function openAddPlan(ctx) {
  new FormModal(ctx.app, {
    title: 'New plan',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', placeholder: 'e.g. Get Over The Bar' },
      { key: 'active', label: 'Make it the active plan', kind: 'toggle', value: ctx.data.plans.length === 0 },
    ],
    submitLabel: 'Create',
    validate: v => (!v.name.trim() ? 'Give it a name.' : null),
    onSubmit: async v => {
      const created = await ctx.io.createPlan(v.name.trim(), { active: false }, '');
      if (!created) { ctx.notice('A plan with that name already exists.'); return; }
      const fresh = await ctx.io.loadAll();
      const p = fresh.plans.find(x => x.name === ctx.io.safeName(v.name.trim()));
      if (v.active && p) await ctx.io.setActivePlan(fresh.plans, p);
      ctx.nav('plans', { plan: p ? p.name : undefined });
      ctx.reload();
    },
  }).open();
}

function openAddDay(ctx, plan) {
  new FormModal(ctx.app, {
    title: 'Add day',
    fields: [
      { key: 'name', label: 'Day name', kind: 'text', placeholder: 'e.g. Push + Volume' },
      /* `any` sits after the seven real weekdays, not among them — it is
         the wildcard fallback/parallel plans use to fill whatever weekday
         they do not otherwise claim (controller.js's resolveDaysOn), a real
         and now-authorable choice rather than the decorative one it used to
         be (0.11.2 journey audit, finding L12). */
      { key: 'weekday', label: 'Weekday', kind: 'dropdown', options: [...WEEKDAYS, 'any'].map(w => [w, WEEKDAY_LABELS[w]]), value: 'mon' },
    ],
    submitLabel: 'Add',
    validate: v => (!v.name.trim() ? 'Give the day a name.' : null),
    onSubmit: async v => {
      plan.model.days.push({ name: v.name.trim(), weekday: v.weekday, parts: [], notes: [], items: [] });
      await saveThenReload(ctx, plan);
    },
  }).open();
}

/* "Add exercise" (one, from a list) and "Add from library" (several, with a dose each) side by side on an opened day; on a phone they
   are two plain actions, quieter than Start. */
function addRow(ctx, plan, day, phone) {
  if (phone) {
    const act = (icon, label, onclick, say) => { const b = textButton(label, onclick, say); b.insertBefore(ico(icon), b.firstChild); return b; };
    return el('div', { class: 'gv-room-adds' }, act('plus', 'Add exercise', () => openAddItem(ctx, plan, day)),
      act('list-plus', 'Add from library', e => addFromLibrary(ctx, plan, day, e.currentTarget), `Add from library to ${day.name}`));
  }
  return el('div', { class: 'gv-wb-addrow' },
    el('button', { class: 'gv-add-line', type: 'button', onclick: () => openAddItem(ctx, plan, day) }, ico('plus'), el('span', {}, 'Add exercise')),
    el('button', {
      class: 'gv-add-line gv-wb-fromlib', type: 'button', 'aria-label': `Add exercises from the library to ${day.name}`,
      onclick: e => addFromLibrary(ctx, plan, day, e.currentTarget),
    }, ico('list-plus'), el('span', {}, 'Add from library')));
}

/* The Plans page's "Build a workout": choose several exercises, give each a dose, then save it as a day of a plan or run it once. */
function builderEntry(ctx) {
  const btn = el('button', {
    class: 'gv-btn gv-btn-ghost gv-wb-entry', type: 'button',
    onclick: e => openBuilder(ctx, { returnFocus: e.currentTarget }),
  }, ico('hammer'), el('span', {}, 'Build a workout'));
  return el('div', { class: 'gv-wb-entryrow' }, btn, el('span', { class: 'gv-wb-entrynote' }, 'Pick exercises, set each dose, save it as a day or run it once.'));
}

/* The builder from an opened day: nothing is written until its last confirm, and then the chosen lines are appended to
   THIS day and the plan is saved by the same path every structural edit takes (saveSerial: refused when the note changed
   outside the app). Resolves true when saved; false leaves the builder open on what was chosen. */
function addFromLibrary(ctx, plan, day, opener) {
  openBuilder(ctx, {
    plan, day, planName: plan.name, returnFocus: opener,
    commit: async items => {
      /* A refused save reloads the page, which replaces the plan records: a second try must act on the current ones. */
      const curPlan = ctx.data.plans.find(p => p.name === plan.name);
      const curDay = curPlan && curPlan.model.days.find(d => d.weekday === day.weekday && sameName(d.name, day.name));
      if (!curDay) { ctx.notice(`${day.name} is no longer in ${plan.name}. Nothing was added.`); return false; }
      for (const item of items) addItem(curDay, { ...item });
      let saved = false;
      try { saved = (await saveSerial(ctx, curPlan)) !== false; } catch (e) {
        console.error('gym-vault plan save', e);
        ctx.notice(`could not save the plan (${e.message || e})`);
      }
      await savesSettled(curPlan);
      /* Saved: show the note as it now is. Not saved: show it as the note says, and the builder stays open on what was chosen. */
      try { await ctx.reload(); } catch (e) { console.error('gym-vault reload', e); }
      return saved;
    },
  });
}

function openAddItem(ctx, plan, day) {
  const options = ctx.data.exercises.map(e => [e.name, e.name]);
  new FormModal(ctx.app, {
    title: `Add to ${day.name}`,
    fields: [
      options.length
        ? { key: 'exercise', label: 'Exercise', kind: 'dropdown', options, value: options[0][0] }
        : { key: 'exercise', label: 'Exercise', kind: 'text', placeholder: 'e.g. Pull-ups' },
      { key: 'sets', label: 'Sets', kind: 'number', value: '3' },
      { key: 'target', label: 'Target', kind: 'text', placeholder: weightUnit(ctx.settings) === 'lb' ? '8-12, submax, 30-45s, 8 @ 45lb' : '8-12, submax, 30-45s, 8 @ 20kg', desc: 'Free text — reps, a range, seconds, or "@ weight"' },
    ],
    submitLabel: 'Add',
    validate: v => (!String(v.exercise).trim() ? 'Pick an exercise.' : null),
    onSubmit: async v => {
      const boxSets = parseInt(v.sets, 10);
      /* The edit row's rule (see targetInput's change handler): a typed target
         that starts with "N x" is peeled, and ITS count wins over the Sets box.
         Sets 3 + Target "4 x 10" used to write `3 x 4 x 10`. */
      const parsed = parsePrescription(String(v.target == null ? '' : v.target));
      const sets = parsed.sets != null ? parsed.sets : Number.isFinite(boxSets) && boxSets > 0 ? boxSets : null;
      addItem(day, { exercise: String(v.exercise).trim(), sets, target: parsed.target });
      await saveThenReload(ctx, plan);
    },
  }).open();
}

module.exports = { render, planRole, orderPlans, planMatches, badgeWord };
