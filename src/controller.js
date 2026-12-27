'use strict';
/* App controller — owns the loaded data, the current page, navigation, and
   the vault watcher. One controller per open view. */

const { Notice, normalizePath } = require('obsidian');
const { el, ico, clear, emptyLine, fitToolbarTitles } = require('./dom');
const { makeIo } = require('./data');
const { ConfirmModal } = require('./modals');
const { isPaused, isFavourite, isRestDay, mainPlansOf, activePlanOf } = require('./plan-parse');
const { makeDraftStore, EMPTY, LOST } = require('./draft-store');
const { usesPhoneHome, draftTitle } = require('./page-home');
const voiceClips = require('./voice-clips');
const sound = require('./sound');
const { skinClasses, accentFor, startModes } = require('./constants');
const { paintLeaf, clearLeaf } = require('./leaf-paper');
const { todayISO } = require('./dates');
const { QUIET_CLASS, quietMotionOn } = require('./quiet-motion');
const overlapUi = require('./overlap-ui');
const { BROKEN, REPAIR, WHAT, askRepair } = require('./settings-repair');
const pages = {
  dashboard: require('./page-dashboard'),
  exercises: require('./page-exercises'),
  plans: require('./page-plans'),
  goals: require('./page-goals'),
  history: require('./page-history'),
  profile: require('./page-profile'),
  running: require('./page-running'),
  export: require('./page-export'),
  browse: require('./page-browse'),
  log: require('./page-log'),
  exercise: require('./page-exercise-detail'),
  records: require('./page-records'),
  'run-records': require('./page-run-records'),
  voice: require('./page-voice'),
  reminders: require('./page-reminders'),
  setup: require('./page-session-setup'),
  session: require('./page-session'),
};

/* K4 (usability fix wave 20 Oct 2026, M-01): how short is the PANE? The live
   set screen needs ~830px of pane to lay out at full size, and a phone's pane
   is the window less Obsidian's bars (an iPhone 15's 852px window is a 741px
   pane), so the compaction that used to key on `@media (max-height)` — the
   WINDOW — never fired where it was needed. controller.js puts `gv-short` on the
   view root at SHORT_PANE_PX and under, and `gv-shorter` (as well) at
   SHORTER_PANE_PX and under; styles.css keys on those. 0 means "not measured
   yet" (a hidden pane reports 0 x 0) and is neither. */
const SHORT_PANE_PX = 860;
const SHORTER_PANE_PX = 680;
function paneHeightTier(h) {
  if (!(h > 0)) return 0;
  if (h <= SHORTER_PANE_PX) return 2;
  return h <= SHORT_PANE_PX ? 1 : 0;
}

const NAV = [
  { id: 'dashboard', label: 'Today', icon: 'flame' },
  { id: 'exercises', label: 'Exercises', icon: 'dumbbell' },
  { id: 'plans', label: 'Plans', icon: 'clipboard-list' },
  { id: 'goals', label: 'Goals', icon: 'target' },
  /* Running is ALWAYS here, even with no running data. It used to appear
     only once a km-unit exercise existed, which meant the bar silently grew
     from five tabs to six the first time a run was logged — a layout that
     changes underneath you is worse than a tab you have not used yet, and
     the page carries its own empty state either way. */
  { id: 'running', label: 'Running', icon: 'footprints' },
  { id: 'history', label: 'History', icon: 'history' },
  /* place:'head' — utility destinations live top-right beside the logo, not
     in the main nav. Keeps the nav to six primary tabs, which is what makes
     it fit a phone without scrolling. */
  { id: 'profile', label: 'Profile', icon: 'user', place: 'head' },
  { id: 'export', label: 'Export', icon: 'share-2', place: 'head' },
];

/* THE DAY-RESOLUTION RULE, pure and exported.

   It lives out here rather than inside mountApp because the closure form was
   only ever testable by writing a second copy of it in the guard suite, and
   "two figures derived by different rules" is this codebase's recurring bug
   shape — a modelled rule that has quietly stopped matching the real one is
   the same failure wearing a test's clothes. ctx.daysOn is now a thin
   wrapper over this.

   Order matters and is the contract: the active plan's own weekday first,
   then its `any` day if it claims this weekday no other way, then every
   parallel plan (a starred one first), then — only when none of that is a
   workout — one fallback plan, after whatever rest day is already there. */
function resolveDaysOn(weekday, activePlan, parallelPlans, fallbackPlans) {
  const out = [];
  if (activePlan) {
    const own = activePlan.model.days.filter(d => d.weekday === weekday);
    for (const d of own) out.push({ plan: activePlan, day: d });
    /* A plan whose days are ALL `(any)` used to schedule nothing at all: the
       wildcard was honoured only for FALLBACK plans, so making one active
       left every weekday resolving to the rest plan instead, and every Start
       button on the plan's own page ghosted. Ten plans in the shared library
       are shaped exactly that way, and their own prose promises they "fill
       whatever day is otherwise empty".

       An exact weekday still wins over the wildcard — that is what
       `own.length` tests — so a mixed plan (three named days plus an `any`)
       behaves the way its author meant. */
    if (!own.length) {
      const anyDay = activePlan.model.days.find(d => d.weekday === 'any');
      if (anyDay) out.push({ plan: activePlan, day: anyDay });
    }
  }
  /* WHICH ADD-ON LEADS (audit 25 Nov 2026, #37). Add-ons arrive in the order
     their notes load, which is by file name, so with two on one weekday the
     name decided the headline ("Grease the Groove" over the Long Trail Run,
     because G sorts before T). A starred plan (plan-parse.isFavourite) now comes
     first; among starred, and among unstarred, the loaded order stays. The main
     plan's day is already in `out` and stays first. A copy is ordered, never
     the caller's list. */
  const list = parallelPlans || [];
  const ranked = list.filter(isFavourite).concat(list.filter(p => !isFavourite(p)));
  for (const p of ranked) {
    for (const d of p.model.days) if (d.weekday === weekday) out.push({ plan: p, day: d });
  }
  /* THE BACKUP (fallback) PLAN: only shows on days your other plans have no
     workout (audit 25 Nov 2026, #36). A written rest day (plan-parse.isRestDay)
     is not a workout, so it does not block the backup any more: when everything
     scheduled is a rest day, the backup's day is added AFTER it, so the main
     plan's own rest day still leads. An add-on's training day does block it.
     It used to fill only a day with nothing at all on it, so any add-on, or a
     main plan's "Rest (sun)", hid it for good. One fallback plan, an exact
     weekday match first, then its `any` day. */
  if (!out.some(x => !isRestDay(x.day))) {
    for (const p of fallbackPlans || []) {
      const day = p.model.days.find(d => d.weekday === weekday) || p.model.days.find(d => d.weekday === 'any');
      if (day) { out.push({ plan: p, day }); break; }
    }
  }
  return out;
}

/* WHICH PLANS RUN ALONGSIDE, pure and exported (0.13.1, paused).

   ctx.parallelPlans / ctx.fallbackPlans are thin wrappers over these, for the
   same reason ctx.daysOn wraps resolveDaysOn: the closure form could only be
   tested by writing a second copy of the rule.

   A PAUSED plan (plan-parse.js isPaused) is left out unless `includePaused`
   is set. Today builds its days from the filtered lists; the one caller that
   needs every plan whether or not it is switched on is runPlanOf. */
const isParallelPlan = p => String(p.fm.parallel) === 'true';
const isFallbackPlan = p => String(p.fm.fallback) === 'true';
function parallelPlansOf(plans, opts) {
  const all = !!(opts && opts.includePaused);
  return (plans || []).filter(p => isParallelPlan(p) && !isFallbackPlan(p) && (all || !isPaused(p)));
}
function fallbackPlansOf(plans, opts) {
  const all = !!(opts && opts.includePaused);
  return (plans || []).filter(p => isFallbackPlan(p) && (all || !isPaused(p)));
}

/* The plan the Running page reads its ladder and run days from
   (audit 25 Nov 2026, #35): the active MAIN plan when it has a run in it -
   every library Run plan (5, 15, 21, 42 km) is a main plan - else the first
   add-on with a run in it. Add-ons are chosen from EVERY parallel plan, paused
   or not: pausing "Trail Base" stops its days landing on Today, and must not
   blank the Running page's ladder and targets (the page's own data, not
   Today's schedule). A plan with no run in it is never the answer: null, and
   the page shows its no-plan state. It used to look at add-ons only and fall
   back to the first one, run or not. `isRunExercise(name)` says whether an
   exercise is measured in km. */
function runPlanOf(plans, isRunExercise) {
  const hasRun = p => !!p && ((p.model && p.model.days) || []).some(d => (d.items || []).some(i => isRunExercise(i.exercise)));
  const main = activePlanOf(plans || []);
  if (hasRun(main)) return main;
  return parallelPlansOf(plans, { includePaused: true }).find(hasRun) || null;
}

/* True when NOTHING carries the active flag and activePlan() is merely
   falling back to the first main plan. Every downloaded plan arrives
   `active: false`, so deleting the seeded plan leaves Today confidently
   driving a plan the Plans list does not badge. Exported for the same reason
   as the rule above: the dashboard's notice and the guard that pins it must
   read one implementation. */
function isImplicitActive(mainPlans) {
  const picked = activePlanOf(mainPlans || []);
  return !!picked && String(picked.fm.active) !== 'true';
}

/* THE MAIN PLAN RULE, one function (audit 16 Nov 2026, #45).

   A "main" plan is neither parallel (it runs ALONGSIDE the active one) nor
   fallback (it only fills a day nothing else claims). ctx.mainPlans, ctx.
   activePlan and ctx.activePlanIsImplicit all read this, so the plan switcher
   and the plan Today runs can never disagree. activePlan used to exclude
   parallel plans only: with no plan flagged active, a hand-made
   `fallback: true` plan that sorted first was treated as the main plan and
   Today ran its rest days as the week.

   The two functions themselves live in plan-parse.js (mainPlansOf, activePlanOf)
   so export.js, which cannot load this file, reads the very same rule; they are
   imported at the top and re-exported below. */

/* WHAT A RE-DRAW DOES WITH THE PAGE'S SCROLL AND FOCUS (audit 16 Nov 2026,
   #11), pure and exported so the guard suite executes shipping code.

   `.gv-page` is the scroll container and every tick, star, toggle, vault
   reload and History expand re-draws it, so resetting scrollTop after every
   render threw the reader back to the top each time. The rule:

     keep     a re-draw of the SAME view (ctx.rerender, a vault-watcher
              reload, a ctx.nav that only opens something in place - see
              viewKey): the scroll stays, clamped to the new content height
     restore  Back: the scroll the page had when you left it, which ctx.nav
              stored on the back-stack entry
     reset    a change of page OR of view on the same page (Plans list ->
              one plan), and any nav-tab tap (the tab you are already on
              included): the top

   prev = { page: the page last DRAWN, scrollTop: its scroll right now }
   next = { page: the page being drawn, cause: 'rerender' | 'nav' | 'tab' |
            'back', savedTop: the back-stack entry's scroll }

   Focus moves to the new page's heading when the page changed (a screen-reader
   user gets no other signal) or a tab was tapped, and never on a same-page
   re-draw, which would steal focus mid-interaction. The very first draw moves
   nothing. */
/* THE VIEW a route shows: the page plus the params that pick a DIFFERENT screen
   on it. Plans is a list and, with `plan`, one plan's detail - two screens under
   one page id - so opening a plan from far down the list must start at the top
   like any other change of screen (it kept the list's offset for a few hours).
   A param listed here only opens something IN PLACE and is not part of the view:
   History's `session` expands a card where it stands. */
const IN_PLACE_PARAMS = { history: ['session'] };
function viewKey(page, params) {
  const p = params || {};
  const skip = IN_PLACE_PARAMS[page] || [];
  const keys = Object.keys(p).filter(k => skip.indexOf(k) < 0 && p[k] !== undefined && p[k] !== null && p[k] !== '').sort();
  return `${page}?${keys.map(k => `${k}=${String(p[k])}`).join('&')}`;
}

function scrollDecision(prev, next) {
  const from = prev || {};
  const to = next || {};
  const cause = to.cause || 'rerender';
  const samePage = from.page != null && from.page === to.page;
  const top = Number.isFinite(from.scrollTop) ? Math.max(0, from.scrollTop) : 0;
  if (cause === 'tab') return { mode: 'reset', top: 0, focus: true };
  if (cause === 'back') {
    return { mode: 'restore', top: Number.isFinite(to.savedTop) ? Math.max(0, to.savedTop) : 0, focus: !samePage };
  }
  /* `view` is optional: a caller that names only the page is asking about the
     page as a whole. A plain rerender never changes the view. */
  const sameView = samePage && (cause !== 'nav' || from.view == null || to.view == null || from.view === to.view);
  if (sameView) return { mode: 'keep', top, focus: false };
  return { mode: 'reset', top: 0, focus: cause === 'nav' };
}

/* A scroll offset the content can actually hold. Browsers clamp an assigned
   scrollTop themselves; this makes the rule explicit and testable, and leaves
   the offset alone when there is nothing to measure (a hidden pane). */
function clampScroll(top, scrollHeight, clientHeight) {
  const t = Number.isFinite(top) ? Math.max(0, top) : 0;
  if (!Number.isFinite(scrollHeight) || !Number.isFinite(clientHeight)) return t;
  return Math.min(t, Math.max(0, scrollHeight - clientHeight));
}

/* THE DAY CHANGED UNDER AN OPEN VIEW (audit 16 Nov 2026, #12).

   Today computes its date, plan day and week at render time, and nothing
   re-rendered when midnight passed: a tab left open overnight showed
   yesterday, and Start launched yesterday's plan day. The controller records
   the ISO date of its last draw and asks this when the view becomes visible
   again or the window regains focus. Never for the routes of a live workout
   (log, session, setup): a re-draw out from under a set being counted is worse
   than a stale date, and they pick the new day up the next time Today is
   drawn. */
const LIVE_WORKOUT_PAGES = ['session', 'setup', 'log'];
function shouldRedrawForNewDay(lastISO, nowISO, page) {
  if (!lastISO || !nowISO) return false;
  if (lastISO === nowISO) return false;
  return LIVE_WORKOUT_PAGES.indexOf(page) < 0;
}

/* A CONFIRMED DISCARD LEAVES NOTHING BEHIND (audit 16 Nov 2026, #6).

   "Discard and start" used to create the new draft FIRST; the old session
   page's cleanup then ran on the route change, saw the NEW draft on
   ctx.state.logDraft, and stashed the discarded session's records and met
   goals against it. Rewards paid them out to a session that was thrown away.
   Run the leaving page's cleanup now, while the old draft is still the
   current one, then drop the session and the carry, so nothing from the
   discarded session can attach to what is created next. */
function discardLiveSession(state) {
  if (state.pageCleanup) {
    try { state.pageCleanup(); } catch (e) { console.error('gym-vault page cleanup', e); }
    state.pageCleanup = null;
  }
  state.session = null;
  state.sessionCarry = null;
}

/* How an in-progress draft names itself on the Today screen. */
function describeDraft(draft) {
  if (!draft) return '';
  if (draft.day && draft.plan) return `${draft.day} · ${draft.plan}`;
  return draft.day || draft.plan || 'Freestyle session';
}

/* WHERE "RESUME" GOES (audit 25 Nov 2026, #24), pure and exported.

   Resume used to open the log overview whatever you had been on, so leaving a
   guided set by a tab cost three taps to get back, and a timed circuit came
   back as a list. Now it returns to the screen the draft was last open on.

   liveViewOf(page, draft)   what a live page IS for this draft: 'timed' (the
                             session page over a draft with a timed schedule),
                             'guided' (the session page, set by set), 'log', or
                             null for any other page or no draft.
   resumeTarget(draft, mark) the page to open: 'session' or 'log' (null with no
                             draft). `mark` = { draft, view } is what the
                             controller noted when the draft's page was last
                             left; it counts only for THAT draft object.

   The mark lives in the controller, not on the draft: draft-store.js keeps a
   whitelist of plain data, so after a relaunch the mark is unknown and the log
   - the hub that is right for any draft - is where Resume goes. The timed
   schedule is not kept either, so a 'timed' mark over a draft that has lost
   its schedule also goes to the log. Re-entering guided mode lands on the
   first set not yet handled (page-session.js initialPosition; a timed circuit
   on timed-plan.initialIndex), with a paused clock put back. */
const LIVE_VIEW_PAGES = ['session', 'log'];
function liveViewOf(page, draft) {
  if (!draft || LIVE_VIEW_PAGES.indexOf(page) < 0) return null;
  if (page === 'log') return 'log';
  return draft.timed ? 'timed' : 'guided';
}
/* THE MARK AFTER LEAVING A LIVE PAGE. A timed circuit hides the tab bar on
   every one of its screens, so the only way out of it is "Back to the log" -
   and leaving the log then overwrote the timed mark with "log", which made
   the timed branch of resumeTarget unreachable from the app (found by the
   runtime pass of 25 Nov 2026). The log reached from a timed circuit is a way
   out, not a choice of view: the timed mark is kept. Set by set has its tab
   bar, so there the last screen left is the one that counts. */
function nextLiveMark(mark, page, draft) {
  const view = liveViewOf(page, draft);
  if (!view) return mark || null;
  if (view === 'log' && mark && mark.draft === draft && mark.view === 'timed' && draft.timed) return mark;
  return { draft, view };
}
function resumeTarget(draft, mark) {
  if (!draft) return null;
  if (!mark || mark.draft !== draft) return 'log';
  if (mark.view === 'guided') return 'session';
  if (mark.view === 'timed') return draft.timed ? 'session' : 'log';
  return 'log';
}

/* THE "SESSION IN PROGRESS" PILL (audit 25 Nov 2026, #24): on every page that
   is not itself the session, log or setup page, while a draft exists. The phone home (page-home.js) leads with the
   open session, so there the pill would be a second copy of it: `phoneHome` hides it on Today only. */
const NO_PILL_PAGES = ['session', 'log', 'setup'];
const showsSessionPill = (page, hasDraft, phoneHome) => !!hasDraft && NO_PILL_PAGES.indexOf(page) < 0 && !(phoneHome && page === 'dashboard');

/* The pages with a layout of their own on a phone: a pane that turns narrow or wide draws them again. Not a plan being
   edited: it may hold a half-typed line. */
const PHONE_SCREENS = ['dashboard', 'history', 'goals', 'plans', 'setup'];
const phoneScreen = state => PHONE_SCREENS.includes(state.page) && !(state.page === 'plans' && state.plansUi && state.plansUi.editing && state.params && state.params.plan === state.plansUi.plan);

/* A pane this wide or less is a phone's. */
const NARROW_PX = 480;

function mountApp(view) {
  const plugin = view.plugin;
  const app = plugin.app;
  const io = makeIo(plugin);

  const ctx = {
    app, plugin, io, view,
    settings: plugin.settings,
    data: null,
    /* session: guided-mode UI state ONLY (position, phase, timers) — the
       draft itself stays on logDraft, per ONE DRAFT, TWO VIEWS. pageCleanup
       is a one-shot teardown any page can register (wake lock, confetti rAF)
       that ctx.nav runs the moment the page actually changes. */
    /* setup/setupUi: the pending {plan, day} and the choices being made on
       the setup screen — deliberately NOT a draft. Nothing exists until
       Start, so backing out of setup leaves the vault untouched.
       sessionCarry: a one-shot handoff for the tally a guided session had
       accumulated (records/goalCount/metGoals) when the page was last left —
       written by page-session.js's own pageCleanup, tied to the draft it
       belongs to, and consumed exactly once by the next fresh session built
       for that SAME draft (see page-session.js's render() and its own
       comment, 0.11.2 journey audit finding L9).
       rewardsCache: the parsed rewards ledger for the data currently loaded,
       read once per render cycle (rewards-flow.js readLedger). */
    state: { page: 'dashboard', params: {}, session: null, setup: null, setupUi: null, pageCleanup: null, parkLive: null, unparkLive: null, sessionCarry: null, rewardsCache: null },
    _interval: null,
  };
  /* How the NEXT draw was asked for — set by applyNav only, consumed once by
     ctx.rerender. A plain ctx.rerender() from local UI state (ticking a set,
     toggling a switch) or a vault reload has none, so it keeps the scroll and
     must NOT steal focus mid-interaction (see scrollDecision). */
  let pendingRoute = null;
  /* The page last drawn and the ISO date it was drawn on (shouldRedrawForNewDay). */
  let drawnPage = null;
  let drawnView = null;
  let drawnISO = null;

  /* THE SESSION IN PROGRESS IS KEPT ON THIS DEVICE (0.12.1, audit L3-01). It
     used to live only in memory, so an iOS kill after the Music button, a
     call, closing the tab or a plugin update lost every finished set; see
     draft-store.js for what is kept, where, and why not in the vault.

     logDraft is an ACCESSOR so that every existing assignment site — Start,
     Discard, "Discard and start", Finish — keeps or clears the stored copy
     without being touched one by one. The edits that do NOT assign (a set
     ticked, a figure typed, an exercise added) are caught where they all
     funnel: ctx.rerender, every nav, ctx.persistDraft for typed figures that
     must not re-render, and the page going to the background. Clearing is
     tied to THIS controller having held a draft: a second Gym view with none
     of its own must never wipe the first one's. */
  const draftStore = makeDraftStore(app);
  let logDraft = null;
  let draftStatus = EMPTY;
  /* The screen the draft was last open on, { draft, view } (liveViewOf /
     resumeTarget). Noted by applyNav when a live page is left; dropped when
     the draft is replaced or cleared. In memory only: see resumeTarget. */
  let lastLive = null;
  /* Never throws: the store catches its own storage failures, but the
     snapshot is taken before it gets there, and a workout must never fail
     because its safety copy did. A copy that could not be taken is LOST, so
     the close notice stays honest. */
  const keepDraft = () => {
    if (!logDraft) return draftStatus;
    try { draftStatus = draftStore.save(logDraft); } catch (e) { draftStatus = LOST; }
    return draftStatus;
  };
  Object.defineProperty(ctx.state, 'logDraft', {
    enumerable: true, configurable: true,
    get: () => logDraft,
    set: next => {
      const had = !!logDraft;
      if ((next || null) !== logDraft) lastLive = null;
      logDraft = next || null;
      if (logDraft) keepDraft();
      else if (had) { draftStore.clear(); draftStatus = EMPTY; }
    },
  });
  ctx.persistDraft = keepDraft;

  const rootEl = view.contentEl;
  rootEl.addClass('gv-app');

  /* Skin + accent are classes on the app root; re-synced on every reload so
     a settings change lands without reopening the view. True when the look is
     not the one that was on screen. */
  let shownLook = '';
  const syncChrome = () => {
    for (const cls of [...rootEl.classList]) {
      if (cls.indexOf('gv-skin-') === 0 || cls.indexOf('gv-accent-') === 0) rootEl.classList.remove(cls);
    }
    rootEl.classList.add(...skinClasses(plugin.settings.skin || 'apex'), `gv-accent-${accentFor(plugin.settings)}`);
    rootEl.classList.toggle(QUIET_CLASS, quietMotionOn(plugin.settings));
    /* Obsidian's own title bar above the gym takes the style's paper too. */
    paintLeaf(rootEl, view.containerEl, rootEl.ownerDocument && rootEl.ownerDocument.defaultView);
    const was = shownLook;
    shownLook = [...rootEl.classList].filter(c => /^gv-(skin|accent)-/.test(c) || c === QUIET_CLASS).sort().join(' ');
    return shownLook !== was;
  };
  syncChrome();

  let navEl = null, pageEl = null, headActionsEl = null, pillSlotEl = null;

  ctx.notice = msg => new Notice(`Gym: ${msg}`, 5000);

  /* A plan marked `parallel` is not an ALTERNATIVE to the active plan — it
     runs alongside it (running beside strength), so the dashboard merges
     days from the active plan and every parallel one. */
  ctx.activePlan = () => (ctx.data ? activePlanOf(ctx.data.plans) : null);
  ctx.activePlanIsImplicit = () => (ctx.data ? isImplicitActive(mainPlansOf(ctx.data.plans)) : false);
  /* Paused plans are skipped (parallelPlansOf / fallbackPlansOf): Today, the
     week strip and the plan switcher all read these two. */
  ctx.parallelPlans = () => (ctx.data ? parallelPlansOf(ctx.data.plans) : []);
  ctx.fallbackPlans = () => (ctx.data ? fallbackPlansOf(ctx.data.plans) : []);
  /* Every main plan (neither parallel nor fallback), for the switcher — the
     same rule ctx.activePlan reads (mainPlansOf). */
  ctx.mainPlans = () => (ctx.data ? mainPlansOf(ctx.data.plans) : []);
  const isRunExercise = name => !!ctx.data && ctx.data.exercises.some(e =>
    e.name.toLowerCase() === (name || '').toLowerCase() && (e.fm.unit || '') === 'km');
  /* The active main plan when it has a run, else from the UNFILTERED parallel
     plans: a paused running plan still owns the Running page's ladder (see
     runPlanOf). */
  ctx.runPlan = () => (ctx.data ? runPlanOf(ctx.data.plans, isRunExercise) : null);
  /* Every {plan, day} scheduled on a weekday, active plan first. The rule
     itself is resolveDaysOn, up at the top of this file — see its comment
     for why it is not written out here any more. */
  ctx.daysOn = weekday => resolveDaysOn(weekday, ctx.activePlan(), ctx.parallelPlans(), ctx.fallbackPlans());
  ctx.openFile = file => { app.workspace.getLeaf('tab').openFile(file); };

  /* A BACK STACK, so Back returns to where you came FROM.

     Nested pages used to hardcode their destination: Running records always
     went to Running, exercise detail always to the Exercises library. So
     Records -> Running records -> Back landed on Running rather than
     Records, and reaching an exercise from a record dropped you in the
     library you had not been in. There was no route stack to consult.

     Deliberately shallow. A tap on a PRIMARY nav tab is a fresh start, not
     a descent, so it clears the stack — otherwise Back would eventually walk
     you backwards through an entire session's browsing. The cap is the same
     idea: this exists to get you out of two or three nested pages, and a
     stack that remembers forever is a stack nobody can predict. */
  const MAX_BACK = 10;
  ctx._backStack = [];

  /* The route change itself, with no stack bookkeeping — ctx.back() uses this
     directly so that returning somewhere cannot push the page you just left,
     which would make Back a toggle between two screens. */
  const applyNav = (page, params, how) => {
    /* Leaving the session or the log with a draft open: note which screen it
       was, so Resume can come back to it (resumeTarget). */
    if (page !== ctx.state.page) {
      lastLive = nextLiveMark(lastLive, ctx.state.page, logDraft);
    }
    /* Leaving a page that registered cleanup (guided mode's wake lock and
       any in-flight confetti burst) tears it down exactly once — even when
       the user bails via the persistent nav bar rather than guided mode's
       own exit button. A re-nav to the SAME page (e.g. a refresh) must not
       trigger it. */
    if (ctx.state.pageCleanup && page !== ctx.state.page) {
      try { ctx.state.pageCleanup(); } catch (e) { console.error('gym-vault page cleanup', e); }
      ctx.state.pageCleanup = null;
    }
    ctx.state.page = page;
    ctx.state.params = params || {};
    /* Say HOW this draw was asked for, so ctx.rerender can decide scroll and
       focus (scrollDecision): a route change may move focus and reset the
       scroll, a plain rerender from local UI state (a tick, a toggle) must do
       neither. */
    pendingRoute = how || { cause: 'nav' };
    ctx.rerender();
  };

  ctx.nav = (page, params, opts) => {
    if (opts && opts.reset) ctx._backStack.length = 0;
    else if (page !== ctx.state.page) {
      /* A re-nav to the same page is a refresh, not a step — pushing it
         would make Back land where you already are. The entry remembers the
         page's scroll so Back puts the reader back where they were. */
      ctx._backStack.push({ page: ctx.state.page, params: ctx.state.params || {}, scrollTop: pageEl ? pageEl.scrollTop || 0 : 0 });
      if (ctx._backStack.length > MAX_BACK) ctx._backStack.shift();
    }
    applyNav(page, params, { cause: opts && opts.reset ? 'tab' : 'nav' });
  };

  /* Where Back would go, or the fallback when nothing is remembered — the
     first visit to a nested page has no caller. Read by the back buttons so
     their label names the real destination instead of a generic "Back". */
  ctx.backTo = fallback => {
    const prev = ctx._backStack[ctx._backStack.length - 1];
    return prev ? prev.page : fallback;
  };

  ctx.back = fallback => {
    const prev = ctx._backStack.pop();
    if (prev) applyNav(prev.page, prev.params, { cause: 'back', savedTop: prev.scrollTop });
    else applyNav(fallback, null, { cause: 'back' });
  };

  /* A DRAFT IS NOT DISPOSABLE. startDraft and beginSession both replace
     ctx.state.logDraft outright, and the nav bar is visible during rest and
     on the completion screen — so one thumb-slip mid-session ("Today", then
     "Get after it") used to throw away every completed set with no warning
     and nothing to undo it. The nav handler's own comment has promised since
     0.5 that "coming back to Today offers the log page again"; nothing ever
     read the draft back, so this is that promise, kept in two halves:
     ctx.resumeDraft() is the way back in (the dashboard offers it), and
     everything that would REPLACE a live draft asks first. */
  ctx.describeDraft = () => describeDraft(ctx.state.logDraft);
  /* Back into the draft, on the screen it was last open on (audit 25 Nov
     2026, #24; the rule is resumeTarget). A manually typed draft and a guided
     one are still the same object, which is why the log overview stays the
     answer whenever the screen is not known (after a relaunch, or a draft that
     was never left). Guided goes through ctx.enterGuided, so the sound unlock
     happens inside this tap like every other way into guided mode. Called with
     no argument by Today's card and the "Session in progress" pill. */
  ctx.resumeDraft = () => {
    const to = resumeTarget(ctx.state.logDraft, lastLive);
    if (to === 'session') ctx.enterGuided();
    else if (to === 'log') ctx.nav('log');
  };

  const replacingDraft = onProceed => {
    if (!ctx.state.logDraft) { onProceed(); return; }
    new ConfirmModal(app, {
      title: 'A session is already open',
      message: `${draftTitle(ctx.state.logDraft, true)} is still in progress. Starting a new one discards everything logged in it.`,
      confirmLabel: 'Discard and start',
      /* The discarded session's page is torn down and its tally dropped
         BEFORE the new draft exists (discardLiveSession). */
      onConfirm: () => { discardLiveSession(ctx.state); ctx.state.logDraft = null; onProceed(); },
    }).open();
  };

  /* An exercise another plan has today is asked about first (overlap-ui.js), and only then
     may an open session be given up: closing the sheet changes nothing. `go(day, opts,
     then)` starts it. */
  const overlapAsk = (plan, day, opts) => ({ ctx, plan, day, date: opts && opts.date,
    unitOf: name => { const e = pages.log.exerciseFor(ctx.data.exercises, name); return e && e.fm ? e.fm.unit : null; } });
  const onCount = p => overlapUi.countNow(ctx, p.count).then(ok => { if (ok) ctx.notice('Counted for both plans.'); ctx.rerender(); });
  const askOverlap = (plan, day, opts, go) => {
    const o = overlapAsk(plan, day, opts);
    if ((opts && opts.pickDate) || !overlapUi.prepare(ctx, plan, day, { ...o, choices: {} }).list.length) { go(day, opts); return; }
    new overlapUi.OverlapSheet(app, { ...o, onCount, onStart: p => go(p.day, { ...opts, overlap: p.overlap, both: p.both }, () => overlapUi.countNow(ctx, p.count)) }).open();
  };
  /* Guided asks on its setup screen, which comes after an open session is given up. So when
     nothing would be left to do, the sheet comes first here too. */
  const askBeforeDiscard = (plan, day, go) => {
    const o = overlapAsk(plan, day);
    if (!ctx.state.logDraft || !overlapUi.prepare(ctx, plan, day, { ...o, choices: {} }).nothing) { go(); return; }
    new overlapUi.OverlapSheet(app, { ...o, onCount, onStart: (p, choices) => go(choices) }).open();
  };

  /* `opts` reaches startDraft untouched: Running › This week passes { date }
     to log a PAST day under that day's date (startDraft refuses a future one). */
  ctx.startLog = (plan, day, opts) => askOverlap(plan, day, opts, (what, more, then) => replacingDraft(() => {
    pages.log.startDraft(ctx, plan, what, more);
    ctx.nav('log');
    if (then) then();
  }));

  /* Every Start button (issue #28): Settings → Start opens decides, and
     startAlt is the other one, offered beside it. Defined as calls through
     ctx so they always reach the current startGuided/startLog. */
  ctx.start = (plan, day) => (startModes(ctx.settings).primary === 'log' ? ctx.startLog(plan, day) : ctx.startGuided(plan, day));
  ctx.startAlt = (plan, day) => (startModes(ctx.settings).alt === 'log' ? ctx.startLog(plan, day) : ctx.startGuided(plan, day));

  /* Enter guided mode over whatever draft already exists in
     ctx.state.logDraft — page-session.js routes to the dashboard if there
     isn't one. session=null forces a fresh initialPosition() so re-entering
     always resumes at the first actually-incomplete set, honouring anything
     ticked on the overview since guided mode was last open.

     THE POSITION RESETS; THE TALLY DOES NOT. A record broken, or a goal
     met, before "Review in log" is real regardless of what screen you were
     looking at when it happened, and the completion screen reads both off
     the session's own accumulated total — so wiping ctx.state.session here
     must not also wipe what it had already earned. That half of the state
     is carried separately: see page-session.js's pageCleanup (which stashes
     it, tied to the draft) and its render() (which picks it back up for
     that same draft only — a genuinely new draft must never inherit an old
     session's tally just because one happened to still be sitting there). */
  ctx.enterGuided = () => {
    /* THE GESTURE, AT THE SEAM. iOS permits speechSynthesis and AudioContext
       only for a page that has used them from inside a real user-gesture call
       stack, and guided mode is where this app first makes a noise on a TIMER
       — the interval announcement and the spoken "3, 2, 1".

       beginSession unlocks in the Start tap, so the setup route was fine. The
       log overview's Guided button called this directly and unlocked nothing,
       so Dashboard -> Log manually -> Guided — a first-run path — ran the
       whole session silent on a phone, with no error and nothing to explain
       it. Putting it HERE covers every route into guided mode, including the
       next one somebody adds.

       Every caller reaches this synchronously from a click, which is the
       whole requirement; unlock() is idempotent and never throws, so calling
       it again after beginSession's costs nothing. */
    sound.unlock();
    ctx.state.session = null;
    ctx.nav('session');
  };
  /* Starting a session goes through the setup screen (page-session-setup.js):
     it asks how you want to be guided and for how long, then builds the draft
     itself. It deliberately does NOT create a draft here — half the point of
     that screen is that backing out of it costs nothing.

     NAMES, not object references. The user can sit on the setup screen for a
     minute, and any vault change in that window (an iCloud sync landing, an
     edit in another pane) fires ctx.reload(), which replaces ctx.data
     wholesale — a held reference would then be a snapshot of a plan that no
     longer exists, and the session would be built from it. The index is kept
     only as a fallback for the pathological case of two days sharing a name. */
  ctx.startGuided = (plan, day) => askBeforeDiscard(plan, day, choices => replacingDraft(() => {
    const dayIndex = plan && day ? plan.model.days.indexOf(day) : -1;
    ctx.state.setup = {
      plan: plan ? plan.name : null,
      day: day ? day.name : null,
      dayIndex,
    };
    ctx.state.setupUi = null;
    ctx.nav('setup');
    if (choices && ctx.state.setupUi) { Object.assign(ctx.state.setupUi.overlap, choices); ctx.rerender(); }
  }));

  /* A page may register one interval (the log clock); it's cleared on every
     rerender and on unmount so a closed pane never keeps a timer alive. */
  ctx.setPageInterval = (fn, ms) => {
    if (ctx._interval) window.clearInterval(ctx._interval);
    ctx._interval = window.setInterval(fn, ms);
  };

  /* Route change gets no signal a screen-reader user can pick up otherwise —
     the page under the persistent nav bar is swapped in place, so nothing
     announces "you're on a new screen now". Moving focus to the new page's
     own heading is the same pattern any SPA route change needs; tabindex=-1
     makes an otherwise non-interactive heading a valid focus target without
     adding it to the normal Tab order. Called only when scrollDecision says
     the page changed (or a tab was tapped), never for a same-page re-draw. */
  function focusPageHeading() {
    if (!pageEl) return;
    const heading = pageEl.querySelector('h1, h2, h3, h4, h5, h6');
    if (!heading) return;
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }

  /* The button that was pressed went with the redraw, and the keyboard with it:
     draw, then the heading, unless the person has gone somewhere since. A
     redraw that began before may end after it, so while the keyboard is still
     there it stays (rerender). */
  let held = null;
  const focused = () => ((pageEl && pageEl.ownerDocument) || document).activeElement;
  ctx.refocus = async () => {
    await ctx.reload();
    const at = focused();
    if (!at || at.tagName === 'BODY') { focusPageHeading(); held = focused(); }
  };

  /* Has Obsidian's metadata cache finished its first pass? `initialized` is
     false until it has (it is not in the published typings, so only an
     EXPLICIT false counts as "still indexing" — a host that does not say is
     treated as done, because the cost of guessing wrong that way is a setup
     card that a reload corrects, and the cost of the other way was an endless
     wait). The `resolved` event is the other signal: it fires when the cache
     settles, and start() sets this when it does. */
  let cacheSettled = false;
  const stillIndexing = () => !cacheSettled && !!app.metadataCache && app.metadataCache.initialized === false;

  ctx.rerender = () => {
    /* Every tick, untick, added set and finished set re-renders, and so does
       every nav (applyNav ends here) — the one place all of them pass. */
    keepDraft();
    if (ctx._interval) { window.clearInterval(ctx._interval); ctx._interval = null; }
    const route = pendingRoute;
    pendingRoute = null;
    if (!pageEl) return;
    /* The scroll is read BEFORE the page is emptied: clearing it shrinks the
       container and the browser clamps the offset away. */
    const scroll = scrollDecision(
      { page: drawnPage, view: drawnView, scrollTop: pageEl.scrollTop },
      { page: ctx.state.page, view: viewKey(ctx.state.page, ctx.state.params), cause: route ? route.cause : 'rerender', savedTop: route ? route.savedTop : undefined });
    const holds = held && pageEl.contains(held) && focused() === held;
    clear(pageEl);
    /* Focus mode is OPT-IN PER RENDER: cleared here, re-added by the counting
       screens in page-session.js. A sticky class would hide the nav on a page
       that has no other way out of itself. gv-has-bar (the session setup screen's
       pinned bar, page-session-setup.js) is per-render the same way. */
    rootEl.classList.remove('gv-focus', 'gv-has-bar');
    renderNavState();
    renderSessionPill();
    /* NEVER render nothing. A blank page under the nav is indistinguishable
       from a broken plugin, and this is exactly what a mid-index vault used
       to produce: loadAll fails or finds nothing, and the screen goes empty
       with no way back. */
    if (!ctx.data || ctx.loadError) {
      renderNotReady(ctx, pageEl);
    } else if (!ctx.data.present) {
      /* The gym folder existing but reading empty MEANS Obsidian has not
         finished indexing — but only while it has not. Offering "create my
         gym" mid-index would be wrong and alarming; refusing it for ever once
         indexing is done (an existing folder with no gym in it yet, e.g. the
         Gym folder setting pointed at an empty "Training") left a "Waiting"
         card with a Try again that could never succeed (0.12.1, audit L2-06).
         Files that could not be read still wait: that is a sync landing, not
         an empty folder. */
      if (ctx.data.unreadable || (ctx.data.rootExists && stillIndexing())) {
        renderNotReady(ctx, pageEl);
      } else {
        (ctx.plugin.settingsLate ? renderSettingsLate : renderSetup)(ctx, pageEl);
      }
    } else {
      const page = pages[ctx.state.page] || pages.dashboard;
      try { page.render(ctx, pageEl); fitToolbarTitles(pageEl); }
      catch (e) {
        console.error('gym-vault render', e);
        pageEl.append(emptyLine(`Something went wrong rendering this page (${e.message}).`));
      }
    }
    drawnPage = ctx.state.page;
    drawnView = viewKey(ctx.state.page, ctx.state.params);
    drawnISO = todayISO();
    pageEl.scrollTop = clampScroll(scroll.top, pageEl.scrollHeight, pageEl.clientHeight);
    if (scroll.focus || holds) focusPageHeading();
    held = holds ? focused() : null;
  };

  ctx.reload = async () => {
    ctx.settings = plugin.settings;
    /* A new Style or colour shows NOW, on the notes already held: it needs
       nothing from the vault, and reading every note again takes seconds in a
       large one (for ever, if one read never answers), which looked like the
       theme doing nothing. tests/theme-applies.test.cjs */
    if (syncChrome() && ctx.data) {
      buildNav();
      ctx.rerender();
    }
    try {
      ctx.data = await io.loadAll();
      ctx.loadError = null;
    } catch (e) {
      /* Keep whatever we already had rather than blanking the screen — a
         failed refresh should never cost you the page you were reading. */
      console.error('gym-vault load', e);
      ctx.loadError = e.message || String(e);
    }
    buildNav();
    ctx.rerender();
    /* The user's own clips, decoded into sound.js. Deliberately AFTER the
       render and never awaited: a session must not wait on forty decodes,
       and voice-clips.js skips the work entirely when nothing changed. */
    if (ctx.data && ctx.data.present) {
      voiceClips.loadClips(io).catch(e => console.error('gym-vault voice clips', e));
    }
  };

  /* Rebuilt on every reload. Every NAV entry is unconditional today — the
     `when` hook survives as the extension point for a tab that genuinely
     only makes sense sometimes. Running used to use it; see NAV for why it
     no longer does. */
  function buildNav() {
    if (!navEl) return;
    clear(navEl);
    if (headActionsEl) clear(headActionsEl);
    for (const item of NAV) {
      if (item.when && !item.when(ctx)) continue;
      const head = item.place === 'head';
      /* aria-label on EVERY tab: the label span is display:none in a narrow pane (every
         phone) and Floor/Editorial show the icon alone, so the name has to be on the button. */
      const b = el('button', {
        class: head ? 'gv-head-btn' : 'gv-nav-btn',
        type: 'button', 'data-page': item.id,
        'aria-label': item.label,
      }, ico(item.icon), head ? '' : el('span', { class: 'gv-nav-label' }, item.label));
      b.addEventListener('click', () => {
        /* Leaving mid-log keeps the draft: coming back to Today offers the
           log page again via the nav highlight, and Finish/Discard are the
           only ways to end it. Navigation itself must never eat a session. */
        /* A primary tab is a fresh start, not a step: it clears the stack,
           so Back on whatever you open next does not walk you through
           everywhere you have already been. */
        ctx.nav(item.id, null, { reset: true });
      });
      (head && headActionsEl ? headActionsEl : navEl).append(b);
    }
    if (headActionsEl) headActionsEl.append(settingsButton());
    renderNavState();
  }

  /* Settings sits beside Profile in the header, but is NOT a NAV entry: it
     opens Obsidian's own settings dialog rather than routing to a page, so it
     carries no data-page and renderNavState leaves it alone.

     `app.setting` is not in the published API typings, so every hop is
     guarded — on a build where it's missing the button explains where to go
     by hand instead of doing nothing, which is the failure mode a silent
     no-op would give. */
  function settingsButton() {
    const b = el('button', {
      class: 'gv-head-btn', type: 'button', 'aria-label': 'Gym Vault settings',
    }, ico('settings'));
    b.addEventListener('click', () => {
      const setting = app.setting;
      const id = plugin.manifest && plugin.manifest.id;
      if (setting && typeof setting.open === 'function' && typeof setting.openTabById === 'function' && id) {
        setting.open();
        setting.openTabById(id);
        return;
      }
      ctx.notice('open Settings → Community plugins → Gym Vault.');
    });
    return b;
  }

  function buildShell() {
    clear(rootEl);
    headActionsEl = el('div', { class: 'gv-head-actions' });
    const head = el('div', { class: 'gv-head' },
      el('div', { class: 'gv-logo' }, ico('dumbbell'), el('span', { class: 'gv-logo-text' }, 'Gym Vault')),
      headActionsEl);
    navEl = el('nav', { class: 'gv-nav', 'aria-label': 'Gym sections' });
    /* The "Session in progress" pill's slot: its own child of the shell, IN
       FLOW between the tab bar and the page, so it can never sit over the
       bottom tab bar (ordered last on a phone) or Today's sticky Start (which
       sticks inside the page). Empty, it takes no room. */
    pillSlotEl = el('div', { class: 'gv-session-pill-slot' });
    pageEl = el('main', { class: 'gv-page' });
    rootEl.append(head, navEl, pillSlotEl, pageEl);
    buildNav();
  }

  /* A small way back into an open session from any other page (audit 25 Nov
     2026, #24): a real button that resumes it (ctx.resumeDraft). Redrawn on
     every render, so it comes and goes with the draft and the page. */
  function renderSessionPill() {
    if (!pillSlotEl) return;
    clear(pillSlotEl);
    const show = showsSessionPill(ctx.state.page, !!ctx.state.logDraft, usesPhoneHome(ctx) && !!ctx.data && !!ctx.data.present && !ctx.loadError);
    pillSlotEl.classList.toggle('gv-has-pill', show);
    if (!show) return;
    pillSlotEl.append(el('button', {
      class: 'gv-session-pill', type: 'button', title: `Resume ${draftTitle(ctx.state.logDraft, true)}`,
      onclick: () => ctx.resumeDraft(),
    }, ico('play'), el('span', { class: 'gv-session-pill-label' }, 'Session in progress')));
  }

  function renderNavState() {
    if (!navEl) return;
    /* Editing a saved session (History -> Edit) is the log page under History. */
    const editingSaved = ctx.state.page === 'log' && !!(ctx.state.params && ctx.state.params.editing);
    const current = editingSaved ? 'history'
      : ctx.state.page === 'log' || ctx.state.page === 'session' || ctx.state.page === 'setup' ? 'dashboard'
      : ctx.state.page === 'exercise' ? 'exercises'
      : ctx.state.page === 'run-records' ? 'running'
      : ctx.state.page === 'voice' ? 'profile'
      : ctx.state.page === 'reminders' ? 'profile'
      : ctx.state.page === 'records' ? 'history'
      /* Browse hangs off Plans; unmapped, it left NO primary tab lit at all. */
      : ctx.state.page === 'browse' ? 'plans'
      : ctx.state.page;
    const buttons = [
      ...navEl.querySelectorAll('.gv-nav-btn'),
      ...(headActionsEl ? headActionsEl.querySelectorAll('.gv-head-btn') : []),
    ];
    for (const b of buttons) {
      const active = b.getAttribute('data-page') === current;
      b.classList.toggle('on', active);
      if (active) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
  }

  /* Vault watcher: reload when a gym file changes and the change wasn't one
     of our own writes (write-guard, same pattern as the budget plugin).

     OWN WRITES ARE TRACKED PER PATH (0.12.1, audit L2-04). A single
     "we wrote something in the last 1.5 s" stamp hid EVERY gym-folder event
     for that long, so an edit to a DIFFERENT note landing in the window — an
     iCloud edit from the other device — was never reloaded, and the next save
     of that note wrote the stale copy over it. data.js records each path it
     writes (a rename under both names) in plugin._ownWrites, a
     Map<vaultPath, ms>; an event is ours only when ITS path, or on a rename
     its old path, was written inside the window. The map is read at event
     time because data.js creates it lazily (main.js creates it up front); with none
     at all nothing has been written by us, so no event is ours. */
  const OWN_WRITE_MS = 1500;
  const isOwnWrite = (...paths) => {
    const now = Date.now();
    const own = plugin._ownWrites;
    if (!(own instanceof Map)) return false;
    return paths.some(p => !!p && own.has(p) && now - own.get(p) < OWN_WRITE_MS);
  };
  let debounceTimer = null;
  const onVaultEvent = (f, oldPath) => {
    if (!f || !f.path) return;
    const base = normalizePath(plugin.settings.gymFolder || 'Gym');
    const inGym = p => !!p && (p.startsWith(base + '/') || p === base);
    /* rename passes (file, oldPath) — a note dragged OUT of the gym folder
       only matches on its OLD path, and missing it leaves stale data. */
    if (!inGym(f.path) && !inGym(oldPath)) return;
    if (isOwnWrite(f.path, oldPath)) return;
    if (debounceTimer) window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => { debounceTimer = null; ctx.reload(); }, 400);
  };

  /* Narrow-pane mode tracks the app root's OWN width (a 300px desktop
     split-pane must compact even when the window is wide — media queries
     can't see pane width). ResizeObserver is iOS 13.4+, under the floor. */
  let resizeObs = null;
  /* ctx.isNarrow(): the same answer for a page that draws a different layout on a phone (Today, page-home.js). A hidden
     tab reports 0 wide; the last real answer stands, so coming back does not redraw. */
  let narrow = false;
  ctx.isNarrow = () => narrow;
  const setNarrow = w => {
    if (!(w > 0) || narrow === (w <= NARROW_PX)) return;
    narrow = w <= NARROW_PX;
    if (ctx.data && phoneScreen(ctx.state)) ctx.rerender();
  };
  const watchWidth = () => {
    setNarrow(rootEl.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    resizeObs = new ResizeObserver(entries => {
      const rect = entries[entries.length - 1].contentRect;
      const w = rect.width;
      rootEl.classList.toggle('gv-narrow', w > 0 && w <= NARROW_PX);
      /* The PANE's height, the same way: a media query sees the window, and the
         window is 110px taller than the pane an iPhone actually gives a view. */
      const tier = paneHeightTier(rect.height);
      rootEl.classList.toggle('gv-short', tier >= 1);
      rootEl.classList.toggle('gv-shorter', tier >= 2);
      setNarrow(w);
    });
    resizeObs.observe(rootEl);
  };

  /* THE LAST CHANCE BEFORE iOS MAY KILL US. A page that goes to the
     background (the Music button, a call, the app switcher) gets no further
     code once the system evicts it, so the session is written at the moment
     it becomes hidden — and again on pagehide, which covers the paths that
     skip visibilitychange. The document and window come from the view's own
     root so a pop-out window's events are the ones listened to; both are
     removed in stop(). */
  const hostDoc = rootEl.ownerDocument || (typeof document !== 'undefined' ? document : null);
  const hostWin = (hostDoc && hostDoc.defaultView) || (typeof window !== 'undefined' ? window : null);
  /* Coming back to a view that was left open past midnight re-draws it
     (shouldRedrawForNewDay; never a live workout). */
  const redrawIfNewDay = () => {
    if (shouldRedrawForNewDay(drawnISO, todayISO(), ctx.state.page)) ctx.rerender();
  };
  /* The live count and a running hold are in the guided screen's session object, not
     on the draft, so the copy written here would miss them (audit 5 Dec 2026, #12).
     The session page registers ctx.state.parkLive / unparkLive (page-session.js):
     park the figure on its set before the write, take it back off when the page is
     visible again with the live figure still in memory. Nothing is ticked and the
     session does not end. A hook that throws must not stop the draft being kept. */
  const parkLive = () => {
    if (typeof ctx.state.parkLive !== 'function') return;
    try { ctx.state.parkLive(); } catch (e) { console.error('gym-vault park live set', e); }
  };
  const unparkLive = () => {
    if (typeof ctx.state.unparkLive !== 'function') return;
    try { ctx.state.unparkLive(); } catch (e) { console.error('gym-vault unpark live set', e); }
  };
  const onVisibility = () => {
    if (!hostDoc) return;
    if (hostDoc.visibilityState === 'hidden') { parkLive(); keepDraft(); }
    else if (hostDoc.visibilityState === 'visible') { unparkLive(); redrawIfNewDay(); }
  };
  const onWindowFocus = () => { redrawIfNewDay(); };
  const onPageHide = () => { parkLive(); keepDraft(); };

  /* Another open Gym view already holding a live draft owns it. Restoring the
     stored copy here too would give one session two independent lives, and
     banking both would save it twice. */
  const siblingHoldsDraft = () => {
    let held = false;
    if (typeof plugin.forEachView !== 'function') return false;
    try {
      plugin.forEachView(ctl => { if (ctl && ctl.ctx !== ctx && typeof ctl.hasDraft === 'function' && ctl.hasDraft()) held = true; });
    } catch (e) { console.error('gym-vault sibling views', e); }
    return held;
  };

  /* A session that was in progress when the app went away comes back as the
     same Today "Session in progress" card an in-memory one gets (ctx.
     resumeDraft is the way in). Assigned through the accessor, which writes
     it straight back — with the clock already corrected for a long gap. */
  const restoreSession = () => {
    if (logDraft || siblingHoldsDraft()) return;
    const back = draftStore.load();
    if (back) ctx.state.logDraft = back;
  };

  return {
    ctx,
    async start() {
      buildShell();
      watchWidth();
      if (hostDoc) hostDoc.addEventListener('visibilitychange', onVisibility);
      if (hostWin) hostWin.addEventListener('pagehide', onPageHide);
      if (hostWin) hostWin.addEventListener('focus', onWindowFocus);
      for (const evt of ['modify', 'create', 'delete', 'rename']) {
        view.registerEvent(app.vault.on(evt, onVaultEvent));
      }
      /* Light/dark switched: the paper changed, so does the title bar's. */
      if (app.workspace && app.workspace.on) view.registerEvent(app.workspace.on('css-change', () => syncChrome()));
      /* Opening the gym while Obsidian is still indexing (a new device, a
         big iCloud sync) can read an empty or unreadable vault. `resolved`
         fires when the metadata cache finishes, so reload once more then —
         otherwise the view sits on whatever the half-indexed vault gave it
         until some unrelated file event happens to shake it loose. */
      if (app.metadataCache && app.metadataCache.on) {
        view.registerEvent(app.metadataCache.on('resolved', () => {
          /* The cache has settled: from here an existing-but-empty gym folder
             is a fresh start, not "still indexing" (see stillIndexing). */
          cacheSettled = true;
          if (!ctx.data || ctx.loadError || !ctx.data.present) ctx.reload();
        }));
      }
      restoreSession();
      await ctx.reload();
    },
    stop() {
      /* Closing the view, unloading or updating the plugin: keep what is on
         the screen, then let go of the page-level listeners. The live count / running
         hold is parked on its set first (the hook is dropped by pageCleanup below),
         the same as when the page is hidden. */
      parkLive();
      keepDraft();
      if (hostDoc) hostDoc.removeEventListener('visibilitychange', onVisibility);
      if (hostWin) hostWin.removeEventListener('pagehide', onPageHide);
      if (hostWin) hostWin.removeEventListener('focus', onWindowFocus);
      if (resizeObs) resizeObs.disconnect();
      if (ctx._interval) window.clearInterval(ctx._interval);
      if (debounceTimer) window.clearTimeout(debounceTimer);
      /* The gym's paper comes off Obsidian's title bar with the view. */
      clearLeaf(view.containerEl);
      /* View closing mid-guided-session: release the wake lock / stop any
         confetti burst the same way navigating away would. */
      if (ctx.state.pageCleanup) {
        try { ctx.state.pageCleanup(); } catch (e) { console.error('gym-vault page cleanup', e); }
        ctx.state.pageCleanup = null;
      }
    },
    hasDraft: () => !!ctx.state.logDraft,
    /* Write the session to the device NOW and say what became of it — KEPT,
       EMPTY (nothing logged yet) or LOST (there was work and the device
       would not take it). view.js words its close notice from this. */
    keepDraft,
    reload: () => ctx.reload(),
  };
}

/* Not a fresh vault and not a working one: Obsidian is still indexing, or a
   read failed. Says which, and offers the one useful action. */
function renderNotReady(ctx, root) {
  const why = ctx.loadError
    ? `Could not read the gym folder (${ctx.loadError}).`
    : ctx.data && ctx.data.unreadable
      /* Name the files. "3 files could not be read" gives the user nothing
         to act on; the paths tell them whether it's one bad note or a sync
         still landing. Cap the list so a mid-sync vault doesn't wall of text. */
      ? `${ctx.data.unreadable} file${ctx.data.unreadable === 1 ? '' : 's'} could not be read yet`
        + (ctx.data.unreadablePaths && ctx.data.unreadablePaths.length
          ? `: ${ctx.data.unreadablePaths.slice(0, 3).join(', ')}${ctx.data.unreadablePaths.length > 3 ? ', …' : ''}.`
          : '.')
      : 'Your gym folder is there, but Obsidian has not finished indexing it.';
  const card = el('div', { class: 'gv-setup' },
    el('div', { class: 'gv-setup-logo' }, ico('history')),
    el('h2', { class: 'gv-setup-title' }, 'Waiting for the vault'),
    el('p', { class: 'gv-setup-sub' }, `${why} This usually clears itself in a few seconds — nothing is lost.`),
    el('button', { class: 'gv-btn gv-btn-hero', type: 'button', onclick: () => ctx.reload() },
      ico('repeat-2'), el('span', {}, 'Try again')));
  root.append(card);
}

/* No gym here, but nobody can say so yet: the settings, and with them the
   folder the gym is in, are still to come (main.js _look). */
function renderSettingsLate(ctx, root) {
  root.append(el('div', { class: 'gv-setup' },
    el('div', { class: 'gv-setup-logo' }, ico('history')),
    el('h2', { class: 'gv-setup-title' }, ctx.plugin.settingsBroken ? BROKEN : 'Waiting for your settings'),
    el('p', { class: 'gv-setup-sub' }, ctx.plugin.settingsBroken ? WHAT : 'Your gym opens by itself as soon as they can be read on this device.'),
    ctx.plugin.settingsBroken ? el('button', { class: 'gv-btn gv-btn-hero gv-repair-btn', type: 'button', onclick: () => askRepair(ctx.plugin, ctx.refocus) }, el('span', {}, REPAIR)) : null));
}

/* Empty vault — first-run setup card (silent adoption handles the existing-
   data case before this ever shows; see data.present). */
function renderSetup(ctx, root) {
  const card = el('div', { class: 'gv-setup' },
    el('div', { class: 'gv-setup-logo' }, ico('dumbbell')),
    el('h2', { class: 'gv-setup-title' }, 'Set up your gym'),
    el('p', { class: 'gv-setup-sub' },
      `This creates plain markdown files under "${ctx.settings.gymFolder}/" — a starter exercise library, `,
      'the Get Over The Bar plan, goals to chase, a profile and a body log. Everything stays in your vault.'),
    /* The folder is already here but reads empty. Obsidian may be done
       indexing while a sync is still downloading the vault to this device —
       the app cannot tell that from "really empty", and Create would write
       starter notes beside ones still on their way (duplicate copies). */
    ctx.data && ctx.data.rootExists ? el('p', { class: 'gv-setup-sub' },
      `"${ctx.settings.gymFolder}/" is already here but empty. If this vault is still syncing to this device, `,
      'wait for that to finish first — creating files now can leave duplicate copies.') : null,
    el('button', {
      class: 'gv-btn gv-btn-hero', type: 'button',
      onclick: async () => {
        try {
          if (ctx.plugin.settingsLate) { await ctx.reload(); return; }
          await ctx.io.scaffold();
          ctx.plugin.settings.onboarded = true;
          /* A new gym's running plan never counted by the calendar. */
          ctx.plugin.settings.runWeekNoticeSeen = true;
          await ctx.plugin.saveSettings();
          await ctx.reload();
          ctx.notice('Gym folder created. Let\'s train.');
        } catch (e) { ctx.notice(`setup failed (${e.message || e})`); }
      },
    }, ico('play'), el('span', {}, 'Create my gym')));
  root.append(card);
}

/* NAV is exported for the guard suite (tests/nav.test.cjs) and the preview
   harness, which both need the real tab list rather than a copy of it — a
   copied nav is a nav that silently stops matching the app. */
module.exports = {
  mountApp, NAV, paneHeightTier, SHORT_PANE_PX, SHORTER_PANE_PX, resolveDaysOn, isImplicitActive, describeDraft,
  liveViewOf, nextLiveMark, resumeTarget, showsSessionPill,
  isPaused, parallelPlansOf, fallbackPlansOf, runPlanOf,
  mainPlansOf, activePlanOf, scrollDecision, viewKey, clampScroll, shouldRedrawForNewDay, discardLiveSession,
};
