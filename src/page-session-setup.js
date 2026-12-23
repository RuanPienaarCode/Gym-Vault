'use strict';
/* Guided-session setup — the one screen between "Get after it" and the
   session itself. It answers three questions before you are standing on a
   mat: how am I being guided, how long have I got, and what do I need to
   fetch.

   Nothing here writes to disk and nothing creates a draft until Start: back
   out and the vault is untouched. The choices are remembered in settings, so
   a regular taps straight through.

   TWO WAYS TO BE GUIDED, and they are genuinely different sessions:
     - reps  — the original. One set at a time, you decide when it is done.
               The draft is the plan's own prescription.
     - timed — a circuit on the clock (see timed-plan.js). The schedule
               decides how many rounds fit the time you asked for, so the
               DRAFT is built to match the schedule rather than the plan's
               set counts (startDraft's setsPerEntry). Get that backwards and
               the log fills with empty sets nothing ever played. */

const { el, ico, clickableCard, toggleRow, backButton } = require('./dom');
const { GUIDE_MODES, GUIDE_MINUTES, GUIDE_REST, DEFAULT_SETTINGS } = require('./constants');
const { equipmentFor } = require('./equipment');
const { buildSchedule, workIntervals, isRunOnlyDay } = require('./timed-plan');
const timing = require('./timing');
const { openTimingSheet, saveTimingDefaults } = require('./timing-sheet');
const { musicRow } = require('./music-picker');
const { countLabel } = require('./stats');
const { itemSets } = require('./plan-parse');
const { startDraft, setsInDraft, exerciseFor } = require('./page-log');
const sound = require('./sound');
const { holdsBox } = require('./pain-ui');
const overlapUi = require('./overlap-ui');
const { usesPhoneHome } = require('./page-home');
const { roomTitle, roomLabel } = require('./phone-ui');

/* How many moves a warm-up / cool-down block is built from. timed-plan.js
   splits its seconds budget evenly across them, so these are really "how
   many things do you want to be told to do", not durations. */
const WARMUP_MOVES = 4;
const COOLDOWN_MOVES = 3;

/* Mobility work that needs no kit — a warm-up that sends you hunting for a
   resistance band is not a warm-up. Empty equipment counts: a note that
   never filled the field is not thereby a banded exercise. */
const NO_KIT = new Set(['', 'bodyweight', 'none']);

/* Which end of a session a mobility move belongs at. A heuristic over the
   NAME, deliberately: there is no frontmatter that distinguishes "loosen up"
   from "wind down", and inventing one would mean re-authoring every note in
   the shared library. Wrong guesses cost the user a stretch in the warm-up
   rather than anything that matters, and either list falls back to the whole
   pool when the split leaves it empty. */
const WINDS_DOWN = /stretch|pose|twist|breathing/i;

function clampMinutes(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return DEFAULT_SETTINGS.guideMinutes;
  return Math.min(GUIDE_MINUTES.max, Math.max(GUIDE_MINUTES.min, v));
}

/* The rest between sets, in seconds: the setting's own range, so a hand-edited
   data.json cannot put a rest on this screen that the session would refuse
   (page-session.js restSecondsFor clamps the same way). */
function clampRest(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return DEFAULT_SETTINGS.guideRestSeconds;
  return Math.min(GUIDE_REST.max, Math.max(GUIDE_REST.min, v));
}

/* "No rest", "45 s", "1:15" - the same faces the settings tab and the rest screen use. */
function restLabel(n) {
  if (n <= 0) return 'No rest';
  if (n < 60) return `${n} s`;
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}

/* Seeded from settings once per visit. `seed` is fixed here rather than at
   Start so the preview below and the session you actually get are the same
   shuffle — a preview that lies about the order is worse than no preview. */
function uiState(ctx, day) {
  if (!ctx.state.setupUi) {
    const s = ctx.settings || {};
    const remembered = s.guideMode === 'timed' ? 'timed' : 'reps';
    /* ONE EXERCISE IS NOT A CIRCUIT (audit 25 Nov 2026, #38). "Pull-ups | 5
       sets through the day" in the remembered timed mode became 19 back-to-back
       intervals. Such a day opens set by set, for THIS visit only: `remember`
       is what Start saves as guideMode, and it stays the user's own choice
       unless they tap a mode card here. A run is left alone - timed-plan plays
       a run-only day as one continuous interval. */
    const oneExercise = oneNonRunExercise(ctx, day);
    ctx.state.setupUi = {
      mode: oneExercise ? 'reps' : remembered,
      remember: remembered,
      oneExercise: oneExercise && remembered === 'timed',
      minutes: clampMinutes(s.guideMinutes),
      /* THE TIMED DIAL COUNTS MINUTES OR WHOLE ROUNDS (refinement 5a): the choice and the rounds count are remembered like
         `minutes`, written at Start. `timing` is the work / between / rest-break rhythm; the sheet's Done writes it at once. */
      by: timing.byFromSettings(s),
      rounds: timing.clampRounds(s.guideRounds),
      timing: timing.timingFromSettings(s),
      /* Reps mode only (the row is not drawn for a timed circuit). Held here until Start,
         like every other choice on this screen: nothing is written before it. */
      rest: clampRest(s.guideRestSeconds),
      warmup: !!s.guideWarmup,
      cooldown: !!s.guideCooldown,
      shuffle: !!s.guideShuffle,
      transitions: s.guideTransitions !== false,
      seed: Date.now(),
      /* Per-exercise SET overrides for this session only, keyed by the day
         item's index. Deliberately not persisted and deliberately not
         written back to the plan: "three rounds today, I am short of
         time" is a fact about today, not an edit to the programme. The
         plan note stays the source of truth; editing it is a different
         action on a different screen. */
      sets: {},
      /* "Do it once" or "Do both", by exercise (overlap.js). */
      overlap: {},
    };
  }
  return ctx.state.setupUi;
}

/* HOW MANY SETS OF THIS EXERCISE TODAY — the one answer, used by the
   stepper, the preview line, and the draft that Start actually builds.

   Split out the moment there was more than one caller. The preview saying
   "9 sets" while the session hands you 12 is precisely the "two figures
   derived by different rules" failure this codebase keeps finding, and a
   preview is the one place it would go unnoticed longest. */
function setsForItem(ui, item, index) {
  const override = ui && ui.sets ? ui.sets[index] : null;
  return override == null ? itemSets(item) : override;
}

function setsPerEntryFor(day, ui) {
  return ((day && day.items) || []).map((it, i) => setsForItem(ui, it, i));
}

/* THE LEVELLING RULES, kept pure and exported for the guard test. All the
   edge cases in "one field for every exercise" live here — a mixed plan
   must not be flattened before anyone touches the control, and one set is
   the floor — and none of them need a DOM to be wrong. */

/* One set is the floor: zero sets is not a lighter session, it is a missing
   exercise, and skipping one already has its own control inside the
   session. Ten is a ceiling against a stuck thumb. */
const SETS_MIN = 1;
const SETS_MAX = 10;
const nextSetsValue = (base, delta) => Math.max(SETS_MIN, Math.min(SETS_MAX, base + delta));

/* The count every exercise currently resolves to, or null when they differ.
   The single source for what the one field is allowed to claim: showing a
   number over a plan that varies is the "two figures derived by different
   rules" failure this codebase keeps finding, and the preview total
   underneath would contradict it. */
function uniformSets(items, ui) {
  const list = items || [];
  if (!list.length) return null;
  const first = setsForItem(ui, list[0], 0);
  return list.every((it, i) => setsForItem(ui, it, i) === first) ? first : null;
}

/* Stepping out of a mixed plan has to start somewhere the user recognises:
   the count most of the exercises already carry. Ties break high — of "some
   3s and some 1s", 3 is the session you were more nearly going to do. */
function mostCommonSets(planned) {
  const tally = new Map();
  for (const n of planned || []) tally.set(n, (tally.get(n) || 0) + 1);
  if (!tally.size) return SETS_MIN;
  return [...tally.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}

/* Writes one count across every index. Keyed by index because that is what
   setsPerEntryFor reads and what startDraft receives — one path from "how
   many sets" to a draft, not two. */
function levelSets(ui, count, n) {
  for (let i = 0; i < count; i++) ui.sets[i] = n;
  return ui.sets;
}

/* The note behind a plan line - page-log.exerciseFor, the one lookup the log uses
   too ("90/90 Hip Switch" is saved as the note "90-90 Hip Switch", audit 25 Nov
   2026, #45). */
function unitOf(ctx, name) {
  const ex = exerciseFor(ctx.data.exercises, name);
  return ex && ex.fm ? ex.fm.unit || null : null;
}

function oneNonRunExercise(ctx, day) {
  const items = (day && day.items) || [];
  return items.length === 1 && unitOf(ctx, items[0].exercise) !== 'km';
}

/* Every mobility move in the library that needs no kit, ORDERED BY HOW
   RELEVANT IT IS TO THIS USER: moves their own plans already prescribe come
   first, then the rest of the library.

   That ordering is the whole point. A vault holding both a kettlebell plan
   and a rehab plan has that plan's own drills sitting in the same
   mobility bucket as "Cat-Cow", and offering
   those as the warm-up for a kettlebell session is the kind of detail that
   makes a feature feel like it was not thinking. Preferring what the user's
   own programmes use costs one pass over the plans and fixes it. */
function mobilityPool(ctx) {
  const pool = (ctx.data.exercises || []).filter(e => {
    const fm = e.fm || {};
    if (String(fm.type || '').toLowerCase() !== 'mobility') return false;
    return NO_KIT.has(String(fm.equipment || '').trim().toLowerCase());
  });
  const inPlans = new Set();
  for (const p of (ctx.data.plans || [])) {
    for (const d of ((p.model && p.model.days) || [])) {
      for (const it of (d.items || [])) inPlans.add(String(it.exercise || '').trim().toLowerCase());
    }
  }
  const known = e => inPlans.has(e.name.trim().toLowerCase());
  return pool.filter(known).concat(pool.filter(e => !known(e)));
}

function splitPool(pool) {
  const loosen = pool.filter(e => !WINDS_DOWN.test(e.name));
  const wind = pool.filter(e => WINDS_DOWN.test(e.name));
  const warmup = (loosen.length ? loosen.concat(wind) : wind).slice(0, WARMUP_MOVES).map(e => e.name);
  /* Only keep warm-up and cool-down apart when the library is big enough to
     afford it — with three mobility notes, repeating one beats scheduling
     nothing. */
  const rest = pool.length > WARMUP_MOVES + 1 ? pool.filter(e => !warmup.includes(e.name)) : pool;
  const restWind = rest.filter(e => WINDS_DOWN.test(e.name));
  const restLoosen = rest.filter(e => !WINDS_DOWN.test(e.name));
  const cooldown = (restWind.length ? restWind.concat(restLoosen) : restLoosen).slice(0, COOLDOWN_MOVES).map(e => e.name);
  return { warmup, cooldown };
}

function scheduleItems(ctx, day) {
  return ((day && day.items) || []).map(it => ({
    exercise: it.exercise, target: it.target, unit: unitOf(ctx, it.exercise), sets: itemSets(it),
  }));
}

/* Whole rounds and the timing rhythm mean something only for a day of exercises: a run-only day plays each run as one
   continuous interval, with no laps to count and no work length to set. */
const runOnly = (ctx, day) => isRunOnlyDay(scheduleItems(ctx, day));
const byRounds = (ctx, day, ui) => ui.by === 'rounds' && !runOnly(ctx, day);

function scheduleFor(ctx, day, ui) {
  const items = scheduleItems(ctx, day);
  const blocks = splitPool(mobilityPool(ctx));
  return buildSchedule(items, {
    minutes: ui.minutes,
    rounds: byRounds(ctx, day, ui) ? ui.rounds : 0,
    ...timing.timingToConfig(ui.timing),
    warmup: ui.warmup, cooldown: ui.cooldown,
    shuffle: ui.shuffle, transitions: ui.transitions,
    seed: ui.seed,
    warmupItems: blocks.warmup, cooldownItems: blocks.cooldown,
  });
}

/* THE ONE ROUNDING for "how long is this circuit", read by the summary line
   ("n min scheduled") and by the Start button - both from the schedule's own
   total, so the two can never disagree. */
const mins = secs => Math.max(1, Math.round(secs / 60));

/* The Start button's label for a timed circuit: the length that WILL be scheduled,
   not the dial. They differ whenever the schedule is not the dial - the first work
   interval is never cut, so a `1 x 30 min` run on a 10-minute dial is a 30-minute
   circuit, and warm-up plus cool-down on a 5-minute dial run to 6 (audit 16 Nov
   2026, #37). Building the schedule is unchanged; only what the button says. */
function startLabel(schedule) {
  const n = mins((schedule && schedule.totalSeconds) || 0);
  return `Start ${n} minute${n === 1 ? '' : 's'}`;
}

/* ---------- render ---------- */

/* Re-resolve the plan and day from ctx.data on every render (controller.js's
   ctx.startGuided stores names, not references). A vault change while the
   user is choosing replaces ctx.data wholesale, and this screen must follow
   it rather than act on a snapshot. A plan that has since been deleted or
   renamed resolves to nothing, and the screen bows out to the dashboard —
   which is the right answer, not an error. */
function resolveSetup(ctx) {
  const setup = ctx.state.setup;
  if (!setup) return null;
  const plan = (ctx.data.plans || []).find(p => p.name === setup.plan) || null;
  if (!plan) return null;
  const days = (plan.model && plan.model.days) || [];
  /* INDEX FIRST, but only when it still names the day we were sent here for.
     Two days sharing a name make days.find() return the FIRST one however
     you actually got here — controller.js's ctx.startGuided keeps dayIndex
     for exactly that pathological case, and this used to ignore it whenever
     the name lookup succeeded, so tapping the SECOND Thursday still built
     the first one's session. An index+name match wins here; a vault edit
     that renames or reorders days invalidates the index (the name at that
     position no longer matches setup.day), and the name lookup below is
     still the right way to follow that edit. */
  const byIndex = setup.dayIndex >= 0 ? days[setup.dayIndex] : null;
  const day = (byIndex && byIndex.name === setup.day)
    ? byIndex
    : (days.find(d => d.name === setup.day) || byIndex || null);
  return day ? { plan, day } : null;
}

function render(ctx, root) {
  const resolved = resolveSetup(ctx);
  if (!resolved) { ctx.state.setup = null; ctx.nav('dashboard'); return; }
  const { plan } = resolved;
  /* An exercise another plan has today is asked about here (overlap-ui.js). `day` is what the
     choices make of the plan's day, so the dial, the estimate and Start all follow them. */
  const both = overlapUi.prepare(ctx, plan, resolved.day, { choices: (ctx.state.setupUi && ctx.state.setupUi.overlap) || {}, unitOf: name => unitOf(ctx, name) });
  const { day } = both;
  const ui = uiState(ctx, day);
  /* A choice can leave one exercise, or bring a second one back: the opening mode follows,
     until the person picks one. */
  if (both.list.length && !ui.picked) {
    const one = oneNonRunExercise(ctx, day);
    ui.mode = one ? 'reps' : ui.remember; ui.oneExercise = one && ui.remember === 'timed';
  }

  /* setup is reset HERE, not in the back button's own click handler — this
     runs on every way off the screen (Back, a primary-tab tap, the vault
     edit that sends resolveSetup() straight to the dashboard below), where a
     handler wired only to one button would not. beginSession already nulls
     ctx.state.setup before it navs into the session, so this second write on
     that path is a harmless no-op, not a double-clear. */
  ctx.state.pageCleanup = () => { ctx.state.setupUi = null; ctx.state.setup = null; };

  /* A FLOW SCREEN HAS NO APP CHROME (refinement L2). The brand bar and the tab strip
     are ~116px that nothing on this screen uses, and the pinned bar below takes the
     place of the tab bar. Both classes are cleared by ctx.rerender at the top of EVERY
     render (controller.js), so whichever way the user leaves - Back, a tab, Start, a
     vault edit - the header and the tab bar are back on the very next draw. The screen
     keeps its own Back (44px) in the toolbar below. */
  flowChrome(ctx);

  /* Back used to hardcode ctx.nav('dashboard') — the exact defect #22 fixed
     for plan detail in 0.11.1, reopened here: Plans -> a plan -> Start ->
     Back, or Running -> Start -> Back, both dropped you on Today instead of
     where you actually came from. The shared button consults the route
     stack instead. */
  const back = backButton(ctx, 'dashboard');

  /* THE ORDER IS THE FIX, AND THEN THE BAR (refinement L2, 8 Dec 2026). What kind
     (a two-way switch), how many (the one dial), then the switches that change the
     answer, and Start in a bar pinned to the bottom with the estimate it quotes -
     so the switches, the estimate and Start are one thumb apart instead of the
     button sitting mid-page with the switches below it. What is read rather than
     decided (the kit, the music) follows the switches and scrolls under the bar's
     reach, never behind it (the page's bottom padding clears the bar). */
  const phone = usesPhoneHome(ctx);
  const wrap = el('div', { class: 'gv-guidesetup' });
  root.append(wrap);

  if (phone) {
    wrap.classList.add('gv-home', 'gv-room', 'gv-room-setup');
    back.classList.add('gv-room-slab');
    wrap.append(back, el('p', { class: 'gv-home-line' }, plan.name), roomTitle(day.name || 'Session'));
  } else wrap.append(el('div', { class: 'gv-toolbar' },
    back,
    el('h2', { class: 'gv-toolbar-title' }, day.name || 'Session')));
  if (plan && !phone) wrap.append(el('p', { class: 'gv-hero-sub gv-setup-lede' }, plan.name));

  /* 1. WHAT KIND. First, because it decides which dial comes next. A two-way switch,
     not two tall cards: the descriptions the cards carried ride along as titles. */
  const modes = el('div', { class: 'gv-segmented gv-guide-seg', role: 'radiogroup', 'aria-label': 'How to be guided' });
  for (const [key, name, desc] of GUIDE_MODES) {
    const on = ui.mode === key;
    const b = el('button', {
      class: `gv-segmented-btn${on ? ' on' : ''}`, type: 'button', role: 'radio',
      'aria-checked': on ? 'true' : 'false', 'aria-label': name, title: desc || '',
    }, name);
    b.addEventListener('click', () => {
      if (ui.mode === key) return;
      ui.mode = key; ui.remember = key; ui.oneExercise = false; ui.picked = true; ctx.rerender();
    });
    modes.append(b);
  }
  wrap.append(modes);
  if (ui.oneExercise && ui.mode === 'reps') {
    wrap.append(el('p', { class: 'gv-dial-note gv-setup-why' }, 'One exercise today, so this opens one set at a time.'));
  }

  /* One that another plan swapped away today is told about too, whatever is chosen below. */
  const holds = holdsBox(ctx, { items: (day.items || []).concat(overlapUi.sweptAway(both.list)) }, ui.mode);
  if (holds) wrap.append(holds);
  /* A choice can take a line out of the day, and the set counts go by place: they start over. */
  wrap.append(...overlapUi.cards(plan, both.list, ui.overlap, () => { ui.sets = {}; overlapUi.keepFocus(root, ctx.rerender); }));

  /* NOT .gv-microcopy: the Editorial skin hides that class outright
     (styles.css), and this line is the only place the screen says how many
     rounds you are about to do. Flourish can be hidden; the answer cannot. */
  const preview = el('p', { class: 'gv-setup-preview', 'aria-live': 'polite' });
  const start = el('button', { class: 'gv-btn-go', type: 'button' });

  /* The dial updates in place rather than re-rendering (a re-render mid-drag
     loses the slider), so everything that quotes it has to be refreshed from
     here — including the Start button, which otherwise still offers
     "Start 30 minutes" after you have dialled it to 45. */
  /* AN EMPTY DAY MUST NOT BE STARTABLE. Without this, startDraft below
     builds zero entries, the session reports itself done before it begins,
     and "Finish & save" then refuses with a notice — a dead end with no way
     out but Discard. The preview line above already says why in the same
     house voice (previewText's "Nothing on this day yet…"); the button
     repeats the verdict rather than a reason, so the two never disagree. */
  const empty = !((day && day.items) || []).length;
  const own = overlapUi.startState(both, (ctx.state.setupUi && ctx.state.setupUi.overlap) || {});
  const refresh = () => {
    write();
    if (phone && !start.disabled) start.append(ico('arrow-right', 'gv-go-arrow'));
  };
  const write = () => {
    while (preview.firstChild) preview.removeChild(preview.firstChild);
    if (own) {
      preview.append(both.nothing ? overlapUi.nothingLeft(both.list) : previewText(ctx, day, ui, false));
      start.disabled = own.off;
      start.textContent = own.label;
      return;
    }
    preview.append(previewText(ctx, day, ui));
    start.disabled = empty;
    start.textContent = empty
      ? 'Nothing to start'
      : (ui.mode === 'timed' ? startLabel(scheduleFor(ctx, day, ui)) : 'Start session');
  };

  /* All of it is done already: there is no session, so nothing to set for one. */
  if (!both.nothing) {
    /* 2. HOW MANY — ONE DIAL, NEVER BOTH. In a timed circuit the CLOCK
       decides how many rounds fit, so a set count here would be overwritten
       by the schedule the moment it was built: offering it would be offering
       a control that does nothing. In reps mode there is no clock to set. */
    if (ui.mode === 'timed') wrap.append(minutesBlock(ctx, day, ui, refresh));
    /* summary: the preview line in the bar already says "n exercises · n
       sets", so the dial's own note does not repeat it (audit 25 Nov 2026, #16). */
    else wrap.append(setsBlock(ctx, day, ui, refresh, { summary: true, heading: false }));

    /* 3. THE SWITCHES THAT CHANGE THE ESTIMATE, directly under the dial: the circuit's
       four, or the rest between sets in reps mode. */
    if (ui.mode === 'timed') wrap.append(togglesBlock(ctx, day, ui));
    else wrap.append(restBlock(ui));

    /* --- what you read, not what you decide --- */
    wrap.append(equipmentBlock(ctx, day));

    const music = musicRow(ctx);
    if (music) {
      wrap.append(phone ? roomLabel('Sound') : el('div', { class: 'gv-section-title' }, ico('music'), el('span', {}, 'Sound')));
      wrap.append(music);
    }
  }

  /* 4. GO — in the pinned bar, with the estimate it quotes. */
  refresh();
  start.addEventListener('click', () => {
    if (!both.nothing) { beginSession(ctx, plan, day, ui, both); return; }
    start.disabled = true;
    overlapUi.countNow(ctx, both.count).then(ok => { if (ok) ctx.notice('Counted for both plans.'); });
    ctx.nav('dashboard');
  });
  wrap.append(el('div', { class: 'gv-setup-bar' },
    preview,
    el('div', { class: 'gv-hero-action gv-setup-start' }, start)));
}

/* Hide the app header and tab bar (gv-focus, the rule the counting screens use) and
   tell the stylesheet this screen pins a bar to the bottom (gv-has-bar). Added per
   render and cleared by ctx.rerender: see the note at the call. */
function flowChrome(ctx) {
  if (ctx.view && ctx.view.contentEl) ctx.view.contentEl.classList.add('gv-focus', 'gv-has-bar');
}

/* REST BETWEEN SETS (reps mode): the existing guideRestSeconds setting, on the screen
   that starts the session it applies to. Held on `ui` and written at Start with the
   other choices; 0 is a real answer ("No rest"). */
function restBlock(ui) {
  const value = el('div', { class: 'gv-rest-value', 'aria-live': 'polite' }, restLabel(ui.rest));
  const step = (delta, label, icon) => {
    const b = el('button', { class: 'gv-icon-btn gv-rest-btn', type: 'button', 'aria-label': label }, ico(icon));
    b.addEventListener('click', () => apply(ui.rest + delta));
    return b;
  };
  const less = step(-GUIDE_REST.step, 'Shorter rest between sets', 'minus');
  const more = step(GUIDE_REST.step, 'Longer rest between sets', 'plus');
  const apply = next => {
    ui.rest = clampRest(next);
    value.textContent = restLabel(ui.rest);
    less.disabled = ui.rest <= GUIDE_REST.min;
    more.disabled = ui.rest >= GUIDE_REST.max;
  };
  apply(ui.rest);
  return el('div', { class: 'gv-card-list' },
    el('div', { class: 'gv-card gv-optrow gv-rest-row' },
      el('div', { class: 'gv-optrow-main' }, el('div', { class: 'gv-optrow-name' }, 'Rest between sets')),
      el('div', { class: 'gv-rest-stepper' }, less, value, more)));
}

/* TODAY'S SETS — ONE FIELD FOR THE WHOLE SESSION.

   This was nine steppers, one per exercise, and on a nine-move circuit it
   filled the screen with a column of near-identical rows that all said the
   same number. Nobody sets a different count per exercise on the way into a
   circuit; they decide how many times round they are going today. So it is
   one control that levels every exercise.

   Nothing here writes to disk and nothing exists until Start — same promise
   the rest of this screen makes, and the same reason `ui.sets` is not a plan
   edit: "two rounds today, I am short of time" is a fact about
   today. Per-exercise counts are still expressible; they live in the plan's
   own EDIT mode, which is where the programme is authored.

   MIXED PLANS ARE NOT FLATTENED ON SIGHT. A plan may legitimately ask for 3
   of the squats and 1 of the plank. Until this control is touched, every
   exercise keeps its own count and the field reads "Mixed" — showing a
   single number over a plan that varies would be the "two figures derived by
   different rules" failure this codebase keeps finding, and the total in the
   preview line underneath would contradict it. The first press levels them,
   and says so before it does. */
function setsBlock(ctx, day, ui, onChange, opts) {
  const summaryShown = !!(opts && opts.summary);
  const phone = usesPhoneHome(ctx);
  const items = (day && day.items) || [];
  if (!items.length) return el('div', {});

  const planned = items.map(it => itemSets(it));
  const uniformNow = () => uniformSets(items, ui);
  /* "Back to the plan" is UNDO, not a sticky flag on ui.sets. This used to
     ask whether anything had been WRITTEN, so +1 then -1 on a uniform
     3-plan left the row `.changed` and the reset on screen with nothing
     left to undo — chrome claiming an override that the resolved counts no
     longer carry. Asking whether the counts DIFFER makes it honest however
     ui.sets got into that state. */
  const differsFromPlan = () => setsPerEntryFor(day, ui).some((n, i) => n !== planned[i]);

  const wrap = el('div', {});
  if (!opts || opts.heading !== false) wrap.append(el('div', { class: 'gv-section-title' }, ico('list'), el('span', {}, 'Sets')));

  const countEl = el('div', { class: 'gv-dial-value', 'aria-live': 'polite' });
  const unitEl = el('div', { class: 'gv-dial-unit' }, 'sets');
  const noteEl = el('div', { class: 'gv-dial-note' });
  const reset = el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small gv-setsall-reset', type: 'button' }, 'Back to the plan');

  /* Same control as the minutes dial, because it is the same question: how
     many. It used to be a per-exercise `gv-setsrow` — "Every exercise" and a
     cramped stepper — sitting ABOVE Guide, so the screen asked how many
     before it asked what kind, in a different visual language from the
     minutes dial one tap away. */
  const range = el('input', {
    class: 'gv-dial-range', type: 'range',
    min: String(SETS_MIN), max: String(SETS_MAX), step: '1',
    'aria-label': 'Sets for every exercise',
  });

  const draw = () => {
    const n = uniformNow();
    countEl.textContent = n === null ? 'Mixed' : String(n);
    unitEl.textContent = n === 1 ? 'set' : 'sets';
    /* The figure is the display face; the WORD is not. "Mixed" set in the
       condensed display face at 54px reads as a headline, not as a value —
       and it is not a value, it is the honest refusal to give one. */
    countEl.classList.toggle('word', n === null);
    /* "Mixed" needs its why; a plain count is already in the summary line
       when the screen shows one (and .gv-dial-note:empty hides the box). */
    noteEl.textContent = n === null
      ? (phone ? `The plan varies. This sets ${items.length === 2 ? 'both' : `all ${items.length}`} to the same number.` : `The plan varies — this levels all ${items.length}`)
      : (summaryShown ? '' : `${items.length} exercise${items.length === 1 ? '' : 's'}, ${n} each`);
    /* BOTH ends, and both against the constants nextSetsValue clamps to —
       plus used to stay live at SETS_MAX because only the floor was wired.
       The number was never wrong (the clamp held); the control was, which
       is worse on a phone: a thumb keeps pressing a button that looks like
       it is doing something. A literal here would drift from the clamp the
       first time either bound moves. */
    minus.disabled = n !== null && n <= SETS_MIN;
    plus.disabled = n !== null && n >= SETS_MAX;
    /* A slider thumb is inherently a number, so on a mixed plan it sits
       where the STEPPERS would start from — mostCommonSets, the count most
       of the exercises already carry — and says "Mixed" to anything that
       reads it aloud. The two controls therefore agree with each other, and
       neither claims the plan is uniform: the readout above them is the one
       that answers "how many", and it says the word. */
    range.value = String(n === null ? mostCommonSets(planned) : n);
    if (phone) fillDial(range);
    range.setAttribute('aria-valuetext', n === null ? 'Mixed' : countLabel(n, 'set'));
    reset.hidden = !differsFromPlan();
  };

  const apply = next => {
    levelSets(ui, items.length, nextSetsValue(next, 0));
    draw();
    /* The preview quotes the total, so it has to move with the control —
       otherwise the line under the button contradicts the button. */
    if (onChange) onChange();
  };
  const step = delta => apply((uniformNow() ?? mostCommonSets(planned)) + delta);

  const minus = el('button', { class: 'gv-dial-step', type: 'button', 'aria-label': 'One fewer set of every exercise' }, ico('minus'));
  minus.addEventListener('click', () => step(-1));
  const plus = el('button', { class: 'gv-dial-step', type: 'button', 'aria-label': 'One more set of every exercise' }, ico('plus'));
  plus.addEventListener('click', () => step(1));
  range.addEventListener('input', () => apply(Number(range.value)));

  /* Levelling a mixed plan is otherwise a one-way door inside this screen:
     once every index carries an override there is no way back to the plan's
     own counts without leaving and coming back. */
  reset.addEventListener('click', () => {
    ui.sets = {};
    draw();
    if (onChange) onChange();
  });

  const dial = el('div', { class: 'gv-setup-dial gv-sets-dial' },
    el('div', { class: 'gv-dial-row' },
      minus,
      el('div', { class: 'gv-dial-readout' }, countEl, unitEl),
      plus),
    range, noteEl);

  draw();
  wrap.append(dial, reset);
  return wrap;
}

/* How far along its line the slider is, 0 to 1: the phone's line is filled up to the handle (styles.css, Workout setup). */
function fillDial(range) {
  const min = Number(range.getAttribute('min')), max = Number(range.getAttribute('max'));
  range.style.setProperty('--gv-dial-fill', String((Number(range.value) - min) / (max - min)));
}

/* The Sworkit "Equipment" tile, and the first thing this app has ever done
   with the equipment field every exercise note has always carried. */
function equipmentBlock(ctx, day) {
  const names = ((day && day.items) || []).map(it => it.exercise);
  const kit = equipmentFor(ctx.data.exercises, names);
  const wrap = el('div', { class: 'gv-setup-kit' },
    el('div', { class: 'gv-kicker' }, 'Equipment'));
  if (!kit.length) {
    wrap.append(el('div', { class: 'gv-setup-kit-none' }, ico('user'), el('span', {}, usesPhoneHome(ctx) ? 'No equipment, just you and the floor' : 'No equipment — just you and the floor')));
    return wrap;
  }
  const chips = el('div', { class: 'gv-chips gv-setup-kit-chips' });
  for (const item of kit) chips.append(el('span', { class: 'gv-tag' }, item.label));
  wrap.append(chips);
  return wrap;
}

/* Big number, two buttons and a slider. All three drive the same value, and
   all three update the label and the preview IN PLACE rather than
   re-rendering — a slider that rebuilds the page mid-drag loses the drag.

   MINUTES OR ROUNDS (refinement 5a): a two-way choice under the number. Rounds plans whole rounds of the day's exercises
   (1-20) and the estimate line shows the time that comes to; Minutes is the clock as it always was. Switching re-draws the
   screen (it is a tap, not a drag). A run-only day has no rounds to count, so it keeps the plain "minutes" label. */
function minutesBlock(ctx, day, ui, refreshPreview) {
  const rounds = byRounds(ctx, day, ui);
  const phone = usesPhoneHome(ctx);
  const range0 = rounds ? { min: timing.RANGES.rounds.min, max: timing.RANGES.rounds.max, step: timing.RANGES.rounds.step } : GUIDE_MINUTES;
  const current = () => (rounds ? ui.rounds : ui.minutes);
  const value = el('div', { class: 'gv-dial-value' }, String(current()));
  const live = el('div', { class: 'gv-sr-only', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const range = el('input', {
    class: 'gv-dial-range', type: 'range',
    min: String(range0.min), max: String(range0.max), step: String(range0.step),
    value: String(current()), 'aria-label': rounds ? 'Number of rounds' : 'Session length in minutes',
  });
  const buttons = [];

  const apply = next => {
    if (rounds) ui.rounds = timing.clampRounds(next); else ui.minutes = clampMinutes(next);
    value.textContent = String(current());
    range.value = String(current());
    if (phone) fillDial(range);
    live.textContent = rounds ? countLabel(ui.rounds, 'round') : `${ui.minutes} minutes`;
    for (const [b, dir] of buttons) b.disabled = dir < 0 ? current() <= range0.min : current() >= range0.max;
    refreshPreview();
  };

  const step = (delta, label) => {
    const b = el('button', { class: 'gv-dial-step', type: 'button', 'aria-label': label }, ico(delta < 0 ? 'minus' : 'plus'));
    b.addEventListener('click', () => apply(current() + delta));
    buttons.push([b, delta]);
    return b;
  };
  range.addEventListener('input', () => apply(range.value));

  const less = step(-range0.step, rounds ? 'One round less' : 'Five minutes less');
  const more = step(range0.step, rounds ? 'One round more' : 'Five minutes more');
  /* only the rounds dial greys its ends (the minutes dial never did) */
  if (rounds) for (const [b, dir] of buttons) b.disabled = dir < 0 ? current() <= range0.min : current() >= range0.max;

  const under = runOnly(ctx, day)
    ? el('div', { class: 'gv-dial-unit' }, 'minutes')
    : byChoice(ctx, ui);
  if (phone) fillDial(range);
  /* The phone has room for the choice on a line of its own, under the slider. */
  const below = phone && !runOnly(ctx, day);

  return el('div', { class: 'gv-setup-dial' },
    el('div', { class: 'gv-dial-row' },
      less,
      el('div', { class: 'gv-dial-readout' }, value, below ? '' : under),
      more),
    range, below ? under : '', live);
}

/* "Minutes | Rounds": the way the dial is set. Nothing is saved here; Start remembers it (rememberSetup). */
function byChoice(ctx, ui) {
  const seg = el('div', { class: 'gv-segmented gv-tm-by', role: 'radiogroup', 'aria-label': 'Set the dial by' });
  for (const [key, name] of [['minutes', 'Minutes'], ['rounds', 'Rounds']]) {
    const on = ui.by === key;
    const b = el('button', {
      class: `gv-segmented-btn gv-tm-by-btn${on ? ' on' : ''}`, type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false',
    }, name);
    b.addEventListener('click', () => { if (ui.by === key) return; ui.by = key; ctx.rerender(); });
    seg.append(b);
  }
  return seg;
}

function togglesBlock(ctx, day, ui) {
  const pool = mobilityPool(ctx);
  const noMobility = pool.length === 0;
  const blocks = splitPool(pool);
  const why = 'No mobility exercises in your library yet — add one and this switches on.';
  /* Name the moves rather than promising "a warm-up". The app is choosing
     from the user's own library on a heuristic, and a heuristic the user can
     read is one they can disagree with — which beats being surprised by
     someone else's rehab drill halfway through a warm-up. */
  const names = list => (list.length ? list.join(', ') : '');
  if (usesPhoneHome(ctx)) return phoneToggles(ctx, day, ui, noMobility, blocks);

  const list = el('div', { class: 'gv-card-list' });
  list.append(toggleRow('Warm-up',
    noMobility ? why : `Not logged · ${names(blocks.warmup)}`,
    ui.warmup && !noMobility,
    v => { ui.warmup = v; ctx.rerender(); },
    { disabled: noMobility }));
  list.append(toggleRow('Cool-down',
    noMobility ? why : `Not logged · ${names(blocks.cooldown)}`,
    ui.cooldown && !noMobility,
    v => { ui.cooldown = v; ctx.rerender(); },
    { disabled: noMobility }));
  /* Shuffle and Transitions say what they do in their names (L2 mockup: a plain row,
     no second line), which keeps four rows within one thumb of Start. */
  list.append(toggleRow('Shuffle', '', ui.shuffle, v => { ui.shuffle = v; ctx.rerender(); }));
  list.append(toggleRow('Transitions', '', ui.transitions, v => { ui.transitions = v; ctx.rerender(); }));
  /* TIMING (refinement 5a): one row that names the rhythm and opens the sheet. A run-only day has none (see runOnly). */
  if (!runOnly(ctx, day)) list.append(rhythmRow(ctx, ui));
  return list;
}

/* The same switches on a phone: each says On or Off beside its switch and one short sentence under its name. A warm-up or
   cool-down says how many moves and the first; turned on, it names them all. */
function phoneToggles(ctx, day, ui, noMobility, blocks) {
  const row = (name, say, key, off) => {
    const on = !!ui[key] && !off;
    const kids = [
      el('div', { class: 'gv-room-row-text' }, el('p', { class: 'gv-room-opt-name' }, name), el('p', { class: 'gv-room-row-sub' }, say)),
      el('span', { class: 'gv-room-onoff', 'aria-hidden': 'true' }, on ? 'On' : 'Off', el('span', { class: 'gv-switch' })),
    ];
    const cls = `gv-room-row gv-room-toggle${on ? ' is-on' : ''}`;
    return off ? el('div', { class: cls, 'aria-disabled': 'true' }, ...kids)
      : clickableCard({ class: cls, role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': `${name}, ${say}` }, () => { ui[key] = !on; ctx.rerender(); }, ...kids);
  };
  const moves = (list, key) => (noMobility ? 'No mobility exercises in your library yet. Add one and this switches on.'
    : ui[key] ? list.join(', ') : `${countLabel(list.length, 'move')}, starting with ${list[0]}`);
  return el('div', { class: 'gv-room-opts' }, roomLabel('Extras, not logged'),
    row('Warm-up', moves(blocks.warmup, 'warmup'), 'warmup', noMobility),
    row('Cool-down', moves(blocks.cooldown, 'cooldown'), 'cooldown', noMobility),
    row('Shuffle', 'Mix the order of the exercises', 'shuffle'),
    row('Transitions', 'A short pause before each exercise', 'transitions'),
    runOnly(ctx, day) ? '' : rhythmRow(ctx, ui));
}

/* The row that shows the current rhythm ("45s · 10s", "· rest 30s every 6" when on) and opens the Timing sheet. Done in the sheet
   saves the five values as the new defaults (the one write this screen makes before Start, on an explicit tap) and the screen is
   drawn again, so the estimate line, the Start label and this row follow at once. Closing the sheet any other way changes nothing. */
function rhythmRow(ctx, ui) {
  const label = timing.rhythmLabel(ui.timing, ui.transitions);
  const spoken = timing.rhythmSpoken(ui.timing, ui.transitions);
  const row = usesPhoneHome(ctx) ? el('button', { class: 'gv-room-row gv-room-timing', type: 'button', 'aria-label': `Timing, ${spoken}` },
    el('span', { class: 'gv-room-row-text' }, el('span', { class: 'gv-room-opt-name' }, 'Timing'), el('span', { class: 'gv-room-row-sub' }, spoken)),
    ico('chevron-right', 'gv-room-chev'),
  ) : el('button', {
    class: 'gv-card gv-optrow gv-tm-rhythm', type: 'button',
    'aria-label': `Timing, ${spoken}`,
  },
  el('div', { class: 'gv-optrow-main' }, el('div', { class: 'gv-optrow-name' }, 'Timing')),
  el('span', { class: 'gv-tm-rhythm-val' }, label),
  ico('sliders-horizontal'));
  row.addEventListener('click', () => {
    openTimingSheet(ctx.app, {
      timing: ui.timing,
      transitions: ui.transitions,
      primary: 'Done',
      onCommit: next => {
        ui.timing = next;
        saveTimingDefaults(ctx, next);
        ctx.rerender();
      },
    });
  });
  return row;
}

/* What you are about to get, in one line. Says "scheduled" rather than the
   number you dialled in, because whole intervals are never clipped to fill
   the last few seconds — a 28-minute session from a 30-minute dial is
   correct, and quietly printing "30" would be the screen lying. */
function previewText(ctx, day, ui, startSaysMinutes = true) {
  const count = ((day && day.items) || []).length;
  const phone = usesPhoneHome(ctx);
  if (!count) return phone ? 'Nothing on this day yet. Add an exercise to the plan first.' : 'Nothing on this day yet — add an exercise to the plan first.';
  if (ui.mode !== 'timed') {
    /* setsInDraft is the rule makeEntry builds the draft by: a run is ONE set
       however the plan wrote it, so the preview counts what the draft will hold. */
    const sets = setsPerEntryFor(day, ui).reduce((n, v, i) => n + setsInDraft(ctx, day.items[i].exercise, v), 0);
    return [countLabel(count, 'exercise'), countLabel(sets, 'set'), 'you set the pace'].join(phone ? ', ' : ' · ');
  }
  const schedule = scheduleFor(ctx, day, ui);
  const work = workIntervals(schedule).length;
  if (!work) return phone ? 'Nothing scheduled. Try a longer session.' : 'Nothing scheduled — try a longer session.';
  const rounds = schedule.rounds;
  const parts = [
    `${rounds} round${rounds === 1 ? '' : 's'}`,
    `${work} interval${work === 1 ? '' : 's'}`,
    `${mins(schedule.totalSeconds)} min scheduled`,
  ];
  /* The phone's Start says the minutes, right under this line, unless it is asking for a choice first. */
  return phone ? (startSaysMinutes ? parts.slice(0, 2) : parts).join(', ') : parts.join(' · ');
}

/* ---------- start ---------- */

/* SYNCHRONOUS, ALL THE WAY INTO THE SESSION — and it has to stay that way.

   iOS only permits speech and audio once a page has used them from inside a
   real user-gesture call stack. Every other announcement in this app is made
   straight out of a tap handler, so it has always been fine. Timed mode is
   the first place speech fires on a TIMER (the interval announcement and the
   spoken "3, 2, 1"), which means the Start tap is the only gesture that can
   ever unlock it. An earlier version awaited saveSettings() — real disk I/O —
   before entering the session, which resolves on a later task and breaks the
   gesture chain: the whole session would then have run silently on a phone,
   with no error and nothing in the console to explain it.

   So: build the draft and enter guided mode in the click's own stack, and
   let the settings save happen afterwards on its own. Remembering the dial
   position is a convenience; the countdown you can hear is the feature. */
function beginSession(ctx, plan, day, ui, both) {
  /* FIRST LINE, SYNCHRONOUSLY — this call is the whole reason the comment
     above insists on an unbroken gesture stack. iOS unlocks BOTH
     speechSynthesis and AudioContext only for a page that has used them
     from inside a real user gesture, and timed mode is the one place this
     app makes a noise on a timer rather than on a tap. Do this before any
     of the work below, so an early `return` on an empty schedule cannot
     skip it. */
  sound.unlock();

  if (ui.mode === 'timed') {
    const schedule = scheduleFor(ctx, day, ui);
    if (!workIntervals(schedule).length) {
      ctx.notice('nothing to schedule — add an exercise to this day, or pick a longer session.');
      return;
    }
    /* The draft is built to the SCHEDULE's set counts, not the plan's. */
    startDraft(ctx, plan, day, { setsPerEntry: schedule.setsPerEntry, overlap: both.overlap, both: both.both });
    /* The schedule rides on the DRAFT, not on session UI state: leaving
       guided mode for the log overview and coming back must resume the same
       timed session, and ctx.enterGuided() throws session state away by
       design. */
    ctx.state.logDraft.timed = schedule;
  } else {
    /* Today's overrides, resolved against the plan for anything untouched.
       An empty object still produces a full array rather than undefined, so
       startDraft takes one code path whether or not anything was changed. */
    startDraft(ctx, plan, day, { setsPerEntry: setsPerEntryFor(day, ui), overlap: both.overlap, both: both.both });
    /* THE REST THIS SCREEN SHOWED IS THE REST THE SESSION USES, from its first set:
       set in memory here, before the session draws (restSecondsFor reads ctx.settings),
       and written to disk by rememberSetup afterwards like the rest of the choices. */
    if (ctx.plugin && ctx.plugin.settings) { ctx.plugin.settings.guideRestSeconds = ui.rest; ctx.settings = ctx.plugin.settings; }
  }
  ctx.state.setup = null;
  ctx.enterGuided();

  /* Fire-and-forget, deliberately after the navigation above. A failure here
     costs the user a remembered dial position, nothing more, so it must
     never be allowed to delay — or fail — the session itself. */
  rememberSetup(ctx, ui);
  overlapUi.countNow(ctx, both.count);
}

function rememberSetup(ctx, ui) {
  try {
    Object.assign(ctx.plugin.settings, {
      /* What the user chose, not a one-exercise day's own default (#38). */
      guideMode: ui.remember || ui.mode,
      guideMinutes: ui.minutes,
      guideWarmup: ui.warmup,
      guideCooldown: ui.cooldown,
      guideShuffle: ui.shuffle,
      guideTransitions: ui.transitions,
      guideBy: ui.by,
      guideRounds: ui.rounds,
    }, timing.settingsPatch(ui.timing), ui.mode === 'reps' ? { guideRestSeconds: ui.rest } : null);
    ctx.settings = ctx.plugin.settings;
    Promise.resolve(ctx.plugin.saveSettings())
      .catch(e => console.error('gym-vault save guide settings', e));
  } catch (e) { console.error('gym-vault save guide settings', e); }
}

/* The levelling rules are exported alongside render for tests/session-sets
   .test.cjs — the screen itself needs a DOM, these do not. setsBlock goes
   with them so _preview/setsrow.html can render the REAL control: it used
   to hand-build a replica of this markup, which is a harness that silently
   stops matching what ships. */
module.exports = { render, startLabel, setsBlock, setsForItem, setsPerEntryFor, uniformSets, mostCommonSets, nextSetsValue, levelSets, SETS_MIN, SETS_MAX };
