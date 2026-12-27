'use strict';
/* Dashboard — "what's to do today". Editorial masthead on paper; the ONE
   lime flood on this screen is the action slab, and it holds nothing but
   the session stats and the start button (design/06-editorial-floor.html). */

const { el, ico, fmt, fmtSeconds, clickableCard, statTile, emptyLine } = require('./dom');
const { WEEKDAYS, WEEKDAY_LABELS, startModes } = require('./constants');
const { weightUnit, unitLabel } = require('./units');
const { todayISO, weekdayKey, fmtShort, ISO_DATE } = require('./dates');
const { sameName, workoutDates, sessionDates, workoutDate, isPainOnly, weekStreak, sessionCount, sessionsInWeek, goalCurrent, goalProgress, sessionSets, countLabel, countNoun } = require('./stats');
const { streakFlame } = require('./streak-flame');
const { itemSets, isRestDay, targetDurationSeconds, rxLabel } = require('./plan-parse');
const { equipmentFor } = require('./equipment');
const { LOCK_IN_SKINS } = require('./live-chrome');
const { PlanPickerModal } = require('./modals');
const { pickerRows, WorkoutPickerModal } = require('./workout-picker');
const { pbInReach, breakNote, reachText, weekPlan, weekProgress, weekWords, streakRisk, streakRiskText } = require('./progress');
const { runWeekOn, weekText, runHold, runLimit, limitText } = require('./run-ladder');
const { holdIn, setupLine } = require('./pain');
const rewardsUi = require('./rewards-ui');
const { coveredToday } = require('./overlap-ui');
const { nudgeCard } = require('./page-reminders');
const phoneHome = require('./page-home');
const { repairLine } = require('./settings-repair');

/* The kit today's session needs, as chips under the prescription. Nothing
   when it's all bodyweight — "No equipment" is worth saying on the setup
   screen you're about to act on, but it is clutter on a dashboard. */
function kitChips(ctx, day) {
  const kit = equipmentFor(ctx.data.exercises, ((day && day.items) || []).map(it => it.exercise));
  if (!kit.length) return null;
  return el('div', { class: 'gv-chips gv-today-kit' },
    el('span', { class: 'gv-kicker gv-today-kit-label' }, 'Bring'),
    ...kit.map(item => el('span', { class: 'gv-tag' }, item.label)));
}

/* ---- Today's hero pieces: one source for every number and word ----------

   estMinutes is the ONE minutes rule. It fed the "9 sets · est. 15 min" line
   alone; the Apex / Lock In slab chips read it too, so the two cannot
   disagree. */
/* A day NAME can state its own length ("8-minute Primer", "12 minute Flow",
   "A · 15-min Core"); that is the plan author's number and beats any estimate.
   A count before it ("4 x 3 min") is a repeat, not a length, and so is a figure
   that is the tail of a longer number. Returns 0 when the name says nothing. */
function statedMinutes(name) {
  const text = String(name == null ? '' : name);
  const re = /(\d{1,3})(?:\s*[-\u2013]\s*\d{1,3})?\s*-?\s*min(?:ute)?s?\b/gi;
  let m;
  while ((m = re.exec(text))) {
    const before = text.slice(0, m.index);
    if (/[x\u00d7]\s*$/i.test(before) || /\d$/.test(before)) continue;
    const n = Number(m[1]);
    if (n >= 1 && n <= 240) return n;
  }
  return 0;
}

/* Where the running ladder stands for a planned day, or null when the day is not
   a long run: run-ladder's answer, the one the Running page prints. */
function ladderToday(ctx, { plan, day }) {
  return runWeekOn(plan, day, { workouts: ctx.data.workouts, exercises: ctx.data.exercises, today: todayISO(), weekStart: ctx.settings.weekStart });
}

/* The long run's figure on Today: the ladder's week, or the limit while runs are on hold. */
const holdOnRuns = ctx => runHold({ workouts: ctx.data.workouts, exercises: ctx.data.exercises, current: ctx.state.logDraft });
function ladderText(ctx, state) {
  const hold = holdOnRuns(ctx);
  return hold ? limitText(runLimit(state, hold)) : weekText(state);
}

function estMinutes(load) {
  if (load && typeof load === 'object') { const stated = statedMinutes(load.name); if (stated) return stated; }
  /* A bare number is a set count (1.8 min a set). A day is read line by line:
     a set takes the longer of that 1.8 and the time its line WRITES, so
     `1 x 30 min easy` is 30 minutes, not "~15". A short hold ("3 x 60s")
     stays under the per-set allowance and reads exactly as before. */
  const raw = typeof load === 'number'
    ? load * 1.8
    : ((load && load.items) || []).reduce((n, it) => {
        const sets = itemSets(it), written = targetDurationSeconds(it.target || '');
        return n + Math.max(sets * 1.8, written ? sets * written / 60 : 0);
      }, 0);
  /* No 15-minute floor (a day that is 7 minutes of work said "about 15"); 5 is
     the least worth printing. */
  return Math.max(5, Math.round(raw / 5) * 5);
}

/* The Start button's words, keyed by skin. Apex and Lock In wear the mockups'
   "Lock in" + an arrow on a day not yet done; every other skin keeps its own
   voice. A day already done is "Log another session" everywhere. */
function startCopy(skin, doneToday) {
  if (doneToday) return { label: 'Log another session', arrow: false };
  return LOCK_IN_SKINS.indexOf(skin || 'apex') !== -1
    ? { label: 'Lock in', arrow: true }
    : { label: 'Get after it', arrow: false };
}

/* The title's two voices (Apex + Lock In: a giant first word, then the rest
   smaller and outlined: "PUSH" / "DAY."). Pure, and it declines (null) rather
   than guess: a name that is long, one word, all label ("A ·"), or whose first
   or longest following word cannot fit a phone at the giant size keeps its one
   ordinary title, which Floor and Editorial always use. A leading token with
   fewer than two letters or digits ("A", "·", "-", "1") belongs to the giant
   word, so "A · Push Priority" splits as "A · Push" + "Priority". n1 / n2 are
   the character counts the CSS sizes from (--gv-t1-n, --gv-t2-n): a longer
   word steps the type down instead of running off the screen. */
const SPLIT_MAX_NAME = 44;     // = HERO_LONG: past it the title steps down whole
const SPLIT_MAX_WORD = 14;     // widest giant / outlined word that still fits 320px
function splitTitle(name) {
  const text = String(name == null ? '' : name).trim().replace(/\s+/g, ' ');
  if (!text || text.length > SPLIT_MAX_NAME) return null;
  const words = text.split(' ');
  const alnum = w => w.replace(/[^\p{L}\p{N}]/gu, '').length;
  let i = 0;
  while (i < words.length && alnum(words[i]) < 2) i++;
  if (i >= words.length - 1) return null;            // all label, or one word: nothing to split
  const first = words.slice(0, i + 1).join(' ');
  const restWords = words.slice(i + 1);
  const rest = restWords.join(' ');
  if (!alnum(rest)) return null;
  const n1 = Array.from(first).length;
  const n2 = Math.max(...restWords.map(w => Array.from(w).length));
  if (n1 > SPLIT_MAX_WORD || n2 > SPLIT_MAX_WORD) return null;
  return { first, rest, n1, n2 };
}

/* A day name can open with a label token: "B · Push + Volume" is workout B, "Push + Volume". dayLabel pulls it
   out: { tag: 'B ·' (as written), token: 'B', word: 'Push + Volume' }, or null when the name has no label
   (no leading token, a token that is only a dot or dash, or nothing after the label). The same rule as
   splitTitle's "fewer than two letters or digits belongs to the label". */
function dayLabel(name) {
  const text = String(name == null ? '' : name).trim().replace(/\s+/g, ' ');
  if (!text) return null;
  const words = text.split(' ');
  const alnum = w => w.replace(/[^\p{L}\p{N}]/gu, '').length;
  let i = 0;
  while (i < words.length && alnum(words[i]) < 2) i++;
  if (i === 0 || i >= words.length) return null;
  const tag = words.slice(0, i).join(' ');
  const token = tag.replace(/[^\p{L}\p{N}]/gu, '');
  if (!token) return null;
  return { tag, token, word: words.slice(i).join(' ') };
}

/* The hero word sits on ONE line at the 72 token and steps down 44 -> 32 by its length, so it never wraps and
   never clips beside the streak badge. CSS cannot count characters, so the step is a class (the idea of
   dom.js TITLE_FIT / fitToolbarTitles, kept here: dom.js is shared). The thresholds are characters of the
   hero WORD (the day name less its label), sized for a 360px pane: the title column there is
   360 - 2 x 16 gutter - 68 badge - 8 gap = 252px, and Barlow Condensed capitals run about 0.43em a character
   (tests/today-hero-one-line.test.cjs does the sums against measured names). A pane under 360px takes one
   step down the scale in CSS (72 -> 44 -> 32 -> 24). Past HERO_FIT.s32 the word is still sized 32 but may
   wrap, and a name past HERO_LONG characters keeps heroTitleClass's older is-long / is-xlong steps. */
const HERO_FIT = { s72: 8, s44: 13, s32: 18 };
function heroFitClass(word, wholeName) {
  if (String(wholeName == null ? word : wholeName).trim().length > HERO_LONG) return '';
  const n = Array.from(String(word == null ? '' : word).trim().replace(/\s+/g, ' ')).length;
  return n <= HERO_FIT.s72 ? 'is-fit-72' : n <= HERO_FIT.s44 ? 'is-fit-44' : n <= HERO_FIT.s32 ? 'is-fit-32' : 'is-fit-wrap';
}

/* The h2: the user's own day name, whole. Split or not, the heading's text is
   the name (a screen reader hears it once, in order). `withLabel` (a training
   day, which carries the small "Workout B" line above) lifts the label token
   into its own span so the poster skins can leave it to that line; Floor,
   Editorial and Calm draw it where it always was. */
function titleNode(name, withLabel) {
  const lab = withLabel ? dayLabel(name) : null;
  const word = lab ? lab.word : String(name == null ? '' : name);
  const parts = splitTitle(word);
  const fit = heroFitClass(word, name);
  const h = el('h2', { class: `${heroTitleClass(name)}${fit ? ' ' + fit : ''}` });
  const head = lab ? [el('span', { class: 'gv-title-tag' }, lab.tag), ' '] : [];
  if (!parts) { h.append(el('span', { class: 'gv-mark' }, ...head, word)); return h; }
  h.classList.add('is-split');
  h.append(el('span', { class: 'gv-mark' }, ...head,
    el('span', { class: 'gv-title-first' }, parts.first), ' ',
    el('span', { class: 'gv-title-rest' }, parts.rest)));
  return h;
}

/* "18 sets · ~30 min" under the hero word (Apex and Lock In; the other skins draw their own line and
   hide this one). `xpSlot` is the empty span for "From +N XP": rewards-ui fills it (rewards on, ledger
   read) and it draws nothing while it is empty. A day already logged says so first. */
function heroMeta(setsTotal, minutes, xpSlot, doneToday) {
  const figures = `${countLabel(setsTotal, 'set')} · ~${minutes} min`;
  return el('p', { class: 'gv-hero-meta' },
    el('span', { class: 'gv-meta-figures' }, doneToday ? `Logged for today · ${figures}` : figures),
    xpSlot);
}

/* The streak as the hero's badge (a hexagon in Apex, a starburst in Lock In).
   Built only for a live streak, from the SAME number the flame is given; the
   flame tile lower down keeps the unlit "nothing yet" state and hides itself in
   those two skins when this is shown. */
function streakBadge(streak) {
  return el('div', { class: 'gv-hero-badge' },
    el('div', { class: 'gv-badge-fig' },
      el('div', { class: 'gv-badge-in' }, el('b', { class: 'gv-badge-num' }, String(streak)))),
    el('span', { class: 'gv-badge-label' }, 'wk streak'));
}

/* CALM'S HOME IS THE SHORT ONE. On the Calm style Today shows the day's name,
   one summary line and the Start button; the prose, the exercise list and the
   kit fold into a closed disclosure under the buttons (todayMore below), and
   styles.css drops the tiles, the streak nag and the microcopy. Asked for as
   "home is too busy, too much text". tests/simple-today.test.cjs */
function simpleToday(settings) {
  return !!settings && settings.skin === 'calm';
}

function todaySummary(exerciseCount, minutes) {
  return `${countLabel(exerciseCount, 'exercise')} · about ${minutes} min`;
}

/* The folded detail. Closed unless this view has opened it (ctx.state, so a
   reload from a vault event does not snap it shut under the reader's thumb). */
function todayMore(ctx, parts, cls) {
  const kids = parts.filter(Boolean);
  if (!kids.length) return null;
  const attrs = { class: cls || 'gv-today-more' };
  if (ctx.state && ctx.state.todayMoreOpen) attrs.open = '';
  const more = el('details', attrs,
    el('summary', { class: `${cls || 'gv-today-more'}-label` }, el('span', {}, 'See the workout'), ico('chevron-down')),
    ...kids);
  more.addEventListener('toggle', () => { if (ctx.state) ctx.state.todayMoreOpen = !!more.open; });
  return more;
}

function render(ctx, root) {
  const { data, settings } = ctx;
  const simple = simpleToday(settings);
  const today = todayISO();
  const dates = workoutDates(data.workouts);
  /* The days a SESSION happened (a weekly-challenge go is not one): "Logged for
     today" and the strip's done marks. The streak below keeps `dates`, because a
     week with only a go is still a week you trained. */
  const sessionDays = sessionDates(data.workouts);
  /* Everything Today draws sits in ONE wrapper. It carries no styling in Floor
     or Editorial (a plain block) and gives Apex and Lock In one column to order
     the sticky Start button inside. */
  const page = el('div', { class: 'gv-today' });
  const streak = weekStreak(dates, settings.weekStart, today);
  const wp = weekProgress({ workouts: data.workouts, goals: data.goals, daysOn: ctx.daysOn, today, weekStart: settings.weekStart });
  /* Empty until rewards-ui fills them (rewards on, ledger read): the level row, the XP chip and the weekly quest.
     Held here so the fill goes to THESE nodes whenever the ledger lands. */
  const levelSlot = el('div', { class: 'gv-slot-level', 'data-gv-slot': 'level' });
  const questSlot = el('div', { class: 'gv-slot-quest', 'data-gv-slot': 'quest' });
  const xpSlot = el('span', { class: 'gv-slot-xp-chip', 'data-gv-slot': 'xp-chip' });
  let trainingDay = null;
  page.append(levelSlot);
  const plan = ctx.activePlan();
  const todayKeyName = weekdayKey(today);
  /* Strength AND running: daysOn merges the active plan with every
     parallel one, so a run day shows up beside the lifting. */
  const todays = ctx.daysOn(todayKeyName);
  const trained = data.workouts.filter(w => !isPainOnly(w));
  const last = trained.length ? trained[trained.length - 1] : null;
  /* The day, via the one rule — a note whose date this app cannot read shows
     no date rather than the string it was typed as. */
  const lastDate = last ? workoutDate(last) : null;

  /* THE NUDGE (refinement 5c): one card above the hero, only when the person switched it on (Profile > Reminders), the last
     logged session is at least N whole days old, and it was not hidden today. It shows while the app is open and does not
     ring. reminders.nudgeModel decides; page-reminders.nudgeCard draws it. */
  const nudge = nudgeCard(ctx, {
    today,
    lastSession: sessionDays.length ? sessionDays[sessionDays.length - 1] : '',
    next: () => nudgeNext(ctx, todays, todayKeyName),
  });
  const mains = typeof ctx.mainPlans === 'function' ? ctx.mainPlans() : [];
  const repair = repairLine(ctx);

  /* Apex on a phone has a home screen of its own (page-home.js), drawn from the same rules. */
  if (phoneHome.usesPhoneHome(ctx)) {
    phoneHome.render(ctx, root, {
      today, todays, streak, plan, mains, nudge, repair, estMinutes, dayLabel, ladderToday, ladderText,
      next: nextPlannedDay(ctx, todayKeyName),
      slots: { level: levelSlot, quest: questSlot },
      dayList: (t, rest) => phoneList(ctx, t, rest, today),
      chooseAnother: cls => chooseAnother(ctx, todayKeyName, cls),
      planSwitch: cls => planSwitch(ctx, plan, cls),
      claimPlan: () => claimPlan(ctx, plan),
      choosePlan: () => choosePlan(ctx, mains),
      weekStrip: () => weekStrip(ctx, today, sessionDays),
      below: node => belowWeek(ctx, node, { today, dates, streak, wp, last, lastDate }),
    });
    rewardsUi.mountToday(ctx, { level: levelSlot, quest: questSlot, chip: null, day: null, stage: null, streak: streak > 0 ? () => phoneHome.streakNode(streak) : null });
    return;
  }
  if (repair) page.append(repair);
  if (nudge) page.append(nudge);

  /* AN OPEN SESSION OUTRANKS TODAY'S PLAN. The nav bar stays visible during
     rest and on the completion screen, so leaving mid-session is one tap and
     easily accidental. The draft survives that in memory, but until now
     nothing on this screen said so and nothing offered it back — the next
     Start simply overwrote it. This slab is the way back in; the controller
     asks before anything replaces a live draft. */
  if (ctx.state.logDraft) {
    /* Deliberately built from the "Also today" card's own classes rather
       than a new pair of its own: this is the same object (card, label,
       name, one action button) and a second near-identical rule set is how
       two cards drift apart. */
    /* A draft left open from an earlier day must not pass for today's: name
       its date (the app's short style) whenever it is not today. */
    const draftDate = ctx.state.logDraft.date;
    const stale = typeof draftDate === 'string' && ISO_DATE.test(draftDate) && draftDate !== today;
    page.append(el('div', { class: 'gv-card gv-alsotoday' },
      el('div', { class: 'gv-alsotoday-main' },
        el('div', { class: 'gv-kicker' }, stale ? `Session in progress · ${fmtShort(draftDate)}` : 'Session in progress'),
        el('div', { class: 'gv-alsotoday-name' }, ctx.describeDraft()),
        el('div', { class: 'gv-alsotoday-plan' }, 'Kept on this device — saved to your vault when you finish')),
      el('button', { class: 'gv-btn gv-btn-small', type: 'button', onclick: () => ctx.resumeDraft() },
        ico('play'), el('span', {}, 'Resume'))));
  }

  /* Masthead + action slab. The HEAD is the poster: kicker, the "make it
     active" card, the title with its chips and badge, and the sub line. Apex
     and Lock In paint their flood on the head ONLY (design 07: the list, the
     Start slab and the week sit on the page's own colour); Floor and Editorial
     draw no box for it, so it is invisible there. */
  const hero = el('div', { class: 'gv-hero gv-hero-today' });
  const head = el('div', { class: 'gv-hero-head' });
  /* The plan name is the switcher — swapping programme is a thing you do
     from the day you are looking at, not by hunting through Plans. */
  /* The separator belongs to the plan name that follows it - with no plan
     there is nothing after it, and the kicker used to end in " · ". */
  const kicker = el('p', { class: 'gv-kicker' }, `${fmtShort(today)} · ${WEEKDAY_LABELS[todayKeyName]}${plan ? ' · ' : ''}`);
  if (plan) {
    kicker.append(planSwitch(ctx, plan, 'gv-planswap'));
  }
  head.append(kicker);

  /* No plan carries the active flag, so activePlan() is quietly falling back
     to the first main plan. Every downloaded plan arrives `active: false`, so
     deleting the seeded plan lands the user here — Today driving a programme
     the Plans list does not badge, with nothing on screen admitting the
     choice was made for them. Say it, and make fixing it one tap. */
  if (plan && ctx.activePlanIsImplicit()) {
    const claim = el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small', type: 'button' },
      ico('circle-check'), el('span', {}, 'Make it active'));
    claim.addEventListener('click', () => claimPlan(ctx, plan));
    head.append(el('div', { class: 'gv-card gv-alsotoday' },
      el('div', { class: 'gv-alsotoday-main' },
        el('div', { class: 'gv-kicker' }, 'No active plan'),
        el('div', { class: 'gv-alsotoday-plan' }, `Today is using ${plan.name}.`)),
      claim));
  }

  /* Every main plan is switched off (its page's Active switch, or every
     note says `active: false`): Today has no programme of its own, only
     whatever runs alongside. Say so, and make choosing one a tap rather than
     a trip to Plans. */
  if (!plan && mains.length) {
    const choose = el('button', { class: 'gv-btn gv-btn-ghost gv-btn-small', type: 'button' },
      ico('circle-check'), el('span', {}, 'Choose a plan'));
    choose.addEventListener('click', () => choosePlan(ctx, mains));
    head.append(el('div', { class: 'gv-card gv-alsotoday' },
      el('div', { class: 'gv-alsotoday-main' },
        el('div', { class: 'gv-kicker' }, 'No active plan'),
        el('div', { class: 'gv-alsotoday-plan' }, 'Switch a plan on to fill Today.')),
      choose));
  }

  /* The title, its chips and the streak badge share one positioned stage, so
     the chips and the badge sit beside the title's second line. */
  const stage = el('div', { class: `gv-hero-stage${streak > 0 ? ' has-badge' : ''}` });
  /* `withOver`: a training day, which gets the small "Workout B" line above its word. */
  const addTitle = (name, withOver) => {
    if (withOver) { const lab = dayLabel(name); stage.append(el('p', { class: 'gv-hero-over' }, lab ? `Workout ${lab.token}` : 'Workout')); }
    const t = titleNode(name, withOver);
    if (t.classList.contains('is-split')) stage.classList.add('is-split');
    stage.append(t);
  };
  const badge = streak > 0 ? streakBadge(streak) : null;
  const sub = el('p', { class: 'gv-hero-sub' });

  const restToday = todays.length && isRestDay(todays[0].day);
  /* A rest hero says so, so a skin that floods the hero on training days
     (Lock In) can keep it quiet on a day whose whole point is nothing to
     attack. BOTH kinds: a rest day written into the plan, and a day with
     nothing scheduled. tests/hero-rest-class.test.cjs. */
  if (restToday || !todays.length) hero.classList.add('gv-hero-rest');
  let afterHead = [];
  let meta = null;
  if (restToday) {
    const { plan: dayPlan, day } = todays[0];
    addTitle(day.name);
    const prose = (day.notes || []).join(' ').trim();
    sub.append(prose || 'Rest is where the adaptation happens.');
    let list = null;
    if (day.items.length) {
      list = restList(day);
      if (!simple) afterHead.push(list);
    }
    /* No lime flood and no "Get after it" — the whole point of the day is
       that there is nothing to attack. Logging it stays possible. */
    afterHead.push(el('button', {
      class: 'gv-btn-hero-ghost', type: 'button',
      onclick: () => ctx.startLog(dayPlan, day),
    }, ico('circle-check'), el('span', {}, 'Log recovery')));
    /* Rest is not a cage: the next TRAINING day can be started now, the same
       button a day with nothing scheduled gets (audit 25 Nov 2026, #22). */
    const nextRest = nextStartButtons(ctx, nextPlannedDay(ctx, todayKeyName), false);
    if (nextRest.go) afterHead.push(nextRest.go);
    afterHead.push(...actionPair(chooseAnother(ctx, todayKeyName), nextRest.alt));
    if (simple) { const more = todayMore(ctx, [list]); if (more) afterHead.push(more); }
  } else if (todays.length) {
    const { plan: dayPlan, day } = todays[0];
    /* This workout, not "anything logged today": another session leaves its Start alone. The phone home uses the same rule for the
       workout itself; after a session from outside today's plans its poster says done and offers this workout in a block below. */
    const { own: doneToday, covered } = phoneHome.workoutDone(ctx, todays[0], phoneHome.loggedOn(ctx, today));
    const setsTotal = day.items.reduce((n, it) => n + itemSets(it), 0);
    addTitle(day.name, true);
    const minutes = estMinutes(day);
    trainingDay = day;
    meta = heroMeta(setsTotal, minutes, xpSlot, doneToday);
    const prose = (day.notes || []).join(' ').trim();
    /* The poster skins show the figures line instead of the prose under the word (the prose moves under the
       list, below), so the sub is marked and they hide it; every other skin keeps it as it was. */
    sub.classList.add('gv-hero-prose');
    sub.append(doneToday ? 'Logged for today — nice work.'
      : simple ? todaySummary(day.items.length, minutes)
        : prose || `${countLabel(day.items.length, 'exercise')} on the plan.`);

    /* Another plan's log did some of this today (overlap.js). */
    const already = covered.text;
    if (already) afterHead.push(el('p', { class: 'gv-both-done' }, ico('check'), el('span', {}, already)));

    if (!simple) afterHead.push(ticker());

    const rx = exerciseList(ctx, todays[0], today);
    const kit = kitChips(ctx, day);
    if (!simple) {
      afterHead.push(rx);
      if (kit) afterHead.push(kit);
      if (prose && !doneToday) afterHead.push(el('p', { class: 'gv-hero-notes' }, prose));
    }

    const slab = el('div', { class: 'gv-hero-action' });
    const speed = el('div', { class: 'gv-speed', 'aria-hidden': 'true' },
      el('span', { style: 'top:16%;left:-12%;width:62%' }),
      el('span', { style: 'top:40%;left:28%;width:78%' }),
      el('span', { style: 'top:74%;left:-8%;width:50%' }));
    slab.append(speed);
    slab.append(el('div', { class: 'gv-hero-action-line' },
      el('span', { class: 'gv-shout gv-shout-est' }, `${countLabel(setsTotal, 'set')} · est. ${minutes} min`),
      el('span', { class: 'gv-shout' },
        lastDate ? `Last: ${fmtShort(lastDate)} · ${countLabel(sessionSets(last.rows), 'set')}` : 'First session — make it count')));
    const copy = startCopy(settings.skin, doneToday);
    slab.append(el('button', {
      class: 'gv-btn-go', type: 'button',
      /* "Log another session" is a blank one, not this workout again (Ruan, 23 Dec 2026); page-home.js does the same. */
      onclick: () => (doneToday ? ctx.startLog(null, null) : ctx.start(dayPlan, day)),
    }, goLabel(copy.label), copy.arrow ? ico('arrow-right', 'gv-go-arrow') : ''));
    afterHead.push(slab);
    /* Start opens what Settings → Start opens says (Guided unless changed);
       the other way stays one tap away under it (issue #28), side by side with
       "Choose another". */
    afterHead.push(...actionPair(chooseAnother(ctx, todayKeyName), el('button', {
      class: 'gv-btn-hero-ghost gv-hero-manual', type: 'button',
      onclick: () => ctx.startAlt(dayPlan, day),
    }, el('span', {}, startModes(settings).altLabel))));
    /* Calm: the detail goes UNDER the buttons, so opening it never moves Start. */
    if (simple) afterHead.push(todayMore(ctx, [prose ? el('p', { class: 'gv-today-notes' }, prose) : null, rx, kit]));
  } else if (!plan) {
    if (mains.length) {
      /* Plans exist and every main one is switched off: the "No active plan"
         card above already says so and holds the one action. Saying "No plan
         yet" and pointing at Plans as well was two messages that disagreed. */
      addTitle('Nothing planned today');
      afterHead.push(...actionPair(chooseAnother(ctx, todayKeyName)));
    } else {
      /* No plans at all is not a rest day: "Rest day" on every weekday told a
         new user nothing was wrong while nothing was set up. */
      addTitle('No plan yet');
      sub.append('Pick a plan, or build your own, on the Plans page.');
      /* Like a tab tap: Back from a plan opened out of Plans should land on the
         Plans list, not on Today (audit 25 Nov 2026, #33). */
      afterHead.push(el('button', {
        class: 'gv-btn-hero-ghost', type: 'button',
        onclick: () => ctx.nav('plans', null, { reset: true }),
      }, ico('clipboard-list'), el('span', {}, 'Go to Plans')));
    }
    afterHead.push(el('button', {
      class: 'gv-btn-hero-ghost gv-hero-freestyle', type: 'button',
      onclick: () => ctx.startLog(null, null),
    }, ico('plus'), el('span', {}, 'Log a freestyle session')));
  } else {
    addTitle('Rest day');
    const next = nextPlannedDay(ctx, todayKeyName);
    sub.append(next ? `Next up: ${next.day.name} on ${WEEKDAY_LABELS[next.weekday]}. Progress lives on rest days.`
           : plan ? 'No days scheduled in the active plan yet.'
                  : 'No active plan — pick one on the Plans page.');
    /* Nothing is scheduled today, but the next day can be done NOW (24 Nov
       2026, Ruan: "I want to do my lunch time plan in the week" — a Friday
       lunch circuit had no Start on a Tuesday). The real Start, with the
       other way under it, the same pair a training day gets. */
    const nextStart = nextStartButtons(ctx, next, true);
    if (nextStart.go) afterHead.push(nextStart.go);
    afterHead.push(...actionPair(chooseAnother(ctx, todayKeyName), nextStart.alt));
    afterHead.push(el('button', {
      class: 'gv-btn-hero-ghost gv-hero-freestyle', type: 'button',
      onclick: () => ctx.startLog(plan, null),
    }, ico('plus'), el('span', {}, 'Log a freestyle session')));
  }
  if (badge) stage.append(badge);
  head.append(stage);
  if (meta) head.append(meta);
  head.append(sub);
  hero.append(head, ...afterHead);
  page.append(hero);

  /* Anything else scheduled today (a run beside the lifting) gets its own
     card rather than being hidden behind the hero's single session. */
  for (const extra of todays.slice(1)) {
    const ladder = ladderToday(ctx, extra);
    const already = coveredToday(ctx, extra.plan, extra.day);
    page.append(el('div', { class: `gv-card gv-alsotoday${already.text ? ' has-done' : ''}` },
      el('div', { class: 'gv-alsotoday-main' },
        el('div', { class: 'gv-kicker' }, 'Also today'),
        el('div', { class: 'gv-alsotoday-name' }, extra.day.name),
        el('div', { class: 'gv-alsotoday-plan' }, extra.plan.name),
        ladder ? el('div', { class: 'gv-alsotoday-plan' }, ladderText(ctx, ladder)) : ''),
      already.all ? '' : el('div', { class: 'gv-start-pair' },
        el('button', { class: 'gv-btn gv-btn-small gv-btn-ghost gv-start-alt', type: 'button', onclick: () => ctx.startAlt(extra.plan, extra.day) },
          el('span', {}, startModes(settings).altLabel)),
        el('button', { class: 'gv-btn gv-btn-small', type: 'button', onclick: () => ctx.start(extra.plan, extra.day) },
          ico('play'), el('span', {}, 'Start'))),
      already.text ? el('div', { class: 'gv-both-done' }, ico('check'), el('span', {}, already.text)) : ''));
  }

  /* The strip's header (Apex and Lock In only; the other skins hide it): the
     mockups' "THIS WEEK" over the cells, with the count the ring below states.
     `wp` is the same weekProgress the ring reads. */
  page.append(el('div', { class: 'gv-week-head' },
    el('span', { class: 'gv-week-head-title' }, 'This week'),
    el('span', { class: 'gv-week-head-note' }, wp ? weekWords(wp).head : '')));
  page.append(weekStrip(ctx, today, sessionDays));
  page.append(questSlot);

  belowWeek(ctx, page, { today, dates, streak, wp, last, lastDate });
  root.append(page);
  rewardsUi.mountToday(ctx, { level: levelSlot, quest: questSlot, chip: trainingDay ? xpSlot : null, day: trainingDay, stage: trainingDay ? stage : null });
}

/* Today's exercises with their sets. */
function exerciseList(ctx, { plan: dayPlan, day }, today) {
  const { data, settings } = ctx;
  /* ONE exercise carries the PB-in-reach line (progress.recordPrompt owns when,
     and why). The line
     sits inside the name span, under the name, and the row gets a hook of its
     own so the skin can light the whole row. */
  const history = { plan: dayPlan, workouts: data.workouts, exercises: data.exercises, unit: weightUnit(settings), today, current: ctx.state.logDraft };
  const reach = pbInReach(day.items, history);
  /* A long run prints the ladder's distance, not "per the ladder". */
  const ladder = ladderToday(ctx, { plan: dayPlan, day });
  const longIdx = ladder ? day.items.findIndex(it => (data.exercises || []).some(e => sameName(e.name, it.exercise) && e.fm.unit === 'km')) : -1;
  const rx = el('ul', { class: 'gv-rx' });
  day.items.forEach((it, i) => {
    const hit = reach && reach.index === i ? reach : null;
    const back = breakNote(it, history);
    const hold = holdIn(ctx, it.exercise) || (i === longIdx ? holdOnRuns(ctx) : null);
    rx.append(el('li', { class: hit ? 'gv-rx-reach' : '' },
      el('span', {}, it.exercise, hit ? el('span', { class: 'gv-pb-reach' }, reachText(hit, weightUnit(settings))) : '',
        back ? el('span', { class: 'gv-rx-back' }, back) : '',
        hold ? el('span', { class: 'gv-rx-back gv-rx-hold' }, setupLine(hold)) : ''),
      el('b', {}, i === longIdx ? ladderText(ctx, ladder) : rxLabel(it))));
  });
  return rx;
}

/* A written rest day's list: nothing to beat, so names and doses only. */
function restList(day) {
  const list = el('ul', { class: 'gv-rx gv-rx-rest' });
  for (const it of day.items) {
    list.append(el('li', {},
      el('span', {}, it.exercise),
      el('b', {}, rxLabel(it))));
  }
  return list;
}

/* The phone home's folded list: everything the open list shows on the other looks (page-home.js). */
function phoneList(ctx, t, rest, today) {
  const { plan, day } = t;
  if (rest) return day.items.length ? todayMore(ctx, [restList(day)], 'gv-home-list') : null;
  const already = coveredToday(ctx, plan, day).text;
  const prose = (day.notes || []).join(' ').trim();
  return todayMore(ctx, [
    already ? el('p', { class: 'gv-both-done' }, ico('check'), el('span', {}, already)) : null,
    exerciseList(ctx, t, today), kitChips(ctx, day),
    prose ? el('p', { class: 'gv-home-notes' }, prose) : null,
  ], 'gv-home-list');
}

/* Week strip — typographic: big initial, plan-day tag beneath. The day
   each cell is planned for comes from progress.weekPlan, the same rule the
   week's target counts with, so the dots and the "x/4" cannot disagree. */
function weekStrip(ctx, today, sessionDays) {
  const strip = el('div', { class: 'gv-week', role: 'group', 'aria-label': 'This week' });
  for (const { iso, wk, planDay } of weekPlan(ctx.daysOn, today, ctx.settings.weekStart)) {
    const done = sessionDays.includes(iso);
    const cls = ['gv-day', done ? 'done' : planDay ? 'planned' : 'rest', iso === today ? 'today' : ''].join(' ');
    const tag = el('div', { class: 'gv-day-dot' });
    if (done) { if (planDay) tag.append(dayShort(planDay), ' '); tag.append(ico('check')); }
    else tag.append(planDay ? dayShort(planDay) : '—');
    strip.append(el('div', { class: cls },
      el('div', { class: 'gv-day-name' }, WEEKDAY_LABELS[wk][0]),
      tag));
  }
  return strip;
}

/* Everything under the week: the ring, the flame, the nag, the tiles and the goals. */
function belowWeek(ctx, page, { today, dates, streak, wp, last, lastDate }) {
  const { data, settings } = ctx;
  /* Stats — oversized numerals on the hairline grid. */
  /* SESSIONS, not training days. These tiles counted unique DATES while
     History and Export counted files, so logging a lift and then a run on
     the same day — "Log another session" is a button on this very screen —
     showed 1 here and 2 there. `dates` is still what the streak and the
     heatmap use, because a streak is genuinely a run of DAYS. */
  const thisWeek = sessionsInWeek(data.workouts, today, settings.weekStart);

  /* The streak comes OUT of the tile grid and becomes a drawing, because it
     is the one figure here whose size means something: a flame that is
     bigger and faster at eleven weeks than at two says the thing the digit
     alone cannot. Every other tile is a reading surface and stays flat —
     two loud treatments on one screen cancel each other out, which is the
     same rule as the one lime flood per screen. */
  /* "weeks in a row" spelled out, because the tile below it counts SESSIONS
     this week and in an ordinary week both figures are 1. Two 1s stacked
     with near-identical labels read as the same number printed twice; the
     labels have to do the work the digits cannot. */
  /* This week against its target, then the flame, then the nag: the ring
     answers "how far", the flame "how long", the nag "what is at stake". The
     nag reads the SAME `streak` the flame is given. */
  if (wp) page.append(weekProgressBlock(wp));
  const flame = streakFlame(streak, { label: streak === 1 ? 'week in a row' : 'weeks in a row' });
  /* A live streak is already the hero's badge in Apex and Lock In. */
  if (streak > 0) flame.classList.add('gv-streak-dup');
  page.append(flame);
  const risk = streakRisk(streak, wp, today, settings.weekStart, dates);
  if (risk) page.append(el('p', { class: 'gv-streak-risk' }, streakRiskText(risk)));

  /* Three tiles in a two-column grid leaves a hole, and an empty cell reads
     as a figure that failed to load. The last-session tile spans instead. */
  const tiles = el('div', { class: 'gv-tiles' },
    statTile(ico('calendar-days'), fmt(thisWeek), `${countNoun(thisWeek, 'session')} this week`),
    statTile(ico('dumbbell'), fmt(sessionCount(data.workouts)), `${countNoun(sessionCount(data.workouts), 'session')} all time`),
    statTile(ico('history'), lastDate ? fmtShort(lastDate) : '—', last ? `last · ${countLabel(sessionSets(last.rows), 'set')}` : 'last session', 'gv-tile-wide'),
  );
  page.append(tiles);

  /* Goal snapshot. */
  if (data.goals.length) {
    page.append(el('div', { class: 'gv-section-title' }, ico('target'), el('span', {}, 'Goals in flight')));
    const ranked = data.goals
      .map(g => {
        const current = goalCurrent(g, { workouts: data.workouts, body: data.body, weekStart: settings.weekStart, today, exercises: data.exercises });
        return { g, current, p: goalProgress(g, current, { body: data.body }) };
      })
      .filter(x => x.p === null || x.p < 1)
      .sort((a, b) => (b.p ?? -1) - (a.p ?? -1))
      .slice(0, 4);
    const wrap = el('div', { class: 'gv-goal-mini-list' });
    for (const { g, current, p } of ranked) {
      const isDur = g.fm.metric === 'exercise-duration';
      const cur = isDur ? fmtSeconds(current) : fmt(current);
      /* A weight goal in the other unit says which. */
      const u = g.weightUnit && g.weightUnit !== weightUnit(settings) ? ` ${unitLabel(g.weightUnit)}` : '';
      const tgt = isDur ? fmtSeconds(g.fm.target) : fmt(g.fm.target, u);
      wrap.append(clickableCard(
        { class: 'gv-goal-mini', 'aria-label': `${g.name}: ${cur} of ${tgt} — open Goals` },
        () => ctx.nav('goals'),
        el('div', { class: 'gv-goal-mini-head' },
          el('span', { class: 'gv-goal-mini-name' }, g.name),
          el('span', { class: 'gv-goal-mini-nums' }, `${cur} / ${tgt}`)),
        el('div', { class: 'gv-bar' }, el('div', { class: 'gv-bar-fill', style: `width:${Math.round((p || 0) * 100)}%` }))));
    }
    if (!ranked.length) wrap.append(emptyLine('All goals hit — set a new one!'));
    page.append(wrap);
    page.append(el('p', { class: 'gv-microcopy' }, 'No zero days.'));
  }
}

/* The plan's name, which is the switch: a different programme is picked from the day you are looking at. */
function planSwitch(ctx, plan, cls) {
  const swap = el('button', { class: cls, type: 'button', 'aria-label': `Active plan: ${plan.name}. Switch plan` },
    el('span', {}, plan.name), ico('repeat-2'));
  swap.addEventListener('click', () => new PlanPickerModal(ctx.app, {
    plans: ctx.mainPlans(),
    extras: [...ctx.parallelPlans(), ...ctx.fallbackPlans()],
    currentName: plan.name,
    onPick: next => activate(ctx, next, `switched to ${next.name}.`),
  }).open());
  return swap;
}
const claimPlan = (ctx, plan) => activate(ctx, plan, `${plan.name} is now your active plan.`);
const choosePlan = (ctx, mains) => new PlanPickerModal(ctx.app, {
  plans: mains,
  extras: [...ctx.parallelPlans(), ...ctx.fallbackPlans()],
  currentName: null,
  onPick: next => activate(ctx, next, `${next.name} is now your active plan.`),
}).open();

/* The ticker strip over the Rx list: short static words, decoration only (so
   hidden from assistive tech). Two passes of the same three words so a skin
   that scrolls it has a seamless loop; one that does not simply clips it.
   Wrapper > band > track: the wrapper is the clip around the band's rotation
   (see "THE CLIP" in styles.css), the band is the strip. */
function ticker() {
  /* Not "Lock in": that is the Start button's label on Apex and Lock In, and the
     primary button's words are unique on the screen. */
  const words = ['Show up', 'No days off', 'Earn it'];
  return el('div', { class: 'gv-ticker', 'aria-hidden': 'true' },
    el('div', { class: 'gv-ticker-band' },
      el('div', {}, ...words.concat(words).map(w => el('span', {}, w)))));
}

/* A day name is the USER'S text ("A · Pull Priority" ... or a whole sentence),
   and Apex sets the hero title at up to 92px: an unbroken 95-character name
   wrapped to ten lines and pushed Start 400px down the screen. CSS cannot count
   characters, so the length steps are classes: past HERO_LONG the title steps
   down once, past HERO_XLONG twice. A name up to HERO_LONG (a normal day name,
   and the mockup's) is untouched. Floor and Editorial ignore the classes. */
const HERO_LONG = 44;
const HERO_XLONG = 70;
function heroTitleClass(name) {
  const n = String(name || '').trim().length;
  return `gv-display gv-hero-title${n > HERO_XLONG ? ' is-xlong' : n > HERO_LONG ? ' is-long' : ''}`;
}

/* The weekly ring + "2/4" + "2 to go". The dash is measured against the real
   circumference (2 * pi * r), exactly as dom.ring() does - NOT the SVG
   `pathLength="100"` shortcut, which is unconfirmed for <circle> on iOS 15
   WebKit and would quietly draw a full or empty ring if it were ignored.
   dom.ring() is not reused: it prints a percentage inside and is shared with
   Goals, whose look must not move. This keeps ring()'s radius-28 geometry and
   its gv-ring classes, so Goals' ring styles still fit this one. `pct` is
   0..100 (progress.weekProgress). */
const WEEK_RING_R = 28;
function weekRing(pct, label) {
  const NS = 'http://www.w3.org/2000/svg';
  const c = 2 * Math.PI * WEEK_RING_R;
  const dash = c * Math.max(0, Math.min(100, Number(pct) || 0)) / 100;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('class', 'gv-ring gv-week-progress-ring');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  const circle = (cls, fill) => {
    const ci = document.createElementNS(NS, 'circle');
    ci.setAttribute('cx', '32'); ci.setAttribute('cy', '32'); ci.setAttribute('r', String(WEEK_RING_R));
    ci.setAttribute('class', cls);
    if (fill) {
      ci.setAttribute('stroke-dasharray', `${dash} ${c}`);
      ci.setAttribute('transform', 'rotate(-90 32 32)');
    }
    svg.appendChild(ci);
  };
  circle('gv-ring-track', false);
  circle('gv-ring-fill', true);
  return svg;
}

function weekProgressBlock(wp) {
  const words = weekWords(wp);
  return el('div', { class: 'gv-week-progress' },
    weekRing(wp.pct, words.aria),
    el('div', { class: 'gv-week-progress-text' },
      el('span', { class: 'gv-week-progress-label' }, 'This week'),
      el('b', { class: 'gv-week-progress-num' }, words.ratio),
      el('span', { class: 'gv-week-progress-togo' }, words.togo)));
}

/* "A · Pull Priority" → "A"; "Push + Volume" → "PUS". Short enough for a
   week cell, distinctive enough to tell the days apart. */
function dayShort(day) {
  const first = (day.name || '').trim().split(/[\s·|]+/)[0] || '';
  return first.slice(0, 3).toUpperCase();
}

/* The next TRAINING day, searching every plan (active + parallel + backup),
   not just the strength one. A rest day is never "next" (plan-parse.isRestDay,
   the rule startDayFor skips them by): it used to be offered as "Start Rest".
   Every plan's day on a weekday is looked at, so a rest day in one plan does
   not hide a workout in another. */
function nextPlannedDay(ctx, todayKeyName) {
  const start = WEEKDAYS.indexOf(todayKeyName);
  for (let i = 1; i <= 7; i++) {
    const wk = WEEKDAYS[(start + i) % 7];
    const hit = ctx.daysOn(wk).find(h => !isRestDay(h.day));
    if (hit) return { weekday: wk, day: hit.day, plan: hit.plan };
  }
  return null;
}

/* The session the nudge card offers to start: today's first training day when it has one, else the next planned training
   day (nextPlannedDay). Null when no plan schedules a training day at all. */
function nudgeNext(ctx, todays, todayKeyName) {
  const hit = todays.find(h => !isRestDay(h.day));
  if (hit) return { plan: hit.plan, day: hit.day };
  const n = nextPlannedDay(ctx, todayKeyName);
  return n && n.plan ? { plan: n.plan, day: n.day } : null;
}

/* "Start <next day>" and, when `withAlt`, the other way to begin it, drawn by BOTH
   the rest-day hero and the nothing-scheduled hero, so the two cannot drift.
   { go, alt }: the node, or null when there is no next training day (or no alt asked for).
   The caller places them: Start first, the alt in the pair under it (actionPair). */
function nextStartButtons(ctx, next, withAlt) {
  if (!next || !next.plan) return { go: null, alt: null };
  const go = el('button', {
    class: 'gv-btn-go gv-go-next', type: 'button',
    onclick: () => ctx.start(next.plan, next.day),
  }, goLabel(`Start ${next.day.name}`), ico('arrow-right', 'gv-go-arrow'));
  const alt = withAlt ? el('button', {
    class: 'gv-btn-hero-ghost gv-hero-manual', type: 'button',
    onclick: () => ctx.startAlt(next.plan, next.day),
  }, el('span', {}, startModes(ctx.settings).altLabel)) : null;
  return { go, alt };
}

/* The Start button's words in a span of their own: a day name is the user's text, and the span is what
   styles.css lets shrink and end in an ellipsis, so the label stays on ONE line (never wraps to two). */
function goLabel(text) { return el('span', { class: 'gv-go-label' }, text); }

/* The two secondary ways in, side by side under Start: "Choose another" then "Log manually" (refinement
   1b). Each is optional, as before; one alone fills the row, none draws nothing. Returned as an array so a
   caller can spread it into the list of nodes under the head. */
function actionPair(...buttons) {
  const kids = buttons.filter(Boolean);
  return kids.length ? [el('div', { class: 'gv-hero-pair' }, ...kids)] : [];
}

/* "Choose another": do a different plan's day ONCE, without switching
   the active plan (audit 25 Nov 2026, #30). A quiet ghost button, never a
   second lime one. Null when no plan has anything to train. The pick goes
   through ctx.start, so Settings → Start opens still decides Guided or Log. */
function chooseAnother(ctx, todayKeyName, cls) {
  const rows = pickerRows((ctx.data && ctx.data.plans) || [], ctx.activePlan(), todayKeyName);
  if (!rows.length) return null;
  return el('button', {
    class: cls || 'gv-btn-hero-ghost gv-hero-another', type: 'button',
    onclick: () => new WorkoutPickerModal(ctx.app, { rows, phone: phoneHome.usesPhoneHome(ctx), onStart: (plan, day) => ctx.start(plan, day) }).open(),
  }, el('span', {}, 'Choose another'));
}

/* Make `plan` the active one. A write that fails must SAY so and the screen must
   redraw from what is really on disk either way (finally), instead of a silent
   rejection leaving Today showing a switch that never happened. */
async function activate(ctx, plan, said) {
  try {
    /* false: the plan's note has not downloaded, and the user has been told. */
    if (await ctx.io.setActivePlan(ctx.mainPlans(), plan) !== false) ctx.notice(said);
  } catch (e) {
    console.error('gym-vault set active plan', e);
    ctx.notice('Could not switch plan. Try again.');
  } finally {
    ctx.reload();
  }
}

module.exports = { render, startCopy, splitTitle, dayLabel, heroFitClass, HERO_FIT, HERO_LONG, estMinutes, simpleToday, todaySummary };
